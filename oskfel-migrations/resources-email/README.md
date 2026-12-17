# Resources email verification in dev

On 15 December 2026 the resources release in namespace `dev` on `intowork-dev` moved from revision 342 to 343. Only the nine mail and verification settings on resources-api changed. The rollout succeeded. No verification email was sent during the checks.

## Applied Helm values

| Key | Value |
| --- | --- |
| env.email.smtpHost | smtp.sendgrid.net |
| env.email.smtpPort | 465 |
| env.email.useSsl | true |
| env.email.username | apikey |
| env.email.password | Shared dev SMTP credential |
| env.email.fromEmail | noreply@baton.build |
| env.email.fromName | Baton-Dev |
| env.email.testEmail | Shared dev test inbox |
| env.emailChange.codeHashKey | Dedicated random key generated once for Resources |

The local file `values.dev.private.json` contains the exact nine values. It is Git-ignored and readable only by its owner. Keep it private. The eight mail settings matched Projects, Attendance and ActiveWork. In dev the team’s Test Emails take priority over the fallback inbox.

## Commands

Run from this directory. To recover the file on another authorized machine, use the revision below while Helm still retains it. This command fails if the file already exists.

```bash
(
  set -euo pipefail
  set -C
  umask 077
  helm get values resources --revision 343 --kube-context intowork-dev -n dev -o json |
    jq -e '{env: (.env | {email, emailChange})}' > values.dev.private.json
)
```

For a repeat deployment, set CHART to the unpacked resources chart matching the deployed release. The original upgrade used revision 342’s chart. Check for later credential rotations first. Replacing the hash key invalidates outstanding codes.

```bash
helm upgrade resources "${CHART:?Set CHART to the matching resources chart}" \
  --kube-context intowork-dev -n dev --reset-then-reuse-values \
  -f values.dev.private.json --rollback-on-failure --timeout 4m \
  --description 'Configure development verification mail for Resources API'
kubectl --context intowork-dev -n dev rollout status deployment/resources-api
helm list --kube-context intowork-dev -n dev -f '^resources$'
```

The original server-side dry run compared rendered manifests in memory before applying. Avoid printing Helm values or dry-run manifests to shared logs. The dev release pipeline reuses existing Helm overrides.
