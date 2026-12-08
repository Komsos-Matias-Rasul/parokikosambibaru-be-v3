const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const conf = require('../../conf');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class AuthController {
  constructor(db, responses) {
    this.db = db;
    this.res = responses;
    this.login = this.login.bind(this);
  }

  async login(req, res) {
    const { email, password } = req.body || {};

    if (
      typeof email !== 'string' ||
      !EMAIL_REGEX.test(email.trim()) ||
      typeof password !== 'string' ||
      password.length === 0
    ) {
      return res.status(400).json({ error: 'Format email atau password tidak valid' });
    }

    try {
      const [rows] = await this.db.execute(
        {
          sql: 'SELECT id, password_hash FROM admin_users WHERE email = ? LIMIT 1',
          timeout: 10000,
        },
        [email]
      );

      if (!rows || rows.length === 0) {
        return res.status(401).json({ error: 'Kredensial tidak valid' });
      }

      const admin = rows[0];
      const isMatch = await bcrypt.compare(password, String(admin.password_hash || ''));
      if (!isMatch) {
        return res.status(401).json({ error: 'Kredensial tidak valid' });
      }

      const exp = Math.floor(Date.now() / 1000) + 4 * 60 * 60; // 4 hours
      const tokenString = jwt.sign(
        {
          id: Number(admin.id),
          email,
          exp,
        },
        conf.JWT_SECRET,
        { algorithm: 'HS256' }
      );

      return res.status(200).json({
        message: 'Login berhasil',
        token: tokenString,
      });
    } catch (err) {
      if (err && err.message && err.message.includes('secretOrPrivateKey')) {
        return res.status(500).json({ error: 'Gagal membuat token' });
      }
      return res.status(500).json({ error: 'Database error' });
    }
  }
}

function newAuthController(db, responses) {
  return new AuthController(db, responses);
}

module.exports = {
  AuthController,
  newAuthController,
};
