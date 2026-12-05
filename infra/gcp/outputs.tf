output "application_url" {
  description = "Available after image upload, secret configuration, DNS, and application activation."
  value       = "https://${var.domain}"
}

output "dns_a_record" {
  description = "Create this record at the existing DNS provider in DNS-only mode."
  value       = { name = var.domain, type = "A", value = google_compute_address.app.address }
}

output "ssh_command" {
  description = "OS Login administrator SSH through IAP."
  value       = "gcloud compute ssh ${google_compute_instance.app.name} --project=${var.project_id} --zone=${var.zone} --tunnel-through-iap"
}

output "registry" {
  description = "Push Linux amd64 application images here; optional GitHub publisher IAM is managed by github_actions."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.app.repository_id}"
}

output "secret_names" {
  description = "Upload dotenv payloads with gcloud secrets versions add --data-file; Terraform creates no secret versions."
  value       = local.secret_ids
}

output "backup_bucket" {
  value = "gs://${google_storage_bucket.backups.name}"
}

output "bootstrap" {
  description = "Fingerprints of the root bootstrap, so a plan shows what changes in the sensitive object."
  value = {
    url                     = "gs://${google_storage_bucket.host.name}/${google_storage_bucket_object.startup_script.name}"
    radar_discovery_enabled = var.radar_discovery_enabled
    template_sha256         = filesha256("${path.module}/templates/startup.sh.tftpl")
    files                   = { for file, asset in local.assets : file => "${asset.mode} ${sha256(asset.content)}" }
  }
}

output "vm_service_account" {
  value = google_service_account.vm.email
}

output "github_actions_variables" {
  description = "Set these GitHub Actions repository variables after applying with github_actions configured."
  value = var.github_actions == null ? {} : {
    GCP_PROJECT_ID                 = var.project_id
    GCP_ARTIFACT_REGISTRY          = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.app.repository_id}"
    GCP_WORKLOAD_IDENTITY_PROVIDER = google_iam_workload_identity_pool_provider.github[0].name
    GCP_IMAGE_PUBLISHER            = google_service_account.image_publisher[0].email
    GCP_DEPLOYER                   = google_service_account.deployer[0].email
    GCP_DEPLOY_ZONE                = var.zone
    GCP_DEPLOY_INSTANCE            = google_compute_instance.app.name
    GCP_RUNTIME_SECRET             = local.secret_ids.runtime
    DEPLOY_URL                     = "https://${var.domain}"
  }
}
