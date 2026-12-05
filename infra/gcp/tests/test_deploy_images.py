"""Exercise release activation with fake cloud commands and private runtime files."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "deploy-images.sh"
SHA = "a" * 40
REGISTRY = "us-central1-docker.pkg.dev/fantasy-test/fantasybuilder"
SERVICES = ("identity", "auth", "api", "scraping", "frontend")

# ---- Mocks, fixtures & helpers ---- #


class DeployImagesTests(unittest.TestCase):
    """Verify configuration preservation and fail-closed activation ordering."""

    def setUp(self) -> None:
        """Create fake gcloud, gh and curl executables in an isolated folder."""
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name).resolve()
        self.log = self.folder / "calls"
        self.runtime = self.folder / "original.env"
        self.runtime.write_bytes(
            b'# Keep exact bytes\r\nPASSWORD="private-$value"\r\n'
            + b"".join(f"{name.upper()}_IMAGE=old\r\n".encode() for name in SERVICES)
            + b"OTHER_SECRET='keep me'"
        )
        self.manifest = self.folder / "release-images.env"
        self.manifest.write_text(
            "".join(
                f"{name.upper()}_IMAGE={REGISTRY}/{name}@sha256:{'b' * 64}\n" for name in SERVICES
            )
        )
        commands = {
            "gh": '#!/bin/bash\nprintf "%s\\n" "$MAIN_SHA"\n',
            "curl": '#!/bin/bash\necho health >> "$CALL_LOG"\nexit "${FAIL_HEALTH:-0}"\n',
            "gcloud": """#!/bin/bash
set -eu
if [[ "$1 $2" == 'compute ssh' ]]; then
  if [[ "${@: -1}" == *'sha256sum'* ]]; then
    echo digest >> "$CALL_LOG"
    [[ -n "${LIVE_VERSION-}" ]] || exit 1
    python3 -c 'import hashlib, os
payload = "payload-" + os.environ["LIVE_VERSION"]
print(hashlib.sha256(payload.encode()).hexdigest(), " runtime.env")'
    exit 0
  fi
  if [[ "${@: -1}" == *'test -x'* ]]; then
    echo preflight >> "$CALL_LOG"
    exit "${FAIL_SSH:-0}"
  fi
  echo deploy >> "$CALL_LOG"
  exit "${FAIL_DEPLOY:-0}"
elif [[ "$1 $2 $3" == 'secrets versions access' ]]; then
  if [[ "$4" == latest ]]; then echo access >> "$CALL_LOG"; else echo "read $4" >> "$CALL_LOG"; fi
  for arg in "$@"; do
    [[ "$arg" == --out-file=* ]] || continue
    if [[ "$4" == latest ]]; then
      cp "$ORIGINAL_ENV" "${arg#*=}"
    else
      printf 'payload-%s' "$4" > "${arg#*=}"
    fi
  done
elif [[ "$1 $2 $3" == 'secrets versions add' ]]; then
  echo add >> "$CALL_LOG"
  for arg in "$@"; do
    if [[ "$arg" == --data-file=* ]]; then
      cp "${arg#*=}" "$CAPTURE_ENV"
      python3 -c 'import os,sys; assert os.stat(sys.argv[1]).st_mode & 0o777 == 0o600' "${arg#*=}"
    fi
  done
  exit "${FAIL_ADD:-0}"
elif [[ "$1 $2 $3" == 'secrets versions list' ]]; then
  echo list >> "$CALL_LOG"
  [[ "$4" == "$GCP_RUNTIME_SECRET" && "$*" == *'--filter=state:ENABLED'* ]] || exit 98
  printf '%s' "${ENABLED_VERSIONS-}"
  exit "${FAIL_LIST:-0}"
elif [[ "$1 $2 $3" == 'secrets versions disable' ]]; then
  [[ "$*" == *"--secret=$GCP_RUNTIME_SECRET "* ]] || exit 98
  echo "disable $4" >> "$CALL_LOG"
  [[ "$4" != "${FAIL_DISABLE:-}" ]] || exit 1
