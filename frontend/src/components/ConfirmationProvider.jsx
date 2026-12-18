import { useEffect, useRef, useState } from 'react';
import ButtonLoader from './ButtonLoader';
import { ConfirmationContext } from './confirmation';

export default function ConfirmationProvider({ children }) {
  const [request, setRequest] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef(null);
  const cancelButton = useRef(null);
  const running = useRef(false);

  useEffect(() => {
    if (request && !dialog.current.open) {
      dialog.current.showModal();
      cancelButton.current.focus();
    }
  }, [request]);

  function requestConfirmation(trigger, options) {
    if (request) return;
    trigger.focus();
    setError('');
    setRequest({ ...options, trigger });
  }

  function close(confirmed = false) {
    dialog.current.close();
    setRequest(null);
    if (!confirmed) return;

    window.requestAnimationFrame(() => {
      if (dialog.current?.open) return;
      const target = request.focusAfter?.() || request.trigger;
      if (target.isConnected && !target.disabled && target.getClientRects().length) {
        target.focus({ preventScroll: true });
      } else {
        const heading = document.querySelector('main h1');
        if (heading) {
          if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        }
      }
    });
  }

  async function confirm(event) {
    if (running.current) return;
    event.currentTarget.focus();
    running.current = true;
    setPending(true);
    setError('');
    try {
      await request.onConfirm();
      close(true);
    } catch (failure) {
      setError(failure.message || 'Unable to complete this action. Try again.');
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return (
    <ConfirmationContext.Provider value={requestConfirmation}>
      {children}
      <dialog
        aria-describedby={request?.description ? 'confirmation-description' : undefined}
        aria-labelledby="confirmation-title"
        className="confirmation-dialog"
        closedby={pending ? 'none' : 'closerequest'}
        onCancel={(event) => {
          event.preventDefault();
          if (!running.current) close();
        }}
        ref={dialog}
      >
        <h2 id="confirmation-title">{request?.title}</h2>
        {request?.description && <p id="confirmation-description">{request.description}</p>}
        {error && <p className="confirmation-error" role="alert">{error}</p>}
        <div className="confirmation-actions">
          <button disabled={pending} onClick={() => close()} ref={cancelButton} type="button">
            Cancel
          </button>
          <button
            aria-busy={pending}
            aria-disabled={pending}
            className={request?.destructive ? 'confirmation-submit destructive' : 'confirmation-submit'}
            onClick={confirm}
            type="button"
          >
            <ButtonLoader loading={pending} loadingText={request?.pendingLabel}>
              {request?.confirmLabel}
            </ButtonLoader>
          </button>
        </div>
      </dialog>
    </ConfirmationContext.Provider>
  );
}
