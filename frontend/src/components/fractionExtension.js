import { Node } from '@tiptap/react';
import { readFraction } from '../utils/richText';

export const Fraction = Node.create({
  name: 'fraction',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      numerator: { default: '' },
      denominator: { default: '' },
    };
  },
  parseHTML() {
    return [{
      tag: 'span[data-fraction]',
      getAttrs: (element) => readFraction({
        numerator: element.getAttribute('data-numerator'),
        denominator: element.getAttribute('data-denominator'),
      }) || false,
    }];
  },
  renderHTML({ node }) {
    const fraction = readFraction(node.attrs);
    if (!fraction) return ['span', {}];
    const { numerator, denominator } = fraction;
    return [
      'span', { 'data-fraction': '', 'data-numerator': numerator, 'data-denominator': denominator },
      ['http://www.w3.org/1998/Math/MathML math', { class: 'rich-text-fraction' },
        ['mfrac', ['mtext', numerator], ['mtext', denominator]],
      ],
    ];
  },
  renderText({ node }) {
    const fraction = readFraction(node.attrs);
    return fraction ? `${fraction.numerator}/${fraction.denominator}` : '';
  },
});
