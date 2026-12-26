const express = require('express');
const conf = require('./conf');
const { getDB } = require('./lib/db');
const { getCloudStorage } = require('./lib/storage');
const { refreshCORS } = require('./services/imageUpload');
const { newController } = require('./controllers/controller');
const { authMiddleware } = require('./controllers/auth/auth_middleware');

function corsMiddleware(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Content-Length, Accept-Encoding, X-CSRF-Token, Authorization, accept, origin, Cache-Control, X-Requested-With'
  );
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use(corsMiddleware);
  // Accept JSON payloads even when sent with text/plain or omitted Content-Type
  // (e.g. browser fetch({ body: JSON.stringify(...) }) without explicit headers, matching Go/Gin BindJSON).
  app.use(
    express.json({
      limit: '25mb',
      type: (req) => {
        const ct = (req.headers['content-type'] || '').toLowerCase();
        if (!ct) return true;
        return (
          ct.includes('application/json') ||
          ct.includes('+json') ||
          ct.startsWith('text/plain')
        );
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  const db = getDB();
  const c = newController(db);

  // Handle malformed JSON request bodies gracefully like Gin's BindJSON
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
      return c.res.abortInvalidRequestBody(req, res, err, err.message, null);
    }
    return next(err);
  });

  app.get('/', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'parokikosambibaru-be-v3',
      timestamp: Date.now(),
    });
  });

  app.get('/ping', wrap(c.ping));

  /*
   * PROFILE API ROUTES
   */
  app.get('/api/berita', wrap(c.Profile.getAllBerita));
  app.get('/api/berita/:beritaId', wrap(c.Profile.getBeritaById));

  app.get('/api/umkm/toko', wrap(c.UMKM.getToko));
  app.get('/api/umkm/products', wrap(c.UMKM.getProduct));
  app.get('/api/umkm/products/rand', wrap(c.UMKM.getRandomProduct));
  app.get('/api/umkm/products/:productId', wrap(c.UMKM.getProductById));
  app.get('/api/umkm/toko/:tokoId', wrap(c.UMKM.getTokoById));
  app.get('/api/umkm/suggest', wrap(c.UMKM.getSuggest));

  /*
   * PROFILE ADMIN API ROUTES
   */
  app.post('/api/core/berita', wrap(c.Editor.createBerita));

  /*
   * ZAITUN CLIENT API ROUTES
   */
  app.get('/api/editions', wrap(c.Zaitun.getAllEditions));
  app.get('/api/editions/active', wrap(c.Zaitun.getActiveEdition));
  app.get('/api/editions/:editionId', wrap(c.Zaitun.getEditionById));

  app.get('/api/articles', wrap(c.Zaitun.getArticlesByCategory));
  app.get('/api/articles/top', wrap(c.Zaitun.getTopArticles));
  app.get('/api/articles/:year/:editionId/:slug', wrap(c.Zaitun.getArticleBySlug));

  /*
   * ZAITUN ADMIN API ROUTES
   */
  app.post('/api/core/edition', wrap(c.Editor.createEdition));
  app.get('/api/core/editions', wrap(c.Editor.getAllEditions));
  app.get('/api/core/editions/:editionId/info', wrap(c.Editor.getEditionInfo));
  app.get('/api/core/editions/:editionId/articles', wrap(c.Editor.getArticleByEdition));

  app.put('/api/core/editions/:editionId/save-info', wrap(c.Editor.editEditionInfo));
  app.put('/api/core/editions/:editionId/publish', wrap(c.Editor.publishEdition));

  app.post('/api/core/editions/:editionId/cover', wrap(c.Image.saveEditionCover));
  app.put('/api/core/editions/:editionId/cover/thumbnail', wrap(c.Image.updateEditionThumbnail));
  app.put('/api/core/editions/:editionId/cover/rename', wrap(c.Image.renameEditionCover));

  app.post('/api/core/article', wrap(c.Editor.createArticle));
  app.get('/api/core/articles/:articleId', wrap(c.Editor.getArticleById));
  app.get('/api/core/articles/:articleId/info', wrap(c.Editor.getArticleInfo));

  app.put('/api/core/articles/:articleId/save-info', wrap(c.Editor.saveTWC));
  app.put('/api/core/articles/:articleId/save-draft', wrap(c.Editor.saveDraft));
  app.put('/api/core/articles/:articleId/publish', wrap(c.Editor.publishArticle));
  app.put('/api/core/articles/:articleId/archive', wrap(c.Editor.archiveArticle));
  app.delete('/api/core/articles/:articleId', wrap(c.Editor.deleteArticlePermanent));

  app.get('/api/core/articles/:articleId/cover', wrap(c.Image.getArticleCoverImg));
  app.get('/api/core/articles/:articleId/contents', wrap(c.Editor.getArticleContent));
  app.post('/api/core/articles/:articleId/cover', wrap(c.Image.saveArticleCover));
  app.post('/api/core/articles/:articleId/images', wrap(c.Image.saveArticleImageContents));
  app.put('/api/core/articles/:articleId/cover/rename', wrap(c.Image.renameArticleHeadline));
  app.put('/api/core/articles/:articleId/cover/thumbnail', wrap(c.Image.updateArticleThumbnail));

  app.get('/api/core/drafts', wrap(c.Editor.getDrafts));

  app.get('/api/core/categories/by-edition/:editionId', wrap(c.Editor.getCategoriesByEdition));
  app.get(
    '/api/core/categories/by-edition/:editionId/active',
    wrap(c.Editor.getNonNullCategoriesByEdition)
  );
  app.get('/api/core/categories/by-article/:articleId', wrap(c.Editor.getCategoriesByArticle));
  app.post('/api/core/category', wrap(c.Editor.createCategory));
  app.put('/api/core/category', wrap(c.Editor.updateCategoryOrder));

  app.get('/api/core/writers', wrap(c.Editor.getAllWriters));
  app.post('/api/core/writer', wrap(c.Editor.createWriter));

  app.get('/api/core/beritas', wrap(c.Editor.getAllBerita));
  app.put('/api/core/berita/:id/cover/thumbnail', wrap(c.Editor.updateBeritaThumbnail));
  app.put('/api/core/berita/:id', wrap(c.Editor.updateBeritaInfo));
  app.delete('/api/core/berita/:id', wrap(c.Editor.deleteBeritaPermanent));

  app.post('/api/core/auth/login', wrap(c.Auth.login));

  // Preserved 1:1 from Go v2 main.go (group "/api/core" + nested "/api/core/...")
  const protectedRouter = express.Router();
  protectedRouter.use(authMiddleware());
  protectedRouter.put('/api/core/articles/:articleId/save-info', wrap(c.Editor.saveTWC));
  protectedRouter.put('/api/core/articles/:articleId/save-draft', wrap(c.Editor.saveDraft));
  protectedRouter.put('/api/core/articles/:articleId/publish', wrap(c.Editor.publishArticle));
  protectedRouter.put('/api/core/articles/:articleId/archive', wrap(c.Editor.archiveArticle));
  protectedRouter.delete('/api/core/articles/:articleId', wrap(c.Editor.deleteArticlePermanent));

  protectedRouter.post('/api/core/articles/:articleId/cover', wrap(c.Image.saveArticleCover));
  protectedRouter.post(
    '/api/core/articles/:articleId/images',
    wrap(c.Image.saveArticleImageContents)
  );
  protectedRouter.put(
    '/api/core/articles/:articleId/cover/rename',
    wrap(c.Image.renameArticleHeadline)
  );
  protectedRouter.put(
    '/api/core/articles/:articleId/cover/thumbnail',
    wrap(c.Image.updateArticleThumbnail)
  );

  protectedRouter.put('/api/core/berita/:id', wrap(c.Editor.updateBeritaInfo));
  protectedRouter.delete('/api/core/berita/:id', wrap(c.Editor.deleteBeritaPermanent));
  protectedRouter.put(
    '/api/core/berita/:id/cover/thumbnail',
    wrap(c.Editor.updateBeritaThumbnail)
  );
  app.use('/api/core', protectedRouter);

  /*
   * IMAGE / INTERNAL API ROUTES
   */
  app.get(
    '/api/internal',
    wrap(async (req, res) => {
      try {
        const storage = getCloudStorage();
        await refreshCORS(storage.storageBucket);
        return res.status(200).end();
      } catch (err) {
        return c.res.abortStorageError(req, res, err, null);
      }
    })
  );

  // Global fallback error handler
  app.use((err, req, res, _next) => {
    console.error('Unhandled route error:', err);
    if (!res.headersSent) {
      c.res.abortWithStatusJSON(req, res, err, 'internal server error', err?.message || '', 500, null);
    }
  });

  return app;
}

const app = createApp();

// Phusion Passenger (cPanel) loads app.js via require(), so require.main === module is false.
// app.listen() must be called unconditionally for Passenger's listen() hook to bind the socket.
if (process.env.SKIP_LISTEN !== '1') {
  const port = conf.SERVER_PORT;
  app.listen(port, () => {
    console.log(`[parokikosambibaru-be-v3] Server running in ${conf.ENV} mode on port ${port}`);
  });
}

module.exports = app;
