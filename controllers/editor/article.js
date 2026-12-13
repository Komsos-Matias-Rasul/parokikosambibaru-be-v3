const { parseDbTime, parseStrictInt, isTimeoutError } = require('../../lib/helper');

function formatTitleToSlug(title) {
  let slug = String(title || '').toLowerCase();
  slug = slug.replace(/[^a-z0-9\s]+/g, '');
  slug = slug.trim();
  slug = slug.replace(/ /g, '-');
  return slug;
}

module.exports = {
  async getArticleById(req, res) {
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
            SELECT title, writer_id, cover_img, content_json, category_id, updated_at
            FROM articles WHERE articles.id = ?`,
          timeout: 10000,
        },
        [parsedArticleId]
      );

      if (!rows || rows.length === 0) {
        return this.res.abortArticleNotFound(req, res, new Error('sql: no rows in result set'), '', null);
      }

      const row = rows[0];
      const rawContent =
        typeof row.content_json === 'string' && row.content_json.trim() !== ''
          ? row.content_json
          : '{"blocks":[]}';
      const article = {
        title: row.title ?? null,
        writerId: row.writer_id !== null ? Number(row.writer_id) : null,
        coverImg: row.cover_img ?? null,
        contents: rawContent,
        categoryId: row.category_id !== null ? Number(row.category_id) : null,
        updatedAt: parseDbTime(row.updated_at),
      };

      return this.res.successWithStatusOKJSON(req, res, null, article);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async getArticleByEdition(req, res) {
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
            a.id, 
            a.title, 
            w.writer_name as writer,
            c.label as category, 
            a.published_date,
            e.id as edition_id
          FROM active_edition ae, articles a 
          JOIN categories c ON c.id = a.category_id 
          JOIN editions e ON e.id = a.edition_id 
          JOIN writers w ON w.id = a.writer_id
          WHERE a.edition_id = ?`,
          timeout: 10000,
        },
        [parsedEditionId]
      );

      // Go v2 scans Id and EditionId as *string
      const articles = rows.map((row) => ({
        id: row.id !== null && row.id !== undefined ? String(row.id) : null,
        title: row.title ?? null,
        writer: row.writer ?? null,
        category: row.category ?? null,
        publishedAt: parseDbTime(row.published_date),
        editionId: row.edition_id !== null && row.edition_id !== undefined ? String(row.edition_id) : null,
      }));

      return this.res.successWithStatusOKJSON(req, res, null, { articles });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async getDrafts(req, res) {
    try {
      const [rows] = await this.db.query({
        sql: `SELECT articles.id, title, w.writer_name, c.label as category, updated_at FROM articles
          JOIN categories c ON c.id=articles.category_id
          JOIN writers w ON w.id=articles.writer_id
          WHERE published_date is null`,
        timeout: 10000,
      });

      // Go v2 scans Id as *string; expose both updatedAt and updated_at for compatibility
      const articles = rows.map((row) => {
        const parsedUpdatedAt = parseDbTime(row.updated_at);
        return {
          id: row.id !== null && row.id !== undefined ? String(row.id) : null,
          title: row.title ?? null,
          writer: row.writer_name ?? null,
          category: row.category ?? null,
          updatedAt: parsedUpdatedAt,
          updated_at: parsedUpdatedAt,
        };
      });

      return this.res.successWithStatusOKJSON(req, res, null, { articles });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async archiveArticle(req, res) {
    const articleID = req.params.articleId;
    const id = parseStrictInt(articleID);
    if (Number.isNaN(id)) {
      const err = new Error(`strconv.Atoi: parsing "${articleID}": invalid syntax`);
      return this.res.abortInvalidArticle(req, res, err, err.message, null);
    }

    try {
      const [checkRows] = await this.db.query(
        'SELECT EXISTS(SELECT 1 FROM articles WHERE id = ?) AS ex',
        [id]
      );
      if (!checkRows[0]?.ex) {
        return this.res.abortArticleNotFound(req, res, null, '', null);
      }

      const now = new Date();
      await this.db.query(
        `
        UPDATE articles
        SET archived_date = ?, published_date = NULL
        WHERE id = ?`,
        [now, id]
      );

      return this.res.successWithStatusJSON(req, res, 202, null, {
        message: 'article archived successfully',
      });
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async deleteArticlePermanent(req, res) {
    const articleID = req.params.articleId;
    const id = parseStrictInt(articleID);
    if (Number.isNaN(id)) {
      const err = new Error(`strconv.Atoi: parsing "${articleID}": invalid syntax`);
      return this.res.abortInvalidArticle(req, res, err, err.message, null);
    }

    try {
      const [checkRows] = await this.db.query(
        'SELECT EXISTS(SELECT 1 FROM articles WHERE id = ?) AS ex',
        [id]
      );
      if (!checkRows[0]?.ex) {
        return this.res.abortArticleNotFound(req, res, null, '', null);
      }

      await this.db.query('DELETE FROM articles WHERE id = ?', [id]);

      return this.res.successWithStatusJSON(req, res, 202, null, {
        message: 'article deleted successfully',
      });
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async publishArticle(req, res) {
    const articleID = req.params.articleId;
    const id = parseStrictInt(articleID);
    if (Number.isNaN(id)) {
      const err = new Error(`strconv.Atoi: parsing "${articleID}": invalid syntax`);
      return this.res.abortInvalidArticle(req, res, err, err.message, null);
    }

    try {
      const [checkRows] = await this.db.query(
        'SELECT EXISTS(SELECT 1 FROM articles WHERE id = ?) AS ex',
        [id]
      );
      if (!checkRows[0]?.ex) {
        return this.res.abortArticleNotFound(req, res, null, '', null);
      }

      const now = new Date();
      await this.db.query(
        `
        UPDATE articles
        SET published_date = ?, archived_date = null
        WHERE id = ?`,
        [now, id]
      );

      return this.res.successWithStatusJSON(req, res, 202, null, {
        message: 'article published successfully',
      });
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async createArticle(req, res) {
    if (!req.body || typeof req.body !== 'object') {
      const err = new Error('invalid request body');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const editionId = Number.isInteger(req.body.editionId)
      ? req.body.editionId
      : parseStrictInt(String(req.body.editionId ?? '0'));

    if (Number.isNaN(editionId) || editionId <= 0) {
      const err = new Error('invalid editionId');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const UNCATEGORIZED = 1;
    const UNKNOWN_WRITER = 1;
    const now = new Date();
    const imgPath = '/static/placeholder.jpg';
    const adsStr = '{"side":[],"below":""}';
    const emptyContentJson = '{"blocks":[]}';

    try {
      const [result] = await this.db.query(
        `
        INSERT INTO articles (edition_id, title, category_id, writer_id, created_at, updated_at, cover_img, thumb_img, content_json, ads_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        [
          editionId,
          'Untitled Article',
          UNCATEGORIZED,
          UNKNOWN_WRITER,
          now,
          now,
          imgPath,
          imgPath,
          emptyContentJson,
          adsStr,
        ]
      );

      const articleId = Number(result.insertId);
      return this.res.successWithStatusJSON(req, res, 201, null, {
        message: 'article created successfully',
        article_id: articleId,
      });
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async saveDraft(req, res) {
    const articleIdParam = req.params.articleId;
    const articleId = parseStrictInt(articleIdParam);
    if (Number.isNaN(articleId)) {
      const err = new Error(`strconv.Atoi: parsing "${articleIdParam}": invalid syntax`);
      return this.res.abortInvalidEdition(req, res, err, err.message, null);
    }

    if (!req.body || typeof req.body !== 'object') {
      const err = new Error('invalid request body');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const rawContents = req.body.contents;
    if (rawContents === undefined && req.body.thumbText === undefined) {
      const err = new Error('invalid request body');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    let contentsStr;
    if (typeof rawContents === 'string') {
      contentsStr = rawContents.trim() !== '' ? rawContents : '{"blocks":[]}';
    } else if (rawContents && typeof rawContents === 'object') {
      contentsStr = JSON.stringify(rawContents);
    } else {
      contentsStr = '{"blocks":[]}';
    }
    const thumbText = typeof req.body.thumbText === 'string' ? req.body.thumbText : '';
    const now = new Date();

    try {
      await this.db.query(
        `
        UPDATE articles
        SET content_json = ?, thumb_text = ?, updated_at = ?
        WHERE id = ?
      `,
        [contentsStr, thumbText, now, articleId]
      );

      return this.res.successWithStatusOKJSON(
        req,
        res,
        { content: 'content JSON (hidden)' },
        {
          message: 'draft saved successfully',
          id: articleId,
          updatedAt: now.toISOString(),
        }
      );
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async saveTWC(req, res) {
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

    const title = typeof req.body.title === 'string' ? req.body.title : '';
    const category = Number(req.body.category || 0);
    const writer = Number(req.body.writer || 0);

    if (!title.trim() || !category || !writer || Number.isNaN(category) || Number.isNaN(writer)) {
      const err = new Error('invalid title, category, or writer');
      return this.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }

    const slug = formatTitleToSlug(title);
    const now = new Date();
    const payload = { title, category, writer };

    try {
      await this.db.query(
        `
        UPDATE articles
        SET updated_at = ?, title = ?, slug = ?, category_id = ?, writer_id = ?
        WHERE id = ?`,
        [now, title, slug, category, writer, parsedArticleId]
      );

      return this.res.successWithStatusOKJSON(req, res, payload, {
        message: 'attributes saved successfully',
        article_id: parsedArticleId,
      });
    } catch (err) {
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async getArticleInfo(req, res) {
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
            SELECT id, title, writer_id, category_id, edition_id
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
      const article = {
        id: row.id !== null ? Number(row.id) : null,
        title: row.title ?? null,
        writerId: row.writer_id !== null ? Number(row.writer_id) : null,
        categoryId: row.category_id !== null ? Number(row.category_id) : null,
        editionId: row.edition_id !== null ? Number(row.edition_id) : null,
      };

      return this.res.successWithStatusOKJSON(req, res, null, article);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },

  async getArticleContent(req, res) {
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
            SELECT id, content_json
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
      const rawContent =
        typeof row.content_json === 'string' && row.content_json.trim() !== ''
          ? row.content_json
          : '{"blocks":[]}';
      const article = {
        id: row.id !== null ? Number(row.id) : null,
        contents: rawContent,
      };

      return this.res.successWithStatusOKJSON(req, res, null, article);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  },
};
