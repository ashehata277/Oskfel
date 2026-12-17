# Request language and team default language — implementation plan

Date: 2026-12-09. Status: proposed; application implementation has not started.

Implementation authorized after plan review. Additional user requirement: provide a one-time migration script in the existing Oskfel migration folder to initialize all existing teams' default language to English (`en-GB`). Follow the folder's conventions, include dry-run/count reporting and idempotent execution, document overwrite behavior and how canonical teams and Resources projections stay consistent. Prepare and verify the script without executing database writes. This explicit backfill requirement supersedes the optional/no-blocking-migration assumptions below.

## 1. Outcome and scope

Every application API request from Frontend carries the language currently open in the UI. Gateway forwards it. ResourcesService chooses a supported language and uses resource files for user-facing synchronous responses, falling back to English. ProjectService stores a separate team default language for future background processing.

| Area | Work in this delivery |
| --- | --- |
| Frontend | API language header; searchable team default language dropdown; English/Norwegian setting labels |
| Gateway | Preserve and verify forwarding of the language header on downstream requests |
| ResourcesService API/Core/Customer.Core | Localize user-facing request responses; English fallback; preserve machine contracts |
| ResourcesService Background and jobs hosted in API | Copy team default language into the team projection; prepare resources, but keep email/message rendering in English |
| ProjectService | Store, validate, return and publish team default language; do not translate the service |
| Other services | May receive the forwarded header; no localization changes in this delivery |

Background language selection and translated email/message delivery are a later delivery. Setting a team's default language now prepares its data; it does not activate translated background output.

## 2. Two independent language choices

| Choice | Source | Used for | Default |
| --- | --- | --- | --- |
| Request language | Active Frontend UI language, sent as `Accept-Language` | ResourcesService synchronous user-facing response text | `en-GB` |
| Team default language | Persisted `DefaultLanguage` / JSON `defaultLanguage` on the team | Future team-scoped background email/message rendering | `en-GB` |

Changing the browser language must not save team settings. Changing the team default must not switch the browser language. A request without a usable language falls back to English, even when the team's default is Norwegian.

```mermaid
flowchart LR
    UI[Open UI language] --> H[Accept-Language header]
    H --> G[Gateway forwards header]
    G --> R[ResourcesService selects supported language]
    R --> T[Resource text or English fallback]
    S[Team language dropdown] --> P[ProjectService stores defaultLanguage]
    P --> E[TeamCreated / TeamUpdated]
    E --> C[Resources team copy]
    C -. future delivery .-> B[Background chooses team language]
```

## 3. Language contract and fallback

**User clarification:** Every language decision must explicitly resolve to English (`en-GB`) when its input or decision is missing, invalid, unsupported or unavailable. This applies at every boundary, not only the final resource lookup. Unsupported nonempty team-setting writes are rejected; effective reads and rendering still fall back to English.

| Decision boundary | Required fallback |
| --- | --- |
| Frontend active/stored language and outgoing header | English when no usable supported selection exists |
| Gateway transport | Preserve usable incoming preference; absent/unusable preference must remain safe for downstream English resolution |
| ResourcesService request-language selection | English when no supported preference can be selected |
| Team settings display/read and Resources team projection effective value | English when no usable saved value exists; absent legacy update properties preserve existing valid values |
| Localized resource or template lookup | English when the selected language or translated entry is unavailable |
| Background execution in this delivery | Explicit English regardless of browser or saved team language |
| Future team-language resolver | English when the team, setting or supported language decision is unavailable |

