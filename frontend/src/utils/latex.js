const delimiter = /(?<!\\)\\\[([^\0]{1,2000}?)\\\]|(?<!\\)\\\(([^\0]{1,2000}?)\\\)/g;
const paragraphBreak = { type: 'paragraphBreak' };
export const latexNode = Symbol('rendered equation');

function formatParagraphs(paragraphs) {
  const parts = [];
  let source = '';
  function append(node, text) {
    if (!text.length) return;
    source += text;
    parts.push({ node, text, end: source.length });
  }
  paragraphs.forEach((paragraph, index) => {
    if (index) append(paragraphBreak, '\n');
    for (const node of paragraph.content ?? []) {
      if (node?.type === 'text' && typeof node.text === 'string') append(node, node.text);
      else if (node?.type === 'hardBreak') append(node, '\n');
      else append(node, '\0');
    }
  });

  const matches = source.matchAll(delimiter);
  let match = matches.next();
  if (match.done) return paragraphs;

  const output = [];
  let children = [];
  let offset = 0;
  let index = 0;
  function consume(end, preserve) {
    while (offset < end) {
      const part = parts[index];
      const stop = Math.min(end, part.end);
      if (preserve) {
        if (part.node === paragraphBreak) {
          output.push({ type: 'paragraph', content: children });
          children = [];
        } else if (part.node?.type === 'text') {
          const start = part.end - part.text.length;
          children.push({ ...part.node, text: part.text.slice(offset - start, stop - start) });
        } else {
          children.push(part.node);
        }
      }
      offset = stop;
      if (offset === part.end) index += 1;
    }
  }

  while (!match.done) {
    const [raw, display, inline] = match.value;
    consume(match.value.index, true);
    consume(match.value.index + raw.length, false);
    children.push({ type: latexNode, raw, source: (display ?? inline).trim(), display: display !== undefined });
    match = matches.next();
  }
  consume(source.length, true);
  output.push({ type: 'paragraph', content: children });
  return output;
}

export function formatMathBlocks(nodes) {
  const output = [];
  let paragraphs = [];
  for (const node of nodes) {
    if (node?.type === 'paragraph' && Array.isArray(node.content ?? [])) {
      paragraphs.push(node);
      continue;
    }
    if (paragraphs.length) {
      output.push(...formatParagraphs(paragraphs));
      paragraphs = [];
    }
    output.push(node);
  }
  if (paragraphs.length) output.push(...formatParagraphs(paragraphs));
  return output;
}
