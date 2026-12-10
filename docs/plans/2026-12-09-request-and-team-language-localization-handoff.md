# Request and team language localization — implementation handoff

Date: 2026-12-09. Plan: `docs/plans/2026-12-09-request-and-team-language-localization.md`.
Status: implemented and verified locally. Nothing is committed, pushed or deployed, and no migration has been run.

## 1. Repositories and baselines

| Repo | Branch | Base | Notes |
| --- | --- | --- | --- |
| Frontend | `codex/staff-email-verification` (existing) | `fc3f4873` | Work continued in place on top of the uncommitted staff-email changes. `src/environments/environment.ts` sha1 is still `2fa56a2d85aad4518db87e567663c02e5e624294`. |
| Gateway | `codex/staff-email-verification` (existing) | `f2a39ed4` | Only a test was added. |
| ResourcesService | `codex/staff-email-verification` (existing) | `5c1bda88` | Continued in place. The existing staff-email files were edited only where their messages were converted to resource keys. |
| ProjectService | `codex/team-default-language` (new) | `origin/main` `b5af09d4` | The repo was clean on `feature/1.6.1/nuget-vulnerability-fixes` (`f01055a`, an ancestor of main). That branch is untouched. |
| Root (`oskfel-migrations/`) | root repo's current branch | — | New untracked folder `oskfel-migrations/team-language/`. |

Snapshots of the pre-task state (status and diffs) are in `/private/tmp/claude-501/s/414655855333/scratchpad/l10n-baseline/`.

## 2. Changed files

### Frontend
- **New:**
  - `src/app/shared/language/accept-language.interceptor.ts` (+ spec)
  - `src/app/shared/language/application-api-url.ts`
  - `src/app/shared/team-language.ts` (+ spec)
  - `src/app/teams-settings/team-language-setting/` (standalone searchable dropdown + spec)
  - `src/app/shared/supported-languages.spec.ts`
  - `src/app/shared/team-settings-language.spec.ts`
  - `src/app/i18n-import-loader.spec.ts`
- **Changed:**
  - `src/app/app.config.ts`: interceptor registered after `TeamHeaderInterceptor`.
  - `src/app/shared/supported-languages.ts`: Norwegian gate removed; search terms and fallback helpers added.
  - `src/app/shared/team-settings.ts`
  - `pricing/pricing-config/*`, `pricing.module.ts`
  - `teams-settings/create-team-settings/*`, `edit-team-settings/*`, `teams-settings.module.ts`
  - `template/header/language/language.component.spec.ts`
  - `src/i18n/en-GB.json`, `nb-NO.json`: added keys only; the staff-email keys are untouched.

### Gateway
- `Intowork.Gateway.Tests/Middleware/AcceptLanguageForwardingTests.cs`: runs a real Ocelot pipeline against a Kestrel service that captures the headers it receives downstream.

### ResourcesService
- **New:**
  - `Intowork.Resources.Core/Localization/`
    - `SupportedLanguages.cs`, `LocalizedText.cs` (with `ResourcesTextCatalog`), `CommonText.cs`, `BackgroundText.cs`
    - `ResourcesText.resx`: 110 English entries
    - `ResourcesText.nb-NO.resx`: 110 Bokmål entries
  - `Intowork.Resources.Customer.Core/Localization/`
    - `CustomerText.cs` (`CustomerText`, `CustomerMessages`)
    - `CustomerText.resx` and `CustomerText.nb-NO.resx`: 25 entries each
  - `Intowork.Resources.API/Localization/`
    - `AcceptLanguageResolver.cs`
    - `RequestLanguageMiddleware.cs` (also holds `RequestLanguageFeature` and `RequestCulture()`)
    - `StaffTextExtensions.cs`, `ModelBindingText.cs`, `LocalizedExceptionHandler.cs`
  - `Intowork.Resources.API/Customer/Localization/CustomerTextExtensions.cs`
  - Tests:
    - `Intowork.Resources.API.Test/Localization/*`: resolver, middleware, controllers, model binding, exception handler
    - `Intowork.Resources.Core.Test/Localization/*`: catalogue, supported languages, background English
    - `Intowork.Resources.Customer.Core.Test/Localization/CustomerTextTests.cs`
    - `Intowork.Resources.Background.Test/Events/TeamDefaultLanguageHandlerTests.cs`
