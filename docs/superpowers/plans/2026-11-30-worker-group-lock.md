# Worker Group Lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ProjectService refuses to change or delete a worker group while any non-archived staff member is assigned to it, and the settings page shows that lock from ProjectService's answer.

**Architecture:** ProjectService already keeps a staff projection (`Jobs:StaffMemberStatuses`) fed by ResourcesService's status events. We add `WorkerGroupId` and `Archived` to it and feed `WorkerGroupId` from the existing `StaffMemberCreatedEvent` and `StaffMemberMetaUpdatedEvent`. One guard, `IWorkerGroupLockGuard`, turns the projection into "locked group ids". `UpdateTeamSettingsHandler` checks it before saving, and a new GET exposes it to the UI. For staff who already exist, ResourcesService publishes a one-time `StaffMemberWorkerGroupSyncedEvent` per staff member on startup, and ProjectService consumes it. AttendanceService does not change.

**Tech Stack:** .NET (MediatR, MongoDB, Azure Service Bus, xUnit v3 + Moq + FluentAssertions), Angular (Karma via Brave).

**Spec:** the user's request on 2026-11-30, which adds to BAT-2697 on the same PRs (ProjectService 12697, Frontend 12698):
- Lock change and delete of a worker group only while workers are assigned to it.
- A worker moved to another group frees the old group (if no one else is in it).
- A deleted worker frees the group. In ResourcesService, "delete" is **archive** (`PUT staff/{id}/archive`), and there is no hard delete.
- A deactivated worker still holds the group.

## Global Constraints

- The lock is decided only in ProjectService. The UI never works it out from the staff list.
- A group counts as assigned when there is a `StaffMemberStatus` with `TeamName == team && WorkerGroupId == groupId && Archived != true`. `IsInactive` is ignored, so deactivated workers still count.
- Restoring an archived worker locks the group again.
- 409 `DataConflict` messages:
  - "Worker group '{name}' cannot be deleted while workers are assigned to it"
  - "Wage settings of worker group '{name}' cannot be changed while workers are assigned to it"
- There is one new integration event, `StaffMemberWorkerGroupSyncedEvent` (ResourcesService → ProjectService), used only for the backfill. Nothing changes in AttendanceService.
- C# primary constructors for new classes, no code comments, i18n in en-GB and nb-NO.
- Same branches (`feature/1.6.0/change-wage-week-start` → `-develop`) and same PRs.

## Decisions

1. **Only wage-related fields are locked** (confirmed by the user on 2026-11-30). The list is the one AttendanceService already uses in `WorkerGroup.GetEqualityComponents` (`AttendanceService/Intowork.Attendance.Core/Data/Models/Team.cs:113-128`), which decides whether a `TeamUpdated` triggers a wage recalculation:
   - `DailyRateSettings` and `HourlyRateSettings`
   - `PriceWork` and `UseProjectStartTime`
   - `WeekdayTimeDefault`, `WeekendSatDayTimeDefault` and `WeekendSunDayTimeDefault`
   - `BonusSettings` and `MultiSiteSettings`
   - `ApplyHoursRules`
   - `StartDaySettings` and `EndDaySettings`

   `Name` and `IsYard` stay editable on an assigned group. Delete is always locked while workers are assigned. Adding a new group, or editing a group with no workers, is always allowed.
2. **Backfill by events (confirmed by the user on 2026-11-30).** No database script. ResourcesService publishes one `StaffMemberWorkerGroupSyncedEvent` per existing staff member, once, on startup, and ProjectService consumes it (Tasks 5a and 5b).

## Review Focus

1. **Events out of order.** A late status event must not wipe a newer `WorkerGroupId`, and a late meta event must not wipe a newer `Archived`. Each part keeps its own timestamp (`Updated` for status, `WorkerGroupUpdated` for the group). Test it in Task 1.
2. **Meta update with `WorkerGroupId` null** (worker taken out of every group). This must clear the field, which frees the group. Test it in Task 2.
3. **Existing staff before the sync** have no `WorkerGroupId`, so every group shows as free until ResourcesService's sync events arrive. ProjectService must be deployed first (see Task 7), and the dev check in Task 5b confirms it.
4. **Saving settings with an assigned group unchanged but listed in a different order.** This must not count as a change. Compare by `Id`, not by position. Test it in Task 3.
5. **A request group with a null `Id`** is a new group, never a change to an existing one. Test it in Task 3.

