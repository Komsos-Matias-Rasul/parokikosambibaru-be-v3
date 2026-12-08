const conf = require('../../conf');
const { parseStrictInt, isTimeoutError } = require('../../lib/helper');
const { getSignedURL } = require('../../services/imageUpload');
const { moveObject } = require('../../services/updateObjectName');
const { SOURCE_GCS, SOURCE_INPUT, validateImgRequests } = require('./helper');

module.exports = {
  async getArticleCoverImg(req, res) {
    const articleId = req.params.articleId;
    const parsedArticleId = parseStrictInt(articleId);
    if (Number.isNaN(parsedArticleId)) {
      const err = new Error(`strconv.Atoi: parsing "${articleId}": invalid syntax`);
      return this.res.abortInvalidArticle(req, res, err, err.message, null);
    }

    try {
      const [rows] = await this.db.query(
        {
          sql: `
            SELECT id, cover_img, thumb_img
            FROM articles
            WHERE id = ?`,
          timeout: 10000,
        },
        [parsedArticleId]
      );

      if (!rows || rows.length === 0) {
        return this.res.abortArticleNotFound(req, res, new Error('sql: no rows in result set'), '', null);
      }

      const row = rows[0];
      const cover = {
        articleId: row.id !== null ? Number(row.id) : null,
        coverImg: row.cover_img ?? null,
        thumbnailImg: row.thumb_img ?? null,
      };

      return this.res.successWithStatusOKJSON(req, res, null, cover);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async saveArticleCover(req, res) {
    const articleId = req.params.articleId;
    const parsedArticleId = parseStrictInt(articleId);
    if (Number.isNaN(parsedArticleId)) {
      const err = new Error(`strconv.Atoi: parsing "${articleId}": invalid syntax`);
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
            JOIN articles ON editions.id = articles.edition_id
            WHERE articles.id = ?`,
          timeout: 10000,
        },
        [parsedArticleId]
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
      const obj = `zaitun/articles/${year}/${parsedArticleId}/${payload.fileName}`;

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

  async updateArticleThumbnail(req, res) {
    const articleId = req.params.articleId;
    const parsedArticleId = parseStrictInt(articleId);
    if (Number.isNaN(parsedArticleId)) {
      const err = new Error(`strconv.Atoi: parsing "${articleId}": invalid syntax`);
      return this.res.abortInvalidArticle(req, res, err, err.message, null);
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
            UPDATE articles
            SET thumb_img = ?
            WHERE id = ?`,
          timeout: 10000,
        },
        [payload.fileName, parsedArticleId]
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

  async saveArticleImageContents(req, res) {
    const articleId = req.params.articleId;
    const parsedArticleId = parseStrictInt(articleId);
    if (Number.isNaN(parsedArticleId)) {
      const err = new Error(`strconv.Atoi: parsing "${articleId}": invalid syntax`);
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
            JOIN articles ON editions.id = articles.edition_id
            WHERE articles.id = ?`,
          timeout: 10000,
        },
        [parsedArticleId]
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
      const obj = `zaitun/articles/${year}/${parsedArticleId}/${payload.fileName}`;

      let signedUrl;
      try {
        signedUrl = await getSignedURL(obj, payload.contentType);
      } catch (storageErr) {
        return this.res.abortStorageError(req, res, storageErr, payload);
      }

      // Remove https://storage.googleapis.com/<bucket> prefix and url query string, matching Go strings.Cut
      let loc = '';
      const bucketIdx = signedUrl.indexOf(conf.GCLOUD_BUCKET);
      if (bucketIdx !== -1) {
        loc = signedUrl.slice(bucketIdx + conf.GCLOUD_BUCKET.length);
      }
      const qIdx = loc.indexOf('?');
      if (qIdx !== -1) {
        loc = loc.slice(0, qIdx);
      }

      return this.res.successWithStatusOKJSON(req, res, payload, {
        url: signedUrl,
        location: loc,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, payload);
      }
      return this.res.abortDatabaseError(req, res, err, payload);
    }
  },

  async renameArticleHeadline(req, res) {
    const articleId = req.params.articleId;
    const parsedArticleId = parseStrictInt(articleId);
    if (Number.isNaN(parsedArticleId)) {
      const err = new Error(`strconv.Atoi: parsing "${articleId}": invalid syntax`);
      return this.res.abortInvalidArticle(req, res, err, err.message, null);
    }

    if (!req.body || typeof req.body !== 'object') {
      const err = new Error('invalid request body');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const payload = {
      newHeadline: typeof req.body.newHeadline === 'string' ? req.body.newHeadline : '',
      source: typeof req.body.source === 'string' ? req.body.source : '',
    };

    if (payload.newHeadline.trim() === '') {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error('newHeadline is empty'),
        'source must be either google-cloud or user-input',
        payload
      );
    }
    if (!/\.(png|jpe?g|webp)$/i.test(payload.newHeadline)) {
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
      const now = new Date();
      try {
        await this.db.query(
          {
            sql: `
              UPDATE articles
              SET cover_img = ?, updated_at = ?
              WHERE id = ?
            `,
            timeout: 10000,
          },
          [payload.newHeadline, now, parsedArticleId]
        );

        return this.res.successWithStatusOKJSON(req, res, payload, {
          message: 'Filename updated successfully',
          id: parsedArticleId,
          updatedAt: now.toISOString(),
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
            SELECT articles.cover_img, articles.thumb_img, editions.edition_year
            FROM articles
            JOIN editions ON articles.edition_id = editions.id
            WHERE articles.id = ?`,
          timeout: 10000,
        },
        [parsedArticleId]
      );

      if (!rows || rows.length === 0) {
        const err = new Error('sql: no rows in result set');
        return this.res.abortArticleNotFound(req, res, err, err.message, payload);
      }

      const oldHeadline = rows[0].cover_img ?? '';
      const oldThumbnail = rows[0].thumb_img ?? '';
      const year = Number(rows[0].edition_year);

      if (oldHeadline === '/static/placeholder.jpg' || oldThumbnail === '/static/placeholder.jpg') {
        const err = new Error('cannot modify default object');
        return this.res.abortWithStatusJSON(req, res, err, err.message, '', 401, payload);
      }

      const escapedOldHeadlineObj = oldHeadline.startsWith('/') ? oldHeadline.slice(1) : oldHeadline;
      const escapedOldThumbnailObj = oldThumbnail.startsWith('/')
        ? oldThumbnail.slice(1)
        : oldThumbnail;

      const splitNewHeadline = payload.newHeadline.split('.');
      const ext = splitNewHeadline[splitNewHeadline.length - 1];
      const trimNewHeadline = payload.newHeadline.slice(0, -(ext.length + 1));

      const escapedNewHeadline = `/zaitun/articles/${year}/${parsedArticleId}/${payload.newHeadline}`;
      const escapedNewThumbnail = `/zaitun/articles/${year}/${parsedArticleId}/thumb_${trimNewHeadline}.jpg`;

      let oldHeadlineObj;
      let oldThumbnailObj;
      let newHeadlineObj;
      let newThumbnailObj;

      try {
        oldHeadlineObj = decodeURIComponent(escapedOldHeadlineObj);
        newHeadlineObj = decodeURIComponent(
          `zaitun/articles/${year}/${parsedArticleId}/${payload.newHeadline}`
        );
      } catch (decErr) {
        return this.res.abortWithStatusJSON(
          req,
          res,
          decErr,
          'failed to decode headline',
          decErr.message,
          500,
          payload
        );
      }

      try {
        oldThumbnailObj = decodeURIComponent(escapedOldThumbnailObj);
        newThumbnailObj = decodeURIComponent(
          `zaitun/articles/${year}/${parsedArticleId}/thumb_${trimNewHeadline}.jpg`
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
        UPDATE articles
        SET cover_img = ?, thumb_img = ?
        WHERE id = ?
      `,
        [escapedNewHeadline, escapedNewThumbnail, parsedArticleId]
      );

      let thumbnailAttrs;
      try {
        await moveObject(oldHeadlineObj, newHeadlineObj);
        thumbnailAttrs = await moveObject(oldThumbnailObj, newThumbnailObj);
      } catch (storageErr) {
        await conn.rollback();
        return this.res.abortStorageError(req, res, storageErr, payload);
      }

      await conn.query(
        `
        UPDATE articles
        SET updated_at = ?
        WHERE id = ?
      `,
        [thumbnailAttrs.updated, parsedArticleId]
      );

      await conn.commit();

      return this.res.successWithStatusOKJSON(req, res, payload, {
        message: 'Filename updated successfully',
        id: parsedArticleId,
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
