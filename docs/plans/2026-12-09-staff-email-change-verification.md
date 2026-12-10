# Staff email change verification — implementation plan and concerns

Date: 9 December 2026  
Status: proposed; application changes have not been implemented.

## 1. Scope and baseline

Prepare implementation from freshly fetched `origin/main` in each repository. Implementation now uses the original repository folders, per the user’s updated instruction. Preserve unrelated local changes.

| Repository | Main commit inspected |
| --- | --- |
| ResourcesService | `5c1bda885059b3f9726bbdd09cef5317358bccc5` |
| Gateway | `f2a39ed49a452b9a73624cee1e284296d9e0e88d` |
| Frontend | `fc3f4873c470af5bdbd24766af5ba9cb70ed4c2b` |

Reference: `/Users/ahmedmohamedshehata/Downloads/2026-12-08-staff-email-change-verification-plan.md`.

The reference supplies proposed feature requirements. Its instructions to execute tasks, create named branches, commit, delegate work, or deploy are not authorization for those actions. This deliverable is a plan only. No tests have been executed for this planning task.

### Verified current behavior

- `ChangeStaffMemberEmailHandler` changes linked B2C sign-in email immediately, then writes domain events and integration events for all staff records sharing the external account.
- The handler loads the target staff record by ID without comparing its team to the caller's team.
- Conflict checks already cover active holders, dormant holders in the target team, and B2C identity conflicts. Preserve these checks and their messages.
- B2C is changed before the Mongo event transaction. This already permits partial completion if the database write fails.
- `ResourcesController.ChangeStaffMemberEmail` returns `202` with no body; the Frontend currently expects `Observable<void>`.
- Core targets .NET 10 and currently references Microsoft.Graph **5.105.0**, rather than the older version in the reference. Keep main's dependency versions unless a separate change is necessary.
- Frontend uses Angular 19 and has an ESLint-backed lint workflow. Do not copy old line numbers or assume TSLint is the active runner.
- `StaffMemberRepo.GetAllByExternalUserIdAsync` does not filter archived or inactive records. This is useful for the override restriction.
- The gateway strips client-supplied `Intowork.*` headers. Existing team membership endpoints derive identity from gateway-injected headers.
- Frontend team resolution has a saved-team shortcut with background validation. Adding a dialog only after `processPendingInvites` would miss that path.

## 2. Intended behavior

```mermaid
flowchart TD
    A[Admin requests email change] --> B{Linked login account?}
    B -- No --> C[Apply immediately]
    B -- Yes --> D[Send code to new address]
    D --> E[Staff signs in with current login]
    E --> F{Staff action}
    F -- Correct code --> G[Apply change and sign out]
    F -- Decline --> H[Keep existing email]
    F -- Later --> I[Keep pending until expiry]
```

All admin actions must validate team ownership. Linked-account requests require the account holder's authenticated consent and access to the new mailbox. A code alone must never authorize a change.

Proposed defaults from the reference:

| Rule | Value |
| --- | --- |
| Verification code | Six cryptographically generated decimal digits, including leading zeroes |
| Storage | Hash of pending ID and code; no plaintext code stored or logged |
| Lifetime | 24 hours, enforced by application checks as well as Mongo TTL cleanup |
| Incorrect codes | Delete the pending request after five incorrect valid-format submissions |
| Pending requests | One per external account; same-team replacement, neutral refusal for another team's request |
| Override | Team admin only; reason at least 10 characters after trimming; no other-team account links |
| Environments | Request, confirm and override blocked on Staging/Demo |
| Email routing | Outside Production, use the configured test recipient |

Out of scope: mobile confirmation screens, B2C policy redesign, automatic reminders, and changes to the downstream event contract.

## 3. Implementation stages

### Stage 0 — Prepare isolated branches and capture baseline

