const jwt = require('jsonwebtoken');
const conf = require('../../conf');

function authMiddleware() {
  return (req, res, next) => {
    const authHeader = req.get('Authorization') || '';
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Akses ditolak. Token tidak ditemukan.' });
    }

    const tokenString = authHeader.slice('Bearer '.length);

    try {
      const claims = jwt.verify(tokenString, conf.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      if (claims && typeof claims === 'object') {
        req.adminId = claims.id;
      }
      return next();
    } catch (_err) {
      return res.status(401).json({ error: 'Token tidak valid atau sudah kadaluarsa' });
    }
  };
}

module.exports = {
  authMiddleware,
};
