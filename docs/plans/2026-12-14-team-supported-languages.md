# Team supported languages implementation plan

Status: implemented locally on 14 December 2026; changes are uncommitted for review. The migration has not been executed against a database.

## Goal

Store supported languages for each team and show only the opened team's supported languages in the header language picker. Initially every team supports English (`en-GB`) and Norwegian Bokmål (`nb-NO`), with English as its default language.

## 1. Team data and defaults

- Add a supported language list to the team model in ProjectService and all eight services holding team copies.
- New teams start with `["en-GB", "nb-NO"]` and default language `en-GB`.
- Normalize known aliases to canonical codes, remove duplicates, and filter unknown entries.
- Missing, empty, or entirely invalid lists fall back to English and Norwegian.
- Always keep English available as the final fallback.
- A missing, invalid, or unavailable default language falls back to English.
- Initial defaults and the migration set English; ordinary reads and unrelated team updates must not repeatedly reset a valid saved default.
- This change does not add an administrator UI for editing the supported language list.

## 2. Separate language endpoint and permission

Add `GET /teamsettings/supportedLanguages` through Gateway, backed by ProjectService's `api/TeamSettings/supportedLanguages` route.

Example response:

```json
{
  "supportedLanguages": ["en-GB", "nb-NO"],
  "defaultLanguage": "en-GB"
}
```

- Return both values through this dedicated call; do not add the supported list to full or basic team settings responses.
- Keep the existing default language fields in existing settings contracts for compatibility.
- Resolve the team from the authenticated, authorized selected-team context. Do not trust an arbitrary team identifier supplied by the caller.
- Apply the same permission and authorization behavior as the existing team time zone call (`GET /teamsettings/time`). The existing requirement is `intowork.permissions.get`; the new `route.get.api-teamsettings-supportedLanguages` entry in `ProjectService/helm/projectservice/values.yaml` uses that same requirement.
- Preserve membership and selected-team access checks. A user must not obtain another team's settings through this endpoint without authorization.
- Add the endpoint query in its own file, following the existing query layout, with a private nested handler class as requested.
- Use the effective stored list and default, including the English fallback rules.
- Return not found for an absent team rather than fabricating a successful team response.
- The frontend uses English if the call fails, including an authorization failure; this must not bypass backend access control.

## 3. Persist and propagate team language settings

- ProjectService remains the source of team settings.
- Include supported languages alongside default language in `TeamCreated` and `TeamUpdated` integration events and every producer, including seed and republish paths.
- Update consumers in ResourcesService, Gateway, ActiveWorkService, AttendanceService, MaterialsService, HandoverService, InspectionsService, and NotificationService.
- Persist the list in each team's document, including repositories that use selective field updates.
- For older events without the supported language field, preserve a valid stored list. If no valid list exists, use the initial English and Norwegian list.
- Keep unknown incoming codes from entering the effective list; preserve the existing default-language compatibility behavior.
- Do not translate other services or implement background language selection as part of this change.

## 4. Direct migration for all team collections

Update the existing simple script under `oskfel-migrations/team-language/` to set both the supported list and English default directly on all teams.

| Collection | Default field | Supported list field |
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

- Confirm serialization conventions against each collection's code before implementation; match its existing casing.
- Set the list to `["en-GB", "nb-NO"]` and default to `en-GB` for every document, including teams currently using Norwegian as default.
- Use a straightforward collection list and `updateMany`; no modes and no Redis operations.
- Update the verification script and README to check and describe both fields.
- Do not execute the migration against a database as part of implementing the code.

## 5. Header picker and team changes

- Add a dedicated frontend service call for the language endpoint.
- Load it after the selected team resolves and reload it whenever the opened team changes.
- Use cancellation, such as `switchMap`, so a late response for the previous team cannot replace the current team's options.
- Clear previous-team options during a switch and use English while the new settings are unavailable.
- Build picker labels from the existing supported-language catalogue, filtered by the endpoint response.
- Retain the browser's selected language when the opened team supports it.
- Otherwise choose the team's valid default; if no valid choice exists, choose English.
- Reconcile the active UI language and subsequent `Accept-Language` headers with that decision. Reuse the existing language application/reload technique and prevent reload loops.
- A language decision falling back to English must not modify the team's persisted default.
- Keep subscriptions cleaned up and follow the repository's RxJS state patterns.

## 6. Verification and acceptance criteria

- New teams receive both supported languages and English as default.
- The migration updates all nine collections using their correct field names, with no Redis operations.
- The dedicated endpoint returns the opened team's supported list and effective default.
- Endpoint authorization matches the team time zone endpoint, including selected-team access enforcement.
- The supported list is not added to full or basic team settings responses.
- Team events carry and persist both fields across all service copies.
- Legacy events without the list preserve valid stored settings.
- Missing or invalid list entries, default values, and failed requests follow the documented fallbacks.
- The header offers English and Norwegian for initially configured teams and follows the returned list for the opened team.
- Switching teams cannot show stale options or apply a late response from a previous team.
- An unsupported browser language resolves to the team's valid default, then English; subsequent requests use the resulting active language.
- Run focused backend contract, mapping, persistence, event-handler, frontend picker, and team-switch tests, plus the relevant build/type checks.

## Delivery constraints

- Work in the existing repository folders; do not create worktrees.
- Leave implementation changes uncommitted for review unless instructed otherwise.
- Keep this plan and migration files local in the Oskfel repository, as previously requested.

## Implementation verification

- 365 focused backend tests passed across 14 test projects, covering model defaults, BSON casing, persistence, integration events, legacy events, mapping, the dedicated endpoint, and private handler discovery through MediatR.
- Seven focused browser tests passed using the installed Brave Chromium browser. They cover per-team picker options, supported selection, request cancellation, denied access, timeout, normalization, and avoiding repeated reloads.
- Frontend application TypeScript compilation passed.
- Both migration scripts passed JavaScript syntax checks. A local mock verified all nine collection updates, correct field casing, English defaults, and both supported languages; no database connection was used.
- The normal frontend test configuration is blocked by the existing missing `ValuationPeriod` type in `src/app/calculator/valuation/shared/valuation-summary.spec.ts`. The language tests passed using a temporary focused TypeScript configuration, which was removed afterward.
- Runtime authorization and deployment remain subject to the existing Gateway selected-team checks and deployment of the updated ProjectService route permission configuration. No live environment or database was changed.

## Review entry points

- `ProjectService/Intowork.Core/Queries/GetTeamSupportedLanguagesQuery.cs`: separate query with a private nested handler.
- `ProjectService/Intowork.Jobs.API/Controllers/TeamSettingsController.cs`: dedicated `supportedLanguages` endpoint.
- `ProjectService/helm/projectservice/values.yaml`: matching team time zone permission.
- `Frontend/src/app/shared/language/team-languages.service.ts`: selected-team loading, cancellation, language selection, and request failure fallback.
- `Frontend/src/app/template/header/language/language.component.ts`: header options from the opened team's response.
- `oskfel-migrations/team-language/2026-12-09_set_team_default_language_english.js`: direct update of all nine collections.
