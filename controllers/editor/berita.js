const conf = require('../../conf');
const { parseDbTime, parseStrictInt, isTimeoutError, sanitizePlainText } = require('../../lib/helper');
const { getSignedURL } = require('../../services/imageUpload');

module.exports = {
  async getAllBerita(req, res) {
    try {
      const [rows] = await this.db.query({
        sql: `
          SELECT id, title, section, thumb_img, descriptions,
          details, created_at, publish_start, publish_end FROM announcements
          WHERE deleted_at is null ORDER BY publish_start DESC`,
        timeout: 10000,
      });

      const news = rows.map((row) => ({
        id: Number(row.id),
        title: sanitizePlainText(row.title ?? ''),
        section: sanitizePlainText(row.section ?? ''),
        thumbImg: row.thumb_img ?? '',
        descriptions: sanitizePlainText(row.descriptions ?? ''),
        details: sanitizePlainText(row.details ?? '', { preserveNewlines: true }),
        createdAt: parseDbTime(row.created_at),
        publishStart: parseDbTime(row.publish_start),
        publishEnd: parseDbTime(row.publish_end),
      }));

      return this.res.successWithStatusOKJSON(req, res, null, news);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async createBerita(req, res) {
    const payload = req.body || {};
    const requiredFields = [
      'title',
      'section',
      'descriptions',
      'details',
      'publishStart',
      'publishEnd',
      'thumbImg',
      'contentType',
    ];

    for (const field of requiredFields) {
      if (typeof payload[field] !== 'string' || payload[field].length === 0) {
        const err = new Error(`Key: 'RequestModel.${field}' Error:Field validation for '${field}' failed on the 'required' tag`);
        return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
      }
    }

    const pubStart = new Date(payload.publishStart);
    if (Number.isNaN(pubStart.getTime())) {
      const err = new Error('invalid publishStart');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }
    const pubEnd = new Date(payload.publishEnd);
    if (Number.isNaN(pubEnd.getTime())) {
      const err = new Error('invalid publishEnd');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const imgPath = '/static/placeholder.jpg';

    try {
      const [result] = await this.db.query(
        {
          sql: `
            INSERT INTO announcements
            (title, section, thumb_img, descriptions, details, publish_start, publish_end)
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `,
          timeout: 10000,
        },
        [
          sanitizePlainText(payload.title),
          sanitizePlainText(payload.section),
          imgPath,
          sanitizePlainText(payload.descriptions),
          sanitizePlainText(payload.details, { preserveNewlines: true }),
          pubStart,
          pubEnd,
        ]
      );

      const beritaId = Number(result.insertId);
      const obj = `berita/${beritaId}/${payload.thumbImg}`;

      let signedUrl;
      try {
        signedUrl = await getSignedURL(obj, payload.contentType);
      } catch (storageErr) {
        return this.res.abortStorageError(req, res, storageErr, payload);
      }

      return this.res.successWithStatusJSON(req, res, 201, null, {
        message: 'berita created successfully',
        url: signedUrl,
        location: obj,
        beritaId,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async updateBeritaThumbnail(req, res) {
    const id = req.params.id;
    const parsedBeritaId = parseStrictInt(id);
    if (Number.isNaN(parsedBeritaId)) {
      const err = new Error(`strconv.Atoi: parsing "${id}": invalid syntax`);
      return this.res.abortInvalidBerita(req, res, err, err.message, null);
    }

    const payload = req.body || {};
    if (!req.body || typeof req.body !== 'object') {
      const err = new Error('invalid request body');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }
    if (typeof payload.objPath !== 'string' || payload.objPath.trim() === '') {
      const err = new Error('empty object path');
      return this.res.abortInvalidRequestBody(req, res, err, 'empty object path', null);
    }

    const compressBody = {
      path: payload.objPath,
      bucketName: conf.GCLOUD_BUCKET,
      targetType: 'webp',
      targetQuality: 80,
    };

    let comp;
    try {
      const resp = await fetch(conf.COMPRESS_FUNCTION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(compressBody),
      });
      try {
        comp = await resp.json();
      } catch (decodeErr) {
        return this.res.abortWithStatusJSON(
          req,
          res,
          decodeErr,
          'failed to read compress API response',
          decodeErr.message,
          500,
          compressBody
        );
      }
      if (!resp.ok || !comp?.url) {
        const compErr = new Error(comp?.error || `compress API status ${resp.status}`);
        return this.res.abortWithStatusJSON(
          req,
          res,
          compErr,
          'failed to compress image thumbnail',
          compErr.message,
          500,
          compressBody
        );
      }
    } catch (fetchErr) {
      return this.res.abortWithStatusJSON(
        req,
        res,
        fetchErr,
        'failed to call image compression API',
        fetchErr.message,
        500,
        compressBody
      );
    }

    try {
      await this.db.query(
        {
          sql: `
            UPDATE announcements
            SET thumb_img = ?
            WHERE id = ?`,
          timeout: 10000,
        },
        [comp?.url ?? '', parsedBeritaId]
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

  async updateBeritaInfo(req, res) {
    const beritaId = req.params.id;
    if (!beritaId) {
      return this.res.abortInvalidRequestBody(req, res, null, 'berita id is required', null);
    }

    const payload = req.body || {};
    const requiredFields = [
      'title',
      'section',
      'descriptions',
      'details',
      'publishStart',
      'publishEnd',
    ];
    for (const field of requiredFields) {
      if (typeof payload[field] !== 'string' || payload[field].length === 0) {
        const err = new Error(`missing required field: ${field}`);
        return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
      }
    }

    const pubStart = new Date(payload.publishStart);
    if (Number.isNaN(pubStart.getTime())) {
      const err = new Error('Invalid publishStart');
      return this.res.abortInvalidRequestBody(
        req,
        res,
        err,
        'Invalid publishStart format (use ISO 8601)',
        null
      );
    }
    const pubEnd = new Date(payload.publishEnd);
    if (Number.isNaN(pubEnd.getTime())) {
      const err = new Error('Invalid publishEnd');
      return this.res.abortInvalidRequestBody(
        req,
        res,
        err,
        'Invalid publishEnd format (use ISO 8601)',
        null
      );
    }

    try {
      const [result] = await this.db.query(
        {
          sql: `UPDATE announcements SET 
                  title = ?,
                  section = ?,
                  descriptions = ?,
                  details = ?,
                  publish_start = ?,
                  publish_end = ?
                WHERE id = ?`,
          timeout: 10000,
        },
        [
          sanitizePlainText(payload.title),
          sanitizePlainText(payload.section),
          sanitizePlainText(payload.descriptions),
          sanitizePlainText(payload.details, { preserveNewlines: true }),
          pubStart,
          pubEnd,
          beritaId,
        ]
      );

      if (result.affectedRows === 0) {
        const [existsRows] = await this.db.query(
          'SELECT EXISTS(SELECT 1 FROM announcements WHERE id = ?) AS ex',
          [beritaId]
        );
        if (!existsRows[0]?.ex) {
          return this.res.abortDatabaseError(req, res, null, 'Berita not found');
        }
      }

      const responsePayload = {
        _id: beritaId,
        data: {
          message: 'publishing period updated successfully',
        },
        timestamp: Math.floor(Date.now() / 1000),
      };

      return this.res.successWithStatusJSON(req, res, 200, null, responsePayload);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async deleteBeritaPermanent(req, res) {
    const beritaid = req.params.id;
    const id = parseStrictInt(beritaid);
    if (Number.isNaN(id)) {
      const err = new Error(`strconv.Atoi: parsing "${beritaid}": invalid syntax`);
      return this.res.abortInvalidBerita(req, res, err, err.message, null);
    }

    try {
      const [checkRows] = await this.db.query(
        'SELECT EXISTS(SELECT 1 FROM announcements WHERE id = ?) AS ex',
        [id]
      );
      if (!checkRows[0]?.ex) {
        return this.res.abortArticleNotFound(req, res, null, '', null);
      }

      await this.db.query('DELETE FROM announcements WHERE id = ?', [id]);

      return this.res.successWithStatusJSON(req, res, 202, null, {
        message: 'berita deleted successfully',
      });
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },
};