else
  exit 99
fi
""",
        }
        for name, contents in commands.items():
            path = self.folder / name
            path.write_text(contents)
            path.chmod(0o700)
        self.env = {
            **os.environ,
            "PATH": f"{self.folder}:{os.environ['PATH']}",
            "CALL_LOG": str(self.log),
            "ORIGINAL_ENV": str(self.runtime),
            "CAPTURE_ENV": str(self.folder / "uploaded.env"),
            "GITHUB_EVENT_NAME": "push",
            "GITHUB_REF": "refs/heads/main",
            "GITHUB_SHA": SHA,
            "MAIN_SHA": SHA,
            "GITHUB_REPOSITORY": "example/fantasybuilder",
            "GCP_PROJECT_ID": "fantasy-test",
            "GCP_ARTIFACT_REGISTRY": REGISTRY,
            "GCP_DEPLOY_ZONE": "us-central1-a",
            "GCP_DEPLOY_INSTANCE": "fantasybuilder",
            "GCP_RUNTIME_SECRET": "fantasybuilder-runtime-env",
            "DEPLOY_URL": "https://example.com",
            "ENABLED_VERSIONS": "",
            "LIVE_VERSION": "",
        }

    def deploy(self, **overrides: str) -> subprocess.CompletedProcess:
        """Run the real deployment script without cloud access."""
        return subprocess.run(
            ["bash", str(SCRIPT)],
            cwd=self.folder,
            env={**self.env, **overrides},
            capture_output=True,
            text=True,
            check=False,
        )

    # ---- Happy path ---- #

    def test_deploy_valid_release_preserves_secrets_and_activates(self) -> None:
        """Replace images only, upload privately, activate, and check HTTPS in order."""
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(
            self.log.read_text().splitlines(),
            ["preflight", "digest", "access", "add", "deploy", "health", "list"],
        )
        uploaded = (self.folder / "uploaded.env").read_bytes()
        self.assertTrue(uploaded.startswith(b'# Keep exact bytes\r\nPASSWORD="private-$value"\r\n'))
        self.assertTrue(uploaded.endswith(b"OTHER_SECRET='keep me'"))
        self.assertEqual(uploaded.count(b"@sha256:"), 5)
        self.assertNotIn("private-$value", result.stdout + result.stderr)

    def test_deploy_old_versions_keeps_the_new_and_previously_running_ones(self) -> None:
        """Versions are ordered numerically, whatever order the listing returns."""
        result = self.deploy(ENABLED_VERSIONS="9\n11\n2\n10\n", LIVE_VERSION="10")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(
            self.log.read_text().splitlines()[5:],
            ["health", "list", "read 10", "disable 9", "disable 2"],
        )
        self.assertNotIn("::warning::", result.stdout)

    def test_deploy_failed_candidate_is_disabled_instead_of_the_running_version(self) -> None:
        """A newer version that never started must not displace the last working one."""
        result = self.deploy(ENABLED_VERSIONS="3\n2\n1\n", LIVE_VERSION="1")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.log.read_text().splitlines()[-3:], ["read 2", "read 1", "disable 2"])

    def test_deploy_two_enabled_versions_disables_nothing(self) -> None:
        """The current and previous configuration always stay usable."""
        result = self.deploy(ENABLED_VERSIONS="4\n3\n")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn("disable", self.log.read_text())
        self.assertNotIn("::warning::", result.stdout)

    # ---- Error paths ---- #

    def test_deploy_list_failure_warns_without_failing_release(self) -> None:
        """A missing pruning permission must not mark a healthy deployment as failed."""
        result = self.deploy(FAIL_LIST="1", ENABLED_VERSIONS="3\n2\n1\n")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("::warning::", result.stdout)
        self.assertNotIn("disable", self.log.read_text())

    def test_deploy_unidentified_running_version_disables_nothing(self) -> None:
        """Without a host snapshot or a matching version, pruning must not guess."""
        for live in ["", "99"]:
            with self.subTest(live=live):
                self.log.unlink(missing_ok=True)
                result = self.deploy(ENABLED_VERSIONS="3\n2\n1\n", LIVE_VERSION=live)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("::warning::", result.stdout)
                self.assertNotIn("disable", self.log.read_text())

    def test_deploy_disable_failure_continues_and_warns(self) -> None:
        """One stuck version must not keep the others enabled or fail the release."""
        result = self.deploy(FAIL_DISABLE="2", ENABLED_VERSIONS="4\n3\n2\n1\n", LIVE_VERSION="3")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("::warning::", result.stdout)
        self.assertEqual(self.log.read_text().splitlines()[-2:], ["disable 2", "disable 1"])

    def test_deploy_unexpected_listing_disables_nothing(self) -> None:
        """Unrecognised output cannot be turned into version numbers to disable."""
        result = self.deploy(ENABLED_VERSIONS="5\n4\n3\nprojects/x/versions/1\n")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("::warning::", result.stdout)
        self.assertNotIn("disable", self.log.read_text())

    def test_deploy_cloud_failures_stop_subsequent_steps(self) -> None:
        """SSH, upload, startup and HTTPS failures must fail the job without retries."""
        for variable, expected in [
            ("FAIL_SSH", ["preflight"]),
            ("FAIL_ADD", ["preflight", "digest", "access", "add"]),
            ("FAIL_DEPLOY", ["preflight", "digest", "access", "add", "deploy"]),
            ("FAIL_HEALTH", ["preflight", "digest", "access", "add", "deploy", "health"]),
        ]:
            with self.subTest(variable=variable):
                self.log.unlink(missing_ok=True)
                result = self.deploy(**{variable: "1"})
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(self.log.read_text().splitlines(), expected)

    def test_deploy_invalid_manifests_never_upload_configuration(self) -> None:
        """Missing, duplicate, foreign-registry and shell entries fail before upload."""
        valid = self.manifest.read_text()
        for contents in [
            valid.splitlines()[0] + "\n",
            valid + valid.splitlines()[0] + "\n",
            valid.replace(REGISTRY, "evil.example/repo"),
            valid + "PASSWORD=$(echo exposed)\n",
        ]:
            with self.subTest(contents=contents):
                self.log.unlink(missing_ok=True)
                self.manifest.write_text(contents)
                self.assertNotEqual(self.deploy().returncode, 0)
                self.assertNotIn("add", self.log.read_text().splitlines())

    def test_deploy_duplicate_runtime_images_never_upload_configuration(self) -> None:
        """Ambiguous runtime assignments cannot silently override the selected release."""
        with self.runtime.open("ab") as target:
            target.write(b"\nexport API_IMAGE=another\n")
        self.assertNotEqual(self.deploy().returncode, 0)
        self.assertNotIn("add", self.log.read_text().splitlines())

    # ---- Edge cases ---- #

    def test_deploy_superseded_commit_skips_cloud_operations(self) -> None:
        """An old queued run cannot roll development back after a newer main push."""
        self.assertEqual(self.deploy(MAIN_SHA="c" * 40).returncode, 0)
        self.assertFalse(self.log.exists())

    def test_deploy_other_events_rejected_before_cloud_access(self) -> None:
        """Only main pushes may activate development."""
        for overrides in [
            {"GITHUB_EVENT_NAME": "pull_request"},
            {"GITHUB_REF": "refs/heads/feature"},
            {"GITHUB_REF": "refs/tags/v1"},
            {"GITHUB_SHA": "short"},
        ]:
            with self.subTest(overrides=overrides):
                self.assertNotEqual(self.deploy(**overrides).returncode, 0)
                self.assertFalse(self.log.exists())
