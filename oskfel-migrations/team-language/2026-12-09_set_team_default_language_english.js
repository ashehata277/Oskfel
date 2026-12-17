const teamCollections = [
  {
    name: "Jobs:Teams",
    field: "defaultLanguage",
    supportedField: "supportedLanguages",
  },
  {
    name: "Resources:Teams",
    field: "DefaultLanguage",
    supportedField: "SupportedLanguages",
  },
  {
    name: "Gateway:Teams",
    field: "DefaultLanguage",
    supportedField: "SupportedLanguages",
  },
  {
    name: "ActiveWork:Teams",
    field: "DefaultLanguage",
    supportedField: "SupportedLanguages",
  },
  {
    name: "Attendance:Teams",
    field: "DefaultLanguage",
    supportedField: "SupportedLanguages",
  },
  {
    name: "Materials:Teams",
    field: "DefaultLanguage",
    supportedField: "SupportedLanguages",
  },
  {
    name: "Handovers:Teams",
    field: "DefaultLanguage",
    supportedField: "SupportedLanguages",
  },
  {
    name: "Inspections:Teams",
    field: "DefaultLanguage",
    supportedField: "SupportedLanguages",
  },
  {
    name: "Notifications:Teams",
    field: "DefaultLanguage",
    supportedField: "SupportedLanguages",
  },
];

for (const collection of teamCollections) {
  const result = db
    .getCollection(collection.name)
    .updateMany(
      {},
      {
        $set: {
          [collection.field]: "en-GB",
          [collection.supportedField]: ["en-GB", "nb-NO"],
        },
      },
    );
  print(
    `${collection.name}: ${result.modifiedCount} teams updated to English with English and Norwegian supported.`,
  );
}
