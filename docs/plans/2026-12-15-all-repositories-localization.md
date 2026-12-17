# Localization rollout across the remaining repositories

Date: 2026-12-15
Status: implementation plan only

## Goal

Extend the ResourcesService request localization pattern to the other services. Support English (`en-GB`) and Norwegian Bokmål (`nb-NO`). Every language selection and text lookup must have an English fallback.

Keep the current request flow, team language settings, permissions, API contracts, and branch-specific designs working. Implement in the existing repository checkouts; do not create worktrees.

## Current baseline and limits

The inspected ResourcesService implementation provides:

- `Intowork.Resources.API/Localization/AcceptLanguageResolver.cs` and `RequestLanguageMiddleware.cs` for request resolution and response headers.
- `LocalizedExceptionHandler.cs` and `ModelBindingText.cs` for API errors.
- Core `LocalizedText.cs`, `SupportedLanguages.cs`, and English/`nb-NO` resource catalogs, plus separate Customer.Core catalogs.
- HTML email templates with `{{t:Resource.Key}}` placeholders, translated subjects, explicit culture input, and HTML-encoded substitutions in `Services/EmailChange/EmailChangeEmails.cs`.
- Focused resolver, middleware, catalog, controller, exception, and template tests.

The baseline is a pattern to reuse, not proof that every ResourcesService string has been translated. Audit its remaining output alongside the rollout.

`BackgroundText.cs` currently explicitly selects English. Template translation support does not mean workers already choose a team's language. Preserve that behavior in the initial rollout, as previously requested; prepare background resources now and activate team-language rendering in a later, separately scheduled phase.

Frontend already registers `AcceptLanguageInterceptor`. Verify Gateway propagation end to end rather than assuming every route and outgoing HTTP client forwards the header.

## Language rules

| Decision | Required behavior | Fallback |
| --- | --- | --- |
| Client request language | Use the active UI language, limited to the opened team's supported languages | Invalid/missing selection or unavailable team configuration → English |
| Team switch | Recheck the active language against the new team; retain it only if supported | English |
| Incoming service request | Resolve supported `Accept-Language` values by positive quality weight and header order | Missing, malformed, unsupported, wildcard-only, or no acceptable supported value → English |
| Language aliases | Normalize `en`, `en-GB`, `nb`, `no`, `no-NO`, and `nb-NO` consistently | Unknown alias → English; do not treat Nynorsk as Bokmål |
| Service-to-service HTTP | Forward the resolved request preference where an HTTP request context exists | No request context → English; background team resolution stays a separate path |
| Resource lookup | Look up the selected culture, then the neutral English entry | Missing translation → English; missing English → safe English message plus diagnostics and failing catalog validation |
| Future background rendering | Resolve the owning team's default independently of browser/request language | Missing team/default, invalid value, or unsupported value → English |
| Future document/report generation | Explicitly pass the chosen request or background language according to the caller | Missing decision → English |

English neutral `.resx` catalogs must contain every used key. Norwegian entries may fall back to English. Validate formatting placeholders across cultures.

Do not use the team default as the fallback for a missing request header. Do not change `CurrentCulture`, JSON number/date parsing, time zones, identifiers, stored business data, or user-entered text. Translate human-facing text; preserve machine error codes, enum values, event names, route names, and response shapes.

## Repository implementation matrix

Every backend row includes API validation, domain/application errors, exception output, permission denial text where owned, success messages, and customer-facing API surfaces where present. Inventory actual endpoints and output before converting each module.

