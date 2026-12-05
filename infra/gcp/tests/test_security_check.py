"""Exercise the project security check against fake read-only cloud listings."""

import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "gcp-security-check.sh"

FAKE_GCLOUD = """#!/bin/bash
set -eu
echo "$*" >> "$CALL_LOG"
case "$1 $2 $3" in
  'projects get-iam-policy '*) printf '%s' "$IAM_POLICY" ;;
  'compute firewall-rules list') printf '%s' "$FIREWALL_RULES" ;;
  'compute networks list') printf '%s\\n' "$NETWORKS" ;;
  'storage buckets get-iam-policy') printf '%s' "$BUCKET_POLICY" ;;
  'secrets list '*) printf '%s\\n' "$SECRETS" ;;
  'secrets versions list')
    [[ "$4" != "${CROWDED_SECRET:-}" ]] || echo 3
    printf '2\\n1\\n' ;;
  *) exit 99 ;;
esac
exit "${FAIL_GCLOUD:-0}"
"""

# ---- Mocks, fixtures & helpers ---- #


def policy(*bindings: tuple[str, str]) -> str:
    """Render a project IAM policy from role and member pairs."""
    return json.dumps({"bindings": [{"role": r, "members": [m]} for r, m in bindings]})


def rule(source: str = "0.0.0.0/0", protocol: str = "tcp", ports=("22",), **extra) -> str:
    """Render one firewall rule listing."""
    allowed = {"IPProtocol": protocol, **({"ports": list(ports)} if ports else {})}
    return json.dumps(
        [
            {
                "name": "probe",
                "direction": "INGRESS",
                "sourceRanges": [source],
                "allowed": [allowed],
            }
            | extra
        ]
    )


