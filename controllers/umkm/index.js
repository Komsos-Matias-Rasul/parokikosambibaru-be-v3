const { parseStrictInt, isTimeoutError } = require('../../lib/helper');

const CATEGORY_KULINER = 1;
const CATEGORY_FASHION = 2;
const CATEGORY_JASA = 3;
const CATEGORY_KERAJINAN = 4;
const CATEGORY_TEKNOLOGI_KREATIVITAS = 5;
const CATEGORY_KESEHATAN_PENDIDIKAN = 6;

const CATEGORY_KEYS = [
  'all',
  'kuliner',
  'fashion',
  'jasa',
  'kerajinan',
  'teknologi-kreativitas',
  'kesehatan-pendidikan',
];

const SORT_ZA = 1;
const SORT_PRICE_ASC = 2;
const SORT_PRICE_DESC = 3;

const SORT_KEYS = ['az', 'za', 'price-asc', 'price-desc'];

const MAXIMUM_OFFSET = 433;
const STORE_CATEGORY_MAPPING = [
  '',
  'Kuliner',
  'Fashion',
  'Jasa',
  'Kerajinan',
  'Teknologi & Kreativitas',
  'Kesehatan & Pendidikan',
];

function sortProdukQuery(q, sort) {
  if (sort === SORT_KEYS[SORT_ZA]) {
    return `${q} ORDER BY up.nama DESC`;
  }
  if (sort === SORT_KEYS[SORT_PRICE_ASC]) {
    return `${q} ORDER BY up.harga ASC`;
  }
  if (sort === SORT_KEYS[SORT_PRICE_DESC]) {
    return `${q} ORDER BY up.harga DESC`;
  }
  return `${q} ORDER BY up.nama ASC`;
}

function searchProdukQuery(q, search) {
  if (!search) {
    return { query: q, searchArg: '' };
  }
  if (q.includes('WHERE')) {
    return { query: `${q} AND up.nama LIKE ?`, searchArg: `%${search}%` };
  }
  return { query: `${q} WHERE up.nama LIKE ?`, searchArg: `%${search}%` };
}

function filterProductQuery(q, category) {
  if (category === CATEGORY_KEYS[CATEGORY_KULINER]) {
    return `${q} WHERE ut.kategori=${CATEGORY_KULINER}`;
  }
  if (category === CATEGORY_KEYS[CATEGORY_FASHION]) {
    return `${q} WHERE ut.kategori=${CATEGORY_FASHION}`;
  }
  if (category === CATEGORY_KEYS[CATEGORY_JASA]) {
    return `${q} WHERE ut.kategori=${CATEGORY_JASA}`;
  }
  if (category === CATEGORY_KEYS[CATEGORY_KERAJINAN]) {
    return `${q} WHERE ut.kategori=${CATEGORY_KERAJINAN}`;
  }
  if (category === CATEGORY_KEYS[CATEGORY_TEKNOLOGI_KREATIVITAS]) {
    return `${q} WHERE ut.kategori=${CATEGORY_TEKNOLOGI_KREATIVITAS}`;
  }
  if (category === CATEGORY_KEYS[CATEGORY_KESEHATAN_PENDIDIKAN]) {
    return `${q} WHERE ut.kategori=${CATEGORY_KESEHATAN_PENDIDIKAN}`;
  }
  return q;
}

function sortTokoQuery(q, sort) {
  if (sort === 'Z-A') {
    return `${q} ORDER BY t.nama DESC`;
  }
  return `${q} ORDER BY t.nama ASC`;
}

class UMKMController {
  constructor(db, responses) {
    this.db = db;
    this.res = responses;

    this.getProduct = this.getProduct.bind(this);
    this.getRandomProduct = this.getRandomProduct.bind(this);
    this.getProductById = this.getProductById.bind(this);
    this.getToko = this.getToko.bind(this);
    this.getTokoById = this.getTokoById.bind(this);
    this.getSuggest = this.getSuggest.bind(this);
  }

