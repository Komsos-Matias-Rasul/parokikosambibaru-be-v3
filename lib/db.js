const mysql = require('mysql2/promise');
const conf = require('../conf');

let pool = null;

function getDB() {
  if (!pool) {
    pool = mysql.createPool({
      host: conf.MYSQL_HOST,
      port: conf.MYSQL_PORT,
      user: conf.MYSQL_USER,
      password: conf.MYSQL_PASSWORD,
      database: conf.MYSQL_DATABASE,
      allowPublicKeyRetrieval: true,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      connectTimeout: 15000,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      timezone: 'Z',
      dateStrings: true,
    });
  }
  return pool;
}

module.exports = {
  getDB,
};
