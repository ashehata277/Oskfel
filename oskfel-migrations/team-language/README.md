# Team default language: initial rollout to English

One-time migration for the rollout of the team default language. For this first rollout, every existing team becomes English (`en-GB`) in both copies of the team:

- ProjectService's canonical `Jobs:Teams`
- ResourcesService's `Resources:Teams`

| Script | Purpose |
| --- | --- |
| `2026-12-09_set_team_default_language_english.js` | `mode = "dry-run"` (default) previews; `mode = "rollout-all-english"` applies. Backs up both copies before it writes anything |
| `view_team_default_language.js` | Read-only check that both copies store `en-GB` and agree. Exits 1 and lists every mismatch otherwise |
| `2026-12-09_rollback_team_default_language_english.js` | `mode = "dry-run"` (default) previews; `mode = "rollback"` restores both copies from one run's backup |

These are mongosh scripts. Like the other scripts in this folder, they run against the database that mongosh is connected to: each environment's `Db:Name` setting. The scripts contain no connection string, credential or database name.

## Settings

| Constant | Default | Meaning |
| --- | --- | --- |
| `mode` | `"dry-run"` | `"rollout-all-english"` sets every team in both collections to `en-GB`. That includes missing, null, empty, unsupported (`nn`, `fr-FR`), alias (`en`, `no`) and Norwegian (`nb-NO`) values. Any other value aborts |
| `confirmDatabase` | `""` | Must equal the connected database name for the rollout (or rollback) to write. Otherwise the script aborts with exit code 1 and writes nothing |
| `redisKeyPrefix` | `null` | The environment's ProjectService `AzureRedis:Prefix` (use `""` when it is empty). When set, the script prints the exact cache keys to remove |

## Rollout steps

`<Db:Name>` is the environment's database name and `$MONGO_URI` the operator's own connection string.

1. **Check the starting state.** Expect `MISMATCH` before the rollout.
   ```sh
   mongosh "$MONGO_URI/<Db:Name>" team-language/view_team_default_language.js
   ```
2. **Dry run.** Leave `mode = "dry-run"` and set `redisKeyPrefix`, then run the migration:
   ```sh
   mongosh "$MONGO_URI/<Db:Name>" team-language/2026-12-09_set_team_default_language_english.js
   ```
3. **Review the counts** for each collection: total teams, already `en-GB`, missing, English alias, other supported (`nb-NO`), invalid/unsupported/empty, and would change. Also check the per-team lines and the teams that exist in only one collection.
4. **Apply.** Set `mode = "rollout-all-english"` and `confirmDatabase = "<Db:Name>"`, then run the same command again. Note the `runId` and save the printed `UNLINK` lines to a file, for example `unlink-team-language.txt`.
5. **Invalidate the ProjectService team cache** (see the cache section below). This is a deliberate operator step; the script never connects to Redis.
   ```sh
   redis-cli -h <redis-host> -p 6380 --tls --askpass < unlink-team-language.txt
   ```
6. **Verify.** This must print `OK: every team in both copies stores en-GB and the copies agree` and exit 0.
   ```sh
   mongosh "$MONGO_URI/<Db:Name>" team-language/view_team_default_language.js
   ```
7. **Optional idempotency check.** Run step 4 again. It must report `to change to en-GB: 0` for both collections and `Nothing to change.`

Verification queries:

```js
db.getCollection("Jobs:Teams").countDocuments({ defaultLanguage: { $ne: "en-GB" } })
db.getCollection("Resources:Teams").countDocuments({ DefaultLanguage: { $ne: "en-GB" } })
db.getCollection("Jobs:TeamDefaultLanguageBackups").aggregate([{ $match: { runId: "<runId>" } }, { $group: { _id: "$collection", teams: { $sum: 1 } } }])
```

## Backup and rollback

Before any update, the rollout inserts one document per changed team and collection into the new collection `Jobs:TeamDefaultLanguageBackups`. Each document records:

- `runId`
- `collection` and `field`
- `teamName`
- `hadField`
- `previousValue`
- `newValue`

Each update is guarded on the value seen in the preview. A team saved in the meantime is skipped and reported, its backup entry is removed, and running the script again picks it up.

To roll back:

1. Run the rollback script with no `runId` to list the runs.
2. Set `runId` and run it with `mode = "dry-run"` to preview.
3. Set `mode = "rollback"`, `confirmDatabase = "<Db:Name>"` and `redisKeyPrefix`, then run it.

It restores both collections: the previous value, or no field where there was none. It only touches documents that still hold the value the rollout wrote. Afterwards, remove the printed cache keys the same way as in step 5.

## Names and sources

| Name | Source |
| --- | --- |
| `Jobs:Teams` | `ProjectService/Intowork.Core/Repositories/DbContext.cs` (`TeamsCollection`) |
| Field `defaultLanguage`, `_id` = team name | `ProjectService/Intowork.Core/Models/Data/Team.cs` (`DefaultLanguage`, `[BsonId] TeamName`). Stored camelCase by `CamelCaseElementNameConvention` in `ProjectService/Intowork.Jobs.API/Extensions/JobsMongoExtensions.cs` |
| `Resources:Teams` | `ResourcesService/Intowork.Resources.Core/Data/Repositories/DbContext.cs` (`TeamsCollection`) |
| Field `DefaultLanguage`, `_id` = team name | `ResourcesService/Intowork.Resources.Core/Data/Models/Team.cs` (`[BsonIgnoreIfNull] DefaultLanguage`, `[BsonId] TeamName`). Stored PascalCase because ResourcesService registers no naming convention |
| `en-GB`, `nb-NO` and aliases | `ProjectService/Intowork.Core/Validation/TeamLanguagePolicy.cs` and `ResourcesService/Intowork.Resources.Core/Localization/SupportedLanguages.cs` |
| `Jobs:TeamDefaultLanguageBackups` | New collection created by this migration for its backup |

The scripts also detect the field casing from the first document of each collection, as the other scripts in this folder do.

## Why both copies are written in the same run

ResourcesService's `Team.ApplyDefaultLanguage` (`ResourcesService/Intowork.Resources.Core/Data/Models/Team.cs`) works like this:

- It is called from `TeamCreatedHandler` and `TeamUpdatedHandler`.
- It stores the event's value when that value is supported.
- When the event omits the value or carries an invalid one, it keeps a valid stored value.

A Mongo update to `Jobs:Teams` publishes no `TeamUpdated`. Relying on events would therefore leave a Resources copy holding `nb-NO` while the canonical copy holds `en-GB`, until someone saves that team again. Writing both collections in the same run, each with its own backup, keeps them consistent at once. The verify script then proves they agree.

## Cache

**ProjectService** caches each team document in Redis (`ProjectService/Intowork.Core/Repositories/TeamsRepo.cs`):

- **Key:** `GetCacheKey` builds `{AzureRedis:Prefix}{teamName.Trim().ToLowerInvariant()}`, with no separator. The prefix comes from the `AzureRedis:Prefix` setting (`ProjectService/Intowork.Core/Settings/AzureRedisCacheOptions.cs`, bound in `Intowork.Jobs.API/Extensions/JobsServiceCollectionExtensions.cs`). The cache client in the `Intowork.Common.Data` package adds no prefix of its own.
- **TTL:** `CacheTtlMinutes = 60`, an absolute expiry set in `SetCacheAsync`. Every ProjectService team write removes the key, but this migration writes Mongo directly.

Without invalidation, ProjectService can read a team's old language for up to 60 minutes after the rollout:

- For teams that had no field or an invalid one, this makes no difference, because the stale copy already reads as `en-GB` through `TeamLanguagePolicy.Effective`.
- For teams that held `nb-NO`, it matters. `EditTeamSettingsHandler` reads the team through the cache before it publishes `TeamUpdated`, so an admin edit inside the window that omits the language would publish the stale `nb-NO` to ResourcesService.

So the rollout includes the explicit step 5:

- Remove exactly the keys the script prints, one `UNLINK` per changed team.
- Never use a pattern, `SCAN`/`KEYS` with a wildcard, or `FLUSHDB`. The prefix can be empty, and the same Redis holds other keys.
- If the step cannot be run, wait 60 minutes before making team settings edits in that environment, or edit only after the window has passed.

**ResourcesService** does not cache teams: it has no Redis or memory cache usage in its code, and `Resources:Teams` is read directly from Mongo. No step is needed there.