- **Changed (localization):**
  - Controllers: `ResourcesController`, `EmailChangeController`, `AuthController`, `TeamMembershipController`, `Customer/CustomerStaffController`, `Customer/CustomerAuthController`
  - Pipeline and registration: `ResourcesApplicationBuilderExtensions` (language middleware first; local exception handler), `ResourcesServiceCollectionExtensions` (model-binding messages)
  - Core and Customer `CommandResult.cs`: `Message` and `DisplayMessage(culture)` added; `ErrorMessage` stays English.
  - Message sources:
    - `StaffMemberValidationRules`, `StaffEmailConflictMessages`
    - `CreateStaffMemberRequest`, `QuickAddStaffMemberRequest`
    - Create, BulkCreate, QuickAdd, Update, Restore, ConfirmOwnDetails and RenewOwnQualification handlers; `UploadAttachment` handler
    - `BulkCreateStaffMembersCommand`
    - `BlobService` with `FileUploadResponse`, and `CustomerBlobService` with `CustomerFileUploadResponse`
    - `CreateCustomerStaffMemberHandler`
  - Email change: `EmailChangePolicy`, `StaffEmailChangeApplier`, `EmailChangeCompleter`, `ConfirmMyEmailChangeCommand` (helper signature only), `EmailChangeEmails` (subjects come from resources and are rendered explicitly in English)
- **Changed (team projection):**
  - `Core/Data/Models/Team.cs`: `DefaultLanguage`, `EffectiveDefaultLanguage()`, `ApplyDefaultLanguage()`
  - `Core/Events/Integration/TeamCreated.cs`, `TeamUpdated.cs`
  - `Background/Events/Domain/TeamCreatedHandler.cs`, `TeamUpdatedHandler.cs`
- **Tests updated for the new type** (assertions now compare `.RenderEnglish()`; the English text is unchanged):
  - BulkCreate, ConfirmOwnDetails, RenewOwnQualification and ChangeStaffMemberEmail handler tests
  - ConfirmMyEmailChange, EmailChangeCompleter, ForceStaffMemberEmailChange and StaffEmailChangeApplier tests

### ProjectService
- `Intowork.Core/Validation/TeamLanguagePolicy.cs` (new)
- Models:
  - `Intowork.Core/Models/Data/Team.cs`
  - `Intowork.Core/Models/Api/TeamSettings.cs`, `TeamBasicSettings.cs`, `TeamModel.cs`, `CreateTeamSettings.cs`
- Mapping and commands:
  - `Intowork.Core/Config/AutoMapperConfig.cs`
  - `Intowork.Core/Commands/UpdateTeamSettingsCommand.cs`
  - `Create`, `Edit` and `UpdateTeamSettingsHandler.cs`
- Repository: `Intowork.Core/Repositories/ITeamsRepo.cs`, `TeamsRepo.cs`
- Events: `Intowork.Core/Events/Integration/TeamCreated.cs`, `TeamUpdated.cs`
- API and seeding:
  - `Intowork.Jobs.API/Controllers/TeamSettingsController.cs`
  - `Intowork.Jobs.API/Seed/DataSeeder.cs`, `DatabaseExtension.cs`
- Tests:
  - `Intowork.Core.Tests/Language/*` (5 files)
  - `Intowork.Jobs.API.Tests/Controllers/TeamSettingsLanguageContractTests.cs`

### Migration
- `oskfel-migrations/team-language/`:
  - `2026-12-09_set_team_default_language_english.js`
  - `view_team_default_language.js`
  - `2026-12-09_rollback_team_default_language_english.js`
  - `README.md`

## 3. Contracts

- **Header:** Frontend sends `Accept-Language: en-GB|nb-NO`, which is the active UI language, only on application API URLs. Gateway forwards it unchanged; Ocelot only normalizes spacing (`;q=` becomes `; q=`). ResourcesService reads only this header; there is no query-string or cookie provider. It sets `CurrentUICulture` only (`CurrentCulture` is unchanged, so number, date and time formats are unchanged) and returns `Content-Language` and `Vary: Accept-Language`.
- **Stable response shapes:**
  - Status codes, JSON field names and plain-string bodies are unchanged; only the human-readable text changes.
  - `CommandFailure.ErrorMessage` stays English; it is used for logs, decisions such as QuickAdd's duplicate-email check, and persisted diagnostics.
  - Worker-document `Code` values (machine codes) are untouched.
  - The 500 body keeps `{Id, Message, Details}`; only `Message` is localized.
