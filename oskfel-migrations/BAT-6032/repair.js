const apply = false;

let groupsFound = 0;
let groupsSkipped = 0;
let duplicatesSkipped = 0;
let duplicatesReady = 0;
let duplicatesRepaired = 0;

printjson({ event: 'Started', database: db.getName(), apply });

const duplicateGroups = db.getCollection('Jobs:Materials').aggregate(
  [
    { $match: { isDeleted: { $ne: true }, teamName: { $type: 'string', $ne: '' }, name: { $type: 'string' } } },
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

for (const group of duplicateGroups.toArray()) {
  const teamName = group._id.teamName;
  groupsFound++;
  printjson({ event: 'Duplicate group found', teamName, name: group._id.name, materials: group.count });
  let original = null;
  let originalCount = 0;

  for (const material of group.materials) {
    const stockCode = String(material.stockCode ?? '').trim();
    if (stockCode !== '') {
      original = material;
      originalCount++;
    }
  }

  if (originalCount !== 1) {
    groupsSkipped++;
    printjson({ event: 'Group skipped', teamName, name: group._id.name, codedMaterials: originalCount,
      reason: 'Cannot identify one original material.' });
    continue;
  }

  if (!original.catalogue || !original.catalogue._id) {
    groupsSkipped++;
    printjson({ event: 'Group skipped', teamName, originalId: original._id, reason: 'Original has no catalogue.' });
    continue;
  }
  const cost = Number(original.cost);
  const weeks = Number(original.returnWeeks);
  let expectedRate = 0;
  if (cost > 0 && weeks > 0) {
    expectedRate = cost / weeks;
  }

  if (
    !Number.isFinite(cost) ||
    !Number.isFinite(weeks) ||
    !Number.isFinite(original.hireRatePerWeek) ||
    Math.abs(original.hireRatePerWeek - expectedRate) > 0.000001
  ) {
    groupsSkipped++;
    printjson({ event: 'Group skipped', teamName, originalId: original._id, cost, weeks,
      actualRate: original.hireRatePerWeek, expectedRate, reason: 'Original hire rate needs correction.' });
    continue;
  }
  for (const duplicate of group.materials) {
    if (String(duplicate._id) === String(original._id)) {
      continue;
    }

    let sameBusinessValues = true;
    const differentFields = [];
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
      const originalValue = EJSON.stringify(original[field] ?? null);
      const duplicateValue = EJSON.stringify(duplicate[field] ?? null);
      if (duplicateValue !== originalValue) {
        sameBusinessValues = false;
        differentFields.push(field);
      }
    }
    if (!sameBusinessValues) {
      duplicatesSkipped++;
      printjson({ event: 'Duplicate skipped', teamName, duplicateId: duplicate._id, originalId: original._id,
        differentFields, reason: 'Business values differ from the original.' });
      continue;
    }
    duplicatesReady++;
    const pricedItems = db.getCollection('Jobs:Items').countDocuments({
      teamName, 'pricedMaterials.material._id': duplicate._id
    });
    const extras = db.getCollection('Jobs:ItemExtras').countDocuments({
      teamName, 'materialModifiers.material._id': duplicate._id
    });
    printjson({ event: 'Duplicate ready', teamName, duplicateId: duplicate._id, originalId: original._id,
      stockCode: original.stockCode, pricedItems, extras, apply });
    if (!apply) {
      continue;
    }

    const session = db.getMongo().startSession();
    try {
      session.startTransaction();
      const database = session.getDatabase(db.getName());
      const currentOriginal = database.getCollection('Jobs:Materials').findOne({
        _id: original._id,
        $expr: { $eq: ['$$ROOT', { $literal: original }] }
      });
      const currentDuplicate = database.getCollection('Jobs:Materials').findOne({
        _id: duplicate._id,
        $expr: { $eq: ['$$ROOT', { $literal: duplicate }] }
      });

      if (!currentOriginal || !currentDuplicate) {
        throw new Error('Material changed since the audit.');
      }
      const itemsResult = database.getCollection('Jobs:Items').updateMany(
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
      );

      const extrasResult = database.getCollection('Jobs:ItemExtras').updateMany(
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
      );

      const remainingItems = database.getCollection('Jobs:Items').countDocuments({
        'pricedMaterials.material._id': duplicate._id
      });
      const remainingExtras = database.getCollection('Jobs:ItemExtras').countDocuments({
        'materialModifiers.material._id': duplicate._id
      });

      if (remainingItems > 0 || remainingExtras > 0) {
        throw new Error('References remain in priced items or extras. Repair aborted.');
      }
      const deleteResult = database.getCollection('Jobs:Materials').deleteOne({
        _id: duplicate._id,
        teamName: teamName
      });
      if (deleteResult.deletedCount !== 1) {
        throw new Error('Duplicate material was not removed. Repair aborted.');
      }
      session.commitTransaction();
      duplicatesRepaired++;
      printjson({ event: 'Repair committed', teamName, duplicateId: duplicate._id, originalId: original._id,
        itemsMatched: itemsResult.matchedCount, itemsModified: itemsResult.modifiedCount,
        extrasMatched: extrasResult.matchedCount, extrasModified: extrasResult.modifiedCount,
        deletedMaterials: deleteResult.deletedCount });
    } catch (error) {
      printjson({ event: 'Repair failed', teamName, duplicateId: duplicate._id, originalId: original._id,
        error: error.message, duplicatesRepaired });
      session.abortTransaction();
      print('Current repair rolled back. Earlier committed repairs remain applied.');
      throw error;
    } finally {
      session.endSession();
    }
  }
}
printjson({ event: 'Finished', apply, groupsFound, groupsSkipped, duplicatesSkipped, duplicatesReady, duplicatesRepaired });
if (!apply) {
  print('Preview only. Set apply=true to repair unambiguous pairs. Ambiguous groups are skipped.');
}