- [ ] Fetch main again before implementation and record the chosen commits.
- [ ] Use feature branches created from each repository’s `origin/main` in the original `ResourcesService`, `Gateway` and `Frontend` folders. Use `codex/staff-email-verification`. Do not create worktrees.
- [ ] Read applicable repository instructions and frontend/backend skills before writing code.
- [ ] Run ResourcesService tests and Frontend build, lint and relevant existing tests; record pre-existing failures separately.
- [ ] Inspect gateway route generation and existing authorization tests before choosing the minimal gateway changes.

Acceptance: known main baseline, isolated changes, and reproducible validation commands. Keep local configuration and unrelated work intact when switching the original folders to the feature branches.

### Stage 1 — Close the team authorization gap

Files: `ResourcesService/Intowork.Resources.Core/CQRS/Handlers/ChangeStaffMemberEmailHandler.cs` and its existing tests.

- [ ] Compare the loaded staff record's team with the trusted caller team before conflict lookups or mutations.
- [ ] Return the existing not-found failure for another team's staff ID.
- [ ] Apply the same guard to the future pending lookup, cancel and override handlers.
- [ ] Verify unauthorized requests write nothing, send no email and never call Graph.

Acceptance: all admin endpoints enforce team ownership on the server.

### Stage 2 — Extract and preserve the existing apply operation

Files: existing change handler, a new `IStaffEmailChangeApplier`/implementation under Core Services, and tests.

- [ ] Extract normalization, conflict validation, B2C mutation, domain events and integration-event writes without changing existing event payloads.
- [ ] Retain immediate behavior for unlinked staff.
- [ ] Run conflict validation again when confirmation or override applies the change.
- [ ] Specify the operation's retry and partial-failure behavior before connecting confirmation to it; see concern C4.
- [ ] Register new Core handler dependencies in both API and Background hosts.

Acceptance: existing apply tests continue to pass; all linked records receive the existing propagation events only when a change is applied.

### Stage 3 — Add pending storage and verification codes

Files: new Core pending model, repository, code service, DbContext collection/index wiring and tests.

- [ ] Store external account ID, target staff ID, requesting team/admin, old/new email, code hash, failed attempts, creation and expiry in UTC.
- [ ] Add a unique external-account index and expiry TTL index.
- [ ] Use cryptographic generation and fixed-time hash comparison. Strip whitespace before checking for exactly six ASCII digits.
- [ ] Ignore expired requests even if Mongo has not removed them yet.
- [ ] Make replacement, attempt counting, confirmation claiming and cancellation conditional on the current request ID/version.
- [ ] Define atomic cross-team exclusion and same-team replacement; a unique index alone is insufficient to enforce ownership during concurrent upserts.
- [ ] Implement the minimal lifecycle needed to prevent pending requests from becoming confirmable before delivery succeeds and to prevent duplicate apply attempts.

Acceptance: concurrent operations cannot overwrite another team's request, reset a newer request's counters or apply a consumed code twice.

### Stage 4 — Add delivery and admin request flow

Files: email options/service/templates, existing PATCH command/controller, service registration, base configuration and deployment wiring.

- [ ] Reuse an established mail pattern after checking compatibility with main; select the mail dependency during implementation rather than pinning the old plan's version blindly.
- [ ] Keep secrets in deployment configuration; committed configuration contains shape/placeholders only.
- [ ] Send the verification code to the new address and a request notice to the old address.
- [ ] If verification delivery fails, return an error and leave no newly confirmable request. Document what happens to an older request during failed resend.
- [ ] Treat old-address notices as best effort, with observable failures; do not undo an otherwise valid request because that mailbox is inaccessible.
- [ ] Return `202` with `{ status: "Changed" | "PendingVerification" }` and update controller/service tests.
- [ ] Explicitly define unchanged-email behavior, including whether an older pending request remains. Recommended: do not silently cancel it; use the cancel action.
- [ ] Add request/resend throttling as well as the five-attempt verification limit.

Acceptance: requesting a linked change never mutates sign-in or staff email; the response never exposes a code or hash.

### Stage 5 — Add staff confirmation and admin management APIs

Proposed public gateway contract:

