const teamCopies = [
  { collection: "Jobs:Teams", service: "ProjectService" },
  { collection: "Resources:Teams", service: "ResourcesService" },
];
const backupCollection = "Jobs:TeamDefaultLanguageBackups";

const english = "en-GB";
const canonicalByAlias = {
  "en-gb": "en-GB",
  en: "en-GB",
  "nb-no": "nb-NO",
  nb: "nb-NO",
  no: "nb-NO",
  "no-no": "nb-NO",
};

const mode = "dry-run";
const confirmDatabase = "";
const redisKeyPrefix = null;

const modes = ["dry-run", "rollout-all-english"];
const runId = new Date().toISOString();

if (!modes.includes(mode)) {
  print(`ABORTED: mode must be one of ${modes.join(", ")}. Nothing was written.`);
  quit(1);
}

const applying = mode === "rollout-all-english";

if (applying && confirmDatabase !== db.getName()) {
  print(`ABORTED: set confirmDatabase to "${db.getName()}" to write to this database. Nothing was written.`);
  quit(1);
}

print(
  applying
    ? `ROLLOUT: setting every team in ${teamCopies.map((copy) => copy.collection).join(" and ")} to ${english} on database ${db.getName()} (run ${runId})`
    : `DRY RUN on database ${db.getName()}: nothing will be written. Shows what mode "rollout-all-english" would change.`,
);

const usesPascalCase = (team) => {
  let upperCaseKeys = 0;
  let lowerCaseKeys = 0;
  Object.keys(team).forEach((key) => {
    if (key === "_id") {
      return;
    }
    if (key[0] === key[0].toUpperCase()) {
      upperCaseKeys++;
    } else {
      lowerCaseKeys++;
    }
  });
  return upperCaseKeys > lowerCaseKeys;
};

const canonicalize = (value) =>
  typeof value === "string" ? canonicalByAlias[value.trim().toLowerCase()] ?? null : null;

const classify = (team, field) => {
  if (!Object.prototype.hasOwnProperty.call(team, field) || team[field] === null) {
    return "missing";
  }
  const value = team[field];
  if (value === english) {
    return "alreadyEnglish";
  }
  const canonical = canonicalize(value);
  if (canonical === english) {
    return "englishAlias";
  }
  if (canonical !== null) {
    return "otherSupported";
  }
  return "invalid";
};

const plans = teamCopies.map((copy) => {
  const collection = db.getCollection(copy.collection);
  const firstTeam = collection.findOne({});
  const plan = {
    ...copy,
    handle: collection,
    field: null,
    teamNames: [],
    changes: [],
    counts: { total: 0, alreadyEnglish: 0, missing: 0, englishAlias: 0, otherSupported: 0, invalid: 0 },
  };

  if (!firstTeam) {
    return plan;
  }

  plan.field = usesPascalCase(firstTeam) ? "DefaultLanguage" : "defaultLanguage";

  collection.find({}, { _id: 1, [plan.field]: 1 }).forEach((team) => {
    plan.counts.total++;
    plan.teamNames.push(team._id);
    const category = classify(team, plan.field);
    plan.counts[category]++;
    if (category === "alreadyEnglish") {
      return;
    }
    plan.changes.push({
      teamName: team._id,
      category,
      hadField: Object.prototype.hasOwnProperty.call(team, plan.field),
      previousValue: team[plan.field] ?? null,
    });
  });

  return plan;
});

plans.forEach((plan) => {
  if (plan.field === null) {
    print(`${plan.collection}: no teams found`);
    return;
  }
  print(`${plan.collection} (${plan.service}, field ${plan.field}):`);
  const row = (label, value) => print(`  ${label.padEnd(36)}${value}`);
  row("total teams:", plan.counts.total);
  row(`already ${english}:`, plan.counts.alreadyEnglish);
  row("missing field (or null):", plan.counts.missing);
  row('English alias (e.g. "en"):', plan.counts.englishAlias);
  row("other supported (nb-NO, aliases):", plan.counts.otherSupported);
  row("invalid/unsupported/empty:", plan.counts.invalid);
  row(`${applying ? "to change" : "would change"} to ${english}:`, plan.changes.length);
  plan.changes.forEach((change) =>
    print(`    ${change.teamName}: ${change.hadField ? JSON.stringify(change.previousValue) : "(no field)"} (${change.category}) -> ${english}`),
  );
});

const [projectPlan, resourcesPlan] = plans;
const onlyInProject = projectPlan.teamNames.filter((name) => !resourcesPlan.teamNames.includes(name));
const onlyInResources = resourcesPlan.teamNames.filter((name) => !projectPlan.teamNames.includes(name));
print(`Teams only in ${projectPlan.collection}: ${onlyInProject.length}${onlyInProject.length ? ` (${onlyInProject.join(", ")})` : ""}`);
print(`Teams only in ${resourcesPlan.collection}: ${onlyInResources.length}${onlyInResources.length ? ` (${onlyInResources.join(", ")})` : ""}`);

const printRedisKeys = (teamNames) => {
  print(`ProjectService team cache keys to invalidate (${teamNames.length}):`);
  if (redisKeyPrefix === null) {
    print('  set redisKeyPrefix to the environment\'s AzureRedis:Prefix (use "" when it is empty) to list the exact keys');
    return;
  }
  teamNames.forEach((teamName) => print(`  UNLINK ${JSON.stringify(`${redisKeyPrefix}${String(teamName).trim().toLowerCase()}`)}`));
};

const totalChanges = plans.reduce((sum, plan) => sum + plan.changes.length, 0);

if (!applying) {
  printRedisKeys(projectPlan.changes.map((change) => change.teamName));
  quit();
}

if (totalChanges === 0) {
  print("Nothing to change.");
  quit();
}

const backups = db.getCollection(backupCollection);
backups.insertMany(
  plans.flatMap((plan) =>
    plan.changes.map((change) => ({
      runId,
      collection: plan.collection,
      field: plan.field,
      teamName: change.teamName,
      hadField: change.hadField,
      previousValue: change.previousValue,
      newValue: english,
      savedAt: new Date(),
    })),
  ),
);
print(`Backed up ${totalChanges} previous values to ${backupCollection} (runId ${runId})`);

const changedProjectTeams = [];

plans.forEach((plan) => {
  let changed = 0;
  let skipped = 0;
  plan.changes.forEach((change) => {
    const unchangedSincePreview = change.hadField
      ? { [plan.field]: change.previousValue }
      : { [plan.field]: { $exists: false } };
    const result = plan.handle.updateOne(
      { _id: change.teamName, ...unchangedSincePreview },
      { $set: { [plan.field]: english } },
    );

    if (result.modifiedCount !== 1) {
      skipped++;
      print(`  SKIPPED ${plan.collection} ${change.teamName}: its value changed since the preview. Run the script again.`);
      backups.deleteOne({ runId, collection: plan.collection, teamName: change.teamName });
      return;
    }

    changed++;
    if (plan === projectPlan) {
      changedProjectTeams.push(change.teamName);
    }
  });
  print(`${plan.collection}: ${changed} of ${plan.counts.total} teams set to ${english}, ${skipped} skipped`);
});

printRedisKeys(changedProjectTeams);