- **Team language:**
  - ProjectService JSON `defaultLanguage`; ProjectService event property `DefaultLanguage`, published on `TeamCreated` and `TeamUpdated`; Resources projection field `DefaultLanguage` (`[BsonIgnoreIfNull]`).
  - Unsupported non-empty values sent to ProjectService are rejected with 400 (`Unsupported default language 'x'. Allowed: en-GB, nb-NO.`). ProjectService's own text stays English.
- **Norwegian availability:** the `developerOnly` gate on nb-NO was removed deliberately. Norwegian is now selectable everywhere, as the plan requires. A spec pins the catalogue to exactly `['en-GB','nb-NO']`.

## 4. Decision and fallback matrix (every point that resolves a language)

| # | Decision point | Absent / null / empty / whitespace | Supported value or alias | Unsupported, invalid or unavailable | Test |
| --- | --- | --- | --- | --- | --- |
| F1 | `matchLanguage` / `canonicalLanguage` (Frontend) | en-GB | `en`→en-GB; `nb`, `no`, `no-NO`→nb-NO (case-insensitive) | `nn`, `fr-FR`, `en-US`, `*`, garbage → en-GB | `supported-languages.spec.ts` |
| F2 | `storedLanguage()` (switcher, loader, `LOCALE_ID`, currency, help) | en-GB | canonical | en-GB, also when storage throws | same |
| F3 | `activeLanguage(translate.currentLang)` (header value) | stored language, then en-GB | canonical | en-GB | `accept-language.interceptor.spec.ts` |
| F4 | ngx-translate missing nb-NO key | — | — | English text, never the key | `i18n-import-loader.spec.ts` |
| F5 | Team settings models, save bodies and dropdown display | en-GB ("English (UK)") | canonical | en-GB | `team-settings-language.spec.ts`, `team-language-setting` spec |
| P1 | ProjectService `Effective` (GET responses, events, seeds) | en-GB | canonical | en-GB (stored legacy value is not rewritten) | `TeamLanguagePolicyTests`, `TeamLanguageMappingTests` |
| P2 | ProjectService create | stores en-GB | stores canonical | 400 rejected, nothing written | `CreateTeamLanguageTests` |
| P3 | ProjectService edit/update | keeps stored value | stores canonical | 400 rejected, nothing written | `Edit`/`UpdateTeamLanguageTests` |
| R1 | `AcceptLanguageResolver` (Resources request) | en-GB | highest-q supported entry; header order breaks ties; `q=0` ignored | malformed, `nn`, wildcard-only, bad `q` → en-GB | `AcceptLanguageResolverTests` (28 cases) |
| R2 | `SupportedLanguages.CultureFor` / `Effective(CultureInfo)` | en-GB | canonical culture | en-GB; Invariant if ICU is missing | `SupportedLanguagesTests` |
| R3 | `LocalizedText.Render(culture)`, `Join`, `ResourcesTextCatalog.Find`, `CommandFailure.DisplayMessage` | culture normalized to en-GB before lookup and before `string.Format` | requested language | en-GB; unknown key → `"The request could not be completed."`, never the key | `ResourcesTextCatalogTests` (public render boundaries, null and unsupported cultures, `ar-SA` formatting culture) |
| R4 | `CustomerText.Render` / `Effective` | en-GB | requested language | en-GB; unknown key → safe fallback | `CustomerTextTests` |
| R5 | Missing nb-NO resource entry | — | — | `ResourceManager` falls back to the neutral English entry. Tests require full nb-NO coverage and matching placeholders, so this is a safety net. | catalogue tests |
| R6 | Model-binding messages | en-GB | follows request UI culture | en-GB | `ModelBindingTextTests` |
| R7 | Unhandled exception `Message` | en-GB | localized | en-GB | `LocalizedExceptionHandlerTests` |
| R8 | Resources projection `TeamCreated` | stores en-GB | stores canonical | stores en-GB | `TeamDefaultLanguageHandlerTests` |
| R9 | Resources projection `TeamUpdated` | keeps a valid stored value; otherwise en-GB | stores canonical | keeps a valid stored value; otherwise en-GB | same |
| R10 | `Team.EffectiveDefaultLanguage()` | en-GB | canonical | en-GB | same |
| B1 | Background / email rendering (`BackgroundText`) | always en-GB in this delivery | always en-GB, even under a Norwegian request or a Norwegian team | always en-GB | `BackgroundTextTests` (final branded bodies after `EmailService.UpdateBodyWithTeam` under nb-NO) |

The request language never falls back to the team default. The team default never comes from `Accept-Language`; a test checks this in ProjectService.

## 5. Test and check results (all run 2026-12-09, final state)