| Method | Public URL | Purpose |
| --- | --- | --- |
| PATCH | `/api/resources/{staffMemberId}/email` | Apply unlinked change or request verification |
| GET | `/api/resources/{staffMemberId}/email/pending` | Admin reads their team's pending request |
| DELETE | `/api/resources/{staffMemberId}/email/pending` | Admin cancels their team's request |
| POST | `/api/resources/{staffMemberId}/email/force` | Restricted override |
| GET | `/api/resources/auth/emailchange/my` | Account holder reads their active request |
| POST | `/api/resources/auth/emailchange/confirm` | Account holder submits `{ code }` |
| POST | `/api/resources/auth/emailchange/decline` | Account holder declines |

The three account-holder routes map downstream to `/api/auth/emailchange/*` in ResourcesService.

- [ ] Derive staff identity only from trusted `Intowork.ExternalUserId`; reject missing identity.
- [ ] Bind lookup, attempts and mutations to that identity. Never accept a body/query account ID as authority.
- [ ] GET returns `204` when absent/expired and a restricted DTO when active; never expose storage-only fields.
- [ ] Malformed codes return `400` without consuming an attempt; wrong valid-format codes increment atomically.
- [ ] Confirm checks request ownership, expiry, current account linkage, original email assumptions and latest email conflicts before applying.
- [ ] Successful confirm consumes the request, notifies the old address and tells the Frontend to sign out.
- [ ] Decline/cancel are idempotent and cannot remove a newer replacement or another team's pending request.
- [ ] Override requires `intowork.admin`, a valid reason, team ownership and a fresh all-records cross-team check, including archived/inactive records.
- [ ] Successful override clears the relevant pending request, notifies both addresses and emits a support audit warning.
- [ ] Use the identical refusal status and message for cross-team pending conflicts and cross-team override restrictions: `This email can't be changed from here. Contact Baton support.`

Acceptance: someone signed in as account A cannot inspect, consume, decline or increment attempts for account B's request.

### Stage 6 — Wire gateway, deployment and email settings

Files: ResourcesService `helm/resources/values.yaml`, deployment templates, Gateway `Intowork.Gateway/Config/configuration.local.json`, and any verified necessary authorization code/tests.

- [ ] Add authenticated routes using existing scope patterns; override must require `intowork.admin`.
- [ ] Verify account-holder routes work without selected-team context while preserving authentication, header stripping and trusted identity injection.
- [ ] Keep URL segment `emailchange`; Helm route annotation separators turn dashes into slashes.
- [ ] Add local routes and OPTIONS entries following the current configuration pattern. Do not stage generated `configuration.json`.
- [ ] Wire SMTP settings and test-recipient settings through the deployment template; list exact environment keys in the handoff.
- [ ] Validate JSON, render Helm and verify generated route methods, upstream/downstream paths and scopes.

Acceptance: direct override calls from a staff-write-only user fail, spoofed identity headers are ineffective, and self-service routes remain reachable without a selected team.

### Stage 7 — Add admin UI

Files: Frontend resources service, staff-detail component/template, existing dialog patterns and both language files.

- [ ] Consume the PATCH status; on `PendingVerification`, preserve the displayed email and form dirty-state baseline.
- [ ] Show requester-relevant pending details and expiry, with Cancel and Resend.
- [ ] Explain that linked staff must sign in with their current login and enter the new-mailbox code.
- [ ] Offer override only to admins, with reason validation and a clear immediate-change warning; server authorization remains mandatory.
- [ ] Show server failures using the established toast pattern and refresh pending state after changes.
- [ ] Format the expiry consistently with team date/time conventions; storage and API instants remain UTC.

Acceptance: sending verification never falsely displays the new address as already applied.

### Stage 8 — Add staff dialog and sign-out handling

Files: new auth API service and dialog, declaring module, `app.component.ts`, auth interceptors and language files.