- Initial canonical values: `en-GB` (English UK) and `nb-NO` (Norwegian Bokmål). Do not use country name `Norway` as a language identifier.
- Frontend sends one canonical value on every application API request, including GET/POST/PUT/PATCH/DELETE, uploads and anonymous application endpoints.
- Use standard `Accept-Language`, rather than a new privileged `Intowork.*` header. Gateway transports the preference; each downstream service owns its supported languages.
- ResourcesService reads only this header for UI language. Disable query-string and cookie culture overrides so an old cookie cannot override the opened language.
- Match case-insensitively. Accept canonical values and explicit aliases `en` → `en-GB`, `nb`/`no`/`no-NO` → `nb-NO`; do not silently map Nynorsk (`nn`) to Bokmål. For weighted lists, select the highest-quality supported entry in header order for ties; ignore `q=0`. Malformed/unmatched entries and wildcard-only requests resolve to English.
- English is the neutral `.resx` resource set. Norwegian resources override available entries. A missing Norwegian key falls back to English; a wholly unsupported locale falls back to English. A missing English key is a validation failure before release, not an acceptable resource key displayed to users.
- Select `CurrentUICulture` per request. Keep existing numeric/date parsing and serialization behavior stable: language selection must not change team time zones, UTC handling, decimal contracts or date-format settings.
- Return `Content-Language` for ResourcesService human-readable responses. For localized cacheable responses, add/merge `Vary: Accept-Language` and include the resolved language in any response-text cache key. Do not cache request language in singleton state.
- Team setting writes accept only canonical supported values after normalization. Reject unsupported nonempty values; do not silently store arbitrary cultures. Missing create values become English; omitted update values preserve the stored setting for old-client compatibility.

## 4. Findings from the current code

- Frontend already has `src/app/shared/supported-languages.ts`, `storedLanguage()`, `DEFAULT_LANGUAGE` and `SUPPORTED_LANGUAGES`. `src/app/i18n-import-loader.ts` configures ngx-translate with English fallback. Reuse these facilities rather than inventing another browser-language store.
- Norwegian currently has `developerOnly: true`. This delivery must make the two requested languages available consistently in the supported-language catalogue and team dropdown across target environments; explicitly update and test the existing gate. This is a planned behavior change.
- Interceptors are registered in `src/app/app.config.ts`. Existing team/auth handling is in `src/app/auth/team-header-interceptor.ts`; service URLs come from `AppSettingsService`. Bootstrap paths using `HttpBackend` bypass interceptors and must be audited.
- Team settings flow through `src/app/shared/team-settings.ts`, `team-settings.service.ts`, `pricing/pricing-config/`, and administrative `teams-settings/create-team-settings/` and `edit-team-settings/` forms.
- ProjectService owns the team in `Intowork.Core/Models/Data/Team.cs`. Settings DTOs, commands and handlers have several create/update/edit paths; changing only one path would lose or omit the new property.
- `TeamCreated` and `TeamUpdated` contracts are locally defined in producer and consumer repositories. Extend the ProjectService producer and ResourcesService consumer copies together; a CommonLibs event-package change is not required by the inspected structure.
- Gateway's `IntoworkHeaderStrippingMiddleware` strips privileged `Intowork.*` headers. `Accept-Language` must remain outside that mechanism. Ocelot forwarding must be verified against an actual downstream request, not assumed from header presence on the incoming request.
- ResourcesService has no existing `.resx` files. Its API pipeline is in `Intowork.Resources.API/Extensions/ResourcesApplicationBuilderExtensions.cs`, with registration in `ResourcesServiceCollectionExtensions.cs`.
- Hardcoded response text exists beyond email changes: controllers, command failures, blob upload/delete results and the customer module. Some `ErrorMessage` values are actually machine codes, for example worker-document error responses. Those must remain stable.

## 5. Implementation phases

### Phase 0 — Protect current work and establish the message inventory

1. Record branch/status for all four repositories and preserve the existing staff-email feature work and local environment configuration. Work in the original repository directories; create no worktrees.
2. Do not switch dirty repositories to main or reset them. If a fresh branch from main is required, first resolve how the existing uncommitted feature changes will be retained. Record the exact base commits before application implementation.
3. Inventory every application-owned user-facing ResourcesService string, grouped by endpoint/module and whether it is synchronous, persisted, machine-readable or background-only. Include staff/customer API controllers, Core, Customer.Core, validators, model binding errors, upload/download results and generated synchronous output.
4. Record existing HTTP statuses, response shapes and machine codes. Use this inventory as the translation completion checklist, rather than treating the email-change feature as the whole scope.