| Repository | Work to implement | Specific checks |
| --- | --- | --- |
| CommonLibs | Excluded: localization package PRs abandoned by user decision. | Each service keeps the needed local helpers; no new shared localization dependency. |
| Gateway | Forward `Accept-Language` on all downstream route families and preserve `Content-Language`/`Vary`. Localize human-facing errors produced by Gateway itself. | Authentication, authorization, minimum-version, unavailable-service and route errors; verify framework-generated errors can be intercepted safely. Prevent cached text crossing languages. |
| ProjectService | Add Jobs/Core and customer-facing catalogs; translate team, job, quotation, catalogue, takeoff and related API output. Retain ownership of team language settings and event publication. | Separate permission-protected language call, matching time-zone permission behavior. Team default and supported languages remain separate fields. Inventory generated quotation/report labels and email keys. |
| PermissionsService | Localize owned permission/admin API messages; preserve permission identifiers and authorization decisions. | Check regular and customer controllers; no language-dependent access rules. |
| CustomerService | Add catalogs for customer/contact operations and customer-facing endpoints. | Translate validation/error labels, never customer names or entered content. |
| ActiveWorkService | Add catalogs for active-work and staff-assignment flows. Prepare reminder/email text keys. | Preserve team language projections and scheduled-work behavior. |
| AttendanceService | Add catalogs for attendance and wage operations. Prepare background email keys. | Numeric/pay/date calculations and formatting contracts remain unchanged. |
| MaterialsService | Add catalogs for stock, items, requests, vehicles, documents, collections and orders. Prepare email/template keys. | Scan exported/generated documents and background notification producers as well as controllers. |
| HandoverService | Add catalogs for normal and customer handover endpoints. Prepare email/report template keys. | Customer.Core outputs, generated documents and event handlers must use the correct owning catalog. |
| InspectionsService | Add catalogs for inspection and health/safety inspection endpoints, including customer APIs. Prepare email/report keys. | Distinguish human labels from inspection answer data, statuses and stored form content. |
| SafetySuiteService | Add catalogs for safety forms, submissions, toolbox talks and near misses. | Do not translate user-defined form content or mutate published submissions. Inventory generated documents and notification producers. |
| ForecastingService | Add catalogs for role/staff allocation validation and API messages. | Preserve allocation calculations and request parsing. |
| GafferService | Add catalogs for its API/application messages. | Trace downstream calls and forward language; avoid translating downstream messages twice. |
| NotificationService | Localize owned synchronous API messages. Prepare email and notification template catalogs. | Trace producers versus senders: do not assume the sending service owns the message text. Keep background output English until its activation phase. |
| ResourcesService | Use as reference and regression target; keep its local helpers and verify parity with other services. | Preserve Customer.Core catalogs, existing email keys, English fallback and current background behavior. |
| Frontend | Audit the existing interceptor and all bypass clients; render service messages without translating translated sentences again. | Normal HTTP verbs, uploads, anonymous app endpoints, direct HttpBackend/fetch/third-party clients. Send headers only to application APIs. Keep supported-language header picker and separate default-language setting aligned with each branch's design. |
| CustomerApp | Add or verify active-language request propagation for its application APIs. | Customer login/anonymous routes, uploads, team context availability and English fallback. |
| HandoverApp | Add or verify request propagation and supported-language selection behavior. | Offline operations/replay: define the language at send time; never use ambient worker culture. |
| InspectionsApp | Add or verify request propagation and supported-language selection behavior. | Offline/sync/upload flows and English fallback when team metadata is unavailable. |
| BatonApp | Inspect native Android/iOS request and embedded web flows; propagate language consistently where these clients call services. | Native and embedded clients must not disagree on language; fallback English without team configuration. |
| Deployments | Verify satellite resource assemblies, HTML templates and compatible package versions reach every deployed API/worker. | Container/publish artifacts and independent service rollback. |
| OcelotConfigValidator | Extend checks only if needed to validate Gateway route/header configuration. | No product translations needed for internal diagnostic output. |
| FrameworkCache | Audit whether it caches localized text or supplies HTTP infrastructure; modify only if affected. | Include resolved culture in localized-text cache keys; do not change unrelated cache keys. |
| Oskfel root / oskfel-migrations | Keep plan, rollout checklist and existing team-language migration together. | Local files stay local unless publishing is requested; do not rerun reset migration automatically. |
| Prototype / template | Exclude nonproduction prototypes and vendor templates from product translation. | Revisit only if inventory proves a deployed dependency. |

