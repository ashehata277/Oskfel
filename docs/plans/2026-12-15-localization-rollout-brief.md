# Localization rollout: per-repository implementation brief

Local working note for the rollout of `docs/plans/2026-12-15-all-repositories-localization.md`. Read that plan first. This file stays local (untracked in the Oskfel root).

## Hard rules

- Final user decision: no shared localization package. Duplicate and adapt only the helpers each service needs; local catalogs and English fallback remain required. CommonLibs package PRs are abandoned. Native mobile apps are excluded.

- Work only inside your assigned nested repository under `/Volumes/SSD/Projects/Work/Oskfel/<Repo>`. Never run git in the Oskfel root and never edit root files.
- Do not create worktrees. Do not touch git stashes. Preserve every pre-existing uncommitted change (check `git status` first; carry it across `git switch` and never commit it). Frontend's modified `src/environments/environment.ts` is a local override that must stay uncommitted and unchanged.
- Never run migrations, never connect to Redis or any database, never merge PRs, never push `main`/`develop`/`stage`, never force-push.
- Code style (user standing rules, override repo docs): no code comments at all; every NEW C# class with constructor dependencies uses a C# 12 primary constructor. New commands/queries: one per file, record with a private nested handler class, following `ResourcesService/Intowork.Resources.API/CQRS/Queries/EmailChange/GetMyPendingEmailChangeQuery.cs`. Do not refactor unrelated handlers.
- Keep existing English sentences byte-identical (typos included) so English responses do not change.
- Status codes, JSON property names, response shapes, machine codes, enum values, event names, routes, stored data, user-entered content, logs, telemetry, `CurrentCulture`, number/date parsing and time zones must not change. Only `CurrentUICulture` follows the request.

## Language rules (every decision falls back to English `en-GB`)

- Supported: `en-GB`, `nb-NO`. Aliases: `en`, `en-GB` → en-GB; `nb`, `no`, `no-NO`, `nb-NO` → nb-NO (case-insensitive). Anything else (`nn`, `nn-NO`, `en-US`, `fr-FR`, `*`, garbage) is unsupported.
- `Accept-Language`: choose the supported entry with the highest positive `q`, ties broken by header order; ignore `q=0`; an entry with a malformed `q` is ignored; missing/malformed/unsupported/wildcard-only → en-GB. Never fall back to the team default.
- Resource lookup: selected culture, then the neutral English entry; unknown key → safe English sentence ("The request could not be completed."), never the key.
- Background work (workers, scheduled jobs, event handlers, emails, notifications, generated documents) keeps rendering English through `BackgroundText`. Do not capture request culture into background work, integration events or singletons. Team-default background rendering is deferred.

## Reference implementation (copy the pattern, adapt namespaces)

ResourcesService, branch `codex/staff-email-verification` (read with `git -C ResourcesService show codex/staff-email-verification:<path>`):

- Core: `Intowork.Resources.Core/Localization/{SupportedLanguages,LocalizedText,BackgroundText,CommonText}.cs`, `ResourcesText.resx`, `ResourcesText.nb-NO.resx`; `Intowork.Resources.Core/CQRS/Commands/CommandResult.cs` (`CommandFailure.Message` + `DisplayMessage(culture)`, `ErrorMessage` stays English).
- Customer.Core: `Intowork.Resources.Customer.Core/Localization/CustomerText.cs` + resx (separate catalog for customer-facing APIs).
- API: `Intowork.Resources.API/Localization/{AcceptLanguageResolver,RequestLanguageMiddleware,LocalizedExceptionHandler,ModelBindingText,StaffTextExtensions}.cs`; registration in `ResourcesApplicationBuilderExtensions` (language middleware first, local exception handler replacing CommonLibs `UseGlobalExceptionHandler` with the same `{Id, Message, Details}` body) and `ResourcesServiceCollectionExtensions` (`options.UseLocalizedMessages()` for model binding).
- Email: `Intowork.Resources.Core/Services/EmailChange/EmailChangeEmails.cs` + `EmailTemplates/*.html` with `{{t:Resource.Key}}` tokens, explicit `CultureInfo culture = null` defaulting to `BackgroundText.Culture`, HTML-encoded substitutions.
- Tests: `Intowork.Resources.API.Test/Localization/*`, `Intowork.Resources.Core.Test/Localization/*`, `Intowork.Resources.Customer.Core.Test/Localization/CustomerTextTests.cs`.

## Per-service deliverables (backend)