### Phase 1 — Add team default language in ProjectService

1. Add `DefaultLanguage` to the team model, full/basic/create/edit settings DTOs and relevant team response models. Audit mapping profiles and manual object construction.
2. Thread the property through `CreateTeamSettingsCommand`, `EditTeamSettingsCommand`, `UpdateTeamSettingsCommand`, their handlers and repository writes. Existing settings saves must preserve it when the client omits it.
3. Add a small supported-language policy for canonicalization, validation and effective-English fallback. Keep ProjectService response text in its existing language.
4. Ensure team creation, administrative edits, ordinary settings updates, default-configuration copying and seed paths have explicit semantics: new teams default to English; unrelated saves/copies must not unexpectedly overwrite a team's chosen language.
5. Return an effective `en-GB` for legacy teams with no field. Persist a valid choice on explicit save; no blocking bulk database migration is needed.
6. Add optional `DefaultLanguage` to `TeamCreated` and `TeamUpdated`, including every event factory/manual initializer. Publish through the existing transactional/outbox flow.
7. Preserve existing team-settings authorization and selected-team boundaries. The request header must never authorize or select which team is updated.

### Phase 2 — Store the language in the ResourcesService team projection

1. Extend Core team model and local `TeamCreated` / `TeamUpdated` event definitions.
2. Extend Background `Events/Domain/TeamCreatedHandler.cs` and `TeamUpdatedHandler.cs` to copy valid settings.
3. A legacy event with an absent property preserves an existing valid setting; a newly created projection without a usable value resolves to English. Invalid incoming values cannot cause culture-construction failures.
4. Keep idempotency and existing event transaction behavior. Do not add a synchronous ProjectService lookup per API request.
5. Expose the field in Resources team-settings responses where appropriate so future consumers can discover it. Other services can adopt this additive event property later.
6. Existing teams whose setting changes will receive the normal update event. Any deliberate projection backfill must use the existing replay/resync mechanism and be verified separately; do not imply old events contain the new value.

### Phase 3 — Add searchable team language settings in Frontend

1. Extend TeamSettings, TeamBasicSettings, CreateTeamSettings and constructors/serialization to preserve `defaultLanguage` and display English for absent legacy data.
2. Add a searchable language dropdown to ordinary team settings and applicable create/edit administrative forms. Reuse the existing shared autocomplete/dropdown pattern; restrict values to supported options instead of accepting arbitrary text.
3. Options: `English (UK)` → `en-GB`, `Norsk (Bokmål)` → `nb-NO`. Search should also find familiar terms such as English, Norwegian, Norsk and Bokmål.
4. Reuse the frontend language catalogue, updating its Norwegian environment gate as planned. Backend validation remains authoritative; add a contract check so frontend/backend support lists cannot silently drift.
5. Add English and Norwegian labels, help text, validation and save feedback to `src/i18n/en-GB.json` and `nb-NO.json`. Help text must explain that this is the team default for future background communications, separate from the user's interface language.
6. Preserve dirty-state/save behavior, permissions and selected-team switching. Reloading/switching teams must show the correct saved default.

### Phase 4 — Send active language on application requests

1. Add a dedicated language HTTP interceptor and register it in `app.config.ts` with the existing interceptor chain.
2. Read the active ngx-translate language when each request is intercepted, with the existing stored/default language as a safe initialization fallback. Do not capture the initial language permanently in the constructor and do not infer it from `navigator.language`.
3. Set `Accept-Language` to the canonical active language for Gateway API URLs and configured direct-development service URLs. Use parsed origins/path boundaries, not loose string-prefix matching.
4. Cover uploads, retries and anonymous application API calls. Do not attach application headers to B2C/token endpoints, external providers, signed storage URLs or static assets. Audit raw fetch, third-party data adaptors and HttpBackend call sites; route application API calls through the same policy or explicitly apply it there.
5. Preserve team/auth headers, request bodies and cancellation behavior. Avoid an injector cycle through AppSettingsService/config loading. Static bootstrap configuration can remain outside the application API header contract.

