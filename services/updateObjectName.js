const { getCloudStorage } = require('../lib/storage');

async function moveObject(oldPath, destination) {
  const { storageBucket } = getCloudStorage();
  const file = storageBucket.file(oldPath);

  await file.move(destination);

  const destFile = storageBucket.file(destination);
  const [metadata] = await destFile.getMetadata();

  return {
    ...metadata,
    updated: metadata && metadata.updated ? new Date(metadata.updated) : new Date(),
  };
}

module.exports = {
  moveObject,
};
