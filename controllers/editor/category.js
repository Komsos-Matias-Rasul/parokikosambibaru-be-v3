const errs = require('../../lib/const');
const { parseStrictInt, isTimeoutError } = require('../../lib/helper');

module.exports = {
  async getCategoriesByEdition(req, res) {
    const editionIdParam = req.params.editionId;
    const editionId = parseStrictInt(editionIdParam);
    if (Number.isNaN(editionId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionIdParam}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    try {
      const [rows] = await this.db.query(
        `
        SELECT DISTINCT c.id, c.label
        FROM categories c
        JOIN articles a ON a.category_id = c.id
        WHERE a.edition_id = ?
        ORDER BY c.label ASC
      `,
        [editionId]
      );

      const categories = rows.map((row) => ({
        id: Number(row.id),
        label: row.label ?? '',
      }));

      return this.res.successWithStatusOKJSON(req, res, null, categories);
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async getNonNullCategoriesByEdition(req, res) {
    const editionIdParam = req.params.editionId;
    const editionId = parseStrictInt(editionIdParam);
    if (Number.isNaN(editionId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionIdParam}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    try {
      const [rows] = await this.db.query(
        `
        SELECT DISTINCT c.id, c.label, c.order
        FROM categories c
        JOIN editions e ON e.id = c.edition_id
        WHERE e.id = ? AND c.order IS NOT NULL
        ORDER BY c.label ASC
      `,
        [editionId]
      );

      const categories = rows.map((row) => ({
        id: Number(row.id),
        label: row.label ?? '',
        order: Number(row.order || 0),
      }));

      return this.res.successWithStatusOKJSON(req, res, null, { categories });
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async getCategoriesByArticle(req, res) {
    const articleIdParam = req.params.articleId;
    const articleId = parseStrictInt(articleIdParam);
    if (Number.isNaN(articleId)) {
      const err = new Error(`strconv.Atoi: parsing "${articleIdParam}": invalid syntax`);
      return this.res.abortInvalidArticle(req, res, err, err.message, null);
    }

    try {
      const [rows] = await this.db.query(
        'SELECT id, label, `key` FROM categories WHERE edition_id = (SELECT edition_id FROM articles WHERE articles.id = ?) OR categories.id = 1 ORDER BY id',
        [articleId]
      );

      const categories = rows.map((row) => ({
        id: Number(row.id),
        label: row.label ?? '',
        key: row.key ?? '',
      }));

      return this.res.successWithStatusOKJSON(req, res, null, { categories });
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async createCategory(req, res) {
    if (!req.body || typeof req.body !== 'object') {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error(errs.ErrInvalidBody),
        'missing request body',
        null
      );
    }

    const category = typeof req.body.category === 'string' ? req.body.category : '';
    const editionId = Number(req.body.editionId || 0);
    const payload = { category, editionId };

    if (category.trim().length === 0) {
      const err = new Error('missing category name');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, payload);
    }

    if (!editionId || Number.isNaN(editionId)) {
      return this.res.abortInvalidEdition(
        req,
        res,
        new Error(errs.ErrEditionNotFound),
        'invalid edition',
        payload
      );
    }

    const ck = category.toLowerCase().replace(/ /g, '_');

    try {
      await this.db.query(
        {
          sql: 'INSERT INTO categories (label, `key`, edition_id, `order`) VALUES (?, ?, ?, ?)',
          timeout: 10000,
        },
        [category, ck, editionId, 0]
      );

      return this.res.successWithStatusJSON(req, res, 201, payload, {
        message: 'category created successfully',
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, payload);
      }
      return this.res.abortDatabaseError(req, res, err, payload);
    }
  },

  async updateCategoryOrder(req, res) {
    if (!req.body || typeof req.body !== 'object') {
      return this.res.abortInvalidRequestBody(
        req,
        res,
        new Error(errs.ErrInvalidBody),
        'missing request body',
        null
      );
    }

    const id = Number(req.body.id || 0);
    const newOrder = Number(req.body.newOrder || 0);
    const payload = { id, newOrder };

    if (!id || Number.isNaN(id)) {
      const err = new Error('Invalid category');
      return this.res.abortInvalidCategory(req, res, err, err.message, payload);
    }

    try {
      await this.db.query(
        {
          sql: 'UPDATE categories SET `order` = ? WHERE id = ?',
          timeout: 10000,
        },
        [newOrder, id]
      );

      return this.res.successWithStatusJSON(req, res, 201, payload, {
        message: 'category order updated',
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, payload);
      }
      return this.res.abortDatabaseError(req, res, err, payload);
    }
  },
};