### Phase 5 — Verify and enforce Gateway forwarding

1. Add an integration test using an Ocelot route and downstream capture endpoint for `Accept-Language`, including authenticated and anonymous routes and common HTTP methods.
2. Verify current forwarding behavior first. If already automatic, retain it and add explicit regression coverage; add targeted forwarding only where the real pipeline drops the header. Avoid duplicate header values or rewriting a preference to the team default.
3. Confirm stripping/claims transformations, route discovery/rewrite and any ingress/proxy configuration preserve the header. Keep identity-header stripping intact.
4. Preserve downstream response `Content-Language` and `Vary` headers. Check deployed cross-origin behavior and expose `Content-Language` only if browser code needs to read it.
5. Do not add localization to Gateway's own errors or change other services' response language policies.

### Phase 6 — Localize ResourcesService request responses

1. Register localization and add an explicit header-only request-language resolver with the contract in section 3. Integrate it early enough that exception-to-response rendering and MVC/model validation run within the selected UI culture.
2. Add neutral English and Norwegian `.resx` resource families, for example API validation/response messages, Core resource/staff messages and Customer.Core messages. Use stable semantic keys, consistent namespaces and named ownership; verify resource discovery and satellite assemblies in published API output.
3. Use injected localizers for request-facing text. Shared code that runs in workers must support explicit English rendering now and explicit team language later; avoid implicit culture dependencies in domain policies.
4. Convert application-owned synchronous messages from the inventory: command refusals, controller literals, validation, model-binding defaults and user-facing upload/delete failures. Include existing email-change confirmation/cancel/force error responses.
5. Keep HTTP status codes, JSON field names, enum/status values, identifiers and existing machine error codes stable. Localize the human-readable message field only. Where a field currently doubles as a code, preserve that code and use the existing message field, or add a backward-compatible display message after verifying callers.
6. Preserve existing frontend error parsing; avoid translating the same backend sentence again in Frontend. Existing frontend-owned code-to-label mappings remain frontend-owned.
7. Do not turn exception text from Azure/storage or other third parties into a translation key or expose raw exceptions as the localized response. Map known cases to safe application messages and log the original diagnostic detail.
8. Translate application-owned labels in synchronous generated output where present. Do not translate customer-entered names/text, stored business values, logs, telemetry, integration payload schemas or historical audit data.
9. Test parallel English/Norwegian requests to ensure culture isolation. If a shared bootstrap package owns error handling, use a service-local extension/adapter where possible; do not expand this delivery into translating CommonLibs or other services.

### Phase 7 — Prepare background resources without activating translation

1. Inventory email subjects, HTML templates, notification text, scheduled jobs and message consumers, including jobs hosted inside the API process.
2. Keep runtime email and background/message output in English during this delivery, including emails triggered while processing a Norwegian HTTP request. Do not pass the request header/culture into jobs, integration events or persisted pending email-change requests as their future language source.
3. English background text may be extracted into resource files now. Norwegian entries may be prepared, but background rendering must explicitly select English until the later delivery enables a team-language decision.
4. Preserve the existing HTML-template loading, team branding, encoding and SMTP technique. Do not replace HTML templates with raw resource strings or activate translated template selection now.
5. Avoid localizing text at persistence/event-creation time. Keep stable message identifiers/parameters where available; future rendering should resolve the team's language at its defined execution point.
6. Be careful with shared email-change services: user-facing synchronous failure text can be localized at the API boundary, while persisted support diagnostics and recovery-worker behavior remain stable. Do not store translated request-specific error text as a machine decision value.
7. Document the future extension: resolve effective team default from the team projection, choose resources/templates explicitly, and fall back to English for missing settings, unsupported languages or missing translations. Retry-time language behavior and teamless messages remain decisions for that later delivery.

## 6. Verification and acceptance criteria

