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

const NAMED_HTML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '\u2013',
  mdash: '\u2014',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201C',
  rdquo: '\u201D',
  hellip: '\u2026',
};

/**
 * Replaces HTML/Unicode non-breaking spaces and zero-width joiners in rich HTML strings
 * so words wrap naturally in browsers and Editor.js without mid-word breaks.
 */
function normalizeNonBreakingSpaces(val) {
  if (typeof val !== 'string' || val.length === 0) return '';
  return val
    .replace(/&(amp;)*nbsp;/gi, ' ')
    .replace(/&#160;|&#x0*a0;/gi, ' ')
    .replace(/[\u00A0\u202F\u2007]/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '');
}

function decodeHtmlEntities(val) {
  if (typeof val !== 'string' || val.length === 0) return '';
  return normalizeNonBreakingSpaces(val)
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = Number.parseInt(dec, 10);
      if (Number.isNaN(code) || code === 160) return ' ';
      try {
        return String.fromCodePoint(code);
      } catch (_e) {
        return '';
      }
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => {
      const code = Number.parseInt(hex, 16);
      if (Number.isNaN(code) || code === 160) return ' ';
      try {
        return String.fromCodePoint(code);
      } catch (_e) {
        return '';
      }
    })
    .replace(/&([a-z]+);/gi, (match, name) => {
      const lower = name.toLowerCase();
      return Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, lower)
        ? NAMED_HTML_ENTITIES[lower]
        : match;
    });
}

/**
 * Strips HTML tags, decodes HTML entities (&nbsp;, &amp;, etc.), and normalizes whitespace
 * for plain-text fields such as thumbText, titles, and Berita descriptions/details.
 */
function sanitizePlainText(val, options = {}) {
  if (typeof val !== 'string' || val.length === 0) return '';
  const { preserveNewlines = false } = options;
  const lineReplacement = preserveNewlines ? '\n' : ' ';

  let cleaned = val
    .replace(/<br\s*\/?>/gi, lineReplacement)
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, lineReplacement)
    .replace(/<[^>]*>/g, '');

  cleaned = decodeHtmlEntities(cleaned);
  cleaned = normalizeNonBreakingSpaces(cleaned);

  if (preserveNewlines) {
    return cleaned
      .replace(/\r\n?/g, '\n')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .trim();
  }

  return cleaned.replace(/\s+/g, ' ').trim();
}

function normalizeListItems(items) {
  if (!Array.isArray(items)) return items;
  return items.map((item) => {
    if (typeof item === 'string') {
      return normalizeNonBreakingSpaces(item);
    }
    if (item && typeof item === 'object') {
      const next = { ...item };
      if (typeof next.content === 'string') {
        next.content = normalizeNonBreakingSpaces(next.content);
      }
      if (Array.isArray(next.items)) {
        next.items = normalizeListItems(next.items);
      }
      return next;
    }
    return item;
  });
}

function normalizeEditorBlocksObject(parsed) {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.blocks)) {
    return { blocks: [] };
  }
  const blocks = parsed.blocks.map((block) => {
    if (!block || typeof block !== 'object' || !block.data || typeof block.data !== 'object') {
      return block;
    }
    const nextData = { ...block.data };
    if (typeof nextData.text === 'string') {
      nextData.text = normalizeNonBreakingSpaces(nextData.text);
    }
    if (typeof nextData.caption === 'string') {
      nextData.caption = normalizeNonBreakingSpaces(nextData.caption);
    }
    if (Array.isArray(nextData.items)) {
      nextData.items = normalizeListItems(nextData.items);
    }
    return { ...block, data: nextData };
  });
  return { ...parsed, blocks };
}

function normalizeEditorContentJson(rawContent) {
  if (rawContent === null || rawContent === undefined) {
    return '{"blocks":[]}';
  }
  if (typeof rawContent === 'string') {
    const trimmed = rawContent.trim();
    if (!trimmed) return '{"blocks":[]}';
    try {
      const parsed = JSON.parse(trimmed);
      return JSON.stringify(normalizeEditorBlocksObject(parsed));
    } catch (_err) {
      return normalizeNonBreakingSpaces(trimmed);
    }
  }
  if (typeof rawContent === 'object') {
    return JSON.stringify(normalizeEditorBlocksObject(rawContent));
  }
  return '{"blocks":[]}';
}

function extractThumbTextFromContents(rawContent) {
  let parsed = null;
  if (typeof rawContent === 'string') {
    try {
      parsed = JSON.parse(rawContent);
    } catch (_err) {
      return '';
    }
  } else if (rawContent && typeof rawContent === 'object') {
    parsed = rawContent;
  }
  if (!parsed || !Array.isArray(parsed.blocks)) return '';

  const paragraphs = [];
  for (const block of parsed.blocks) {
    if (block?.type === 'paragraph' && typeof block?.data?.text === 'string') {
      const text = sanitizePlainText(block.data.text);
      if (text) paragraphs.push(text);
    }
  }
  return paragraphs.join(' ').trim();
}

module.exports = {
  parseDbTime,
  parseStrictInt,
  isTimeoutError,
  normalizeNonBreakingSpaces,
  decodeHtmlEntities,
  sanitizePlainText,
  normalizeEditorContentJson,
  extractThumbTextFromContents,
};
