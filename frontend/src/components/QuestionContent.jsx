import { useEffect, useRef } from 'react';

function preventClinicalImageCopy(event) {
  if (event.target instanceof Element && event.target.closest('.question-clinical-image a, .rich-text-rationale-image img')) {
    event.preventDefault();
  }
}

export default function QuestionContent({ as: Element = 'section', className, children }) {
  const content = useRef(null);

  useEffect(() => {
    function preventQuestionCopy(event) {
      const area = content.current;
      const target = event.target;
      if (!area) return;
      if (target instanceof HTMLElement && (target.matches('input, textarea') || target.isContentEditable)) return;

      if (area.contains(target)) {
        event.preventDefault();
        return;
      }

      const selection = document.getSelection();
      if (!selection || selection.isCollapsed) return;
      for (let index = 0; index < selection.rangeCount; index++) {
        if (selection.getRangeAt(index).intersectsNode(area)) {
          event.preventDefault();
          return;
        }
      }
    }

    document.addEventListener('copy', preventQuestionCopy);
    return () => document.removeEventListener('copy', preventQuestionCopy);
  }, []);

  return (
    <Element
      className={`${className} question-content`}
      onContextMenu={preventClinicalImageCopy}
      onDragStart={preventClinicalImageCopy}
      ref={content}
    >
      {children}
    </Element>
  );
}