| Check | Expected result |
| --- | --- |
| Open English/Norwegian UI and make API requests | Header is `en-GB`/`nb-NO` for each supported application request path |
| Change UI language during a session | Subsequent requests use the newly active language |
| Gateway downstream capture | Language arrives unchanged; identity/team handling still works |
| Resources request with Norwegian | Application-owned synchronous human-readable text is Norwegian |
| Missing/unsupported/malformed header | English response; no exception |
| Weighted header, aliases, `q=0` | Deterministic selection follows the documented contract |
| Missing Norwegian resource entry | English text; no key exposed |
| Concurrent requests with different languages | No language leakage between responses |
| Legacy team/read/old-client unrelated save | English fallback or existing saved language preserved |
| Save supported team language and reload | Same canonical value returned and projected through team events |
| Save unsupported language | Validation failure; no invalid value persisted |
| Old team event after a language was saved | Missing property does not erase the projection's setting |
| Switch selected team | Correct team default displayed and edited under existing permissions |
| Norwegian UI triggers an email or recovery work | Email/background output remains English |
| Team default Norwegian but request English | Synchronous response English; background still English in this delivery |
| Worker-document/code-based failures | Existing machine codes and frontend handling remain intact |
| Uploads, direct dev URLs, anonymous routes | Application language is propagated correctly |
| External authentication/storage/assets | Existing external request behavior preserved |
| Publish Resources API and background host | Required resources/templates present and English fallback works |
| Other services and Project/Gateway own messages | No newly introduced localization behavior |

Run targeted tests in all affected repositories, then their required build/test checks. Include an endpoint-by-endpoint resource inventory review and manual UI verification for searchable dropdowns, permissions and team switching. These checks are planned; they have not been run for this proposed feature.

## 7. Rollout and compatibility

1. Ship Resources consumer/data support and localization with English defaults first; verify published resources.
2. Ship ProjectService storage/validation and additive team event properties. Test legacy/new event interoperability and ordinary team saves.
3. Ship Gateway forwarding changes, if necessary, and verify the deployed proxy path.
4. Ship Frontend language headers, team setting UI and the intended Norwegian availability change.
5. Monitor localization failures and rejected language settings without logging sensitive payloads. Old clients continue to receive English by default, and old team records need no immediate migration.
6. Keep background translation disabled. A later implementation plan must explicitly enable team-language rendering; saving a default is not that activation.

## 8. Main concerns to take care of

- **Scope completeness:** ResourcesService means all application-owned request-facing messages, including its customer module, not just email changes.
- **Stable contracts:** several error fields contain codes. Translating those values can break the frontend even when the text looks correct.
- **Browser/team independence:** never use a browser request to overwrite a team's default, and never use team language as an implicit missing-header fallback.
- **Background culture leakage:** Hangfire, API-hosted workers and queued work can execute shared code. Explicit English rendering must protect them from request-culture inheritance.
- **Legacy updates/events:** optional fields must preserve existing values; multiple manually constructed team events and settings paths need coverage.
- **Translation quality:** Norwegian means Bokmål here. Review terminology and placeholders; resource-key/placeholder checks must pass before release.
- **Formatting isolation:** preserve team time zones, date formats, UTC storage and JSON numeric contracts.
- **Availability:** Norwegian's current developer-only gate must be changed deliberately and consistently with the requested supported-language options.
- **Existing uncommitted work:** implementation must preserve the staff-email feature and local environment file; no worktrees, resets or automatic commits.

## 9. Completion checklist

- [ ] Reviewed message inventory and contract baseline.
- [ ] ProjectService persists/returns/publishes team default language on every relevant path.
- [ ] ResourcesService projection handles new and legacy events safely.
- [ ] Searchable dropdown supports English and Norwegian with correct permissions.
- [ ] Frontend sends the opened UI language on application API requests.
- [ ] Gateway downstream forwarding verified.
- [ ] ResourcesService synchronous user-facing messages use resources and English fallback.
- [ ] Stable machine contracts and existing time/format behavior preserved.
- [ ] Background resources prepared where useful; runtime translation remains disabled/English.
- [ ] Required tests, builds, publish checks and manual flows pass.
- [ ] Implementation reviewed before enabling any later background translation.
