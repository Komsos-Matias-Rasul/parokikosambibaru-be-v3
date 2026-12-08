const { Storage } = require('@google-cloud/storage');
const conf = require('../conf');

let cachedStorage = null;

function getCloudStorage() {
  if (!conf.GOOGLE_CREDENTIALS_BASE64) {
    throw new Error('GOOGLE_CREDENTIALS_BASE64 is not configured');
  }
  if (!conf.GCLOUD_BUCKET) {
    throw new Error('GCLOUD_BUCKET is not configured');
  }

  if (!cachedStorage) {
    // Buffer.from(..., 'base64') handles both padded and unpadded (Go RawStdEncoding) base64 strings
    const jsonStr = Buffer.from(conf.GOOGLE_CREDENTIALS_BASE64.trim(), 'base64').toString('utf8');
    const credentials = JSON.parse(jsonStr);

    const client = new Storage({
      projectId: credentials.project_id,
      credentials,
    });

    cachedStorage = {
      cloudStorageClient: client,
      storageBucket: client.bucket(conf.GCLOUD_BUCKET),
    };
  }

  return cachedStorage;
}

module.exports = {
  getCloudStorage,
};
