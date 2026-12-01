const sourceCollection = "Resources:StaffMembers";
const targetCollection = "Jobs:StaffMemberStatuses";
const dryRun = false;
const batchSize = 500;

const source = db.getCollection(sourceCollection);
const target = db.getCollection(targetCollection);
const now = new Date();

const usesPascalCase = (document) => {
  let upperCaseKeys = 0;
  let lowerCaseKeys = 0;
  Object.keys(document).forEach((key) => {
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

const firstStaffMember = source.findOne({});
if (!firstStaffMember) {
  print(`${sourceCollection}: no staff members found`);
  quit();
}

const pascal = usesPascalCase(firstStaffMember);
const field = (name) => (pascal ? name[0].toUpperCase() + name.slice(1) : name);
const read = (document, name) => document[field(name)];

const counts = { read: 0, inserted: 0, workerGroupFilled: 0, archivedFilled: 0, skipped: 0 };
let operations = [];

const flush = () => {
  if (operations.length === 0) {
    return;
  }
  if (!dryRun) {
    target.bulkWrite(operations, { ordered: false });
  }
  operations = [];
};

print(dryRun ? "DRY RUN: nothing will be written" : `Backfilling ${targetCollection} from ${sourceCollection}`);

source
  .find({}, { _id: 1, [field("teamName")]: 1, [field("workerGroupId")]: 1, [field("active")]: 1, [field("archived")]: 1 })
  .forEach((staffMember) => {
    counts.read++;

    const staffMemberId = staffMember._id.toString();
    const teamName = read(staffMember, "teamName");
    const workerGroupId = read(staffMember, "workerGroupId") || null;
    const active = read(staffMember, "active") === true;
    const archived = read(staffMember, "archived") === true;

    if (!teamName) {
      counts.skipped++;
      return;
    }

    const existing = target.findOne({ _id: staffMemberId });

    if (!existing) {
      counts.inserted++;
      operations.push({
        insertOne: {
          document: {
            _id: staffMemberId,
            teamName,
            isInactive: !active || archived,
            archived,
            updated: now,
            workerGroupId,
            workerGroupUpdated: now,
          },
        },
      });
    } else {
      const set = {};
      if (existing.workerGroupUpdated === undefined || existing.workerGroupUpdated === null) {
        set.workerGroupId = workerGroupId;
        set.workerGroupUpdated = now;
        counts.workerGroupFilled++;
      }
      if (existing.archived === undefined || existing.archived === null) {
        set.archived = archived;
        counts.archivedFilled++;
      }
      if (Object.keys(set).length === 0) {
        counts.skipped++;
        return;
      }
      operations.push({ updateOne: { filter: { _id: staffMemberId }, update: { $set: set } } });
    }

    if (operations.length >= batchSize) {
      flush();
    }
  });

flush();

const lockedGroups = target.aggregate([
  { $match: { workerGroupId: { $ne: null }, archived: { $ne: true } } },
  { $group: { _id: "$teamName", groups: { $addToSet: "$workerGroupId" } } },
  { $project: { _id: 0, teamName: "$_id", lockedGroups: { $size: "$groups" } } },
  { $sort: { teamName: 1 } },
]);

print("\n========== Worker group backfill ==========");
print(`Staff members read          : ${counts.read}`);
print(`Rows ${dryRun ? "to insert" : "inserted"}               : ${counts.inserted}`);
print(`Worker groups ${dryRun ? "to fill" : "filled"}        : ${counts.workerGroupFilled}`);
print(`Archived flags ${dryRun ? "to fill" : "filled"}       : ${counts.archivedFilled}`);
print(`Skipped (already set / no team): ${counts.skipped}`);
print("===========================================");
if (!dryRun) {
  print("\nLocked worker groups per team:");
  lockedGroups.forEach((row) => print(`${row.teamName}: ${row.lockedGroups}`));
}