  async getProduct(req, res) {
    const sort = typeof req.query.sort === 'string' ? req.query.sort : '';
    if (!sort) {
      const e = new Error('invalid sort');
      return this.res.abortWithStatusJSON(req, res, e, 'invalid sort', e.message, 400, null);
    }

    const page = typeof req.query.page === 'string' ? req.query.page : '';
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const search = typeof req.query.q === 'string' ? req.query.q : '';

    if (!category || !CATEGORY_KEYS.includes(category)) {
      const e = new Error('invalid category');
      return this.res.abortWithStatusJSON(req, res, e, 'invalid category', e.message, 400, null);
    }

    const currPage = parseStrictInt(page);
    if (Number.isNaN(currPage) || currPage < 1) {
      const e = new Error('invalid page');
      return this.res.abortWithStatusJSON(req, res, e, 'invalid page', e.message, 400, null);
    }

    try {
      let qCount = `SELECT count(up.id) AS cnt FROM umkm_products up 
        JOIN umkm_toko ut ON up.id_toko = ut.id`;
      qCount = filterProductQuery(qCount, category);
      const countSearch = searchProdukQuery(qCount, search);

      const countParams = countSearch.searchArg ? [countSearch.searchArg] : [];
      const [countRows] = await this.db.query(
        { sql: countSearch.query, timeout: 20000 },
        countParams
      );
      const ctr = Number(countRows[0]?.cnt || 0);

      let q = `SELECT up.id, up.nama, up.foto, up.harga, ut.nama AS store_nama, ut.kategori FROM umkm_products up 
        JOIN umkm_toko ut ON up.id_toko = ut.id`;
      q = filterProductQuery(q, category);
      const listSearch = searchProdukQuery(q, search);
      q = sortProdukQuery(listSearch.query, sort);
      q = `${q} LIMIT 20 OFFSET ${(currPage - 1) * 20}`;

      const listParams = listSearch.searchArg ? [listSearch.searchArg] : [];
      const [produkRows] = await this.db.query({ sql: q, timeout: 20000 }, listParams);

      const listProduk = produkRows.map((row) => {
        const cat = Number(row.kategori) || 0;
        return {
          id: row.id !== null ? Number(row.id) : null,
          name: row.nama ?? null,
          img: row.foto ?? null,
          price: row.harga !== null ? Number(row.harga) : null,
          storeName: row.store_nama ?? null,
          category: STORE_CATEGORY_MAPPING[cat] || '',
        };
      });

      return this.res.successWithStatusOKJSON(req, res, null, {
        produk: listProduk,
        pageSize: 20,
        currPage,
        itemCount: ctr,
        pageCount: Math.trunc(ctr / 20) + 1,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getRandomProduct(req, res) {
    try {
      const offset = Math.trunc(Math.random() * MAXIMUM_OFFSET);
      const [produkRows] = await this.db.query(
        {
          sql: `
            SELECT up.id, up.nama, up.foto, up.harga, ut.nama AS store_nama, ut.kategori FROM umkm_products up 
            JOIN umkm_toko ut ON up.id_toko = ut.id ORDER BY up.nama
            LIMIT 18 OFFSET ?
          `,
          timeout: 20000,
        },
        [offset]
      );

      const listProduk = produkRows.map((row) => {
        const cat = Number(row.kategori) || 0;
        return {
          id: row.id !== null ? Number(row.id) : null,
          name: row.nama ?? null,
          img: row.foto ?? null,
          price: row.harga !== null ? Number(row.harga) : null,
          storeName: row.store_nama ?? null,
          category: STORE_CATEGORY_MAPPING[cat] || '',
        };
      });

      return this.res.successWithStatusOKJSON(req, res, null, { products: listProduk });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getProductById(req, res) {
    const productId = req.params.productId;

    try {
      const [rows] = await this.db.query(
        {
          sql: `
            SELECT 
              up.id, up.nama, up.foto, up.harga, up.deskripsi,
              ut.id AS toko_id, ut.nama AS toko_nama, ut.logo, ut.kategori, ut.jenis_produk,
              ut.alamat, ut.kontak_whatsapp, ut.kontak_instagram,
              ut.kontak_facebook, ut.kontak_telepon
            FROM umkm_products up
            JOIN umkm_toko ut ON up.id_toko = ut.id
            WHERE up.id = ?
          `,
          timeout: 10000,
        },
        [productId]
      );

      if (!rows || rows.length === 0) {
        const err = new Error('sql: no rows in result set');
        return this.res.abortWithStatusJSON(
          req,
          res,
          err,
          'produk tidak ditemukan',
          err.message,
          404,
          null
        );
      }

      const row = rows[0];
      const kategoriInt = Number(row.kategori) || 0;
      const kategoriLabel =
        kategoriInt >= 0 && kategoriInt < STORE_CATEGORY_MAPPING.length
          ? STORE_CATEGORY_MAPPING[kategoriInt]
          : '';

      const product = {
        id: row.id !== null ? Number(row.id) : null,
        name: row.nama ?? null,
        img: row.foto ?? null,
        price: row.harga !== null ? Number(row.harga) : null,
        description: row.deskripsi ?? null,
        toko: {
          id: row.toko_id !== null ? Number(row.toko_id) : null,
          nama: row.toko_nama ?? null,
          logo: row.logo ?? null,
          kategori: kategoriInt,
          kategoriLabel,
          jenisProduk: row.jenis_produk ?? null,
          alamat: row.alamat ?? null,
          whatsapp: row.kontak_whatsapp ?? null,
          instagram: row.kontak_instagram ?? null,
          facebook: row.kontak_facebook ?? null,
          telepon: row.kontak_telepon ?? null,
        },
      };

      return this.res.successWithStatusOKJSON(req, res, null, { product });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getToko(req, res) {
    const filter = typeof req.query.filter === 'string' ? req.query.filter : '';
    const search = typeof req.query.q === 'string' ? req.query.q : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : '';

    let page = Number.parseInt(req.query.page ?? '1', 10);
    let limit = Number.parseInt(req.query.limit ?? '15', 10);

    if (Number.isNaN(page) || page < 1) page = 1;
    if (Number.isNaN(limit) || limit < 1 || limit > 50) limit = 15;

    const offset = (page - 1) * limit;

    let baseQ = `SELECT t.id, t.nama, t.logo, t.kategori, t.jenis_produk, t.alamat,
      t.kontak_whatsapp, t.kontak_instagram, t.kontak_facebook, t.kontak_telepon,
      COUNT(p.id) AS jumlah_produk
      FROM umkm_toko t
      LEFT JOIN umkm_products p ON p.id_toko = t.id`;

    let countQ = `SELECT COUNT(DISTINCT t.id) AS total FROM umkm_toko t`;
    const params = [];

    let whereAdded = false;
    if (filter !== '') {
      const parsedKat = Number.parseInt(filter, 10);
      const kategori = Number.isNaN(parsedKat) ? 0 : parsedKat;
      baseQ += ' WHERE t.kategori = ?';
      countQ += ' WHERE t.kategori = ?';
      params.push(kategori);
      whereAdded = true;
    }
    if (search !== '') {
      const clause = whereAdded ? ' AND t.nama LIKE ?' : ' WHERE t.nama LIKE ?';
      baseQ += clause;
      countQ += clause;
      params.push(`%${search}%`);
    }

    baseQ += ' GROUP BY t.id';
    baseQ = sortTokoQuery(baseQ, sort);
    baseQ += ` LIMIT ${limit} OFFSET ${offset}`;

    try {
      const [countRows] = await this.db.query({ sql: countQ, timeout: 10000 }, params);
      const total = Number(countRows[0]?.total || 0);

      const [tokoRows] = await this.db.query({ sql: baseQ, timeout: 10000 }, params);

      const listToko = tokoRows.map((row) => ({
        id: row.id !== null ? Number(row.id) : null,
        nama: row.nama ?? null,
        logo: row.logo ?? null,
        kategori: row.kategori !== null ? Number(row.kategori) : null,
        jenisProduk: row.jenis_produk ?? null,
        alamat: row.alamat ?? null,
        whatsapp: row.kontak_whatsapp ?? null,
        instagram: row.kontak_instagram ?? null,
        facebook: row.kontak_facebook ?? null,
        telepon: row.kontak_telepon ?? null,
        jumlahProduk: Number(row.jumlah_produk || 0),
      }));

      const totalPages = Math.trunc((total + limit - 1) / limit);

      return this.res.successWithStatusOKJSON(req, res, null, {
        toko: listToko,
        total,
        page,
        totalPages,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getTokoById(req, res) {
    const tokoId = req.params.tokoId;

    try {
      const [tokoRows] = await this.db.query(
        {
          sql: `
            SELECT id, nama, logo, kategori, jenis_produk, alamat,
              kontak_whatsapp, kontak_instagram, kontak_facebook, kontak_telepon
            FROM umkm_toko
            WHERE id = ?
          `,
          timeout: 10000,
        },
        [tokoId]
      );

      if (!tokoRows || tokoRows.length === 0) {
        return this.res.abortDatabaseError(req, res, new Error('sql: no rows in result set'), null);
      }

      const row = tokoRows[0];
      const toko = {
        id: row.id !== null ? Number(row.id) : null,
        nama: row.nama ?? null,
        logo: row.logo ?? null,
        kategori: row.kategori !== null ? Number(row.kategori) : null,
        jenisProduk: row.jenis_produk ?? null,
        alamat: row.alamat ?? null,
        whatsapp: row.kontak_whatsapp ?? null,
        instagram: row.kontak_instagram ?? null,
        facebook: row.kontak_facebook ?? null,
        telepon: row.kontak_telepon ?? null,
      };

      const [produkRows] = await this.db.query(
        {
          sql: `
            SELECT id, nama, harga, deskripsi, foto
            FROM umkm_products
            WHERE id_toko = ?
            ORDER BY nama ASC
          `,
          timeout: 10000,
        },
        [tokoId]
      );

      const listProduk = produkRows.map((p) => ({
        id: p.id !== null ? Number(p.id) : null,
        name: p.nama ?? null,
        price: p.harga !== null ? Number(p.harga) : null,
        description: p.deskripsi ?? null,
        img: p.foto ?? null,
      }));

      return this.res.successWithStatusOKJSON(req, res, null, {
        toko,
        produk: listProduk,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }

  async getSuggest(req, res) {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    if (q.length < 2) {
      return this.res.successWithStatusOKJSON(req, res, null, {
        produk: [],
        toko: [],
      });
    }

    const like = `%${q}%`;

    try {
      const [produkRows] = await this.db.query(
        {
          sql: `
            SELECT id, nama
            FROM umkm_products
            WHERE nama LIKE ?
            ORDER BY nama ASC
            LIMIT 5
          `,
          timeout: 5000,
        },
        [like]
      );

      const listProduk = produkRows.map((p) => ({
        id: p.id !== null ? Number(p.id) : null,
        nama: p.nama ?? null,
      }));

      const [tokoRows] = await this.db.query(
        {
          sql: `
            SELECT id, nama, logo
            FROM umkm_toko
            WHERE nama LIKE ?
            ORDER BY nama ASC
            LIMIT 3
          `,
          timeout: 5000,
        },
        [like]
      );

      const listToko = tokoRows.map((t) => ({
        id: t.id !== null ? Number(t.id) : null,
        nama: t.nama ?? null,
        logo: t.logo ?? null,
      }));

      return this.res.successWithStatusOKJSON(req, res, null, {
        produk: listProduk,
        toko: listToko,
      });
    } catch (err) {
      if (isTimeoutError(err)) {
        return this.res.abortDatabaseTimeout(req, res, err, null);
      }
      return this.res.abortDatabaseError(req, res, err, null);
    }
  }
}

function newUMKMController(db, responses) {
  return new UMKMController(db, responses);
}

module.exports = {
  UMKMController,
  newUMKMController,
  STORE_CATEGORY_MAPPING,
};
