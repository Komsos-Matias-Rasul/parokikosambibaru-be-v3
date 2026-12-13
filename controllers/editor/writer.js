const errs = require('../../lib/const');
const { isTimeoutError } = require('../../lib/helper');

module.exports = {
  async getAllWriters(req, res) {
    try {
      const [rows] = await this.db.query({
        sql: 'SELECT * FROM writers ORDER BY id',
        timeout: 10000,
      });

      const writers = rows.map((row) => ({
        id: Number(row.id),
        writer_name: row.writer_name ?? '',
      }));

      return this.res.successWithStatusOKJSON(req, res, null, { writers });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async createWriter(req, res) {
    if (!req.body || typeof req.body !== 'object') {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error(errs.ErrInvalidBody),
        'missing request body',
        null
      );
    }

    const writer = typeof req.body.writer === 'string' ? req.body.writer : '';
    const payload = { writer };

    if (!writer.trim()) {
      const err = new Error('missing writer name');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, payload);
    }

    try {
      await this.db.query(
        {
          sql: 'INSERT INTO writers (writer_name) VALUES (?)',
          timeout: 10000,
        },
        [writer]
      );

      return this.res.successWithStatusJSON(req, res, 201, payload, {
        message: 'writer created successfully',
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, payload);
      }
      return this.res.abortDatabaseError(req, res, err, payload);
    }
  },
};
