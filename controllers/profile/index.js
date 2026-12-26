const { parseStrictInt, isTimeoutError, sanitizePlainText } = require('../../lib/helper');

class ProfileController {
  constructor(db, responses) {
    this.db = db;
    this.res = responses;

    this.getOverviewBerita = this.getOverviewBerita.bind(this);
    this.getAllBerita = this.getAllBerita.bind(this);
    this.getBeritaById = this.getBeritaById.bind(this);
    this.getTopKegiatan = this.getTopKegiatan.bind(this);
  }

  async getOverviewBerita(_req, _res) {}

  async getAllBerita(req, res) {
    try {
      const [rows] = await this.db.query({
        sql: `
          SELECT id, title, section, thumb_img, descriptions FROM announcements
          WHERE deleted_at is null AND publish_start <= now() AND publish_end >= now()
          ORDER BY publish_start DESC`,
        timeout: 10000,
      });

      const news = rows.map((row) => ({
        id: Number(row.id),
        title: sanitizePlainText(row.title ?? ''),
        section: sanitizePlainText(row.section ?? ''),
        thumbImg: row.thumb_img ?? '',
        descriptions: sanitizePlainText(row.descriptions ?? ''),
      }));

      return this.res.successWithStatusOKJSON(req, res, null, news);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getBeritaById(req, res) {
    const id = req.params.beritaId;
    const parsedId = parseStrictInt(id);
    if (Number.isNaN(parsedId)) {
      const err = new Error(`strconv.Atoi: parsing "${id}": invalid syntax`);
      return this.res.abortInvalidBerita(req, res, err, err.message, null);
    }

    try {
      const [rows] = await this.db.query(
        {
          sql: `
            SELECT id, title, section, thumb_img, descriptions, details FROM announcements
            WHERE id = ?`,
          timeout: 10000,
        },
        [parsedId]
      );

      if (!rows || rows.length === 0) {
        const err = new Error('sql: no rows in result set');
        return this.res.abortWithStatusJSON(req, res, err, 'berita not found', err.message, 404, null);
      }

      const row = rows[0];
      const news = {
        id: Number(row.id),
        title: sanitizePlainText(row.title ?? ''),
        section: sanitizePlainText(row.section ?? ''),
        thumbImg: row.thumb_img ?? '',
        descriptions: sanitizePlainText(row.descriptions ?? ''),
        details: sanitizePlainText(row.details ?? '', { preserveNewlines: true }),
      };

      return this.res.successWithStatusOKJSON(req, res, null, news);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getTopKegiatan(req, res) {
    try {
      const [rows] = await this.db.query({
        sql: `
          SELECT id, title, section, thumb_img, descriptions, url FROM announcements
          WHERE deleted_at is null AND publish_start <= now() AND publish_end >= now()`,
        timeout: 10000,
      });

      const news = rows.map((row) => ({
        id: Number(row.id),
        title: sanitizePlainText(row.title ?? ''),
        section: sanitizePlainText(row.section ?? ''),
        thumbImg: row.thumb_img ?? '',
        descriptions: sanitizePlainText(row.descriptions ?? ''),
        url: row.url ?? '',
      }));

      return this.res.successWithStatusOKJSON(req, res, null, news);
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }
}

function newProfileController(db, responses) {
  return new ProfileController(db, responses);
}

module.exports = {
  ProfileController,
  newProfileController,
};
