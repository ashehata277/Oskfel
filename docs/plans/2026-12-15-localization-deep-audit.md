# Localization deep audit — 15 December 2026

Audited 18 affected repositories across 36 base/develop feature branches. Native mobile apps are excluded as requested. Shared localization package PRs #13261 and #13262 remain abandoned with auto-complete disabled. Each service owns the localization code it needs.

## Findings fixed and pushed

| Repository | Finding and correction | Base commit | Develop commit |
| --- | --- | --- | --- |
| Gateway | Exception Details still returned raw English diagnostics; now returns the localized generic message. Full exception remains in server logs. | c656967 | 504ef29 |
| PermissionsService | Same exception Details gap; corrected and covered by regression tests. | a3c1e5b | a74149d |
| ActiveWorkService | Same exception Details gap in the real error pipeline; corrected and covered by regression tests. | 83037f8 | 63c9ff8 |
| ActiveWorkService | Nested translation tokens corrupted two report templates and the project-number placeholder. Repaired tokens and added actual-template rendering tests. | fda8a7b | 5a89c59 |
| InspectionsService | Develop-only submission validation built English strings. Seven resource keys now render deferred messages in the request language. Existing English domain method remains compatible. Norwegian and unsupported-language fallback tests added. | Not applicable to base workflow | 9a3cf95 |

## Verification

- All 36 feature branches match their locally tracked origin branches after pushes.
- No shared localization package dependency or namespace reference in the audited service/web branch source and dependency files.
- English/Norwegian catalog keys, nonempty values, duplicate keys and positional placeholders checked across both branch variants.
- Literal localization keys and HTML `{{t:...}}` tokens checked against resource catalogs.
- Request-language middleware, gateway forwarding, service fallback and web interceptors inspected. Request language changes UI culture without changing parsing culture. Missing/unsupported languages fall back to English.
- Background rendering remains explicitly English until the separately deferred team-language selection is activated.
- All 28 backend solution test runs passed (14 repositories, base and develop). Affected solution suites passed again after fixes; Inspections develop passed 531 tests.
- CustomerApp, HandoverApp and InspectionsApp passed language checks and production builds on both branches (six runs).
- Frontend passed 48 language/interceptor tests in Brave Headless during this audit. Its base branch had passed the same suite during the rollout verification.
- Of the 36 scoped PRs, four have completed and 32 remain active, non-draft, conflict-free according to Azure merge status, and configured for auto-complete. The latest push is still subject to its normal CI policies.

## Limits and preserved work

This audit used source inspection, local automated tests, in-process HTTP tests and web production builds. It did not verify deployed staging behavior, execute database migrations, or deliver real emails. Existing MongoDB-dependent skipped tests remain skipped (ProjectService and ActiveWorkService). Existing compiler/build warnings are not newly resolved by this audit.

Unrelated local changes, including the Frontend environment setting, root migration scripts and workspace/planning files, were preserved. No mobile changes or shared package publication were performed. No worktrees were created.

See [all rollout PRs](2026-12-15-localization-pull-requests.md).
