import { Node } from '@tiptap/react';
import { readRationaleImage } from '../utils/richText';

export const RationaleImage = Node.create({
  name: 'rationaleImage',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      key: { default: '' },
      src: { default: '' },
      alt: { default: '' },
      caption: { default: '' },
    };
  },

  renderHTML({ node }) {
    const image = readRationaleImage(node.attrs);
    if (!image) return ['figure', { class: 'rich-text-rationale-image' }, 'Rationale image unavailable'];
    const { src, alt, caption } = image;
    return [
      'figure', { class: 'rich-text-rationale-image' },
      ['img', { src, alt, draggable: 'false' }],
      ...(caption ? [['figcaption', caption]] : []),
    ];
  },

  renderText({ node }) {
    return node.attrs.key ? node.attrs.alt || 'Rationale image' : '';
  },
});
