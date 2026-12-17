# Set team default and supported languages

Run `2026-12-09_set_team_default_language_english.js` in mongosh connected to the database you want to update:

```sh
mongosh "$MONGO_URI/<database-name>" oskfel-migrations/team-language/2026-12-09_set_team_default_language_english.js
```

Run this command from the Oskfel workspace folder.

The script immediately updates every document in all nine collections:

| Collection | Field | Value |
| --- | --- | --- |
| `Jobs:Teams` | `defaultLanguage` | `en-GB` |
| `Resources:Teams` | `DefaultLanguage` | `en-GB` |
| `Gateway:Teams` | `DefaultLanguage` | `en-GB` |
| `ActiveWork:Teams` | `DefaultLanguage` | `en-GB` |
| `Attendance:Teams` | `DefaultLanguage` | `en-GB` |
| `Materials:Teams` | `DefaultLanguage` | `en-GB` |
| `Handovers:Teams` | `DefaultLanguage` | `en-GB` |
| `Inspections:Teams` | `DefaultLanguage` | `en-GB` |
| `Notifications:Teams` | `DefaultLanguage` | `en-GB` |

It also sets `supportedLanguages` on `Jobs:Teams` and `SupportedLanguages` on the other eight collections to `["en-GB", "nb-NO"]`. Existing supported lists are replaced with these two languages.

It prints how many documents changed in each collection. Teams already holding both target values stay unchanged. Missing fields are added. Existing language values, including Norwegian, are replaced with English.

There are no mode settings, database confirmation settings, backups, or Redis operations. Each collection update runs separately.

Run `view_team_default_language.js` to check both stored fields afterwards.

The legacy rollback script only restores backups created by the previous migration version. It cannot undo this direct-update script.