---

### Task 1: Projection fields and status handlers

**Files:**
- Modify: `Intowork.Core/Models/Data/StaffMemberStatus.cs`. Add `string WorkerGroupId`, `bool Archived`, `DateTime? WorkerGroupUpdated`.
- Modify: `Intowork.Core/Repositories/IStaffMemberStatusRepo.cs`, `StaffMemberStatusRepo.cs`.
- Modify: `Intowork.Jobs.BackgroundService/Events/IntegrationEventHandlers/StaffMemberStatusHandlerBase.cs`. Pass `archived` through to the repo.
- Modify: `Intowork.Core/Repositories/DbContext.cs`. Add an index on `{TeamName, WorkerGroupId}`.
- Test: `Intowork.Core.Tests/Repositories/StaffMemberStatusRepoTests.cs`, `Intowork.Jobs.BackgroundService.Tests/Events/IntegrationEventHandlers/StaffMemberStatusHandlersTests.cs`.

**Interfaces:**
- Produces:
  - `SetInactiveStateAsync(session, staffMemberId, teamName, email, bool isInactive, bool archived, DateTime eventDate, token)`. Existing callers gain `archived`.
  - `Task SetWorkerGroupAsync(IClientSessionHandle session, string staffMemberId, string teamName, string workerGroupId, DateTime eventDate, CancellationToken token)`. It upserts and skips when the stored `WorkerGroupUpdated > eventDate`.
  - `Task<HashSet<string>> GetAssignedWorkerGroupIdsAsync(string teamName, CancellationToken token)`. It returns the distinct non-null `WorkerGroupId` where `Archived != true`.

- [ ] Tests:
  - `Archive_sets_archived_and_keeps_worker_group`
  - `Deactivate_keeps_group_assigned`: `GetAssignedWorkerGroupIdsAsync` still returns the group.
  - `Older_worker_group_event_is_ignored`
  - `Status_event_does_not_touch_worker_group`
- [ ] Run them and confirm they fail.
- [ ] Implement.
- [ ] Run the Core and Background test projects and confirm they pass.
- [ ] Commit `BAT-2697: track worker group and archive state on staff projection`.

### Task 2: Consume created and meta-updated events

**Files:**
- Create: `Intowork.Jobs.BackgroundService/Events/IntegrationEvents/StaffMemberCreatedEvent.cs` and `StaffMemberMetaUpdatedEvent.cs`. Each has only `StaffMemberId`, `TeamName`, `WorkerGroupId`, `Active`. Namespace is `Intowork.Events`, the same as the existing copies, so the topic name matches.
- Create: `.../IntegrationEventHandlers/StaffMemberWorkerGroupHandler.cs`. It handles both events with the same idempotency/session pattern as `StaffMemberStatusHandlerBase`, using `CreationDate` as `eventDate`.
- Modify: `Extensions/JobsBackgroundServiceCollectionExtensions.cs` (health check topics and DI) and `Extensions/JobsBackgroundEventBusExtensions.cs` (Subscribe).
- Modify: the helm values for the background service, if subscriptions are listed there. Check where `StaffMemberArchivedEvent` appears and mirror it.
- Test: `StaffMemberWorkerGroupHandlerTests.cs`.

- [ ] Tests:
  - `Created_sets_worker_group`
  - `MetaUpdated_moves_worker_to_new_group`: the old group is no longer in the assigned set.
  - `MetaUpdated_with_null_group_clears_it`
  - `Already_handled_event_is_skipped`
- [ ] Run them and confirm they fail.
- [ ] Implement.
- [ ] Run them and confirm they pass.
- [ ] Commit `BAT-2697: project staff worker group from Resources events`.

### Task 3: Guard and settings save check

**Files:**
- Create: `Intowork.Core/Services/IWorkerGroupLockGuard.cs` and `WorkerGroupLockGuard.cs` (primary constructor over `IStaffMemberStatusRepo`).
- Modify: `Intowork.Core/Handlers/CommandHandlers/UpdateTeamSettingsHandler.cs`. The check runs after `existingTeam` is loaded and before `UpdateTeamAsync`.
- Modify: `Intowork.Jobs.API/Extensions/JobsServiceCollectionExtensions.cs`. Register the guard and `IStaffMemberStatusRepo` in the API if it isn't there yet.
- Test: `WorkerGroupLockGuardTests.cs`, `UpdateTeamSettingsHandlerWorkerGroupLockTests.cs` (copy the mock setup from `UpdateTeamSettingsHandlerGeofenceTests.cs`).

