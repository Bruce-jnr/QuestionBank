import { useEffect } from 'react';

const focusable = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]';

export default function useOffcanvas({ open, setOpen, panelId, triggerId, breakpoint }) {
  useEffect(() => {
    if (!open) return undefined;

    const media = window.matchMedia(breakpoint);
    const panel = document.getElementById(panelId);
    const trigger = document.getElementById(triggerId);
    if (!panel) return undefined;

    const closeOnResize = () => {
      if (!media.matches) setOpen(false);
    };

    const handleKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const controls = [...panel.querySelectorAll(focusable)].filter((control) => (
        control.getClientRects().length && getComputedStyle(control).visibility === 'visible'
      ));
      const first = controls[0];
      const last = controls.at(-1);
      if (!first) return;

      const active = document.activeElement;
      if (!panel.contains(active) || active === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };

    document.body.classList.add('offcanvas-open');
    document.addEventListener('keydown', handleKey);
    media.addEventListener('change', closeOnResize);
    const frame = window.requestAnimationFrame(() => panel.querySelector('[data-drawer-close]')?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.classList.remove('offcanvas-open');
      document.removeEventListener('keydown', handleKey);
      media.removeEventListener('change', closeOnResize);
      if (media.matches && (panel.contains(document.activeElement) || document.activeElement === document.body)) {
        trigger?.focus();
      }
    };
  }, [open, setOpen, panelId, triggerId, breakpoint]);
}
