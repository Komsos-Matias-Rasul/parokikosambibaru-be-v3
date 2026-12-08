/**
 * Mirrors Go's lib.Base64ToTime and *time.Time JSON serialization (UTC ISO-8601 / RFC3339).
 * Handles Date objects, MySQL datetime strings ("YYYY-MM-DD HH:mm:ss"), ISO strings, Buffers, or null.
 */
function parseDbTime(val) {
  if (val === null || val === undefined || val === '') {
    return null;
  }
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    return val.toISOString().replace('.000Z', 'Z');
  }
  const str = Buffer.isBuffer(val) ? val.toString('utf8').trim() : String(val).trim();
  if (!str || str.startsWith('0000-00-00')) {
    return null;
  }
  // Match Go's time.Parse("2006-01-02 15:04:05", str) treated as UTC
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
    const d = new Date(str.replace(' ', 'T') + 'Z');
    return Number.isNaN(d.getTime()) ? null : d.toISOString().replace('.000Z', 'Z');
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) {
    console.error('Failed to parse time:', str);
    return null;
  }
  return d.toISOString().replace('.000Z', 'Z');
}

function parseStrictInt(val) {
  if (typeof val === 'number' && Number.isInteger(val)) return val;
  if (typeof val !== 'string') return NaN;
  const trimmed = val.trim();
  if (!/^-?\d+$/.test(trimmed)) return NaN;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : NaN;
}

function isTimeoutError(err) {
  if (!err) return false;
  return (
    err.code === 'PROTOCOL_SEQUENCE_TIMEOUT' ||
    err.code === 'ETIMEDOUT' ||
    err.name === 'AbortError' ||
    (typeof err.message === 'string' && err.message.toLowerCase().includes('timeout'))
  );
}

module.exports = {
  parseDbTime,
  parseStrictInt,
  isTimeoutError,
};
