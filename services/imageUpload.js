const { getCloudStorage } = require('../lib/storage');

async function getSignedURL(destination, contentType) {
  const { storageBucket } = getCloudStorage();
  const file = storageBucket.file(destination);

  const [signedUrl] = await file.getSignedUrl({
    version: 'v4',
    action: 'write',
    expires: Date.now() + 3 * 60 * 1000, // 3 minutes, matching Go v2
    contentType,
  });

  return signedUrl;
}

async function refreshCORS(bucket) {
  const targetBucket = bucket || getCloudStorage().storageBucket;
  await targetBucket.setCorsConfiguration([
    {
      method: ['OPTIONS', 'PUT'],
      origin: ['*'],
      responseHeader: ['Content-Type', 'Accept'],
    },
  ]);
}

module.exports = {
  getSignedURL,
  refreshCORS,
};
