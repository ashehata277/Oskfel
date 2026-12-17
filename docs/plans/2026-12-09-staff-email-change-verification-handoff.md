# Staff email change verification — handoff

Status: implemented, **uncommitted** (per request, nothing is committed, pushed or opened as a PR). All changes sit in the working trees below for review. New files are marked intent-to-add (`git add -N`), so a plain `git diff` shows them.

## Worktrees, branches and base SHAs

| Repo | Worktree | Branch | Base (origin/main, ancestry verified) |
| --- | --- | --- | --- |
| ResourcesService | `/Volumes/SSD/Projects/Work/Oskfel/ResourcesService` | `codex/staff-email-verification` | `5c1bda885059b3f9726bbdd09cef5317358bccc5` |
| Gateway | `/Volumes/SSD/Projects/Work/Oskfel/Gateway` | `codex/staff-email-verification` | `f2a39ed49a452b9a73624cee1e284296d9e0e88d` |
| Frontend | `/Volumes/SSD/Projects/Work/Oskfel/Frontend` | `codex/staff-email-verification` | `fc3f4873c470af5bdbd24766af5ba9cb70ed4c2b` |

Each branch tip still equals its base. Local commits made earlier were undone with `git reset --mixed <base>`; no work was lost.

## What changed

### ResourcesService (54 files)
- Admin PATCH `{id}/email` checks team ownership before any side effect (C1), applies straight away for unlinked staff, otherwise stores a pending request, emails a 6-digit code to the new address and a notice to the old one, and returns `202 { status: Changed | PendingVerification }`.
- `Resources:PendingEmailChanges` collection, keyed by the B2C account, with `RequestId` as the version and TTL cleanup. Lifecycle: Sending → Active → Applying → Applied, plus Cancelled/Declined/Locked/DeliveryFailed/Discarded/NeedsCompletion/NeedsSupport. Every transition is a conditional update on state + RequestId.
- Codes: HMAC-SHA256 with `EmailChange:CodeHashKey` (≥32 chars), fixed-time compare. Each attempt is reserved atomically before the compare, so parallel guesses can't get past the 5-attempt limit.
- The apply logic is extracted into `StaffEmailChangeApplier` with unchanged events and log text. The pending doc is marked Applied inside the event transaction. If Graph succeeds but Mongo fails, the request becomes NeedsCompletion, and either the user's retried confirm or `EmailChangeReconciliationWorker` (API host, every 2 min) finishes it idempotently. After 10 attempts it moves to NeedsSupport.
- New endpoints: GET/DELETE `{id}/email/pending`, POST `{id}/email/force` (intowork.admin, reason ≥10, refused if the login is linked in another team in any state, Support log), and `api/auth/emailchange/{my,confirm,decline}`, which take identity only from `Intowork.ExternalUserId`.
- Throttling: 1-minute cooldown and 5 codes per account per 24 h. Staging/Demo block request/confirm/force/reconcile. Outside Production, mail goes only to `Email:TestEmail`.
- Helm: 6 route annotations and 9 env vars in `helm/resources/values.yaml` + `templates/deployment-api.yaml`. Committed appsettings carry shape only.

### Gateway (1 file)
- `StaffEmailChangeRouteContractTests` pins templates, methods, scopes, identity header injection, the shared OPTIONS route and the api-auth rewrite. `configuration.json` is untouched.

### Frontend (21 files)
- `ResourcesService`: `updateStaffEmail` returns `{status}`, and an empty body from an older API counts as `Changed` (C14 compatibility). Adds `getPendingEmailChange` (204 → null), `cancelPendingEmailChange(requestId)` and `forceStaffEmail`.
- Staff detail: on PendingVerification the email, form and unsaved-changes baseline are left alone. A pending notice shows under the email field (new address, requester, team-zone expiry via `teamDate`) with Resend and Cancel; a Completing state has no actions. Linked-staff modal copy and ack. The admin-only override takes a reason (≥10 chars) and shows a warning. Server errors go through `serverErrorText` + `ToastService`. Also fixed: after an applied change, `linkedEmailAtLoad` moves on, so a later Save doesn't send the old address.
- Staff dialog: `EmailChangeApiService` (`resources/auth/emailchange`), `ConfirmEmailChangeDialogComponent` (6-digit check that ignores whitespace, double-submit guard, server message shown inline, 404 → info toast and close), and `EmailChangePromptService` (once per account per app load, waits for open MatDialogs, a failed lookup never blocks boot). Confirmed/Completing → success toast + a notice that survives the redirect + the existing `logoutWithRedirect`.
- Boot wiring in `app.component.ts`: after blocking resolution (after invitations and team selection), and on the saved-team fast path after background validation (after the invitations dialog closes, and also if my-teams fails). Account switching causes a reload (cross-tab foreign-account handling / redirect login), so it goes through the same per-load trigger.
- The three emailchange URLs are team-agnostic in `TEAM_AGNOSTIC_ENDPOINT_SUFFIXES`, which also covers `TestTokenHttpInterceptor`.
- i18n: `email-change.*` and `resources.staff-detail.email-change.*` in en-GB and nb-NO (English text in both).