## Implementation steps

### 1. Inventory and establish parity tests

For each repository, record API hosts, Core/Customer.Core projects, workers, outbound HTTP clients, human-facing string sources, templates and published artifacts. Include validators, model binding, middleware, authorization, exports, reports and real-time message producers.

Classify each output as synchronous request text, background text, user content, or machine contract. Record resource key, owner and missing Norwegian translation. Resolve duplicate responsibility at the producing boundary rather than translating the same sentence in multiple services.

Capture the ResourcesService resolver/fallback behavior in each service’s tests. Keep only the helpers and business catalogs required by that service; intentional duplication is accepted.

### 2. Keep service-owned localization infrastructure

Do not add or publish a CommonLibs localization package. Copy and adapt the needed infrastructure into each service, following its own architecture. Keep ResourcesService behavior stable; compare resolver outputs, malformed-header handling and catalog fallback in each service’s tests.

Add request-scoped culture access with an explicit English default. Ensure concurrent requests cannot leak culture. Register middleware early enough for validation and exception rendering. Set `Content-Language` and merge `Vary: Accept-Language` without losing existing values.

### 3. Verify transport before translating more services

Prove Frontend → Gateway → downstream service propagation, then service → service forwarding. Cover each route family and custom HTTP client. A downstream service resolves the header independently using the same supported-language rules.

Audit the other client repositories listed above. Do not attach application headers to unrelated third-party or signed URLs. For SignalR, decide language at each text-producing boundary; preserve existing reconnect/auth behavior and avoid relying on browser headers being available on every transport.

### 4. Roll out service catalogs in waves

Recommended order:

1. ProjectService, PermissionsService and CustomerService.
2. ActiveWorkService, AttendanceService and MaterialsService.
3. HandoverService, InspectionsService and SafetySuiteService.
4. ForecastingService, GafferService and NotificationService synchronous APIs.

For each service:

1. Add neutral English and `nb-NO` catalogs to the owning Core/Customer.Core projects.
2. Replace owned human-facing literals with keys and formatting arguments. Carry structured localized text to the presentation boundary rather than rendering early.
3. Wire request resolution, API result rendering, validation, model binding and safe exception output.
4. Preserve status codes and response property names. Keep logs technical and diagnostic.
5. Audit every endpoint and generated synchronous output, run focused tests and publish-artifact checks, then review both branches before moving on.

New commands and queries must follow the established `GetMyPendingEmailChangeQuery` placement/style, one command/query per file, with private nested handler classes where that is the established repository pattern. Do not refactor unrelated handlers as part of localization.

### 5. Prepare background catalogs without changing language selection

Convert owned email subjects, HTML text, notification and generated-document labels into resource keys. Follow existing HTML-file loading/sending techniques and the ResourcesService `{{t:Key}}` rendering approach. Keep dynamic values and translation substitutions safely encoded; leave no unresolved tokens in delivered output.

Render with explicit culture parameters and English defaults. Keep current background callers on English. Do not capture request culture into scheduled work, integration events or singleton services.

Document the future language decision point for each worker and which team projection it will read. Where a service has no team projection, design a reliable lookup before activation rather than inventing a team identifier or using browser language.

### 6. Preserve team settings and migration behavior

The team language settings must remain a separate API call, protected using the equivalent team time-zone permission rules. Do not add them to full/basic settings responses as a replacement for that call.

Every team's supported list contains `en-GB` and `nb-NO`; the initial default is `en-GB`. The header picker shows the opened team's supported languages. Team default remains separately visible/editable in the team settings UI. Invalid writes should return a localized validation error; fallback on reads does not silently accept unsupported writes.

Verify TeamCreated/TeamUpdated contracts, publisher and consumers preserve both fields. Check these existing projections and exact BSON casing:

