function mediaUrl(key) {
  const baseUrl = process.env.AWS_MEDIA_BASE_URL?.trim().replace(/\/$/, '');
  if (!baseUrl || !key) return '';
  return `${baseUrl}/${String(key).split('/').map(encodeURIComponent).join('/')}`;
}

function questionContentWithMedia(content) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return content || {};
  if (!content.image?.key) return content;
  return {
    ...content,
    image: {
      ...content.image,
      url: mediaUrl(content.image.key),
    },
  };
}

function transformRationaleImages(rationale, includeUrls) {
  if (typeof rationale !== 'string' || !rationale.startsWith('{"format":"nclex-rich-text-v1","doc":')) {
    return rationale;
  }
  let document;
  try {
    document = JSON.parse(rationale);
  } catch {
    return rationale;
  }
  if (document.doc?.type !== 'doc') return rationale;

  const stack = [document.doc];
  let changed = false;
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node.content)) {
      for (const child of node.content) stack.push(child);
    }
    if (node.type !== 'rationaleImage') continue;

    changed = true;
    const { key, alt, caption } = node.attrs || {};
    const validKey = typeof key === 'string' && key.length <= 1024 &&
      !key.split('/').some((part) => !part || part === '.' || part === '..') &&
      !/[\\\x00-\x1f]/.test(key) &&
      /(?:^|\/)[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(?:jpg|png|gif|webp)$/i.test(key);
    node.attrs = {
      key: validKey ? key : '',
      alt: typeof alt === 'string' ? alt.trim().slice(0, 240) : '',
      caption: typeof caption === 'string' ? caption.trim().slice(0, 240) : '',
      ...(includeUrls && { src: validKey ? mediaUrl(key) : '' }),
    };
  }
  return changed ? JSON.stringify(document) : rationale;
}

function rationaleForStorage(rationale) {
  return transformRationaleImages(rationale, false);
}

function rationaleWithMedia(rationale) {
  return transformRationaleImages(rationale, true);
}

function questionWithMedia(question) {
  return {
    ...question,
    content: questionContentWithMedia(question.content),
    rationale: rationaleWithMedia(question.rationale),
  };
}

module.exports = { questionContentWithMedia, questionWithMedia, rationaleForStorage, rationaleWithMedia };
