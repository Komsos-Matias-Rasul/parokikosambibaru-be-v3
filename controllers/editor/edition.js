const errs = require('../../lib/const');
const { parseDbTime, parseStrictInt, isTimeoutError } = require('../../lib/helper');

module.exports = {
  async getAllEditions(req, res) {
    try {
      const [rows] = await this.db.query({
        sql: `
          SELECT editions.id, title, thumb_img,
            cover_img, published_at, edition_year,
            edition_id as active_edition
          FROM editions, active_edition
          ORDER BY created_at DESC
        `,
        timeout: 10000,
      });

      let activeEdition = 0;
      const editions = rows.map((row) => {
        activeEdition = Number(row.active_edition || 0);
        return {
          id: Number(row.id),
          title: row.title ?? '',
          publishedAt: parseDbTime(row.published_at),
          year: row.edition_year !== null ? Number(row.edition_year) : null,
          coverImg: row.cover_img ?? null,
          thumbImg: row.thumb_img ?? null,
        };
      });

      return this.res.successWithStatusOKJSON(req, res, null, {
        editions,
        activeEdition,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async editEditionInfo(req, res) {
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

    const title = typeof req.body.title === 'string' ? req.body.title : '';
    const year = Number(req.body.year || 0);
    const payload = { title, year };

    if (!title.trim() || Number.isNaN(year) || year < 1970) {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error(errs.ErrInvalidBody),
        'valid title and year (> 1970) are required',
        payload
      );
    }

    try {
      await this.db.query(
        {
          sql: `
            UPDATE editions
            SET title = ?,
            edition_year = ?
            WHERE id = ?
          `,
          timeout: 10000,
        },
        [title, year, parsedEditionId]
      );

      return this.res.successWithStatusOKJSON(req, res, payload, {
        message: 'edition updated successfully',
        id: editionId,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, payload);
      }
      return this.res.abortDatabaseError(req, res, err, payload);
    }
  },

  async getEditionInfo(req, res) {
    const editionId = req.params.editionId;
    const parsedEditionId = parseStrictInt(editionId);
    if (Number.isNaN(parsedEditionId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionId}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    try {
      const [rows] = await this.db.query(
        {
          sql: `SELECT 
            e.id,
            published_at, 
            title,
            ae.edition_id as active_edition
          FROM active_edition ae, editions e
          WHERE e.id = ?`,
          timeout: 10000,
        },
        [parsedEditionId]
      );

      if (!rows || rows.length === 0) {
        const err = new Error('sql: no rows in result set');
        return this.res.abortEditionNotFound(req, res, err, err.message, null);
      }

      const row = rows[0];
      const publishedAt = parseDbTime(row.published_at);
      const activeEdition = row.active_edition !== null ? Number(row.active_edition) : null;
      const edition = {
        id: row.id !== null ? Number(row.id) : null,
        publishedAt,
        published_at: publishedAt,
        title: row.title ?? null,
        activeEdition,
        active_edition: activeEdition,
      };

      return this.res.successWithStatusOKJSON(req, res, null, edition);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async createEdition(req, res) {
    if (!req.body || typeof req.body !== 'object') {
      const err = new Error('invalid request body');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const title = typeof req.body.title === 'string' ? req.body.title : '';
    const year = Number(req.body.year || 0);
    const payload = { title, year };

    if (!title.trim()) {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error(errs.ErrInvalidBody),
        'title is required',
        payload
      );
    }

    if (Number.isNaN(year) || year < 1970) {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error(errs.ErrInvalidBody),
        'year must be greater than 1970',
        payload
      );
    }

    const imgPath = '/static/placeholder.jpg';

    try {
      const [result] = await this.db.query(
        {
          sql: 'INSERT INTO editions (title, edition_year, thumb_img, cover_img) VALUES (?, ?, ?, ?)',
          timeout: 10000,
        },
        [title, year, imgPath, imgPath]
      );

      const id = Number(result.insertId);
      return this.res.successWithStatusJSON(req, res, 201, payload, {
        message: 'edition created successfully',
        id,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, payload);
      }
      return this.res.abortDatabaseError(req, res, err, payload);
    }
  },

  async publishEdition(req, res) {
    const editionId = req.params.editionId;
    const parsedEditionId = parseStrictInt(editionId);
    if (Number.isNaN(parsedEditionId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionId}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    let conn;
    try {
      conn = await this.db.getConnection();
      await conn.beginTransaction();

      await conn.query(
        {
          sql: `
            UPDATE active_edition
            SET edition_id = ?
          `,
          timeout: 10000,
        },
        [parsedEditionId]
      );

      const now = new Date();
      await conn.query(
        {
          sql: `
            UPDATE editions
            SET published_at = ?
            WHERE id = ?
          `,
          timeout: 10000,
        },
        [now, parsedEditionId]
      );

      await conn.commit();

      return this.res.successWithStatusOKJSON(req, res, null, {
        message: 'edition published successfully',
        id: editionId,
      });
    } catch (err) {
      if (conn) {
        try {
          await conn.rollback();
        } catch (_rbErr) {}
      }
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    } finally {
      if (conn) conn.release();
    }
  },
};
