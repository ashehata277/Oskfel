const backupCollection = "Jobs:TeamDefaultLanguageBackups";

const runId = "";
const mode = "dry-run";
const confirmDatabase = "";
const redisKeyPrefix = null;

const modes = ["dry-run", "rollback"];

if (!modes.includes(mode)) {
  print(`ABORTED: mode must be one of ${modes.join(", ")}. Nothing was written.`);
  quit(1);
}

if (!runId) {
  print("Set runId to the runId printed by the migration. Runs found:");
  db.getCollection(backupCollection)
    .aggregate([{ $group: { _id: "$runId", teams: { $sum: 1 } } }, { $sort: { _id: 1 } }])
    .forEach((run) => print(`  ${run._id}: ${run.teams} teams`));
  quit();
}

const applying = mode === "rollback";

if (applying && confirmDatabase !== db.getName()) {
  print(`ABORTED: set confirmDatabase to "${db.getName()}" to write to this database. Nothing was written.`);
  quit(1);
}

print(
  applying
    ? `ROLLING BACK run ${runId} on database ${db.getName()}`
    : `DRY RUN rollback of run ${runId} on database ${db.getName()}: nothing will be written`,
);

const restoreOf = (hadField, field, previousValue) =>
  hadField ? { $set: { [field]: previousValue } } : { $unset: { [field]: "" } };

const counts = { backups: 0, restored: 0, skippedChangedSince: 0 };
const restoredProjectTeams = [];

db.getCollection(backupCollection)
  .find({ runId })
  .forEach((backup) => {
    counts.backups++;
    print(
      `  ${backup.collection} ${backup.teamName}: ${backup.newValue} -> ${backup.hadField ? JSON.stringify(backup.previousValue) : "(no field)"}`,
    );

    if (!applying) {
      return;
    }

    const result = db
      .getCollection(backup.collection)
      .updateOne(
        { _id: backup.teamName, [backup.field]: backup.newValue },
        restoreOf(backup.hadField, backup.field, backup.previousValue),
      );

    if (result.modifiedCount !== 1) {
      counts.skippedChangedSince++;
      print(`    SKIPPED ${backup.collection} ${backup.teamName}: its value changed after the migration`);
      return;
    }
    counts.restored++;
    if (backup.collection === "Jobs:Teams") {
      restoredProjectTeams.push(backup.teamName);
    }
  });

print(`${counts.backups} backed-up values; restored ${counts.restored}, skipped ${counts.skippedChangedSince}`);

if (applying) {
  print(`ProjectService team cache keys to invalidate (${restoredProjectTeams.length}):`);
  if (redisKeyPrefix === null) {
    print('  set redisKeyPrefix to the environment\'s AzureRedis:Prefix (use "" when it is empty) to list the exact keys');
  } else {
    restoredProjectTeams.forEach((teamName) => print(`  UNLINK ${JSON.stringify(`${redisKeyPrefix}${String(teamName).trim().toLowerCase()}`)}`));
  }
}
