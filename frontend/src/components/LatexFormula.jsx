import katex from 'katex';

export default function LatexFormula({ display, source, raw }) {
  let markup;
  try {
    markup = katex.renderToString(source, {
      displayMode: display,
      output: 'mathml',
      trust: false,
      throwOnError: true,
      maxExpand: 100,
      maxSize: 12,
    });
  } catch {
    markup = null;
  }
  return markup
    ? <span dangerouslySetInnerHTML={{ __html: markup }} />
    : <span title="Unable to render this formula">{raw}</span>;
}
