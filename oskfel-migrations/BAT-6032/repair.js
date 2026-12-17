const apply = false;

let duplicatesFound = 0;
let duplicatesRemoved = 0;

printjson({ event: 'Started', database: db.getName(), apply });

const groups = db.getCollection('Jobs:Materials').aggregate([
  { $match: { isDeleted: { $ne: true }, teamName: { $type: 'string', $ne: '' }, name: { $type: 'string', $ne: '' } } },
  { $sort: { _id: 1 } },
  {
    $group: {
      _id: { teamName: '$teamName', name: '$name' },
      materials: { $push: '$$ROOT' },
      count: { $sum: 1 }
    }
  },
  { $match: { count: { $gt: 1 } } }
], { allowDiskUse: true, collation: { locale: 'simple' } }).toArray();

for (const group of groups) {
  const first = group.materials[0];
  const teamName = group._id.teamName;

  printjson({ event: 'Duplicate group', teamName, name: first.name, keepId: first._id, count: group.count });

  for (let index = 1; index < group.materials.length; index++) {
    const duplicate = group.materials[index];
    duplicatesFound++;

    printjson({ event: 'Merge planned', teamName, name: duplicate.name, keepId: first._id,
      removeId: duplicate._id, apply });

    if (!apply) {
      continue;
    }

    const session = db.getMongo().startSession();
    try {
      session.startTransaction();
      const database = session.getDatabase(db.getName());
      const materials = database.getCollection('Jobs:Materials');
      const items = database.getCollection('Jobs:Items');
      const extras = database.getCollection('Jobs:ItemExtras');

      if (!materials.findOne({ _id: first._id, $expr: { $eq: ['$$ROOT', { $literal: first }] } }) ||
          !materials.findOne({ _id: duplicate._id, $expr: { $eq: ['$$ROOT', { $literal: duplicate }] } })) {
        throw new Error('Material changed. Run the preview again.');
      }

      const itemsResult = items.updateMany(
        { teamName, 'pricedMaterials.material._id': duplicate._id },
        { $set: {
          'pricedMaterials.$[line].material._id': first._id,
          'pricedMaterials.$[line].material.catalogue': first.catalogue ?? null,
          'pricedMaterials.$[line].material.stockCode': first.stockCode ?? null
        } },
        { arrayFilters: [{ 'line.material._id': duplicate._id }] }
      );
      const extrasResult = extras.updateMany(
        { teamName, 'materialModifiers.material._id': duplicate._id },
        { $set: {
          'materialModifiers.$[line].material._id': first._id,
          'materialModifiers.$[line].material.catalogue': first.catalogue ?? null,
          'materialModifiers.$[line].material.stockCode': first.stockCode ?? null
        } },
        { arrayFilters: [{ 'line.material._id': duplicate._id }] }
      );

      if (items.countDocuments({ 'pricedMaterials.material._id': duplicate._id }) > 0 ||
          extras.countDocuments({ 'materialModifiers.material._id': duplicate._id }) > 0) {
        throw new Error('Duplicate still has references.');
      }

      const deleted = materials.deleteOne({ _id: duplicate._id, teamName });
      if (deleted.deletedCount !== 1) {
        throw new Error('Duplicate could not be deleted.');
      }

      session.commitTransaction();
      duplicatesRemoved++;
      printjson({ event: 'Merged', teamName, keepId: first._id, removedId: duplicate._id,
        pricedItemsUpdated: itemsResult.modifiedCount, extrasUpdated: extrasResult.modifiedCount });
    } catch (error) {
      session.abortTransaction();
      printjson({ event: 'Merge rolled back', removeId: duplicate._id, error: error.message, duplicatesRemoved });
      throw error;
    } finally {
      session.endSession();
    }
  }
}

printjson({ event: 'Finished', apply, groupsFound: groups.length, duplicatesFound, duplicatesRemoved });
