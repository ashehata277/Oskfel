# Localization rollout checklist

Plan: `docs/plans/2026-12-15-all-repositories-localization.md`. Brief: `docs/plans/2026-12-15-localization-rollout-brief.md`. Local only.

Started 2026-12-15. Legend: ☐ pending · ◐ in progress · ☑ done · ✗ blocked.

## Branch decisions

| Repo | Base → main | Integration → develop | Reason |
| --- | --- | --- | --- |
| ResourcesService, Gateway, Frontend | `codex/staff-email-verification` (existing, active PR to main) | `codex/staff-email-verification-develop` (active develop PR) | Owns request-language support, interceptor and forwarding test |
| ProjectService | `codex/team-default-language` | `codex/team-default-language-develop` | Existing team-language branches |
| Other affected backend/web repos | `codex/localization-rollout` (new from `origin/main`) | `codex/localization-rollout-develop` (new from `origin/develop`) | Request localization is independent of the open `team-default-language-mirrors` projection PRs, which stay separate |

Implementation decision: each service owns only the localization helpers and catalogs it needs. Intentional code duplication is accepted. No shared localization package, pipeline registration, feed publishing or later package adoption is required.

## Per-repository status

| Repo | Impl | Tests base | -develop merged + tests | Pushed | PR main | PR develop | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CommonLibs | excluded by user | — | — | — | abandoned #13261 | abandoned #13262 | Auto-complete disabled. No localization package publishing or adoption. |
| Gateway | ☑ | ☑ 606/606 (405 before) | ☑ fa9837e, 646/646 (453 before) | ☑ | ☑ [13134](https://dev.azure.com/intoworksoftware/Intowork/_git/Gateway/pullrequest/13134) updated | ☑ [13265](https://dev.azure.com/intoworksoftware/Intowork/_git/Gateway/pullrequest/13265) | Base e085f9e. 11 keys. Forwarding proven for 10 route families incl. uploads/SignalR; Ocelot 401/403/404/502 are bodyless (nothing to translate); no route caching; no outbound HTTP. OcelotConfigValidator change not needed. |
| ResourcesService | ☑ | ☑ 1607 | ☑ 1659 | ☑ | [13135](https://dev.azure.com/intoworksoftware/Intowork/_git/ResourcesService/pullrequest/13135) | [13268](https://dev.azure.com/intoworksoftware/Intowork/_git/ResourcesService/pullrequest/13268) | Base bc01c5a; integration a143f0c. |
| ProjectService | ☑ | ☑ 3546, 10 skipped | ☑ 3648, 10 skipped | ☑ | [13136](https://dev.azure.com/intoworksoftware/Intowork/_git/ProjectService/pullrequest/13136) | [13271](https://dev.azure.com/intoworksoftware/Intowork/_git/ProjectService/pullrequest/13271) | Base 93cc1ee8; integration 30565d65. Published API contains both Norwegian catalogs. Quotation labels prepared, background English. |
| PermissionsService | ☑ | ☑ 337/337 (182 before) | ☑ 39a5f2f, 337/337 | ☑ | ☑ [13263](https://dev.azure.com/intoworksoftware/Intowork/_git/PermissionsService/pullrequest/13263) | ☑ [13264](https://dev.azure.com/intoworksoftware/Intowork/_git/PermissionsService/pullrequest/13264) | Base 5d60fa1. 11+10 keys. Develop merge brings main's stable CommonLibs versions (Bootstrap 2.1.9, Data 2.4.2) over develop's alphas. No outbound clients/templates; no Teams projection (future lookup must be designed). |
| CustomerService | ☑ | ☑ 492 | ☑ 492 | ☑ | [13266](https://dev.azure.com/intoworksoftware/Intowork/_git/CustomerService/pullrequest/13266) | [13267](https://dev.azure.com/intoworksoftware/Intowork/_git/CustomerService/pullrequest/13267) | Base 1395a8f; integration 89e082a. |
| ActiveWorkService | ☑ | ☑ 518 | ☑ 793, 11 skipped | ☑ | [13269](https://dev.azure.com/intoworksoftware/Intowork/_git/ActiveWorkService/pullrequest/13269) | [13270](https://dev.azure.com/intoworksoftware/Intowork/_git/ActiveWorkService/pullrequest/13270) | Base 051f079; integration 8170a6a. Publish artifacts checked; develop-specific notification titles preserved and range errors localized. |
| AttendanceService | ☑ | ☑ 940 | ☑ 977 | ☑ | [13272](https://dev.azure.com/intoworksoftware/Intowork/_git/AttendanceService/pullrequest/13272) | [13273](https://dev.azure.com/intoworksoftware/Intowork/_git/AttendanceService/pullrequest/13273) | Base bf9538d; integration c537ddb. Published API/background satellites checked; reminders remain explicitly English. |
| MaterialsService | ☑ | ☑ 719 | ☑ 736 | ☑ | [13274](https://dev.azure.com/intoworksoftware/Intowork/_git/MaterialsService/pullrequest/13274) | [13275](https://dev.azure.com/intoworksoftware/Intowork/_git/MaterialsService/pullrequest/13275) | Base 82c98e2; integration 855bebf. Published API satellites checked; background remains English. |
| HandoverService | ☑ | ☑ 662 | ☑ 686 | ☑ | [13276](https://dev.azure.com/intoworksoftware/Intowork/_git/HandoverService/pullrequest/13276) | [13277](https://dev.azure.com/intoworksoftware/Intowork/_git/HandoverService/pullrequest/13277) | Report catalogs and HTML keys prepared. API/background publish satellites checked; background remains explicitly English. |
| InspectionsService | ☑ | ☑ 474 | ☑ 529 | ☑ | [13278](https://dev.azure.com/intoworksoftware/Intowork/_git/InspectionsService/pullrequest/13278) | [13279](https://dev.azure.com/intoworksoftware/Intowork/_git/InspectionsService/pullrequest/13279) | Report catalogs and HTML keys prepared; develop-only signature/email validation localized. API/background satellites checked; background remains English. |
| SafetySuiteService | ☑ | ☑ 1418 | ☑ 1418 | ☑ | [13280](https://dev.azure.com/intoworksoftware/Intowork/_git/SafetySuiteService/pullrequest/13280) | [13281](https://dev.azure.com/intoworksoftware/Intowork/_git/SafetySuiteService/pullrequest/13281) | Request errors and structured validation fields localized. |
| ForecastingService | ☑ | ☑ 61 | ☑ 61 | ☑ | [13282](https://dev.azure.com/intoworksoftware/Intowork/_git/ForecastingService/pullrequest/13282) | [13283](https://dev.azure.com/intoworksoftware/Intowork/_git/ForecastingService/pullrequest/13283) | Request culture and generic errors localized. |
| GafferService | ☑ | ☑ 284 | ☑ 284 | ☑ | [13284](https://dev.azure.com/intoworksoftware/Intowork/_git/GafferService/pullrequest/13284) | [13285](https://dev.azure.com/intoworksoftware/Intowork/_git/GafferService/pullrequest/13285) | Per-request language forwarding and localized assistant responses. |
| NotificationService | ☑ | ☑ 77 | ☑ 88 | ☑ | [13286](https://dev.azure.com/intoworksoftware/Intowork/_git/NotificationService/pullrequest/13286) | [13287](https://dev.azure.com/intoworksoftware/Intowork/_git/NotificationService/pullrequest/13287) | Request localization ready; producer payloads and background language unchanged. |
| Frontend | ☑ | ☑ 48 | ☑ 48 | ☑ | [13133](https://dev.azure.com/intoworksoftware/Intowork/_git/Frontend/pullrequest/13133) | [13294](https://dev.azure.com/intoworksoftware/Intowork/_git/Frontend/pullrequest/13294) | Brave Headless interceptor tests. Existing local environment toggle preserved, unstaged. |
| CustomerApp | ☑ | ☑ production build + interceptor checks | ☑ production build + interceptor checks | ☑ | [13288](https://dev.azure.com/intoworksoftware/Intowork/_git/CustomerApp/pullrequest/13288) | [13289](https://dev.azure.com/intoworksoftware/Intowork/_git/CustomerApp/pullrequest/13289) | Request language on application API calls. |
| HandoverApp | ☑ | ☑ production build + interceptor checks | ☑ production build + interceptor checks | ☑ | [13290](https://dev.azure.com/intoworksoftware/Intowork/_git/HandoverApp/pullrequest/13290) | [13291](https://dev.azure.com/intoworksoftware/Intowork/_git/HandoverApp/pullrequest/13291) | Request language on application API calls. |
| InspectionsApp | ☑ | ☑ production build + interceptor checks | ☑ production build + interceptor checks | ☑ | [13292](https://dev.azure.com/intoworksoftware/Intowork/_git/InspectionsApp/pullrequest/13292) | [13293](https://dev.azure.com/intoworksoftware/Intowork/_git/InspectionsApp/pullrequest/13293) | Request language on application API calls. |
| BatonApp / native mobile | excluded | — | — | — | — | — | User explicitly excluded mobile apps; no rollout changes or PRs. Existing user work preserved. |
| Deployments | ☑ audit, no change | — | — | — | — | — | Repo holds only registry purge scripts and RBAC; publish happens in each service Dockerfile (`dotnet publish`, satellites included by default). All .NET images are `mcr.microsoft.com/dotnet/aspnet:10.0` (non-chiseled, ICU present); no `InvariantGlobalization`/`SatelliteResourceLanguages` anywhere, so `nb-NO` cultures resolve in containers. |
| OcelotConfigValidator | ☑ audit, no change unless Gateway finds header transforms | — | — | — | — | — | Only checks JSON shape and duplicate routes; `master` only, no develop. |
| FrameworkCache (Report API) | ☑ audit, not affected | — | — | — | — | — | No caching of localized text (no memory/distributed/output cache) and no shared HTTP infrastructure. Its own API errors ("Invalid JobId", "Missing url") stay English — outside the plan's audit-only scope; noted as follow-up. |
| Oskfel root / oskfel-migrations | local only | — | — | never | — | — | Reset migration not run |
| Prototype / template | excluded | — | — | — | — | — | Nonproduction |

## Test log

Backend suites passed on both variants; the existing integration-dependent skips remain. Web client production builds and interceptor checks passed on both variants; Frontend has 48 passing Brave Headless interceptor tests on each variant. No staging acceptance test or database migration was run.

Final develop audit localized branch-specific validation in ActiveWork, Attendance, Project and Inspections without moving develop features into main-target branches.

The 36 service/web rollout PRs retain auto-complete. CommonLibs package PRs #13261/#13262 are abandoned with auto-complete disabled. Both branch variants across all 18 affected repositories were checked: no shared localization package references; local implementations are present. Existing test results remain valid because no service code changed for this decision.

Background language activation is deliberately deferred: prepared email/report keys render English until team-default-language selection is activated in a later task. Request localization never falls back to the team default.

## Follow-up deep audit

See [15 December deep audit](2026-12-15-localization-deep-audit.md) for checks across 36 branches, fixes pushed, test results, and remaining deployment verification.
