mock_provider "google" {
  mock_data "google_project" {
    defaults = { number = "123456789012" }
  }
}

variables {
  project_id         = "fantasybuilder-test"
  admin_members      = []
  github_actions     = null
  billing_account_id = null
}

run "private_backends_and_protected_storage" {
  command = plan

  assert {
    condition     = google_compute_instance.app.machine_type == "e2-small" && google_compute_disk.boot.type == "pd-standard" && google_compute_disk.boot.size == 30
    error_message = "The initial footprint must remain the small VM with 30 GiB standard disk."
  }
  assert {
    condition     = google_compute_instance.app.boot_disk[0].auto_delete == false && google_compute_instance.app.deletion_protection
    error_message = "VM deletion must not silently delete the PostgreSQL disk."
  }
  assert {
    condition     = google_compute_address.app.network_tier == "STANDARD" && google_compute_instance.app.network_interface[0].access_config[0].network_tier == "STANDARD"
    error_message = "Both the reserved IP and NIC must use the costed Standard Network Tier."
  }
  assert {
    condition     = length(google_compute_firewall.https.allow) == 1 && one(google_compute_firewall.https.allow).protocol == "tcp" && toset(one(google_compute_firewall.https.allow).ports) == toset(["80", "443"]) && toset(google_compute_firewall.iap_ssh.source_ranges) == toset(["35.235.240.0/20"])
    error_message = "Public ingress must stay limited to HTTP/HTTPS, with SSH only from IAP."
  }
  assert {
    condition     = google_compute_instance.app.metadata["enable-oslogin"] == "TRUE" && google_compute_instance.app.metadata["block-project-ssh-keys"] == "TRUE"
    error_message = "OS Login must own administrator access."
  }
  assert {
    condition     = google_storage_bucket.backups.public_access_prevention == "enforced" && google_storage_bucket.backups.uniform_bucket_level_access && !google_storage_bucket.backups.force_destroy && google_storage_bucket_iam_member.backup_writer.role == "roles/storage.objectCreator"
    error_message = "Backups must stay private, retained on destroy, and upload-only from the VM."
  }
  assert {
    condition     = length(google_secret_manager_secret.environment) == 6 && alltrue([for secret in google_secret_manager_secret.environment : secret.deletion_protection])
    error_message = "Keep the six service-separated secret containers protected."
  }
  assert {
    condition     = length(google_billing_budget.app) == 0 && length(google_project_iam_member.operator) == 0 && length(google_service_account.image_publisher) == 0 && length(google_service_account.deployer) == 0 && length(google_project_iam_custom_role.secret_pruner) == 0 && length(google_iam_workload_identity_pool.github) == 0
    error_message = "Optional budget and administrator IAM must not create unsolicited grants."
  }
  assert {
    condition = (
      google_compute_instance.app.metadata["startup-script-url"] == "gs://fantasybuilder-test-fantasybuilder-host/startup-${substr(sha256(local.startup_script), 0, 16)}.sh" &&
      !contains(keys(google_compute_instance.app.metadata), "startup-script") &&
      google_storage_bucket_object.startup_script.bucket == google_storage_bucket.host.name &&
      nonsensitive(google_storage_bucket_object.startup_script.content) == local.startup_script
    )
    error_message = "The VM must boot the rendered bootstrap from Cloud Storage, with no inline copy in metadata."
  }
  assert {
    condition = (
      strcontains(local.startup_script, "fallocate -l 2G /swapfile") &&
      strcontains(local.startup_script, "swapon /swapfile") &&
      strcontains(local.startup_script, "/swapfile none swap sw 0 0") &&
      strcontains(local.startup_script, "vm.swappiness=10")
    )
    error_message = "The bootstrap must keep a persistent 2 GB swap file so memory pressure cannot stall SSH."
  }
  assert {
    condition = (
      strcontains(local.startup_script, "systemctl enable --now fantasybuilder-autoheal.timer") &&
      contains(keys(local.assets), "/usr/local/sbin/fantasybuilder-autoheal") &&
      contains(keys(local.assets), "/etc/systemd/system/fantasybuilder-autoheal.timer")
    )
    error_message = "The host must restart containers that Docker reports unhealthy."
  }
  assert {
    condition     = google_storage_bucket.host.public_access_prevention == "enforced" && google_storage_bucket.host.uniform_bucket_level_access && google_storage_bucket_iam_member.host_reader.bucket == google_storage_bucket.host.name && google_storage_bucket_iam_member.host_reader.role == "roles/storage.objectViewer"
    error_message = "The bootstrap runs as root: keep its bucket private and read-only for the VM."
  }
  assert {
    condition     = google_storage_bucket_object.startup_script.deletion_policy == "ABANDON"
    error_message = "A replacement must never delete the object that instance metadata may still reference."
  }
  assert {
    condition = (
      output.bootstrap.url == google_compute_instance.app.metadata["startup-script-url"] &&
      output.bootstrap.files["/opt/fantasybuilder/compose.yml"] == "0644 ${sha256(local.assets["/opt/fantasybuilder/compose.yml"].content)}" &&
      length(output.bootstrap.files) == length(local.assets)
    )
    error_message = "A plan must show which host files a bootstrap change touches."
  }
}