| Repo | Command | Result |
| --- | --- | --- |
| Gateway | `dotnet test Intowork.Gateway.Tests` / `Intowork.Gateway.Core.Tests` | 162/162 and 55/55 passed (forwarding tests: 15/15) |
| ResourcesService | `dotnet build Intowork.ResourcesApi.sln --no-restore` | 0 errors |
| ResourcesService | `dotnet test --solution Intowork.ResourcesApi.sln --no-build` | 1554/1554 passed (1308 before this task) |
| ResourcesService | `dotnet publish` API and Background `-c Release` | both exit 0; `nb-NO/Intowork.Resources.Core.resources.dll` and `nb-NO/Intowork.Resources.Customer.Core.resources.dll` present in both, plus 4 email templates |
| ResourcesService | published-output probe (`scratchpad/pubcheck`) | nb-NO → "Koden er ikke riktig."; fr-FR → English; customer nb-NO resolves, in both hosts |
| ProjectService | `dotnet build Intowork.Jobs.API.sln --no-restore` | 0 errors (844 warnings, all from before) |
| ProjectService | `dotnet test --project` for the 5 projects | Core 2763 (10 skipped by configuration), Jobs.API 459, Background 82, Customer 181, Architecture 21: 0 failed |
| Frontend | `npx ng build` | exit 0 |
| Frontend | targeted Karma (language, team settings, i18n loader, auth, staff detail, app component) | 371/371 passed |
| Frontend | full Karma (worker run) | 2779 passed, 1 failed: the known JobService spec |
| Frontend | `npx ng lint` | 1 error, the known one in `convert-ats-to-itw-dialog.component.spec.ts:315` |
| Frontend | `npm run check:i18n` | fails only on the 4 nb-NO keys already missing on main; nothing reported for touched files |
| Migration | `node --check` and offline in-memory simulation | dry run, guard, rollout, idempotent re-run, verify and rollback all behave as specified (`scratchpad/lang-mig/sim.out`) |

The Karma runs temporarily added `// @ts-ignore` to the known broken `stock-item-dialog.component.spec.ts`. The file was restored from a copy; its sha1 is `65066d42…`, the same as before.

## 6. ResourcesService message inventory

### Localized (synchronous, user-facing): `ResourcesText` (Core, 110 keys) and `CustomerText` (25 keys)
- **Staff validation:** create, quick add, confirm own details, renew qualification (19 keys plus passport). Quick-add field errors go to `ValidationProblem`.
- **Staff conflicts:** emails, payroll and UTR numbers in use; archived/inactive holder blocks create or email change (4 sentence variants instead of glued words); worker email-in-use variants; temporary payroll; quick-add fallback; email cannot be changed; restore conflict; qualification not found.
- **Bulk create:** discard notices (`Accepted { message }`).
- **Email change:** 15 policy messages, plus B2C identity update failure, missing linked account, and email used by another staff member.
- **Uploads:** profile photo size, pixels and invalid image; no file; qualifications-only; image/PDF only; storage error mapping for upload and delete. Raw `ex.Message` is no longer returned to users; it is logged instead.
- **Invitations:** 4 `TeamMembershipController` messages.
- **B2C API connector:** `AuthController`, `CustomerAuthController`. The existing English text is kept byte-for-byte, typos included. Without a header, B2C requests resolve to English.
- **Customer module:** create failure, file missing, upload/delete storage mapping, auth messages.
- **Framework text:** the model-binding default messages (10) and the unhandled-exception `Message`.

### Prepared for background use, rendered explicitly in English
- The 4 email-change subjects (`Email.*`, with Norwegian entries prepared).
- The HTML templates are unchanged and English. The `{{TEAM_*}}` branding is still applied at send time by `EmailService.UpdateBodyWithTeam`.

### Deliberately not localized (documented exclusions)
- **Machine contracts:**
  - `WorkerDocumentErrorResponse.Code` (worker-document failures)
  - enum and status values
  - email-change `status` values
  - pending-email `NeedsSupport` diagnostics and the reconciliation worker (English `ErrorMessage`)
- **Diagnostic exception text:** it reaches clients only through the existing 500 `Details` field, which stays raw by contract. This covers:
  - domain-model guard `ArgumentException`s (`WorkerDocument*`, `UserPreference`, `ActorRef`, `TemporaryReference`)
  - command-constructor guards in `UploadAttachmentCommand` and `UploadCustomerAttachmentCommand`; controllers check for a missing file first, so these are unreachable from HTTP
  - `FilterAndSortExtension` and `CustomerFilterAndSortExtension` operator/date errors
  - `InvalidOperationException`s in email-change configuration/state and the worker-document catalogue
  - blob container-name guards
