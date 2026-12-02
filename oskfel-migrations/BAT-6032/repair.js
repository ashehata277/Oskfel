const apply = false;

const duplicateGroups = db.getCollection('Jobs:Materials').aggregate(
  [
    { $match: { isDeleted: { $ne: true }, teamName: { $type: 'string', $ne: '' }, name: { $type: 'string' } } },
    { $sort: { teamName: 1, name: 1, _id: 1 } },
    {
      $group: {
        _id: { teamName: '$teamName', name: { $toLower: { $trim: { input: '$name' } } } },
        count: { $sum: 1 },
        materials: { $push: '$$ROOT' }
      }
    },
    { $match: { count: { $gt: 1 }, '_id.name': { $ne: '' } } },
    { $sort: { '_id.teamName': 1, '_id.name': 1 } }
  ],
  { allowDiskUse: true }
);

let candidateGroups = 0;
let repairablePairs = 0;
let repairedPairs = 0;
for (const group of duplicateGroups.toArray()) {
  candidateGroups++;
  printjson(group);
  const teamName = group._id.teamName;
  let original = null;
  let codedMaterials = 0;
  for (const material of group.materials) {
    if (String(material.stockCode ?? '').trim()) {
      original = material;
      codedMaterials++;
    }
  }
  if (codedMaterials !== 1 || !original.catalogue?._id) {
    print('Skipped: original material is ambiguous or has no catalogue.');
    continue;
  }
  const cost = Number(original.cost);
  const weeks = Number(original.returnWeeks);
  const expectedRate = cost > 0 && weeks > 0 ? cost / weeks : 0;
  if (
    !Number.isFinite(cost) ||
    !Number.isFinite(weeks) ||
    !Number.isFinite(original.hireRatePerWeek) ||
    Math.abs(original.hireRatePerWeek - expectedRate) > 0.000001
  ) {
    print('Skipped: original material hire rate needs correction.');
    continue;
  }
  for (const duplicate of group.materials) {
    if (String(duplicate._id) === String(original._id)) continue;
    let sameBusinessValues = true;
    const lineFilter = { 'line.material._id': duplicate._id, 'line.material.teamName': teamName };
    for (const field of [
      'name',
      'weight',
      'cost',
      'returnWeeks',
      'units',
      'hire',
      'consumable',
      'jobAllocation',
      'extraHire',
      'extraHirePercent',
      'isBespoke',
      'size',
      'orderMaterialId'
    ]) {
      lineFilter[`line.material.${field}`] = original[field] ?? null;
      if (EJSON.stringify(duplicate[field] ?? null) !== EJSON.stringify(original[field] ?? null))
        sameBusinessValues = false;
    }
    if (!sameBusinessValues) {
      printjson({ skipped: duplicate._id, reason: 'Business values differ from the original.' });
      continue;
    }
    repairablePairs++;
    printjson({ teamName, duplicateId: duplicate._id, originalId: original._id, apply });
    if (!apply) continue;
    const session = db.getMongo().startSession();
    try {
      session.startTransaction();
      const database = session.getDatabase(db.getName());
      if (
        !database
          .getCollection('Jobs:Materials')
          .findOne({ _id: original._id, $expr: { $eq: ['$$ROOT', { $literal: original }] } }) ||
        !database
          .getCollection('Jobs:Materials')
          .findOne({ _id: duplicate._id, $expr: { $eq: ['$$ROOT', { $literal: duplicate }] } })
      ) {
        throw new Error('Material changed since the audit.');
      }
      printjson({
        duplicate,
        original,
        pricedItems: database
          .getCollection('Jobs:Items')
          .countDocuments({ teamName, 'pricedMaterials.material._id': duplicate._id }),
        extras: database
          .getCollection('Jobs:ItemExtras')
          .countDocuments({ teamName, 'materialModifiers.material._id': duplicate._id })
      });

      printjson(
        database.getCollection('Jobs:Items').updateMany(
          { teamName, 'pricedMaterials.material._id': duplicate._id },
          {
            $set: {
              'pricedMaterials.$[line].material._id': original._id,
              'pricedMaterials.$[line].material.catalogue': original.catalogue,
              'pricedMaterials.$[line].material.stockCode': original.stockCode,
              'pricedMaterials.$[line].material.hireRatePerWeek': original.hireRatePerWeek
            }
          },
          { arrayFilters: [lineFilter] }
        )
      );

      printjson(
        database.getCollection('Jobs:ItemExtras').updateMany(
          { teamName, 'materialModifiers.material._id': duplicate._id },
          {
            $set: {
              'materialModifiers.$[line].material._id': original._id,
              'materialModifiers.$[line].material.catalogue': original.catalogue,
              'materialModifiers.$[line].material.stockCode': original.stockCode,
              'materialModifiers.$[line].material.hireRatePerWeek': original.hireRatePerWeek
            }
          },
          { arrayFilters: [lineFilter] }
        )
      );

      if (
        database.getCollection('Jobs:Items').countDocuments({ 'pricedMaterials.material._id': duplicate._id }) ||
        database.getCollection('Jobs:ItemExtras').countDocuments({ 'materialModifiers.material._id': duplicate._id })
      ) {
        throw new Error('References remain in priced items or extras. Repair aborted.');
      }
      if (database.getCollection('Jobs:Materials').deleteOne({ _id: duplicate._id, teamName }).deletedCount !== 1) {
        throw new Error('Duplicate material was not removed. Repair aborted.');
      }
      session.commitTransaction();
      repairedPairs++;
    } catch (error) {
      session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  }
}
printjson({ candidateGroups, repairablePairs, repairedPairs, apply });
if (!apply) print('Preview only. Set apply=true to repair unambiguous pairs. Ambiguous groups are skipped.');
