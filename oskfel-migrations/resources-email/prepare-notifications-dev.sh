#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
cluster=(--context intowork-dev --namespace dev)
if [[ -z "$(kubectl "${cluster[@]}" get secret staff-email-content --ignore-not-found -o name)" ]]; then
  openssl rand -base64 32 | tr -d '\n' | kubectl "${cluster[@]}" create secret generic staff-email-content --from-file=key=/dev/stdin
fi
if [[ -z "$(kubectl "${cluster[@]}" get secret notification-smtp --ignore-not-found -o name)" ]]; then
  jq -e '.env.email | (.smtpHost != null and .fromEmail != null and .password != null and length == 8)' values.dev.private.json >/dev/null
  jq -r '.env.email | to_entries[] | "\(.key)=\(.value)"' values.dev.private.json |
    kubectl "${cluster[@]}" create secret generic notification-smtp --from-env-file=/dev/stdin
fi
kubectl "${cluster[@]}" get secret notification-smtp -o json | jq -e --slurpfile values values.dev.private.json '.data | map_values(@base64d) == ($values[0].env.email | map_values(tostring))' >/dev/null
kubectl "${cluster[@]}" get secret staff-email-content -o json | jq -r '.data.key | @base64d' | openssl base64 -d | wc -c | grep -q '32'
