const { parseStrictInt, isTimeoutError } = require('../../lib/helper');
const { getCloudStorage } = require('../../lib/storage');
const { getSignedURL } = require('../../services/imageUpload');
const { moveObject } = require('../../services/updateObjectName');
const { SOURCE_GCS, SOURCE_INPUT, validateImgRequests } = require('./helper');

module.exports = {
  async getEditionCoverImg(req, res) {
    const { year, editionId, fileName } = req.params;

    let storageBucket;
    try {
      storageBucket = getCloudStorage().storageBucket;
    } catch (err) {
      return this.res.abortStorageError(req, res, err, null);
    }

    const objectPath = `zaitun/editions/${year}/${editionId}/${fileName}`;
    const file = storageBucket.file(objectPath);

    try {
      const [exists] = await file.exists();
      if (!exists) {
        return this.res.abortNoObject(req, res, new Error('storage: object doesn\'t exist'), null);
      }

      let dataBuffer;
      try {
        [dataBuffer] = await file.download();
      } catch (readErr) {
        return this.res.abortReadFailure(req, res, readErr, null);
      }

      const [metadata] = await file.getMetadata();
      return this.res.successWithData(
        req,
        res,
        metadata?.contentType || 'application/octet-stream',
        dataBuffer,
        fileName
      );
    } catch (err) {
      if (err && err.code === 404) {
        return this.res.abortNoObject(req, res, err, null);
      }
      return this.res.abortStorageError(req, res, err, null);
    }
  },

  async saveEditionCover(req, res) {
    const editionId = req.params.editionId;
    const parsedEditionId = parseStrictInt(editionId);
    if (Number.isNaN(parsedEditionId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionId}": invalid syntax`);
      // Go v2 calls AbortInvalidArticle here
      return this.res.abortInvalidArticle(req, res, err, err.message, null);
    }

    if (!req.body || typeof req.body !== 'object') {
      const err = new Error('invalid request body');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const payload = {
      fileName: typeof req.body.fileName === 'string' ? req.body.fileName : '',
      contentType: typeof req.body.contentType === 'string' ? req.body.contentType : '',
    };

    const valErr = validateImgRequests(payload.fileName, payload.contentType);
    if (valErr) {
      return this.res.abortInvalidRequestBody(req, res, valErr, valErr.message, payload);
    }

    try {
      const [rows] = await this.db.query(
        {
          sql: `
            SELECT edition_year FROM editions
            WHERE id = ?`,
          timeout: 10000,
        },
        [parsedEditionId]
      );

      if (!rows || rows.length === 0) {
        return this.res.abortDatabaseError(
          req,
          res,
          new Error('sql: no rows in result set'),
          payload
        );
      }

      const year = Number(rows[0].edition_year);
      const obj = `zaitun/editions/${year}/${parsedEditionId}/${payload.fileName}`;

      let signedUrl;
      try {
        signedUrl = await getSignedURL(obj, payload.contentType);
      } catch (storageErr) {
        return this.res.abortStorageError(req, res, storageErr, payload);
      }

      return this.res.successWithStatusOKJSON(req, res, payload, {
        url: signedUrl,
        location: obj,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, payload);
      }
      return this.res.abortDatabaseError(req, res, err, payload);
    }
  },

  async updateEditionThumbnail(req, res) {
    const editionId = req.params.editionId;
    const parsedEditionId = parseStrictInt(editionId);
    if (Number.isNaN(parsedEditionId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionId}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    if (!req.body || typeof req.body !== 'object') {
      const err = new Error('invalid request body');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const payload = {
      fileName: typeof req.body.fileName === 'string' ? req.body.fileName : '',
    };

    if (payload.fileName.trim() === '') {
      const err = new Error('empty filename');
      return this.res.abortInvalidRequestBody(req, res, err, 'empty filename', null);
    }

    try {
      await this.db.query(
        {
          sql: `
            UPDATE editions
            SET thumb_img = ?
            WHERE id = ?`,
          timeout: 10000,
        },
        [payload.fileName, parsedEditionId]
      );

      return this.res.successWithStatusOKJSON(req, res, payload, {
        message: 'thumbnail updated successfully',
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, payload);
      }
      return this.res.abortDatabaseError(req, res, err, payload);
    }
  },

  async renameEditionCover(req, res) {
    const editionId = req.params.editionId;
    const parsedEditionId = parseStrictInt(editionId);
    if (Number.isNaN(parsedEditionId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionId}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    if (!req.body || typeof req.body !== 'object') {
      const err = new Error('invalid request body');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const payload = {
      newCover: typeof req.body.newCover === 'string' ? req.body.newCover : '',
      source: typeof req.body.source === 'string' ? req.body.source : '',
    };

    if (payload.newCover.trim() === '') {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error('newCover is empty'),
        'source must be either google-cloud or user-input',
        payload
      );
    }
    if (!/\.(png|jpe?g|webp)$/i.test(payload.newCover)) {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error('invalid file extension'),
        'newHeadline must have extension (.png, .jpg, .jpeg, .webp)',
        payload
      );
    }
    if (payload.source !== SOURCE_GCS && payload.source !== SOURCE_INPUT) {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error('invalid source field'),
        'source must be either google-cloud or user-input',
        payload
      );
    }

    if (payload.source === SOURCE_GCS) {
      try {
        await this.db.query(
          {
            sql: `
              UPDATE editions
              SET cover_img = ?
              WHERE id = ?
            `,
            timeout: 10000,
          },
          [payload.newCover, parsedEditionId]
        );

        return this.res.successWithStatusOKJSON(req, res, payload, {
          message: 'Filename updated successfully',
          id: parsedEditionId,
        });
      } catch (err) {
        if (isTimeoutError(err)) {
          return this.res.abortDatabaseTimeout(req, res, err, payload);
        }
        return this.res.abortDatabaseError(req, res, err, payload);
      }
    }

    let conn;
    try {
      const [rows] = await this.db.query(
        {
          sql: `
            SELECT cover_img, thumb_img, edition_year
            FROM editions
            WHERE id = ?`,
          timeout: 10000,
        },
        [parsedEditionId]
      );

      if (!rows || rows.length === 0) {
        const err = new Error('sql: no rows in result set');
        return this.res.abortEditionNotFound(req, res, err, err.message, payload);
      }

      const oldCover = rows[0].cover_img ?? '';
      const oldThumbnail = rows[0].thumb_img ?? '';
      const year = Number(rows[0].edition_year);

      if (oldCover === '/static/placeholder.jpg' || oldThumbnail === '/static/placeholder.jpg') {
        const err = new Error('cannot modify default object');
        return this.res.abortWithStatusJSON(req, res, err, err.message, '', 401, payload);
      }

      const escapedOldCoverObj = oldCover.startsWith('/') ? oldCover.slice(1) : oldCover;
      const escapedOldThumbnailObj = oldThumbnail.startsWith('/')
        ? oldThumbnail.slice(1)
        : oldThumbnail;

      const splitNewCover = payload.newCover.split('.');
      const ext = splitNewCover[splitNewCover.length - 1];
      const trimNewCover = payload.newCover.slice(0, -(ext.length + 1));

      const escapedNewCover = `/zaitun/editions/${year}/${parsedEditionId}/${payload.newCover}`;
      const escapedNewThumbnail = `/zaitun/editions/${year}/${parsedEditionId}/thumb_${trimNewCover}.jpg`;

      let oldCoverObj;
      let oldThumbnailObj;
      let newCoverObj;
      let newThumbnailObj;

      try {
        oldCoverObj = decodeURIComponent(escapedOldCoverObj);
        newCoverObj = decodeURIComponent(
          `zaitun/editions/${year}/${parsedEditionId}/${payload.newCover}`
        );
      } catch (decErr) {
        return this.res.abortWithStatusJSON(
          req,
          res,
          decErr,
          'failed to decode cover',
          decErr.message,
          500,
          payload
        );
      }

      try {
        oldThumbnailObj = decodeURIComponent(escapedOldThumbnailObj);
        newThumbnailObj = decodeURIComponent(
          `zaitun/editions/${year}/${parsedEditionId}/thumb_${trimNewCover}.jpg`
        );
      } catch (decErr) {
        return this.res.abortWithStatusJSON(
          req,
          res,
          decErr,
          'failed to decode thumbnail',
          decErr.message,
          500,
          payload
        );
      }

      conn = await this.db.getConnection();
      await conn.beginTransaction();

      await conn.query(
        `
        UPDATE editions
        SET cover_img = ?, thumb_img = ?
        WHERE id = ?
      `,
        [escapedNewCover, escapedNewThumbnail, parsedEditionId]
      );

      let thumbnailAttrs;
      try {
        await moveObject(oldCoverObj, newCoverObj);
        thumbnailAttrs = await moveObject(oldThumbnailObj, newThumbnailObj);
      } catch (storageErr) {
        await conn.rollback();
        return this.res.abortStorageError(req, res, storageErr, payload);
      }

      await conn.commit();

      return this.res.successWithStatusOKJSON(req, res, payload, {
        message: 'Filename updated successfully',
        id: parsedEditionId,
        updatedAt: thumbnailAttrs.updated.toISOString(),
      });
    } catch (err) {
      if (conn) {
        try {
          await conn.rollback();
        } catch (_rbErr) {}
      }
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, payload);
      }
      return this.res.abortDatabaseError(req, res, err, payload);
    } finally {
      if (conn) conn.release();
    }
  },
};