## Test results (actual)

| Check | Result |
| --- | --- |
| ResourcesService `dotnet test --solution` | 1308 passed, 0 failed (baseline 1098) |
| ResourcesService build / Helm render | OK; render diff = 6 annotations + 9 env entries only |
| Gateway build + tests | all pass (Core 55 incl. 9 new; Gateway.Tests 147; Customer.Core 160; Architecture 21; Background 7) |
| Frontend specs for touched areas | 209 / 209 pass |
| Frontend full Karma suite | 2622 / 2623. Only failure: `JobService variation saves returns the job as the API reads it…` (`src/app/jobs`, not touched here) |
| Frontend `npx ng build` | exit 0 |
| Frontend `npx ng lint` | 1 error, in `activework/convert-ats-to-itw-dialog.component.spec.ts:315` (not touched). No warnings on changed non-spec lines |
| Frontend `npm run check:i18n` | fails only on 4 nb-NO keys already missing on main; no new inconsistencies |
| Comment scan | no new comments (one existing staff-detail comment moved with its block) |

Local workarounds used (nothing committed):
- Karma needs Brave as `CHROME_BIN`.
- The Prototype submodule was initialised in the Frontend worktree.
- On main, `stock-item-dialog.component.spec.ts` has an unused import that breaks the Karma compile (TS6133). Targeted runs used a temporary tsconfig that left it out. For the full run the import was removed temporarily, then restored with `git checkout`.
- Frontend `npm ci` fails on main (lockfile out of sync). `npm install` was used, then package files were restored.

## Per-environment values to set (not edited here)

`Email__SmtpHost`, `Email__SmtpPort`, `Email__UseSsl`, `Email__Username`, `Email__Password`, `Email__FromEmail`, `Email__FromName`, `Email__TestEmail` (required outside Production), `EmailChange__CodeHashKey` (≥32 random chars, secret). Helm keys: `env.email.*`, `env.emailChange.codeHashKey`. Without SMTP/key, requests for linked staff are refused with a clear message, and unlinked changes keep working.

## Unresolved concerns

1. Atomicity is tested only through rendered Mongo filters/updates. There was no Docker/Mongo locally, so run the manual checklist on dev.
2. Mongo transactions need a replica set. A standalone dev Mongo can't run the apply transaction.
3. The force endpoint's `intowork.admin` check is enforced only at the gateway; the service can't see scopes.
4. Override re-checks single-team linkage at apply time, but a link made between that check and the Graph call is a residual window.
5. Logout doesn't revoke tokens (C13). Old sessions in other browsers live until token expiry.
6. Rollout (C14): deploy ResourcesService and its routes first, then the Frontend. Old Frontends will show "Email Updated" for a pending request until updated.
7. There's no per-admin throttle, only per-account.
8. The reconciliation worker runs in the API host, because the Background deployment has no AzureAdB2C env.
9. `configuration.local.json` isn't tracked in Gateway, so no local route file was updated.
10. Manual end-to-end with test mailboxes only: request → code → wrong code → right code → signed out → new email signs in; decline; cancel; override; expiry.


## Checkout location update — 9 December 2026

All feature changes were transferred without commits to the original ResourcesService, Gateway and Frontend folders on `codex/staff-email-verification`. The workspace now points to these folders. Frontend’s existing local `environment.ts` was preserved byte-for-byte and also saved in a named Git stash. Transfer patches and a configuration backup are at `/Users/ahmedmohamedshehata/.codex/backups/staff-email-transfer-20261209-154603`. The former worktrees are detached safety copies and must not be used for further implementation. Previous test results describe the implementation before transfer; feature file contents were verified identical after transfer.
