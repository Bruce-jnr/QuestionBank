const format = 'nclex-rich-text-v1';
const prefix = `{"format":"${format}","doc":`;

export function readRichText(value) {
  if (typeof value !== 'string' || !value.startsWith(prefix)) return null;
  try {
    const { doc } = JSON.parse(value);
    return doc?.type === 'doc' && Array.isArray(doc.content) ? doc : null;
  } catch {
    return null;
  }
}

export function editorDocument(value = '') {
  return readRichText(value) || {
    type: 'doc',
    content: value.replace(/\r\n?/g, '\n').split('\n').map((line) => ({
      type: 'paragraph',
      ...(line ? { content: [{ type: 'text', text: line }] } : {}),
    })),
  };
}

export function writeRichText(doc) {
  return JSON.stringify({ format, doc });
}

export function readFraction(attrs) {
  const numerator = typeof attrs?.numerator === 'string' ? attrs.numerator.trim() : '';
  const denominator = typeof attrs?.denominator === 'string' ? attrs.denominator.trim() : '';
  if (!numerator || !denominator || numerator.length > 32 || denominator.length > 32) return null;
  return { numerator, denominator };
}

export function readRationaleImage(attrs) {
  if (typeof attrs?.key !== 'string' || !attrs.key || typeof attrs.src !== 'string') return null;
  try {
    const url = new URL(attrs.src);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return {
      src: url.href,
      alt: typeof attrs.alt === 'string' ? attrs.alt : '',
      caption: typeof attrs.caption === 'string' ? attrs.caption : '',
    };
  } catch {
    return null;
  }
}
