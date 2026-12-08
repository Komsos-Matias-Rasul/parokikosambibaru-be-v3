const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

function parseMysqlHost(rawHost, rawPort) {
  const hostStr = (rawHost || '127.0.0.1').trim();
  if (rawPort) {
    return { host: hostStr.split(':')[0], port: Number(rawPort) || 3306 };
  }
  if (hostStr.includes(':')) {
    const [h, p] = hostStr.split(':');
    return { host: h || '127.0.0.1', port: Number(p) || 3306 };
  }
  return { host: hostStr, port: 3306 };
}

const parsedMysql = parseMysqlHost(process.env.MYSQL_HOST, process.env.MYSQL_PORT);

module.exports = {
  ENV: process.env.NODE_ENV || process.env.ENV || 'production',
  SERVER_PORT: Number(process.env.PORT || process.env.SERVER_PORT || 8080),
  LOG_LEVEL: (process.env.LOG_LEVEL || 'info').toLowerCase(),

  MYSQL_HOST: parsedMysql.host,
  MYSQL_PORT: parsedMysql.port,
  MYSQL_USER: process.env.MYSQL_USER || '',
  MYSQL_PASSWORD: process.env.MYSQL_PASSWORD || '',
  MYSQL_DATABASE: process.env.MYSQL_DATABASE || '',

  GOOGLE_CREDENTIALS_BASE64: process.env.GOOGLE_CREDENTIALS_BASE64 || '',
  GCLOUD_BUCKET: process.env.GCLOUD_BUCKET || '',
  COMPRESS_FUNCTION_URL: process.env.COMPRESS_FUNCTION_URL || '',

  JWT_SECRET: process.env.JWT_SECRET || '',
};