run "default_service_accounts_are_disabled" {
  command = plan
  assert {
    condition     = google_project_default_service_accounts.compute.action == "DISABLE" && google_project_default_service_accounts.compute.project == var.project_id
    error_message = "The project's default service accounts must stay disabled."
  }
}

run "budget_and_operator_access" {
  command = plan
  variables {
    billing_account_id = "012ABC-345DEF-678ABC"
    admin_members      = ["user:operator@example.com"]
  }
  assert {
    condition     = length(google_billing_budget.app) == 1 && google_billing_budget.app[0].budget_filter[0].credit_types_treatment == "EXCLUDE_ALL_CREDITS"
    error_message = "The optional budget must monitor usage before trial credits hide it."
  }
  assert {
    condition     = length(google_project_iam_member.operator) == 2 && length(google_iap_tunnel_instance_iam_member.operator) == 1 && length(google_service_account_iam_member.operator) == 1
    error_message = "Configured administrators need OS Login, discovery, IAP, and service-account attachment access."
  }
}

run "weekly_discovery_is_enabled_by_default_and_scoped" {
  command = plan
  assert {
    condition = (
      strcontains(local.assets["/etc/fantasybuilder/radar.env"].content, "RADAR_JOB_ENABLED=true") &&
      length(local.radar_policy.clubs) == 20 &&
      local.radar_policy.season == "2026-27" &&
      local.radar_policy.minimum_minutes == 300 &&
      strcontains(local.startup_script, "systemctl enable --now fantasybuilder-radar-refresh.timer") &&
      !strcontains(local.startup_script, "systemctl disable --now fantasybuilder-radar-refresh.timer")
    )
    error_message = "Default activation must enable the weekly job with the reviewed 20-club season policy."
  }
  assert {
    condition = (
      strcontains(local.assets["/etc/systemd/system/fantasybuilder-radar-refresh.timer"].content, "OnCalendar=Wed *-*-* 07:10:00 Europe/Madrid") &&
      strcontains(local.assets["/etc/systemd/system/fantasybuilder-radar-refresh.timer"].content, "Persistent=false") &&
      strcontains(local.assets["/etc/fantasybuilder/radar.env"].content, "RADAR_REFRESH_CADENCE=weekly") &&
      strcontains(local.startup_script, "systemctl disable --now fantasybuilder-radar-inventory.timer")
    )
    error_message = "Discovery must remain weekly, skip missed days and disable legacy daily runs."
  }
}

run "daily_cadence_is_an_explicit_choice_and_changes_only_the_schedule" {
  command = plan
  variables { radar_refresh_cadence = "daily" }
  assert {
    condition = (
      strcontains(local.assets["/etc/fantasybuilder/radar.env"].content, "RADAR_REFRESH_CADENCE=daily") &&
      strcontains(local.assets["/etc/systemd/system/fantasybuilder-radar-refresh.timer"].content, "OnCalendar=*-*-* 07:10:00 Europe/Madrid") &&
      !strcontains(local.assets["/etc/systemd/system/fantasybuilder-radar-refresh.timer"].content, "Wed") &&
      strcontains(local.assets["/etc/systemd/system/fantasybuilder-radar-refresh.timer"].content, "Persistent=false") &&
      strcontains(local.startup_script, "systemctl enable --now fantasybuilder-radar-refresh.timer")
    )
    error_message = "A daily cadence must schedule every day at 07:10 Madrid, never catch up, and keep the timer enabled."
  }
}

run "reject_unknown_radar_cadence" {
  command = plan
  variables { radar_refresh_cadence = "hourly" }
  expect_failures = [var.radar_refresh_cadence]
}

