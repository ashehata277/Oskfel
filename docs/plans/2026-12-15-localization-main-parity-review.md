# Localization and business feature parity review — 15 December 2026

The original review covered 18 rollout repositories. The expanded review includes the workflows behind develop-specific messages. Eight existing main PRs received changes. Their source commits matched Azure's merge checks, all eight checks succeeded, and all eight PRs were active with auto-complete enabled at verification time.

| Repository | Main PR | Commit | Scope |
| --- | --- | --- | --- |
| ResourcesService | [#13135](https://dev.azure.com/intoworksoftware/Intowork/_git/ResourcesService/pullrequest/13135) | 396c462 | Publish session revocation and permission invalidation events and expose LDF staff and absence queries |
| Gateway | [#13134](https://dev.azure.com/intoworksoftware/Intowork/_git/Gateway/pullrequest/13134) | 2414200 | Consume session revocation and permission invalidation events from Resources |
| ProjectService | [#13136](https://dev.azure.com/intoworksoftware/Intowork/_git/ProjectService/pullrequest/13136) | f064a215 | Support wage week changes, unique quotation and contract names, inspection section filters and valuation locks for operational group edits |
| ActiveWorkService | [#13269](https://dev.azure.com/intoworksoftware/Intowork/_git/ActiveWorkService/pullrequest/13269) | 906479b | Support inspection follow-ups, operational group edits and valuation locks, LDF ranges and scoped overdue queries |
| AttendanceService | [#13272](https://dev.azure.com/intoworksoftware/Intowork/_git/AttendanceService/pullrequest/13272) | 5dd4099 | Expose the LDF attendance query with localized date validation |
| InspectionsService | [#13278](https://dev.azure.com/intoworksoftware/Intowork/_git/InspectionsService/pullrequest/13278) | 440d2d7 | Support the inspection workflow, typed signatures, submission checks and follow-ups |
| InspectionsApp | [#13292](https://dev.azure.com/intoworksoftware/Intowork/_git/InspectionsApp/pullrequest/13292) | 592e4b7 | Add the inspection workflow and section filtering |
| Frontend | [#13133](https://dev.azure.com/intoworksoftware/Intowork/_git/Frontend/pullrequest/13133) | 185ded922 | Support wage week changes, quotation and contract validation, operational group edits and overdue work filters |

## Validation and deployment

The six .NET service test runs had no failures. Project skipped 10 tests and ActiveWork skipped 7. Both Angular applications and their test sources compiled. Browser workflows and live event delivery still require integration testing.

Coordinate Resources and Gateway deployment for session events, and Project and ActiveWork for valuation locks and operational group updates. Verify the new endpoints before enabling their UI flows. Preserve each branch's Edit Team layout. Mobile apps are outside this review.

This is a targeted port of the identified workflows. Unrelated develop history was excluded. The seven older team-language mirror PRs remain separate from the rollout.
