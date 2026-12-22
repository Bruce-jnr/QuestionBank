import { createElement, lazy, Suspense } from 'react';
import { formatMathBlocks, latexNode } from '../utils/latex';
import { readFraction, readRationaleImage, readRichText } from '../utils/richText';
import './RichText.css';

const LatexFormula = lazy(() => import('./LatexFormula'));

const elements = {
  paragraph: 'p',
  bulletList: 'ul',
  orderedList: 'ol',
  listItem: 'li',
  tableRow: 'tr',
  tableCell: 'td',
  tableHeader: 'th',
};
const marks = { bold: 'strong', italic: 'em', underline: 'u' };

function positiveAttribute(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 1000 ? value : undefined;
}

function renderNode(node, key, depth = 0) {
  if (!node || depth > 32) return null;
  if (node.type === 'text') {
    if (typeof node.text !== 'string') return null;
    const activeMarks = Array.isArray(node.marks)
      ? new Set(node.marks.map((mark) => mark?.type).filter((type) => Object.hasOwn(marks, type)))
      : [];
    const text = Array.from(activeMarks).reduce((result, mark) => createElement(marks[mark], null, result), node.text);
    return <span key={key}>{text}</span>;
  }
  if (node.type === latexNode) {
    return (
      <span className={node.display ? 'rich-text-math-display' : undefined} key={key}>
        <Suspense fallback={node.raw}>
          <LatexFormula display={node.display} raw={node.raw} source={node.source} />
        </Suspense>
      </span>
    );
  }
  if (node.type === 'fraction') {
    const fraction = readFraction(node.attrs);
    if (!fraction) return null;
    return (
      <math className="rich-text-fraction" key={key}>
        <mfrac><mtext>{fraction.numerator}</mtext><mtext>{fraction.denominator}</mtext></mfrac>
      </math>
    );
  }
  if (node.type === 'rationaleImage') {
    const image = readRationaleImage(node.attrs);
    if (!image) return null;
    return (
      <figure className="rich-text-rationale-image" key={key}>
        <img alt={image.alt} draggable={false} loading="lazy" src={image.src} />
        {image.caption && <figcaption>{image.caption}</figcaption>}
      </figure>
    );
  }
  if (node.type === 'hardBreak') return <br key={key} />;
  if (node.type !== 'table' && !Object.hasOwn(elements, node.type)) return null;

  const children = Array.isArray(node.content)
    ? formatMathBlocks(node.content).map((child, index) => renderNode(child, index, depth + 1))
    : null;
  if (node.type === 'table') {
    return <div className="rich-text-table" key={key}><table><tbody>{children}</tbody></table></div>;
  }
  const attrs = { key };
  if (node.type === 'tableCell' || node.type === 'tableHeader') {
    attrs.colSpan = positiveAttribute(node.attrs?.colspan);
    attrs.rowSpan = positiveAttribute(node.attrs?.rowspan);
  }
  if (node.type === 'orderedList') attrs.start = positiveAttribute(node.attrs?.start);
  return createElement(elements[node.type], attrs, children);
}

export default function RichTextContent({ className = '', value }) {
  const doc = readRichText(value);
  const plainText = [{ type: 'paragraph', content: [{ type: 'text', text: value }] }];
  const blocks = formatMathBlocks(doc?.content ?? plainText);
  return (
    <div className={`rich-text-content ${className}`}>
      {doc ? blocks.map((node, index) => renderNode(node, index))
        : blocks[0].content.map((node, index) => renderNode(node, index))}
    </div>
  );
}