| Collection | Default field | Supported field |
| --- | --- | --- |
| `Jobs:Teams` | `defaultLanguage` | `supportedLanguages` |
| `Resources:Teams` | `DefaultLanguage` | `SupportedLanguages` |
| `Gateway:Teams` | `DefaultLanguage` | `SupportedLanguages` |
| `ActiveWork:Teams` | `DefaultLanguage` | `SupportedLanguages` |
| `Attendance:Teams` | `DefaultLanguage` | `SupportedLanguages` |
| `Materials:Teams` | `DefaultLanguage` | `SupportedLanguages` |
| `Handovers:Teams` | `DefaultLanguage` | `SupportedLanguages` |
| `Inspections:Teams` | `DefaultLanguage` | `SupportedLanguages` |
| `Notifications:Teams` | `DefaultLanguage` | `SupportedLanguages` |

Keep the existing simple direct-update script in `oskfel-migrations/team-language`; no modes and no Redis operations. It overwrites existing defaults with English, so do not run it again as a routine localization deployment step after teams have selected their defaults. Any newly discovered collection needs its actual mapping verified before extending the script or model.

### 7. Later phase: activate background team language

This phase is deliberately deferred from the initial implementation scope.

Resolve the owning team at execution time and choose its supported default; fall back to English for every missing/invalid decision. Pass that language explicitly through email subjects, HTML bodies, notification generation and document rendering. Browser language must have no effect.

For queued or retried work, define whether the language is selected at execution or fixed when content is first rendered; preserve the decision across retries of already-rendered content. Test missing/deleted teams, projection lag, mixed-team batches and repeated delivery. Avoid localizing shared persisted text in a way that makes it incorrect for other recipients.

### 8. Branches, reviews and deployment

Use existing base feature branches for main and matching `-develop` branches for develop. Do not create worktrees. Inspect current uncommitted changes before switching branches.

Sync base branches with main; merge base into `-develop`, then sync develop and resolve conflicts there. Review UI changes against each target branch's own layout; do not copy the whole edit-team page between designs. Run checks separately after conflict resolution.

When implementation and publishing are requested, update existing matching PRs or open active PRs into main/develop. Keep this plan local for now. Deploy independent service waves; verify the client/header path before asserting translated responses work end to end.

## Acceptance criteria for each service

- An English request returns English; a Norwegian request returns Norwegian for covered messages.
- Missing/invalid/unsupported language and missing Norwegian resource entries produce English text.
- Weighted headers, aliases, q=0 exclusion and concurrent mixed-language requests behave consistently.
- Validation, model binding, exceptions and authorization errors use the selected language without exposing internal details.
- API status codes, stable codes, response schemas, date/number parsing and domain calculations remain compatible.
- Gateway and internal HTTP calls preserve preference; response language and caching headers remain correct.
- English resource completeness and placeholder compatibility checks pass; published artifacts contain satellites and templates.
- HTML email preparation resolves all translation keys and safely substitutes values; initial background behavior remains English.
- Both branch variants compile and pass relevant checks, with no edit-team layout regression.

## Risks and review points

- Pre-rendered domain error strings lose the resource key: retain structured text until the boundary.
- Framework-generated errors may bypass custom middleware: test actual hosts and registration order.
- Shared library extraction can accidentally change every consumer: opt in gradually and version dependencies explicitly.
- Translation coverage can look complete while validation/templates remain English: track every output category in the inventory.
- Notification sender and producer can belong to different repositories: select the owner before converting payloads.
- New language-specific text caches can leak another language: key only affected caches by resolved culture.
- Client error handling may depend on English sentences: replace those comparisons with stable codes before translation.
- An old migration can reset intentional defaults: treat initial data initialization separately from subsequent deployments.

## Definition of completion

Initial rollout is complete when every production API repository in the matrix has verified request localization and English fallback, every application client sends the language consistently, and background templates are prepared while retaining English behavior. Background team-language activation has its own later acceptance and release checkpoint.

User decision, 2026-12-15: abandon CommonLibs localization package PRs #13261/#13262. Local service implementations are the final approach, with no planned package migration. Native mobile apps remain excluded.
