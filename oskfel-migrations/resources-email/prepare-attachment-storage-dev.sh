#!/usr/bin/env bash
set -euo pipefail
# Run with Azure CLI access to the dev storage account used by ResourcesService.
# Set AZURE_STORAGE_ACCOUNT to that account. Never store a connection string in Git.
: "${AZURE_STORAGE_ACCOUNT:?Set the dev ResourcesService storage account name}"
cluster=(--context intowork-dev --namespace dev)
container=notification-attachments
az storage container create --name "$container" --auth-mode login --public-access off --only-show-errors -o none
expiry=$(python3 -c 'import datetime as dt; print((dt.datetime.now(dt.timezone.utc)+dt.timedelta(days=90)).strftime("%Y-%m-%dT%H:%MZ"))')
sas=$(az storage container generate-sas --name "$container" --permissions r --https-only --expiry "$expiry" --auth-mode key --only-show-errors -o tsv)
test -n "$sas"
printf 'BlobEndpoint=https://%s.blob.core.windows.net/;SharedAccessSignature=%s' "$AZURE_STORAGE_ACCOUNT" "$sas" |
  kubectl "${cluster[@]}" create secret generic notification-attachments --from-file=connectionString=/dev/stdin --dry-run=client -o yaml |
  kubectl "${cluster[@]}" apply --server-side -f -
printf 'Read access expires %s. Renew before expiry and restart NotificationService after rotation.\n' "$expiry"
