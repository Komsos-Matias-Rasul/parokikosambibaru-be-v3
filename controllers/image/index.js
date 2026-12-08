const { getCloudStorage } = require('../../lib/storage');
const articleImageMethods = require('./article');
const editionImageMethods = require('./edition');

class ImageController {
  constructor(db, responses) {
    this.db = db;
    this.res = responses;

    const allMethods = {
      ...articleImageMethods,
      ...editionImageMethods,
    };

    for (const [name, fn] of Object.entries(allMethods)) {
      this[name] = fn.bind(this);
    }

    this.viewBucketAttributes = this.viewBucketAttributes.bind(this);
  }

  async viewBucketAttributes(req, res) {
    try {
      const { storageBucket } = getCloudStorage();
      const [attrs] = await storageBucket.getMetadata();
      return this.res.successWithStatusOKJSON(req, res, null, attrs);
    } catch (err) {
      return this.res.abortStorageError(req, res, err, null);
    }
  }
}

function newImageController(db, responses) {
  return new ImageController(db, responses);
}

module.exports = {
  ImageController,
  newImageController,
};
