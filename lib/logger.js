const fs = require('fs');
const http = require('http');
const path = require('path');
const conf = require('../conf');

const LOG_DIR = path.resolve(__dirname, '..', 'logs');

function ensureLogDir() {
  try {
    if (!fs.existsSync(LOG_DIR)) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
    }
  } catch (err) {
    console.error('Failed to create logs directory:', err.message);
  }
}

function getLogFilePath() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return path.join(LOG_DIR, `${yyyy}-${mm}-${dd}_core_samara.log`);
}

function writeLogLine(line) {
  ensureLogDir();
  const logfile = getLogFilePath();
  process.stderr.write(line + '\n');
  fs.appendFile(logfile, line + '\n', (err) => {
    if (err) {
      console.error('Log write error:', err.message);
    }
  });
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || '';
}

class Logger {
  debug(msg, meta = {}) {
    if (conf.LOG_LEVEL !== 'debug') return;
    const line = `time=${new Date().toISOString()} level=DEBUG msg=${JSON.stringify(msg)} ${Object.entries(meta)
      .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
      .join(' ')}`;
    writeLogLine(line);
  }

  info(req, statusCode, reqId, reqBody, resBody) {
    const statusText = http.STATUS_CODES[statusCode] || 'OK';
    const line = [
      `time=${new Date().toISOString()}`,
      `level=INFO`,
      `msg=${JSON.stringify(statusText)}`,
      `status=${statusCode}`,
      `address=${JSON.stringify(getClientIp(req))}`,
      `source=${JSON.stringify(req.originalUrl || req.url)}`,
      `ID=${JSON.stringify(reqId)}`,
      `request=${JSON.stringify(reqBody ?? null)}`,
    ].join(' ');
    writeLogLine(line);

    if (conf.LOG_LEVEL === 'debug') {
      this.debug('data_log', { response: resBody });
    }
  }

  warning() {}

  error(req, statusCode, err, reqId, reqBody, resBody) {
    const statusText = http.STATUS_CODES[statusCode] || 'Error';
    const errMsg = err instanceof Error ? err.message : err ? String(err) : '';
    const line = [
      `time=${new Date().toISOString()}`,
      `level=INFO`,
      `msg=${JSON.stringify(statusText)}`,
      `status=${statusCode}`,
      `address=${JSON.stringify(getClientIp(req))}`,
      `source=${JSON.stringify(req.originalUrl || req.url)}`,
      `error=${JSON.stringify(errMsg)}`,
      `ID=${JSON.stringify(reqId)}`,
      `request=${JSON.stringify(reqBody ?? null)}`,
    ].join(' ');
    writeLogLine(line);

    if (conf.LOG_LEVEL === 'debug') {
      this.debug('data_log', { response: resBody });
    }
  }
}

function newLogger() {
  return new Logger();
}

module.exports = {
  Logger,
  newLogger,
};