class SecurityCheckTests(unittest.TestCase):
    """Verify each finding, the clean result and fail-closed behaviour."""

    def setUp(self) -> None:
        """Install a fake gcloud that records every invocation."""
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        folder = Path(self.temp.name).resolve()
        self.log = folder / "calls"
        gcloud = folder / "gcloud"
        gcloud.write_text(FAKE_GCLOUD)
        gcloud.chmod(0o700)
        self.env = {
            **os.environ,
            "PATH": f"{folder}:{os.environ['PATH']}",
            "CALL_LOG": str(self.log),
            "IAM_POLICY": policy(("roles/owner", "user:operator@example.com")),
            "FIREWALL_RULES": rule(source="35.235.240.0/20"),
            "NETWORKS": "fantasybuilder-network",
            "SECRETS": "fantasybuilder-runtime-env\nfantasybuilder-auth-env\nunrelated",
            "BUCKET_POLICY": policy(
                ("roles/storage.legacyBucketOwner", "projectOwner:fantasy-test"),
                ("roles/storage.legacyBucketOwner", "projectEditor:fantasy-test"),
                ("roles/storage.legacyBucketReader", "projectViewer:fantasy-test"),
                ("roles/storage.legacyObjectOwner", "projectOwner:fantasy-test"),
                ("roles/storage.legacyObjectReader", "projectViewer:fantasy-test"),
                ("roles/storage.objectViewer", "serviceAccount:vm@fantasy-test.example"),
            ),
        }

    def check(self, **overrides: str) -> subprocess.CompletedProcess:
        """Run the real script without cloud access."""
        return subprocess.run(
            ["bash", str(SCRIPT), "fantasy-test"],
            env={**self.env, **overrides},
            capture_output=True,
            text=True,
            check=False,
        )

    # ---- Happy path ---- #

    def test_check_clean_project_exits_zero_using_only_listings(self) -> None:
        """A compliant project passes without reading payloads or changing anything."""
        result = self.check()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        calls = self.log.read_text()
        for forbidden in ["access", "disable", "destroy", "delete", "update", "add", "create"]:
            self.assertNotIn(f" {forbidden}", calls)
        self.assertNotIn("unrelated", calls)

    # ---- Error paths ---- #

    def test_check_privileged_service_accounts_are_reported(self) -> None:
        """Basic roles on any service account, Google's agent owning included, fail."""
        for role, member in [
            ("roles/editor", "serviceAccount:123-compute@developer.gserviceaccount.com"),
            ("roles/owner", "serviceAccount:ci@fantasy-test.iam.gserviceaccount.com"),
            ("roles/owner", "serviceAccount:123@cloudservices.gserviceaccount.com"),
        ]:
            with self.subTest(role=role, member=member):
                result = self.check(IAM_POLICY=policy((role, member)))
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertIn(f"holds {role}", result.stdout)

    def test_check_internet_open_admin_ports_are_reported(self) -> None:
        """Exact ports, ranges, all ports and all protocols each count as open."""
        for listing in [
            rule(),
            rule(ports=("3389",)),
            rule(ports=("20-25",)),
            rule(ports=None),
            rule(protocol="all", ports=None),
            rule(source="::/0"),
            rule(protocol="TCP"),
        ]:
            with self.subTest(listing=listing):
                result = self.check(FIREWALL_RULES=listing)
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertIn("probe opens tcp", result.stdout)

    def test_check_default_network_is_reported(self) -> None:
        """The permissive auto-created network must not come back."""
        result = self.check(NETWORKS="default\nfantasybuilder-network")
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn("default network", result.stdout)

    def test_check_extra_enabled_secret_versions_are_reported(self) -> None:
        """Every prefixed dotenv secret is limited to two enabled versions."""
        result = self.check(CROWDED_SECRET="fantasybuilder-auth-env")
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn("fantasybuilder-auth-env has 3", result.stdout)

    def test_check_project_storage_writers_are_reported(self) -> None:
        """A machine principal with a storage write role could replace the bootstrap."""
        for role, member in [
            ("roles/storage.admin", "serviceAccount:job@fantasy-test.iam.gserviceaccount.com"),
            ("roles/storage.objectAdmin", "serviceAccount:job@fantasy-test.example"),
            ("roles/storage.objectUser", "allAuthenticatedUsers"),
        ]:
            with self.subTest(role=role, member=member):
                result = self.check(IAM_POLICY=policy((role, member)))
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertIn(f"holds {role} and can write the bootstrap bucket", result.stdout)

    def test_check_bootstrap_bucket_writers_are_reported(self) -> None:
        """Any grant beyond reads and project owners or editors fails."""
        for role, member in [
            ("roles/storage.objectAdmin", "serviceAccount:vm@fantasy-test.example"),
            ("roles/storage.legacyBucketWriter", "user:someone@example.com"),
            ("projects/fantasy-test/roles/custom", "serviceAccount:ci@fantasy-test.example"),
            ("roles/storage.legacyBucketOwner", "projectViewer:fantasy-test"),
        ]:
            with self.subTest(role=role, member=member):
                result = self.check(BUCKET_POLICY=policy((role, member)))
                self.assertEqual(result.returncode, 1, result.stderr)
                self.assertIn(f"holds {role} on bucket fantasy-test-fantasybuilder-host", result.stdout)

    def test_check_failed_listing_never_passes(self) -> None:
        """Missing permissions or an outage cannot be mistaken for a clean project."""
        result = self.check(FAIL_GCLOUD="1")
        self.assertEqual(result.returncode, 2)
        self.assertNotIn("No findings", result.stdout)

    def test_check_prefix_matching_no_secret_never_passes(self) -> None:
        """A mistyped prefix cannot silently skip the secret version check."""
        result = self.check(NAME_PREFIX="other-app")
        self.assertEqual(result.returncode, 2, result.stdout)
        self.assertIn("NAME_PREFIX", result.stderr)
        self.assertNotIn("No findings", result.stdout)

    # ---- Edge cases ---- #

    def test_check_harmless_rules_and_google_agent_are_accepted(self) -> None:
        """Web ports, disabled rules, egress, UDP and Google's own agent are not findings."""
        for overrides in [
            {"FIREWALL_RULES": rule(ports=("80", "443"))},
            {"FIREWALL_RULES": rule(disabled=True)},
            {"FIREWALL_RULES": rule(direction="EGRESS")},
            {"FIREWALL_RULES": rule(protocol="udp")},
            {"IAM_POLICY": policy(("roles/storage.admin", "user:operator@example.com"))},
            {"IAM_POLICY": policy(("roles/storage.objectViewer", "serviceAccount:a@b.example"))},
            {
                "IAM_POLICY": policy(
                    ("roles/editor", "serviceAccount:123@cloudservices.gserviceaccount.com")
                )
            },
        ]:
            with self.subTest(overrides=overrides):
                result = self.check(**overrides)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
