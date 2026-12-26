const errs = require('../../lib/const');
const {
  parseDbTime,
  parseStrictInt,
  isTimeoutError,
  sanitizePlainText,
  normalizeEditorContentJson,
  extractThumbTextFromContents,
} = require('../../lib/helper');

class ZaitunController {
  constructor(db, responses) {
    this.db = db;
    this.res = responses;

    this.getAllEditions = this.getAllEditions.bind(this);
    this.getActiveEdition = this.getActiveEdition.bind(this);
    this.getEditionById = this.getEditionById.bind(this);
    this.getArticlesByCategory = this.getArticlesByCategory.bind(this);
    this.getArticleBySlug = this.getArticleBySlug.bind(this);
    this.getTopArticles = this.getTopArticles.bind(this);
  }

  async getAllEditions(req, res) {
    try {
      const [rows] = await this.db.query(`
        SELECT id, title, published_at, edition_year, cover_img, thumb_img
        FROM editions WHERE published_at IS NOT NULL`);

      const editions = rows.map((row) => ({
        id: Number(row.id),
        title: row.title ?? '',
        publishedAt: parseDbTime(row.published_at),
        year: row.edition_year !== null ? Number(row.edition_year) : null,
        coverImg: row.cover_img ?? null,
        thumbImg: row.thumb_img ?? null,
      }));

      return this.res.successWithStatusOKJSON(req, res, null, editions);
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getActiveEdition(req, res) {
    try {
      const [activeRows] = await this.db.query({
        sql: `
          SELECT e.id, e.title, e.published_at, e.edition_year, e.cover_img, e.thumb_img
          FROM active_edition ae
          JOIN editions e ON e.id = ae.edition_id
          LIMIT 1
        `,
        timeout: 10000,
      });

      let row = activeRows && activeRows.length > 0 ? activeRows[0] : null;
      if (!row) {
        const [fallbackRows] = await this.db.query({
          sql: `
            SELECT id, title, published_at, edition_year, cover_img, thumb_img
            FROM editions
            WHERE published_at IS NOT NULL
            ORDER BY id DESC
            LIMIT 1
          `,
          timeout: 10000,
        });
        row = fallbackRows && fallbackRows.length > 0 ? fallbackRows[0] : null;
      }

      if (!row) {
        const err = new Error('sql: no rows in result set');
        return this.res.abortEditionNotFound(req, res, err, err.message, null);
      }

      const edition = {
        id: Number(row.id),
        title: sanitizePlainText(row.title ?? ''),
        publishedAt: parseDbTime(row.published_at),
        year: row.edition_year !== null ? Number(row.edition_year) : null,
        coverImg: row.cover_img ?? null,
        thumbImg: row.thumb_img ?? null,
      };

      return this.res.successWithStatusOKJSON(req, res, null, edition);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getEditionById(req, res) {
    const editionId = req.params.editionId;
    const parsedId = parseStrictInt(editionId);
    if (Number.isNaN(parsedId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionId}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    try {
      const [edRows] = await this.db.query(
        `
        SELECT id, title, edition_year, cover_img
        FROM editions WHERE id = ?
      `,
        [parsedId]
      );

      if (!edRows || edRows.length === 0) {
        return this.res.abortDatabaseError(req, res, new Error('sql: no rows in result set'), null);
      }

      const ed = edRows[0];
      const [catRows] = await this.db.query(
        `
        SELECT c.id, c.label, c.order FROM categories c
        WHERE c.edition_id = ? ORDER BY c.order ASC`,
        [ed.id]
      );

      const categories = catRows.map((c) => ({
        id: Number(c.id),
        label: c.label ?? '',
        order: Number(c.order || 0),
      }));

      const edition = {
        id: Number(ed.id),
        title: ed.title ?? '',
        year: Number(ed.edition_year || 0),
        coverImg: ed.cover_img ?? '',
        categories,
      };

      return this.res.successWithStatusOKJSON(req, res, null, edition);
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getArticlesByCategory(req, res) {
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    if (!category) {
      return this.res.abortInvalidCategory(
        req,
        res,
        new Error(errs.ErrInvalidCategory),
        'missing required query (?category=)',
        null
      );
    }

    const catId = parseStrictInt(category);
    if (Number.isNaN(catId)) {
      const err = new Error(`strconv.Atoi: parsing "${category}": invalid syntax`);
      return this.res.abortInvalidCategory(req, res, err, err.message, null);
    }

    try {
      const [rows] = await this.db.query(
        {
          sql: `
            SELECT a.id, a.title, slug, w.writer_name, published_date, a.thumb_img, a.thumb_text, a.edition_id, e.edition_year
            FROM articles as a
            JOIN writers w ON w.id = a.writer_id
            JOIN editions e ON e.id = a.edition_id
            WHERE category_id = ? AND published_date IS NOT NULL`,
          timeout: 10000,
        },
        [catId]
      );

      const articles = rows.map((row) => ({
        id: Number(row.id),
        title: sanitizePlainText(row.title ?? ''),
        slug: row.slug ?? '',
        writerName: row.writer_name ?? '',
        publishedAt: parseDbTime(row.published_date),
        thumbImg: row.thumb_img ?? '',
        thumbText: sanitizePlainText(row.thumb_text ?? ''),
        editionId: Number(row.edition_id || 0),
        year: Number(row.edition_year || 0),
      }));

      return this.res.successWithStatusOKJSON(req, res, null, articles);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getArticleBySlug(req, res) {
    const { year, editionId, slug } = req.params;

    const parsedYear = parseStrictInt(year);
    if (Number.isNaN(parsedYear)) {
      const err = new Error(`strconv.Atoi: parsing "${year}": invalid syntax`);
      return this.res.abortInvalidYear(req, res, err, err.message, null);
    }

    const parsedEditionId = parseStrictInt(editionId);
    if (Number.isNaN(parsedEditionId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionId}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    try {
      const [rows] = await this.db.query(
        `
        SELECT a.id, a.title, slug, w.writer_name, published_date, a.cover_img, c.label,
        content_json, ads_json, a.thumb_img, a.thumb_text
        FROM articles a
        JOIN writers w ON w.id = a.writer_id
        JOIN categories c ON c.id = a.category_id
        JOIN editions e ON e.id = a.edition_id
        WHERE slug=? AND e.edition_year=? AND a.edition_id=?`,
        [slug, parsedYear, parsedEditionId]
      );

      if (!rows || rows.length === 0) {
        const err = new Error('sql: no rows in result set');
        return this.res.abortArticleNotFound(req, res, err, err.message, null);
      }

      const row = rows[0];
      const rawContent = normalizeEditorContentJson(row.content_json);
      const cleanThumb =
        sanitizePlainText(row.thumb_text ?? '') || extractThumbTextFromContents(rawContent);
      const safeAds =
        typeof row.ads_json === 'string' && row.ads_json.trim() !== ''
          ? row.ads_json
          : '{"side":[],"below":""}';
      const article = {
        id: Number(row.id),
        title: sanitizePlainText(row.title ?? ''),
        slug: row.slug ?? '',
        writerName: row.writer_name ?? '',
        publishedAt: parseDbTime(row.published_date),
        coverImg: row.cover_img ?? '',
        thumbImg: row.thumb_img ?? '',
        thumbText: cleanThumb,
        label: row.label ?? '',
        contents: rawContent,
        ads: safeAds,
      };

      return this.res.successWithStatusOKJSON(req, res, null, article);
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getTopArticles(req, res) {
    const editionId = typeof req.query.editionId === 'string' ? req.query.editionId : '';
    if (!editionId) {
      return this.res.abortInvalidEdition(
        req,
        res,
        new Error(errs.ErrInvalidEdition),
        'missing required query (?editionId=)',
        null
      );
    }

    const parsedEditionId = parseStrictInt(editionId);
    if (Number.isNaN(parsedEditionId)) {
      const err = new Error(`strconv.Atoi: parsing "${editionId}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    try {
      const [rows] = await this.db.query(
        `
        SELECT a.id, a.title, slug, w.writer_name, published_date, a.thumb_img, a.thumb_text, a.edition_id, e.edition_year
        FROM articles as a
        JOIN writers w ON w.id = a.writer_id
        JOIN editions e ON e.id = a.edition_id
        WHERE is_top_content = true AND published_date IS NOT NULL AND a.edition_id = ?`,
        [parsedEditionId]
      );

      const articles = rows.map((row) => ({
        id: Number(row.id),
        title: sanitizePlainText(row.title ?? ''),
        slug: row.slug ?? '',
        writerName: row.writer_name ?? '',
        publishedAt: parseDbTime(row.published_date),
        thumbImg: row.thumb_img ?? '',
        thumbText: sanitizePlainText(row.thumb_text ?? ''),
        editionId: Number(row.edition_id || 0),
        year: Number(row.edition_year || 0),
      }));

      return this.res.successWithStatusOKJSON(req, res, null, articles);
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }
}

function newZaitunController(db, responses) {
  return new ZaitunController(db, responses);
}

module.exports = {
  ZaitunController,
  newZaitunController,
};