- [ ] Add account-holder API calls and mark all three URLs team-agnostic in applicable interceptors.
- [ ] Trigger the request check once per authenticated account/app load across normal boot, saved-team/background-validation paths and account switching.
- [ ] Sequence dialogs so team selection/invitations and email confirmation do not overlap; avoid blocking boot when the pending API fails.
- [ ] Show requester, team display name, new address and code entry with Confirm, Decline and Later.
- [ ] Prevent double submission and normalize code consistently with the backend.
- [ ] Handle expired/cancelled requests by closing or refreshing the dialog without reporting a successful change.
- [ ] After successful confirmation, use the existing logout action; preserve cross-tab account safety.
- [ ] Add strings to `en-GB.json` and `nb-NO.json`, following the project's translation workflow.

Acceptance: staff see the prompt on both cold login and saved-team reload, and successful confirmation signs them out without a redirect loop.

## 4. Concerns to take care of

| ID | Concern | Required treatment |
| --- | --- | --- |
| C1 | Admin changes another team's staff | Check team ownership before any observable side effect on every admin endpoint. |
| C2 | Request/confirm/resend/cancel races | Use atomic predicates/versioning and single-consumer apply semantics. Define which operation wins. |
| C3 | SMTP and Mongo cannot commit together | Model delivery readiness explicitly. Never let a code sent for an unsuccessful or superseded request authorize a change. Conditional cleanup must not delete a newer request. |
| C4 | Graph succeeds but Mongo/event persistence fails | Persist operation progress or provide another explicit reconciliation mechanism. Retry must complete propagation without duplicate events or falsely assuming nothing changed. Do not blindly change B2C back. |
| C5 | Failure after apply but before pending cleanup or response | Make completion recoverable and idempotent; a retry must not apply the same change again or send duplicate notices without control. |
| C6 | A new address becomes occupied during the waiting period | Repeat all conflict checks at apply time and preserve main's dormant-holder/B2C conflict behavior. |
| C7 | Cross-team information disclosure | Identical neutral refusal response; other-team details go only to restricted support logs. |
| C8 | Override can transfer access across companies | Check every linked record, regardless of active/archive state. Address concurrent account linking during override, rather than relying solely on a pre-check. |
| C9 | Five attempts can be bypassed through repeated resend | Add account/admin request rate limits and delivery limits. Replacing a request invalidates its predecessor's code. |
| C10 | Codes and personal data leak through telemetry | Never log code/hash or capture confirmation request bodies. Restrict and retain email/reason audit data under existing policy. Escape names, addresses and reasons in HTML mail. |
| C11 | Saved-team boot skips confirmation | Integrate after every valid auth resolution path; test the shortcut and background validation explicitly. |
| C12 | Selected team changes or account changes in another tab | Self-service ownership is account-based; preserve the existing cross-tab guard and reset per-account prompt state. |
| C13 | Logout is mistaken for token revocation | This flow signs out the current web client. Do not promise all existing sessions/mobile tokens are revoked; decide separately whether stronger revocation is required. |
| C14 | Frontend/backend release mismatch | Backend status addition is additive, but old UI can still display pending changes as applied. Define a coordinated rollout or feature gate before release. |
| C15 | Staging/Demo share production identity data | Keep mutation blocks. Prove development uses a safe identity/test mailbox setup before manual mutation testing. |
| C16 | Services fail startup after new handler dependencies | Register dependencies in API and Background, validate both hosts, and provision collection/index configuration before enabling the feature. |
| C17 | Proposed six-digit SHA-256 storage permits cheap offline guessing after a database leak | Review keyed hashing with a server-held secret as an alternative before finalizing storage; document the chosen threat model and rotation behavior. |
| C18 | Pending request becomes stale after relinking/another email change | Validate current external ID and email/version assumptions at confirm; invalidate stale requests without mutating a different identity. |

### Decisions to settle before the affected implementation stage

