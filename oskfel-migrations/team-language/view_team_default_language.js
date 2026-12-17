const teamCollections = [
  { name: "Jobs:Teams", field: "defaultLanguage", supportedField: "supportedLanguages" },
  { name: "Resources:Teams", field: "DefaultLanguage", supportedField: "SupportedLanguages" },
  { name: "Gateway:Teams", field: "DefaultLanguage", supportedField: "SupportedLanguages" },
  { name: "ActiveWork:Teams", field: "DefaultLanguage", supportedField: "SupportedLanguages" },
  { name: "Attendance:Teams", field: "DefaultLanguage", supportedField: "SupportedLanguages" },
  { name: "Materials:Teams", field: "DefaultLanguage", supportedField: "SupportedLanguages" },
  { name: "Handovers:Teams", field: "DefaultLanguage", supportedField: "SupportedLanguages" },
  { name: "Inspections:Teams", field: "DefaultLanguage", supportedField: "SupportedLanguages" },
  { name: "Notifications:Teams", field: "DefaultLanguage", supportedField: "SupportedLanguages" },
];

let invalidTeams = 0;
for (const collection of teamCollections) {
  const teams = db.getCollection(collection.name).find({}, { [collection.field]: 1, [collection.supportedField]: 1 }).toArray();
  print(`${collection.name}: ${teams.length} teams`);
  for (const team of teams) {
    printjson(team);
    const supportedLanguages = team[collection.supportedField];
    if (
      team[collection.field] !== "en-GB" ||
      !Array.isArray(supportedLanguages) ||
      supportedLanguages.length !== 2 ||
      !supportedLanguages.includes("en-GB") ||
      !supportedLanguages.includes("nb-NO")
    ) invalidTeams++;
  }
}
if (invalidTeams > 0) throw new Error(`${invalidTeams} teams do not have English as default with English and Norwegian supported.`);
