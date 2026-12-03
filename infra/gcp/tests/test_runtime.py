"""Exercise deployment boundaries without credentials, cloud calls, or a Docker daemon."""

import configparser
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Stands in for the metadata server and the Cloud Storage upload API.
FAKE_CURL = """
import base64, hashlib, json, os, sys

args = sys.argv[1:]
url = args[-1]
with open(os.environ["COMMAND_LOG"], "a") as log:
    log.write(" ".join(args) + "\\n")
if "metadata.google.internal" in url:
    print(json.dumps({"access_token": "fixture-token"}))
    sys.exit(0)
if "Bearer fixture-token" not in sys.stdin.read():
    sys.exit(2)
if os.environ.get("FAIL_UPLOAD", "never") in url:
    sys.exit(22)
with open(args[args.index("--upload-file") + 1], "rb") as source:
    checksum = base64.b64encode(hashlib.md5(source.read()).digest()).decode()
if os.environ.get("CORRUPT_UPLOAD"):
    checksum = "mismatch"
with open(args[args.index("--output") + 1], "w") as response:
    json.dump({"md5Hash": checksum}, response)
"""

# ---- Mocks, fixtures & helpers ---- #


class RuntimeTests(unittest.TestCase):
    """Verify failure handling and the rendered container security boundary."""

    def setUp(self) -> None:
        """Create a private sandbox for host scripts and command doubles."""
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name).resolve()
        self.config = self.folder / "config"
        self.config.mkdir()
        self.bin = self.folder / "bin"
        self.bin.mkdir()
        (self.config / "host.env").write_text(
            "PROJECT_ID=fantasybuilder-test\nSECRET_PREFIX=fantasybuilder\n"
            "APP_DOMAIN=example.com\nBACKUP_BUCKET=example-backups\nREGION=us-central1\n"
        )
        self.env = {**os.environ, "PATH": f"{self.bin}:{os.environ['PATH']}"}
        self.log = self.folder / "commands.log"
        self.env["COMMAND_LOG"] = str(self.log)

    def command(self, name: str, body: str) -> None:
        """Install a fake command that never contacts external services."""
        path = self.bin / name
        path.write_text(f"#!/bin/bash\nset -eu\n{body}\n")
        path.chmod(0o700)

    def script(self, name: str) -> Path:
        """Redirect absolute host paths into the sandbox."""
        contents = (ROOT / "templates" / f"{name}.sh").read_text()
        contents = contents.replace("/etc/fantasybuilder", str(self.config))
        contents = contents.replace("/var/lib/fantasybuilder-backup", str(self.folder / "backup"))
        contents = contents.replace(
            "/run/lock/fantasybuilder-operation.lock", str(self.folder / "lock")
        )
        contents = contents.replace("/proc/sys/kernel/random/uuid", str(self.folder / "uuid"))
        contents = contents.replace(
            "/usr/local/sbin/fantasybuilder-", str(self.bin / "fantasybuilder-")
        )
        path = self.folder / f"{name}.sh"
        path.write_text(contents)
        path.chmod(0o700)
        return path

    def previous_release(self) -> Path:
        """Create a saved active configuration that failed updates must preserve."""
        previous = self.config / "releases" / "previous"
        previous.mkdir(parents=True)
        for name in ["runtime", "identity", "auth", "api", "scraping"]:
            (previous / f"{name}.env").write_text("PREVIOUS=configuration\n")
        (self.config / "current").symlink_to(previous, target_is_directory=True)
        return previous

    def release_commands(self) -> None:
        """Install cloud/runtime doubles while exercising the actual release scripts."""
        payloads = self.folder / "payloads"
        payloads.mkdir()
        digest = "a" * 64
        (payloads / "runtime.env").write_text(
            "".join(
                f"{name}_IMAGE=example.invalid/{name.lower()}@sha256:{digest}\n"
                for name in ["IDENTITY", "AUTH", "API", "SCRAPING", "FRONTEND"]
            )
        )
        for name in ["identity", "auth", "api", "scraping"]:
            (payloads / f"{name}.env").write_text("CANDIDATE=configuration\n")
        self.command("flock", "exit 0")
        self.command("fantasybuilder-metadata-guard", "exit 0")
        (self.bin / "fantasybuilder-fetch-secrets").symlink_to(self.script("fetch-secrets"))
        self.command(
            "gcloud",
            'printf "gcloud %s\\n" "$*" >> "$COMMAND_LOG"\n'
            'for arg in "$@"; do\n'
            '  case "$arg" in\n'
            '    --out-file=*) output="${arg#--out-file=}";\n'
            f'      cp "{payloads}/$(basename "$output")" "$output" ;;\n'
            "  esac\n"
            "done",
        )
        self.command(
            "docker",
            'printf "docker %s\\n" "$*" >> "$COMMAND_LOG"\n'
            'case " $* " in\n'
            '  *" config "*) test "${FAIL_STAGE:-}" != config ;;\n'
            '  *" pull "*) test "${FAIL_STAGE:-}" != pull ;;\n'
            '  *" up "*) test "${FAIL_STAGE:-}" != up ;;\n'
            "esac",
        )

    def backup_commands(self) -> Path:
        """Install host doubles for a backup run and return the upload request log."""
        (self.config / "enabled").touch()
        (self.folder / "uuid").write_text("test-uuid")
        self.command("flock", "exit 0")
        self.command("docker", 'printf "dump of %s" "${@: -1}"')
        fake = self.folder / "fake_curl.py"
        fake.write_text(FAKE_CURL)
        self.command("curl", f"exec python3 '{fake}' \"$@\"")
        return self.log

    def run_backup(self) -> subprocess.CompletedProcess[bytes]:
        """Run the real backup script against the installed doubles."""
        return subprocess.run(
            ["bash", str(self.script("backup"))], env=self.env, capture_output=True
        )

    # ---- Error paths ---- #

    def test_fetch_secrets_missing_payload_keeps_previous_configuration(self) -> None:
        """An incomplete Secret Manager release must not replace local files."""
        previous = self.previous_release()
        candidate = self.folder / "candidate"
        candidate.mkdir()
        self.command(
            "gcloud",
            'for arg in "$@"; do\n'
            '  case "$arg" in\n'
            "    --secret=fantasybuilder-auth-env) exit 42 ;;\n"
            '    --out-file=*) output="${arg#--out-file=}" ;;\n'
            "  esac\n"
            "done\nprintf 'NEW=configuration\\n' > \"$output\"",
        )
        result = subprocess.run(
            ["bash", str(self.script("fetch-secrets")), str(candidate)],
            env=self.env,
            capture_output=True,
        )
        self.assertEqual(result.returncode, 42)
        self.assertTrue(
            all(path.read_text() == "PREVIOUS=configuration\n" for path in previous.glob("*.env"))
        )
        self.assertEqual((self.config / "current").resolve(), previous)

    def test_release_validation_failure_keeps_previous_configuration(self) -> None:
        """Invalid configuration must not replace a usable boot configuration."""
        previous = self.previous_release()
        self.release_commands()
        self.env["FAIL_STAGE"] = "config"
        result = subprocess.run(
            ["bash", str(self.script("release"))], env=self.env, capture_output=True
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.config / "current").resolve(), previous)
        self.assertNotIn(" pull", self.log.read_text())
        self.assertEqual(list((self.config / "releases").iterdir()), [previous])

    def test_release_pull_failure_keeps_previous_configuration(self) -> None:
        """A registry outage must not change saved configuration or running containers."""
        previous = self.previous_release()
        self.release_commands()
        self.env["FAIL_STAGE"] = "pull"
        result = subprocess.run(
            ["bash", str(self.script("release"))], env=self.env, capture_output=True
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.config / "current").resolve(), previous)
        self.assertNotIn(" up ", self.log.read_text())

    def test_release_unhealthy_candidate_keeps_active_pointer_and_recovery_files(self) -> None:
        """Partial container updates need inspectable recovery data, not a false commit."""
        previous = self.previous_release()
        self.release_commands()
        self.env["FAIL_STAGE"] = "up"
        result = subprocess.run(
            ["bash", str(self.script("release"))], env=self.env, capture_output=True
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.config / "current").resolve(), previous)
        candidates = list((self.config / "releases").glob("release.*"))
        self.assertEqual(len(candidates), 1)
        self.assertTrue((candidates[0] / "runtime.env").exists())

    def test_deploy_failed_initial_release_does_not_enable_boot(self) -> None:
        """First-boot activation must require a successful release."""
        self.command("id", "printf '0\\n'")
        self.command("fantasybuilder-release", "exit 42")
        self.command("systemctl", "exit 3")
        result = subprocess.run(
            ["bash", str(self.script("deploy"))], env=self.env, capture_output=True
        )
        self.assertEqual(result.returncode, 42)
        self.assertFalse((self.config / "enabled").exists())

    def test_backup_failed_dump_does_not_upload_partial_database(self) -> None:
        """Failed pg_dump output must never become a successful remote backup."""
        requests = self.backup_commands()
        self.command("docker", "printf 'partial dump'; exit 42")

        result = self.run_backup()

        self.assertEqual(result.returncode, 42)
        self.assertFalse(requests.exists())
        self.assertFalse([path for path in self.folder.glob("backup.*") if path.is_dir()])

    def test_backup_second_dump_failure_uploads_neither_database(self) -> None:
        """All local dumps must finish before any part of the set is uploaded."""
        requests = self.backup_commands()
        self.command("docker", 'case "$*" in *fantasy_auth*) exit 42 ;; esac; printf "dump"')

        result = self.run_backup()

        self.assertEqual(result.returncode, 42)
        self.assertFalse(requests.exists())

    def test_backup_rejected_upload_withholds_the_completion_manifest(self) -> None:
        """A set with a missing database must never be marked complete."""
        requests = self.backup_commands()
        self.env["FAIL_UPLOAD"] = "fantasy_auth.dump"

        result = self.run_backup()

        self.assertEqual(result.returncode, 22)
        self.assertNotIn("manifest.json", requests.read_text())

    def test_backup_checksum_mismatch_withholds_the_completion_manifest(self) -> None:
        """A stored object that differs from the local dump is not a backup."""
        requests = self.backup_commands()
        self.env["CORRUPT_UPLOAD"] = "1"

        result = self.run_backup()

        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b"checksum does not match", result.stderr)
        self.assertNotIn("manifest.json", requests.read_text())

    # ---- Happy path ---- #

    def test_backup_complete_set_uploads_with_create_only_requests(self) -> None:
        """Every database precedes the manifest and the token stays off the command line."""
        requests = self.backup_commands()

        result = self.run_backup()

        self.assertEqual(result.returncode, 0, result.stderr.decode())
        log = requests.read_text()
        self.assertNotIn("fixture-token", log)
        uploads = [line for line in log.splitlines() if "--upload-file" in line]
        self.assertTrue(all("--request POST" in line for line in uploads))
        self.assertTrue(all("ifGenerationMatch=0" in line for line in uploads))
        names = [line.rsplit("%2F", 1)[1] for line in uploads]
        self.assertEqual(
            names,
            ["fantasy_identity.dump", "fantasy_auth.dump", "fantasy_app.dump", "manifest.json"],
        )

    def test_release_healthy_candidate_commits_private_configuration(self) -> None:
        """Only a healthy release becomes the all-files configuration snapshot."""
        previous = self.previous_release()
        self.release_commands()
        result = subprocess.run(
            ["bash", str(self.script("release"))], env=self.env, capture_output=True
        )
        self.assertEqual(result.returncode, 0, result.stderr.decode())
        current = (self.config / "current").resolve()
        self.assertNotEqual(current, previous)
        for name in ["runtime", "identity", "auth", "api", "scraping"]:
            self.assertEqual((current / f"{name}.env").stat().st_mode & 0o777, 0o600)
        commands = self.log.read_text()
        self.assertLess(commands.index(" config "), commands.index(" pull"))
        self.assertLess(commands.index(" pull"), commands.index(" up "))

    def test_start_cached_release_does_not_contact_cloud_services(self) -> None:
        """Boot must use cached files and images during a cloud API outage."""
        self.previous_release()
        self.command("flock", "exit 0")
        self.command("fantasybuilder-metadata-guard", "exit 0")
        self.command("gcloud", "exit 42")
        self.command("docker", 'printf "%s\\n" "$*" >> "$COMMAND_LOG"')
        result = subprocess.run(
            ["bash", str(self.script("start"))], env=self.env, capture_output=True
        )
        self.assertEqual(result.returncode, 0, result.stderr.decode())
        self.assertIn("--pull never", self.log.read_text())

    @unittest.skipUnless(
        shutil.which("docker"), "Docker CLI is needed to render Compose, not to run containers"
    )
    def test_compose_render_exposes_only_gateway_and_scopes_credentials(self) -> None:
        """Render the real Compose model to check isolation across service boundaries."""
        runtime = self.folder / "runtime.env"
        values = {
            key: "fixture-only-not-a-real-secret"
            for key in [
                "POSTGRES_PASSWORD",
                "IDENTITY_DB_PASSWORD",
                "VAULT_DB_PASSWORD",
                "APP_DB_PASSWORD",
                "SCOUTING_SERVICE_TOKEN",
                "AUTO_MARKET_SERVICE_TOKEN",
                "AUTO_MARKET_DATABASE_URL",
                "INTERNAL_SERVICE_TOKEN",
                "SCRAPING_SERVICE_TOKEN",
            ]
        }
        # systemd supplies public host settings; runtime.env contains no APP_DOMAIN.
        unit = configparser.ConfigParser(interpolation=None, strict=False)
        unit.read(ROOT / "templates/fantasybuilder-radar@.service")
        host_path = unit["Service"]["EnvironmentFile"].replace(
            "/etc/fantasybuilder", str(self.config)
        )
        host_environment = dict(
            line.split("=", 1) for line in Path(host_path).read_text().splitlines()
        )
        values.update(
            {
                f"{name}_IMAGE": f"example.invalid/{name.lower()}:fixture"
                for name in ["IDENTITY", "AUTH", "API", "SCRAPING", "FRONTEND"]
            }
        )
        runtime.write_text("".join(f"{key}={value}\n" for key, value in values.items()))
        result = subprocess.run(
            [
                "docker",
                "compose",
                "--env-file",
                str(runtime),
                "-f",
                str(ROOT / "templates/compose.yml"),
                "--profile",
                "radar-jobs",
                "config",
                "--no-env-resolution",
                "--format",
                "json",
            ],
            env={**self.env, **host_environment},
            capture_output=True,
            text=True,
            check=True,
        )
        services = json.loads(result.stdout)["services"]
        self.assertEqual(
            [name for name, service in services.items() if service.get("ports")], ["gateway"]
        )
        self.assertEqual({port["target"] for port in services["gateway"]["ports"]}, {80, 443})
        for name in ["frontend", "identity", "scraping"]:
            self.assertNotIn("INTERNAL_SERVICE_TOKEN", services[name].get("environment", {}))
        for name in ["api", "scraping", "frontend"]:
            self.assertNotIn("DATABASE_URL", services[name].get("environment", {}))
        self.assertEqual(services["auth"]["environment"]["USE_MEMORY_STORE"], "false")
        for name, service in services.items():
            holds_write_token = "AUTO_MARKET_SERVICE_TOKEN" in service.get("environment", {})
            self.assertEqual(holds_write_token, name in {"auth", "auto-market-worker"}, name)
        self.assertEqual(services["auto-market-worker"]["command"], ["fantasy-auto-market-worker"])
        self.assertEqual(
            services["identity"]["environment"]["BETTER_AUTH_URL"], "https://example.com"
        )
        self.assertEqual(services["identity-migrate"]["restart"], "no")
        self.assertNotIn("env_file", services["identity-migrate"])
        job = services["radar-job"]
        self.assertTrue(job["read_only"])
        self.assertEqual(job["profiles"], ["radar-jobs"])
        self.assertEqual(job["restart"], "no")
        self.assertNotIn("env_file", job)
        job_mounts = {v["target"]: v for v in job["volumes"]}
        api_mounts = {v["target"]: v for v in services["api"]["volumes"]}
        self.assertTrue(api_mounts["/data/radar"]["read_only"])
        self.assertFalse(job_mounts["/data/radar"].get("read_only", False))
        self.assertTrue(job_mounts["/data/radar-review"]["read_only"])
        self.assertTrue(job_mounts["/data/radar-config"]["read_only"])
        self.assertEqual(api_mounts["/data/radar"]["source"], job_mounts["/data/radar"]["source"])
        for secret in ["DATABASE_URL", "INTERNAL_SERVICE_TOKEN", "OPENAI_API_KEY"]:
            self.assertNotIn(secret, job.get("environment", {}))


if __name__ == "__main__":
    unittest.main()
