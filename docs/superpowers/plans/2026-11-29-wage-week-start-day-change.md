# Change Wage Week Start Day (BAT-2697) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an admin change a team's wage week start day from the settings page while the team has no wages, with ProjectService alone deciding whether the change is allowed.

**Architecture:** ProjectService already knows whether a team has wages: every wage record Attendance creates or deletes sends `ProjectFirstWageCreated`, which ProjectService replays into `Job.ContractPerformanceSettings.FirstWageDate` on the `Jobs:Jobs` read model (`Job.cs:1528-1532`; cleared to null when a project's last wage record is deleted, `FirstWageRecordEventService.PublishFirstProjectWageDateAfterDeletionAsync`). One ProjectService guard — "any job in the team has a `FirstWageDate`" — backs both a new GET (so the UI shows the lock) and a new PUT (which refuses the change). The change itself rides the existing `TeamUpdated` event, which Attendance and Resources already consume; Attendance already recalculates weekly wages when `StartDay` differs (`TeamUpdatedHandler.cs:117`). No AttendanceService or Gateway code changes.

**Tech Stack:** .NET / MediatR / MongoDB (ProjectService); Angular NgModule app (Frontend).

**Spec:** [BAT-2697](https://oskfel.atlassian.net/browse/BAT-2697) plus the decisions in this session: validation lives in ProjectService; "wages created" locks the field.

## Global Constraints

- **Locked** = at least one `Jobs:Jobs` document with `TeamName == team` and `ContractPerformanceSettings.FirstWageDate != null` (any job state, archived included). Computed in ProjectService only; the Frontend never derives it.
- The lock follows the data: if every wage record for the team is deleted, the field unlocks again.
- Rejection: `CommandFailureReasons.DataConflict` (→ 409, plain-text body) with message `Wage week start day cannot be changed after wages have been created`.
- New C# classes use primary constructors. No code comments in new or changed code.
- Every new UI string is a translation key in BOTH `src/i18n/en-GB.json` and `src/i18n/nb-NO.json`, same position; `npm run check:i18n` passes.
- Branches (per branch-flow memory): `feature/1.6.0/change-wage-week-start` cut from `main` in ProjectService and Frontend; `-develop` twin at integration time. Never in the Oskfel root repo.
- ProjectService tests: xUnit v3 (MTP runner), Moq, FluentAssertions.

## Review Focus

1. **Wage created between the check and the write** — a seconds-wide race; accepted. The PUT re-checks the guard inside its handler immediately before the update, never trusting the GET. Test in Task 2: guard true → 409, repo never called.
2. **Teams whose wages predate `ProjectFirstWageCreated`** would read as unlocked. Task 3 compares the guard's answer with Attendance's own data on dev and prod-like data before release.
3. **Selecting the day already set** must not publish `TeamUpdated` (needless Attendance recalculation). Test in Task 2.
4. **Admin cancels the confirm dialog or the PUT fails** — select reverts to the saved day without dirtying the page form. Test in Task 4.
5. **Main settings Save** must not change `StartDay` by another route — `TeamsRepo.UpdateTeamAsync` (`TeamsRepo.cs:189-191`) and `EditTeamAsync` keep ignoring it. Reviewer confirms neither method gained a `WageSettings.StartDay` set; Task 5 checks it end to end.

---

### Task 1: ProjectService — the guard

**Files:**
- Modify: `ProjectService/Intowork.Core/Repositories/IJobsRepo.cs`, `JobsRepo.cs`
- Create: `ProjectService/Intowork.Core/Services/WageWeekStartDayGuard.cs` (+ `IWageWeekStartDayGuard`), registered in ProjectService DI beside the other `Intowork.Core` services
- Test: `ProjectService/Intowork.Core.Tests/Services/WageWeekStartDayGuardTests.cs`

**Interfaces:**
- Produces: `Task<bool> IJobsRepo.AnyJobWithWagesAsync(string teamName, CancellationToken)` — `Find(TeamName == teamName && ContractPerformanceSettings.FirstWageDate != null).Limit(1)`; uses the existing `TeamName_1_JobId_1` prefix.
- Produces: `Task<bool> IWageWeekStartDayGuard.IsLockedAsync(string teamName, CancellationToken)`.

- [ ] **Step 1: Write failing tests** — `IsLockedAsync_TeamHasJobWithWages_ReturnsTrue`, `IsLockedAsync_NoJobWithWages_ReturnsFalse` (mock `IJobsRepo`).
- [ ] **Step 2: Run** `dotnet test --project ProjectService/Intowork.Core.Tests -- --filter-class "*WageWeekStartDayGuardTests"` — FAIL (compile).
- [ ] **Step 3: Implement** the repo method and the guard.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(BAT-2697): guard for changing the wage week start day`

### Task 2: ProjectService — GET and PUT endpoints

**Files:**
- Create: `ProjectService/Intowork.Core/Queries/GetWageWeekStartDayQuery.cs`, `ProjectService/Intowork.Core/Handlers/QueryHandlers/GetWageWeekStartDayHandler.cs`
- Create: `ProjectService/Intowork.Core/Commands/UpdateWageWeekStartDayCommand.cs`, `ProjectService/Intowork.Core/Handlers/CommandHandlers/UpdateWageWeekStartDayHandler.cs`
- Create: `ProjectService/Intowork.Core/Models/Api/WageWeekStartDayModel.cs`, `UpdateWageWeekStartDayRequest.cs`
- Modify: `ProjectService/Intowork.Core/Repositories/ITeamsRepo.cs`, `TeamsRepo.cs`
- Modify: `ProjectService/Intowork.Jobs.API/Controllers/TeamSettingsController.cs` (two actions beside `UpdateSettings`)
- Modify: `ProjectService/helm/projectservice/values.yaml` beside line 192: `route.get.api-teamsettings-wageWeekStartDay: intowork.teamsettings.write` and `route.put.api-teamsettings-wageWeekStartDay: intowork.teamsettings.write`
- Test: `ProjectService/Intowork.Core.Tests/Handlers/QueryHandlers/GetWageWeekStartDayHandlerTests.cs`, `ProjectService/Intowork.Core.Tests/Handlers/CommandHandlers/UpdateWageWeekStartDayHandlerTests.cs`

**Interfaces:**
- Consumes: `IWageWeekStartDayGuard.IsLockedAsync` (Task 1).
- Produces: `Task ITeamsRepo.UpdateWageWeekStartDayAsync(IClientSessionHandle session, string teamName, DayOfWeek startDay, CancellationToken)` — sets only `WageSettings.StartDay`.
- Produces: `record GetWageWeekStartDayQuery(string TeamName) : IRequest<WageWeekStartDayModel?>`; `WageWeekStartDayModel { DayOfWeek StartDay; bool Locked; }` (`StartDay` falls back to `DayOfWeek.Friday` when the team has none, matching `DataSeeder.cs:118`).
- Produces: `record UpdateWageWeekStartDayCommand(string TeamName, ObjectId PerformerId, DayOfWeek StartDay) : IRequest<CommandResult<bool>>`.
- Produces: `GET api/TeamSettings/wageWeekStartDay` → `200 { "startDay": "Friday", "locked": false }` / `404`; `PUT api/TeamSettings/wageWeekStartDay` body `{ "startDay": "Monday" }` → `202` / `409` text / `404`.

- [ ] **Step 1: Write failing tests** (mocks as in `UpdateTeamSettingsHandlerGeofenceTests.cs`):
  - Query: `Handle_ReturnsStartDayAndLockFromGuard` (team `Monday`, guard true → `{ Monday, true }`); `Handle_TeamWithoutStartDay_ReturnsFriday`; `Handle_UnknownTeam_ReturnsNull`.
  - Command: `Handle_Unlocked_UpdatesStartDayAndPublishesTeamUpdated` (team `Friday` → `Monday`; repo called with `DayOfWeek.Monday`; one outbox `InsertOneAsync` with `TeamUpdated`; commit). `Handle_Locked_ReturnsDataConflict` (message equals Global Constraints text; repo and outbox never called). `Handle_SameDay_SucceedsWithoutTeamUpdated`. `Handle_UnknownTeam_ReturnsModelNotFound`.
- [ ] **Step 2: Run** `dotnet test --project ProjectService/Intowork.Core.Tests -- --filter-class "*WageWeekStartDay*"` — FAIL (compile).
- [ ] **Step 3: Implement.** Command handler (primary constructor: `ITeamsRepo`, `IWageWeekStartDayGuard`, `IDbContext`, `IOutboundIntegrationEventsRepo`, `ILogger<>`): get team → not found → same day → `IsLockedAsync` → session + transaction → `UpdateWageWeekStartDayAsync` → re-read team → `TeamUpdated.FromTeam(team, performerId.ToString())` → outbox insert → commit; abort and rethrow on exception. Controller actions use `TeamName` / `StaffMemberOid` and `HandleCommandFailure` like `UpdateSettings`; GET returns `NotFound()` on null.
- [ ] **Step 4: Run** the filter — PASS; then the full `Intowork.Core.Tests` and `Intowork.Jobs.API.Tests` — no new failures.
- [ ] **Step 5: Commit** `feat(BAT-2697): endpoints to read and change the wage week start day, locked once wages exist`

### Task 3: Check the lock against real data

No code; a release gate for Review Focus 2.

- [ ] **Step 1:** On dev (and a prod-like copy if available), list teams with any `Attendance:WageRecords` (`distinct("TeamName")`).
- [ ] **Step 2:** List teams with any `Jobs:Jobs` where `ContractPerformanceSettings.FirstWageDate != null`.
- [ ] **Step 3:** Every team in Step 1 must be in Step 2. If any is missing, stop and raise it: those jobs need `ProjectFirstWageCreated` replayed (a one-off backfill task added to this plan) before release.
- [ ] **Step 4:** Record the counts in the BAT-2697 ticket.

### Task 4: Frontend — show the lock and change the day

**Files:**
- Modify: `Frontend/src/app/shared/team-settings.service.ts` (beside `updateTeamSettings`, line 88)
- Modify: `Frontend/src/app/shared/team-settings.ts` (add `WageWeekStartDay` interface)
- Modify: `Frontend/src/app/pricing/pricing-config/pricing-config.component.ts` (control at line 1939) and `.html` (lines 1135-1149)
- Modify: `Frontend/src/i18n/en-GB.json`, `Frontend/src/i18n/nb-NO.json` (beside `pricing.config.changing-it-re-cuts-every`)
- Test: `Frontend/src/app/shared/team-settings.service.spec.ts`; `pricing-config.component.spec.ts` if it has a working harness (otherwise note it and cover by Task 5's manual check)

**Interfaces:**
- Consumes: Task 2's GET and PUT.
- Produces: `interface WageWeekStartDay { startDay: DayOfWeek; locked: boolean }`; `TeamSettingsService.getWageWeekStartDay(): Observable<WageWeekStartDay>`; `TeamSettingsService.updateWageWeekStartDay(startDay: DayOfWeek): Observable<void>`.
- New keys (en-GB copy; translate for nb-NO):
  - `pricing.config.wage-week-start-locked`: "Locked because wages have already been created for this team."
  - `pricing.config.wage-week-start-confirm-title`: "Change wage week start?"
  - `pricing.config.wage-week-start-confirm-message`: "Wage weeks will start on {{day}}. Every week is re-cut, so a day near the boundary can move to the next week."
  - `pricing.config.wage-week-start-saved`: "Wage week now starts on {{day}}."

- [ ] **Step 1: Write failing tests** — service: GET and PUT hit `…/TeamSettings/wageWeekStartDay`, PUT body `{ startDay }`. Component: control disabled when `locked` is true and enabled when false (from the GET, never from `settings`); change + dialog cancel → value back to the saved day and the page's unsaved-changes flag unchanged; 409 → value reverted and the plain-text `error.error` shown via `notify`.
- [ ] **Step 2: Run** `npx ng test --include='src/app/shared/team-settings.service.spec.ts' --watch=false` (Karma via Brave — see local-check-workarounds memory) — FAIL.
- [ ] **Step 3: Implement.** On load, call `getWageWeekStartDay()`; set the control's value and enabled state from it with `{ emitEvent: false }`. `valueChanges` → `shared-pricing/confirm-dialog` with the confirm keys → on confirm `updateWageWeekStartDay`, then update the saved value, `settings.wageSettings.startDay`, and toast `…-saved`; on cancel or error `setValue(saved, { emitEvent: false })`. Exclude the control from the page's dirty tracking. Template: an extra `nm-hint` with `…-locked` when locked.
- [ ] **Step 4: Run** the specs — PASS; `npm run check:i18n`; `npx ng build > /tmp/build.log 2>&1; echo $?` → `0`; `npx prettier --write` on touched files.
- [ ] **Step 5: Commit** `feat(BAT-2697): change the wage week start day from team settings while no wages exist`

### Task 5: End-to-end check and integration

- [ ] On a dev team with no wage records: change Friday → Monday; `Jobs:Teams` and `Attendance:Teams` both show Monday and the wage screen's columns start on Monday.
- [ ] Clock someone in and out on that team's project so a wage record is created; reload settings — select disabled with the locked hint; a direct `PUT` returns 409 with the Global Constraints message.
- [ ] Delete that wage record; reload — field is editable again.
- [ ] Change another setting on the page and press the main Save; `StartDay` is unchanged in `Jobs:Teams`.
- [ ] Merge each base branch into its `-develop` twin, merge `origin/develop` in, run the same checks, open PRs `-develop → develop` in ProjectService and Frontend. Release ProjectService before Frontend.
- [ ] Update BAT-2697 with the lock definition and raise Simon's follow-up (changing the day after wages exist needs a start-day history), linking BAT-2747.