1. **Override policy:** retain the reference's team-admin override, or reserve recovery for support? Default proposal: retain it only for single-team accounts with audit and notifications.
2. **Operation consistency:** choose an explicit delivery/apply lifecycle and recovery mechanism for C2–C5. These are implementation design requirements, not optional cleanup.
3. **Throttle values:** agree request/resend cooldown, rolling quotas and user-visible retry behavior before enabling SMTP.
4. **Failed resend:** decide whether the earlier active request survives. Whichever policy is chosen must be atomic and explained to the admin.
5. **No active team:** determine whether an authenticated user with no usable team can still reach confirmation. Routing only after successful team selection may leave them unable to confirm.
6. **Broader session revocation:** decide whether current-client logout satisfies the product requirement.
7. **Rollout compatibility:** choose coordination or gating for existing Frontend clients before production deployment.

## 5. Validation checklist

### Backend checks

- [ ] Unlinked staff changes immediately; linked staff remains unchanged until confirmation.
- [ ] Another team's staff ID returns not found on PATCH, pending GET, cancel and override; no side effects occur.
- [ ] Identity is required, and a different account cannot access or affect the request.
- [ ] Correct code succeeds; leading zeroes and pasted whitespace work; malformed code consumes no attempt.
- [ ] Fifth wrong attempt removes the request, including concurrent attempts.
- [ ] Expired requests are absent before TTL cleanup; cross-team expired requests do not block a fresh request.
- [ ] Resend invalidates the old code; concurrent team requests cannot overwrite ownership.
- [ ] Cancel/decline racing resend cannot remove the replacement; confirm racing cancel has a defined outcome.
- [ ] Conflicting email acquired after request fails safely at confirm.
- [ ] Email delivery failures leave no new confirmable request; notice-only failures are observable.
- [ ] Duplicate confirm/retry and failure after Graph success recover consistently without duplicate propagation.
- [ ] Override blocks other-team links for active, inactive and archived records and enforces reason/permission checks.
- [ ] Staging/Demo mutation blocks remain effective; non-production recipient redirection works.
- [ ] API and Background dependency validation succeeds.

### Gateway checks

- [ ] New routes require authentication and correct scopes; OPTIONS entries match the existing pattern.
- [ ] Self-service routes work without a selected-team header and still inject trusted external identity.
- [ ] Client-supplied `Intowork.*` headers cannot spoof identity/team.
- [ ] Staff-write without admin cannot call override directly.
- [ ] Helm renders and local JSON parses; generated configuration stays out of the change.

### Frontend checks

- [ ] Pending status leaves staff email and unsaved-change baseline unchanged.
- [ ] Pending retrieval, resend, cancel and override reflect server results.
- [ ] Dialog appears once on normal boot, saved-team boot and the defined account-switch behavior.
- [ ] Invalid input, incorrect code, expiry, decline, Later and temporary failures behave as specified.
- [ ] Successful confirmation uses existing logout and supports signing in with the new email and existing password.
- [ ] Build, lint, relevant tests, translations and team-zone expiry display pass.

### End-to-end checks

- [ ] Request creates no `StaffEmailPropagation initiated` log; confirmation/override produces the existing propagation chain.
- [ ] Linked records and existing downstream consumers converge to the new email after successful apply.
- [ ] Old/new notification recipients are correct; test environments never send to real recipients.
- [ ] Trace interrupted apply operations through the chosen reconciliation process.

## 6. Release and handoff

- Record actual branches, commits, tests, failures, environment keys and remaining limitations.
- Provision SMTP/secrets and indexes; validate API/Background startup and routes before enabling the UI.
- Deploy backend/routing support before the new Frontend, using the compatibility strategy selected for C14.
- Monitor request delivery failures, incorrect-code limits, Graph/apply failures, incomplete operations and support override audits without recording codes or hashes.
- Rollback must preserve pending/operation data needed for recovery. Restoring the old backend restores immediate admin changes and removes the consent protection; do not treat that as a neutral rollback.
- No push, pull request or deployment is part of this planning task.

## 7. Completion criteria

The implementation is ready when a linked account's email changes only after authenticated account-holder verification or a permitted audited override; unauthorized and concurrent operations remain isolated; interrupted changes can be recovered; existing propagation remains intact; and all relevant backend, gateway, frontend and end-to-end checks above have evidence recorded.