run "discovery_disabled_stops_the_timer" {
  command = plan
  variables { radar_discovery_enabled = false }
  assert {
    condition = (
      strcontains(local.assets["/etc/fantasybuilder/radar.env"].content, "RADAR_JOB_ENABLED=false") &&
      strcontains(local.startup_script, "systemctl disable --now fantasybuilder-radar-refresh.timer") &&
      !strcontains(local.startup_script, "systemctl enable --now fantasybuilder-radar-refresh.timer")
    )
    error_message = "Explicitly disabled discovery must stop recurrence, including on previously enabled hosts."
  }
}

run "smaller_vm_is_an_explicit_choice" {
  command = plan
  variables { machine_type = "e2-micro" }
  assert {
    condition     = google_compute_instance.app.machine_type == "e2-micro" && google_compute_disk.boot.size == 30
    error_message = "A resize must not change the persistent disk footprint."
  }
}

run "reject_mismatched_zone" {
  command = plan
  variables { zone = "europe-west1-b" }
  expect_failures = [var.zone]
}

run "reject_domain_with_path" {
  command = plan
  variables { domain = "https://fantasybuilder.es/auth" }
  expect_failures = [var.domain]
}

run "main_ci_publisher_has_scoped_access" {
  command = plan
  variables {
    github_actions = {
      repository    = "example/fantasybuilder"
      repository_id = "123456789"
    }
  }
  assert {
    condition     = google_artifact_registry_repository_iam_member.image_writer[0].role == "roles/artifactregistry.writer" && google_service_account_iam_member.github_publisher[0].role == "roles/iam.workloadIdentityUser"
    error_message = "CI must use federation and repository-scoped writer access."
  }
  assert {
    condition = alltrue([for restriction in [
      "assertion.repository_id == '123456789'",
      "assertion.repository == 'example/fantasybuilder'",
      "assertion.ref == 'refs/heads/main'",
      "assertion.event_name == 'push'",
      "assertion.workflow_ref == 'example/fantasybuilder/.github/workflows/ci.yml@refs/heads/main'",
    ] : strcontains(google_iam_workload_identity_pool_provider.github[0].attribute_condition, restriction)])
    error_message = "Federation must reject forks, PRs, other branches, workflows, and recreated repositories."
  }
  assert {
    condition     = contains(keys(google_project_service.required), "iamcredentials.googleapis.com") && contains(keys(google_project_service.required), "sts.googleapis.com")
    error_message = "Enable token exchange and service-account impersonation APIs when CI is enabled."
  }
  assert {
    condition = (
      google_service_account_iam_member.github_deployer[0].role == "roles/iam.workloadIdentityUser" &&
      google_service_account.deployer[0].account_id != google_service_account.image_publisher[0].account_id &&
      toset(keys(google_secret_manager_secret_iam_member.deployer_runtime)) == toset(["roles/secretmanager.secretAccessor", "roles/secretmanager.secretVersionAdder"]) &&
      google_compute_instance_iam_member.deployer_login[0].role == "roles/compute.osAdminLogin" &&
      google_service_account_iam_member.deployer_vm_account[0].role == "roles/iam.serviceAccountUser" &&
      google_iap_tunnel_instance_iam_member.deployer[0].condition[0].expression == "destination.port == 22"
    )
    error_message = "Deployment needs a separate federated identity, runtime-only secret access, and VM-scoped OS Login/IAP."
  }
}

run "reject_non_numeric_github_id" {
  command = plan
  variables {
    github_actions = {
      repository    = "example/fantasybuilder"
      repository_id = "not-an-id"
    }
  }
  expect_failures = [var.github_actions]
}

run "collector_writes_telemetry_with_its_own_narrow_identity" {
  command = plan

  assert {
    condition     = contains(local.services, "cloudtrace.googleapis.com") && contains(local.services, "logging.googleapis.com")
    error_message = "Cloud Trace and Cloud Logging must be enabled for the collector."
  }
  assert {
    condition     = toset([for grant in google_project_iam_member.otel_writer : grant.role]) == toset(["roles/cloudtrace.agent", "roles/logging.logWriter"])
    error_message = "The collector identity may only write traces and log entries."
  }
  assert {
    condition     = google_service_account.otel_writer.account_id == "fantasybuilder-otel" && google_secret_manager_secret.environment["otel"].secret_id == "fantasybuilder-otel-env"
    error_message = "The collector key lives only in its own secret, readable by the VM like the others."
  }
  assert {
    condition     = strcontains(local.assets["/opt/fantasybuilder/otel-collector.yaml"].content, "googlecloud") && !strcontains(local.assets["/opt/fantasybuilder/compose.yml"].content, "4318:4318")
    error_message = "The collector config ships with the host assets and its OTLP port is never published."
  }
}