- **Not request-facing:** `BasicAuthHandler.Fail(...)` reasons (Hangfire dashboard basic auth; the reason is not written to the body) and `HRIntegrationFactory` `NotSupportedException` (background).
- **Not in scope:** logs, telemetry, Slack messages, seed data (`LeaveTypeSeeder` names are stored business data), integration event payloads, customer-entered names, stored values, health-check descriptions, and Swagger.
- **Framework text not overridden:** the `ProblemDetails` title "One or more validation errors occurred." and System.Text.Json converter messages, which are technical and come from the framework.

## 7. One-time migration: all teams to en-GB

Scripts are in `oskfel-migrations/team-language/`; `README.md` there is the authoritative guide. The rollout writes both copies, `Jobs:Teams.defaultLanguage` (ProjectService) and `Resources:Teams.DefaultLanguage` (ResourcesService), because a raw Mongo update publishes no `TeamUpdated`. Collection and field names are taken from the repos' `DbContext.cs`, `Team.cs` and Mongo conventions, as cited in the README. Nothing has been executed.

1. `mongosh "$MONGO_URI/<Db:Name>" team-language/view_team_default_language.js`: shows the starting state and reports `MISMATCH`.
2. Dry run (default `mode = "dry-run"`; set `redisKeyPrefix` to the environment's ProjectService `AzureRedis:Prefix`): `mongosh "$MONGO_URI/<Db:Name>" team-language/2026-12-09_set_team_default_language_english.js`. Review the per-collection counts and the per-team lines.
3. Apply: set `mode = "rollout-all-english"` and `confirmDatabase = "<Db:Name>"`, then run again. Every team in both collections becomes en-GB, nb-NO included. Previous values (and whether the field existed) are first written to `Jobs:TeamDefaultLanguageBackups` with a `runId`. Each update is guarded on the previewed value, so it is idempotent.
4. Cache: the run prints one `UNLINK "<prefix><team>"` per changed ProjectService team (key format from `ProjectService/Intowork.Core/Repositories/TeamsRepo.cs`; TTL 60 minutes). An operator runs them deliberately (`redis-cli ... < unlink-team-language.txt`). Never use wildcards or `FLUSHDB`. If that cannot be done, avoid team-settings edits for 60 minutes. The script never connects to Redis. ResourcesService has no team cache.
5. Verify: re-run the view script. Expect `OK: every team in both copies stores en-GB and the copies agree` and exit 0. A second apply must report `Nothing to change.`
6. Rollback: `2026-12-09_rollback_team_default_language_english.js` with a `runId`. It is dry-run by default and needs the same `confirmDatabase` guard. It restores both collections only where the value is still en-GB from that run, and prints the cache keys to remove.

## 8. Rulings and remaining limitations

- **No new CQRS queries or commands were needed.** `BulkCreateStaffMembersCommand` now returns `CommandResult<LocalizedText>`; the controller renders it, and the wire shape is unchanged.
- **Where localization happens:** Core returns `LocalizedText`, and only the API boundary renders it for the request culture. Core never reads the thread culture; it always passes an explicit culture. Background code only ever uses `ErrorMessage` (English) or `BackgroundText` (English).
- **Exception handler:** CommonLibs' `UseGlobalExceptionHandler` was replaced in ResourcesService by a service-local copy with the same shape. CommonLibs itself is unchanged.
- **Unchanged English:** existing English sentences are byte-identical, including the typos "shoud" and "adminstrator" in the B2C messages; they were kept because they are contract text.
- **Frontend changes beyond the plan:** the Syncfusion `DataManager` in the unused `item-catalogue-v2.component.ts` does not send the header (it is not routed anywhere). The admin create/edit team forms had their remaining literals translated (Website, Plan, Gaffer Enabled, SAVE).
- **ProjectService events:** they always carry the effective value (canonical or en-GB). Whitespace counts as omitted.
- **Translation review:** the Norwegian (Bokmål) translations were written for this delivery and need review by a native speaker before release.
- **Not covered locally:** deployed CORS and ingress were not tested against a real environment. Accept-Language is a CORS-safelisted header, and the Gateway default policy allows any header.
- **Later delivery:** background and email translation. Resolve the team's effective language from `Team.EffectiveDefaultLanguage()` at execution time, choose resources and templates explicitly, and fall back to English for missing settings, unsupported languages or missing translations.