**Interfaces:**
- Produces: `Task<HashSet<string>> GetLockedIdsAsync(string teamName, CancellationToken token)`.
- Change detection: for each existing group whose `Id` is in the locked set:
  - It is missing from `request.WageSettings.WorkerGroups`, which means delete.
  - Any wage field differs from the mapped request group, which means change. The comparison is `WorkerGroup.WageFieldsEqual(WorkerGroup other)` on `Intowork.Core/Models/Data/Team.cs` and compares the BSON of exactly the 13 fields under Decisions §1. A new wage field must be added there.
  - A request with `WageSettings == null` is not a change.
  - The 409 message for a change names the group: "Wage settings of worker group '{name}' cannot be changed while workers are assigned to it".

- [ ] Tests:
  - `Deleting_assigned_group_returns_conflict`
  - `Changing_wage_field_of_assigned_group_returns_conflict`, as a theory with one case per wage field
  - `Renaming_assigned_group_succeeds`
  - `Toggling_IsYard_on_assigned_group_succeeds`
  - `Deleting_group_with_only_archived_workers_succeeds`
  - `Reordered_groups_are_not_a_change`
  - `New_group_and_unassigned_edit_succeed`
  - `No_wage_settings_skips_check`
  - For each conflict test, assert that `UpdateTeamAsync` is never called and no outbox insert happens.
- [ ] Run them and confirm they fail.
- [ ] Implement.
- [ ] Run Core tests and confirm they pass.
- [ ] Commit `BAT-2697: block change or delete of worker groups with assigned workers`.

### Task 4: GET endpoint for the UI

**Files:**
- Create: `Intowork.Core/Queries/GetWorkerGroupLocksQuery.cs`, `Handlers/QueryHandlers/GetWorkerGroupLocksHandler.cs`, `Models/Api/WorkerGroupLocksModel.cs` (`List<string> LockedIds`).
- Modify: `Intowork.Jobs.API/Controllers/TeamSettingsController.cs`. Add `[HttpGet("workerGroupLocks")]`.
- Modify: `helm/projectservice/values.yaml`. Add `route.get.api-teamsettings-workerGroupLocks: intowork.teamsettings.write`, next to the wageWeekStartDay routes.
- Test: the handler test, plus a controller test in `TeamSettingsControllerTests.cs`.

**Contract:** `GET api/TeamSettings/workerGroupLocks` returns `{ "lockedIds": ["…"] }`.

- [ ] Tests.
- [ ] Run them and confirm they fail.
- [ ] Implement.
- [ ] Run API tests and confirm they pass.
- [ ] Commit.

### Task 5a: ResourcesService publishes a sync event for existing staff

Repo: **ResourcesService** (new branch `feature/1.6.0/change-wage-week-start` from `main`, plus `-develop`, and a third PR into `develop`).

**Files:**
- Create: `Intowork.Resources.Core/Events/Integration/StaffMemberWorkerGroupSyncedEvent.cs` with `StaffMemberId`, `TeamName`, `WorkerGroupId`, `Active`, `Archived`. It is a new event so Attendance and other `StaffMemberMetaUpdatedEvent` consumers don't recalculate or rewrite anything.
- Create: `Intowork.Resources.Core/ServiceWorkers/StaffWorkerGroupSyncStartupService.cs` (`IHostedService`, primary constructor), registered next to `HRJobStartupService` in `Intowork.Resources.Background/Extensions/ResourcesBackgroundServiceCollectionExtensions.cs`. On start it:
  1. Claims the run by inserting `{ _id: "staff-worker-group-sync-v1" }` into a new `Resources:DataSyncs` collection. A duplicate key means another pod or an earlier start already ran it, so it stops.
  2. Reads every staff member (`_id`, `TeamName`, `WorkerGroupId`, `Active`, `Archived`) team by team.
  3. For each team, inserts one `StaffMemberWorkerGroupSyncedEvent` per staff member into the outbox with `IOutboundIntegrationEventsRepo.InsertManyAsync` in one transaction. The existing `IntegrationEventPublishService` sends them.
  4. If a team fails, deletes the claim, so the next start retries. Teams already sent are harmless to resend, because ProjectService's handler is idempotent.
