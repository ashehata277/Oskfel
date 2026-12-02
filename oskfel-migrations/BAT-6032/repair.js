const teamName = '';
const duplicateId = '';
const originalId = '';
const apply = false;

const duplicateGroups = db.getCollection('Jobs:Materials').aggregate(
  [
    { $match: { isDeleted: { $ne: true }, teamName: { $type: 'string', $ne: '' }, name: { $type: 'string' } } },
    { $set: { normalizedName: { $toLower: { $trim: { input: '$name' } } } } },
    { $match: { normalizedName: { $ne: '' } } },
    { $sort: { teamName: 1, normalizedName: 1, _id: 1 } },
    {
      $group: {
        _id: { teamName: '$teamName', name: '$normalizedName' },
        count: { $sum: 1 },
        materials: {
          $push: {
            _id: '$_id',
            name: '$name',
            stockCode: '$stockCode',
            catalogue: '$catalogue',
            cost: '$cost',
            returnWeeks: '$returnWeeks',
            hireRatePerWeek: '$hireRatePerWeek',
            weight: '$weight',
            units: '$units',
            createdAt: '$createdAt'
          }
        }
      }
    },
    { $match: { count: { $gt: 1 } } },
    { $sort: { '_id.teamName': 1, '_id.name': 1 } }
  ],
  { allowDiskUse: true }
);

let candidateGroups = 0;
for (const group of duplicateGroups.toArray()) {
  candidateGroups++;
  printjson(group);
}
print(`Found ${candidateGroups} same-name material groups across all teams. Review these candidates before merging.`);

if (apply) {
  if (!teamName || !/^[a-f0-9]{24}$/.test(duplicateId) || !/^[a-f0-9]{24}$/.test(originalId)) {
    throw new Error('Set the exact teamName, duplicateId and originalId before running.');
  }
  if (duplicateId === originalId) throw new Error('The duplicate and original must be different records.');

  const session = db.getMongo().startSession();
  try {
    session.startTransaction();
    const database = session.getDatabase(db.getName());
    const duplicate = database
      .getCollection('Jobs:Materials')
      .findOne({ _id: ObjectId(duplicateId), teamName, isDeleted: { $ne: true } });
    const original = database
      .getCollection('Jobs:Materials')
      .findOne({ _id: ObjectId(originalId), teamName, isDeleted: { $ne: true } });

    if (!duplicate || !original) throw new Error('Both active materials must exist in the selected team.');
    if (!String(original.stockCode ?? '').trim() || !original.catalogue?._id)
      throw new Error('The original needs a stock code and catalogue.');
    if (String(duplicate.stockCode ?? '').trim() && duplicate.stockCode.trim() !== original.stockCode.trim()) {
      throw new Error('The materials have different stock codes.');
    }
    if (
      duplicate.name !== original.name ||
      String(duplicate.cost) !== String(original.cost) ||
      String(duplicate.returnWeeks) !== String(original.returnWeeks)
    ) {
      throw new Error('The materials have different names, costs or return weeks.');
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
        { arrayFilters: [{ 'line.material._id': duplicate._id, 'line.material.teamName': teamName }] }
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
        { arrayFilters: [{ 'line.material._id': duplicate._id, 'line.material.teamName': teamName }] }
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
    print('Repair complete.');
  } catch (error) {
    session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
} else {
  print(
    'Audit only. No records changed. To repair a reviewed pair, set teamName, duplicateId, originalId and apply=true.'
  );
}