1. Inventory every human-facing output: controllers (incl. customer controllers), validators/FluentValidation, data annotations messages, model binding, exception middleware/filters, authorization/permission denial text owned by the service, command/query results, success messages, upload/blob errors, export/report/generated document labels, email/notification producers, SignalR messages. Classify as request text, background text, user content, or machine contract.
2. Core `Localization/`: `SupportedLanguages.cs`, `LocalizedText.cs` (+ `<Service>TextCatalog`), `BackgroundText.cs`, `<Service>Text.resx` (neutral English, every used key) and `<Service>Text.nb-NO.resx` (Bokmål). Ensure resx files are embedded resources (SDK default) and the satellite `nb-NO/*.resources.dll` appears in `dotnet publish` output for API and worker hosts. Customer.Core projects get their own catalog.
3. API `Localization/`: resolver, middleware (sets `RequestLanguageFeature`, `CurrentUICulture`, response `Content-Language`, and adds `Vary: Accept-Language` without dropping existing `Vary` values or duplicating it), `RequestCulture()` extension, model-binding messages, localized exception handler (no raw exception text in `Message`; keep the existing body shape), localized `[ApiController]` invalid-model responses where the service customises them.
4. Replace owned human-facing literals with `LocalizedText` keys + format arguments; carry `LocalizedText` to the controller/presentation boundary and render with `HttpContext.RequestCulture()`. Never translate user content or downstream services' messages a second time.
5. Outbound service-to-service HTTP clients that run inside a request: forward the resolved request language (`Accept-Language: <resolved>`); outside a request context send `en-GB`. Do not add the header to third-party/external/signed URLs.
6. Background preparation: convert owned email subjects/HTML text, notification text and generated-document labels to resource keys rendered with an explicit culture parameter that defaults to English; current callers stay English. HTML templates use `{{t:Key}}` with HTML-encoded substitutions and no unresolved tokens. Record (for the report) each worker's future language decision point and which team projection it will read.
7. Tests (xUnit, follow the repo's test conventions): resolver theory (weights, order, q=0, aliases, malformed, wildcard, Nynorsk, en-US), middleware headers incl. Vary merge, concurrent mixed-language requests do not leak, catalog completeness (nb-NO keys ⊆ English, every English key translated, placeholders match), every declared `LocalizedText` renders in both languages without showing a key, unsupported cultures render English, controller tests showing English/Norwegian/fallback for representative covered messages, exception handler, model binding, email template rendering (no `{{t:` left, values encoded, English default).
8. Verify: `dotnet build` the solution (use `dotnet restore --ignore-failed-sources` then `--no-restore` if the Azure feed returns 401), run the full test suite (record before/after counts and any pre-existing failures checked on the untouched base), and `dotnet publish -c Release` each API/worker host into the scratchpad to confirm the `nb-NO` satellite assemblies and templates are present.

## Git flow (FEATURE_WORKFLOW.md)

Base branch `B` targets `main`; integration branch `B-develop` targets `develop`.

1. `git fetch --all --prune`. Record `git status` and the current branch. Switch to `B` (create from `origin/main` if new; otherwise fast-forward from `origin/B`). Merge `origin/main` into `B` if it is behind (conflicts: keep main's work and reapply ours), verify.
2. Implement and verify on `B`. Commit only task-owned files, in a few logical commits. Every commit message ends with a blank line then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
3. Switch to `B-develop` (create from `origin/develop` if new; otherwise update from `origin/B-develop`). `git merge B`, then `git merge origin/develop`. Resolve conflicts on `B-develop` only (keep develop's unrelated work; keep this feature's work), preserving develop's own UI design. Build and run the tests again on `B-develop`.
4. Never merge `develop` or `-develop` into `B`.
5. Push both branches: `git push -u origin B` and `git push -u origin B-develop` (no force).
6. Pull requests with az (not draft): check `az repos pr list --org https://dev.azure.com/intoworksoftware -p Intowork -r <Repo> --source-branch B --status active`. Update the existing PR description if one exists; otherwise `az repos pr create --org https://dev.azure.com/intoworksoftware -p Intowork -r <Repo> --source-branch B --target-branch main --title ... --description ...` and the same for `B-develop` → `develop`. Descriptions summarise the change, tests run and any deferred items, and end with the line `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Do not include personal names or emails.
7. Finish on `B` with the pre-existing uncommitted changes intact.

## Report back (final message)

Repo, branches and commit SHAs (base and -develop), files/areas changed, catalog key counts (English / nb-NO), inventory summary incl. exclusions, outbound HTTP clients handled, background templates prepared and future decision points, exact verification commands with pass/fail counts (base and -develop), publish satellite check, PR ids/URLs (main and develop), and concrete blockers or anything not done.