- Modify: `IStaffMemberRepo`/`StaffMemberRepo`. Add `Task<List<string>> GetTeamNamesAsync(CancellationToken)` and `Task<List<StaffMember>> GetAllForTeamRawAsync(string teamName, CancellationToken)`, or reuse an existing method if one already returns every staff member including archived ones.
- Modify: `Intowork.Resources.Core/Data/Repositories/DbContext.cs` to add the `Resources:DataSyncs` collection.
- Test: `StaffWorkerGroupSyncStartupServiceTests.cs`:
  - `Publishes_one_event_per_staff_member_including_archived_and_inactive`
  - `Does_nothing_when_already_claimed`
  - `Releases_claim_when_a_team_fails`

- [ ] Tests.
- [ ] Run them and confirm they fail.
- [ ] Implement.
- [ ] Run Core and Background tests and confirm they pass.
- [ ] Commit `BAT-2697: publish worker group sync events for existing staff`.

### Task 5b: ProjectService consumes the sync event

**Files:**
- Create: `Intowork.Jobs.BackgroundService/Events/IntegrationEvents/StaffMemberWorkerGroupSyncedEvent.cs` (namespace `Intowork.Events`, same fields).
- Modify: `StaffMemberWorkerGroupHandler` from Task 2 so it also handles this event. In one transaction it calls `SetWorkerGroupAsync` and `SetInactiveStateAsync(isInactive: !Active || Archived, archived: Archived)`, both with `CreationDate`. Because of the per-part timestamps, a live event newer than the sync still wins.
- Modify: subscription and health check registration, the same as Task 2.
- Test:
  - `Synced_event_sets_group_and_archived`
  - `Synced_event_older_than_live_event_is_ignored`

- [ ] Tests.
- [ ] Run them and confirm they fail.
- [ ] Implement.
- [ ] Run them and confirm they pass.
- [ ] Commit.
- [ ] On dev, after both are deployed, check that `GET api/TeamSettings/workerGroupLocks` returns the groups the UI currently shows as blocked by live workers.

### Task 6: Frontend uses the backend lock

**Files:**
- Modify: `src/app/shared/team-settings.service.ts`. Add `getWorkerGroupLocks(): Observable<string[]>`.
- Modify: `src/app/pricing/pricing-config/pricing-config.component.ts` and `.html`:
  - Load `lockedWorkerGroupIds` on init, and again after each save or 409.
  - `deleteBlockedReason` uses only `lockedWorkerGroupIds`. Drop the archived-workers block, because archived workers now free the group.
  - In the group editor of a locked group, the wage fields are disabled and an `nm-hint` explains why. Name and yard stay editable.
  - A 409 on save shows `err.error`, reloads the settings and reloads the locks.
- Modify: i18n en-GB and nb-NO. Add `pricing.config.wg-group-locked-hint`. Remove the `wg-group-archived*` keys if nothing else uses them.
- Test: the `team-settings.service.spec.ts` addition, plus `pricing-config-worker-group-lock.spec.ts` (locked delete blocked, archived-only delete allowed, locked editor disabled, 409 reloads locks).

- [ ] Tests.
- [ ] Run them and confirm they fail.
- [ ] Implement.
- [ ] Run them and confirm they pass, then run `npm run check:i18n`.
- [ ] Commit.

### Task 7: Integrate and update PRs

- [ ] In ProjectService, ResourcesService and Frontend, merge base into `-develop`, merge `origin/develop`, then build and run tests (ProjectService Core, API and Background; ResourcesService Core and Background; Frontend `check:i18n` and `ng build`).
- [ ] Push. PRs 12697 and 12698 update in place, so add a worker group lock section to each. Open a new ResourcesService PR into `develop`.
- [ ] Release order:
  1. ProjectService (API and background service). Its Service Bus subscription to `StaffMemberWorkerGroupSyncedEvent` must exist before anything publishes it, or the sync events are lost.
  2. ResourcesService. The sync runs once on start.
  3. Frontend.
