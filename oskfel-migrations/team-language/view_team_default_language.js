const projectCollection = "Jobs:Teams";
const resourcesCollection = "Resources:Teams";
const english = "en-GB";
const canonicalByAlias = { "en-gb": "en-GB", en: "en-GB", "nb-no": "nb-NO", nb: "nb-NO", no: "nb-NO", "no-no": "nb-NO" };

const onlyTeam = "";
const expectAllEnglish = true;

const storedOf = (team) => {
  const value = team.defaultLanguage ?? team.DefaultLanguage;
  return value === undefined || value === null ? "(missing)" : value === "" ? "(empty)" : value;
};
const canonicalOf = (value) => canonicalByAlias[String(value).trim().toLowerCase()] ?? null;
const effectiveOf = (value) => canonicalOf(value) ?? english;
const shownEffectiveOf = (value) => canonicalOf(value) ?? `${english} (fallback)`;

const read = (collectionName) => {
  const filter = onlyTeam ? { _id: { $regex: `^${onlyTeam}$`, $options: "i" } } : {};
  const stored = {};
  const groups = {};
  db.getCollection(collectionName)
    .find(filter, { _id: 1, defaultLanguage: 1, DefaultLanguage: 1 })
    .forEach((team) => {
      const value = storedOf(team);
      stored[team._id] = value;
      groups[value] = (groups[value] ?? 0) + 1;
    });
  const summary = Object.entries(groups)
    .map(([value, count]) => `${value}: ${count}`)
    .join(", ");
  print(`${collectionName} (${Object.keys(stored).length} teams) -> ${summary || "no teams"}`);
  return stored;
};

const project = read(projectCollection);
const resources = read(resourcesCollection);
const teamNames = [...new Set([...Object.keys(project), ...Object.keys(resources)])].sort();

print("");
print(`team | ${projectCollection} stored (effective) | ${resourcesCollection} stored (effective)`);
teamNames.forEach((teamName) => {
  const side = (copy) => (teamName in copy ? `${copy[teamName]} (${shownEffectiveOf(copy[teamName])})` : "(no document)");
  print(`  ${teamName} | ${side(project)} | ${side(resources)}`);
});

const problems = [];
teamNames.forEach((teamName) => {
  const inProject = teamName in project;
  const inResources = teamName in resources;
  if (inProject && inResources && effectiveOf(project[teamName]) !== effectiveOf(resources[teamName])) {
    problems.push(`${teamName}: copies disagree (${projectCollection} ${project[teamName]}, ${resourcesCollection} ${resources[teamName]})`);
  }
  if (expectAllEnglish && inProject && project[teamName] !== english) {
    problems.push(`${teamName}: ${projectCollection} stores ${project[teamName]}, expected ${english}`);
  }
  if (expectAllEnglish && inResources && resources[teamName] !== english) {
    problems.push(`${teamName}: ${resourcesCollection} stores ${resources[teamName]}, expected ${english}`);
  }
});

const onlyInProject = teamNames.filter((teamName) => teamName in project && !(teamName in resources));
const onlyInResources = teamNames.filter((teamName) => teamName in resources && !(teamName in project));

print("");
print(`Teams only in ${projectCollection}: ${onlyInProject.length ? onlyInProject.join(", ") : "none"}`);
print(`Teams only in ${resourcesCollection}: ${onlyInResources.length ? onlyInResources.join(", ") : "none"}`);
print("");

if (problems.length === 0) {
  print(
    expectAllEnglish
      ? `OK: every team in both copies stores ${english} and the copies agree`
      : "OK: both copies agree on every team's effective language",
  );
} else {
  print(`MISMATCH (${problems.length}):`);
  problems.forEach((problem) => print(`  ${problem}`));
  quit(1);
}
