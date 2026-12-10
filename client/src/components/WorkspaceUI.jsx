import { useId, useLayoutEffect, useRef } from 'react';
import { AlertCircle, CheckCircle2, FileStack, Info, Loader2, X } from 'lucide-react';

export function Brand({ subtitle }) {
  return (
    <span className="brand">
      <span className="brand-mark"><FileStack size={19} aria-hidden="true" /></span>
      <span><strong>DocSync AI</strong>{subtitle && <small>{subtitle}</small>}</span>
    </span>
  );
}

export function PageHeader({ title, description, actions, children }) {
  return (
    <header className="page-heading">
      <div className="min-w-0">
        {children}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="action-row">{actions}</div>}
    </header>
  );
}

export function Notice({ children, tone = 'error', action }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={17} aria-hidden="true" />
      <div className="min-w-0 flex-1 break-words">{children}</div>
      {action}
    </div>
  );
}

export function EmptyState({ icon: Icon = FileStack, title, description, children }) {
  return (
    <div className="empty-state">
      <span className="feature-icon"><Icon size={19} aria-hidden="true" /></span>
      <p className="font-semibold">{title}</p>
      {description && <p className="muted">{description}</p>}
      {children}
    </div>
  );
}

export function LoadingState({ children = 'Loading…' }) {
  return <div className="loading-state" role="status"><Loader2 size={17} className="animate-spin" />{children}</div>;
}

export function Dialog({ title, description, children, onClose, busy = false, drawer = false }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={drawer ? 'workspace-dialog navigation-drawer' : 'workspace-dialog'}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget || busy) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <h2 id={titleId}>{title}</h2>
          {description && <p id={descriptionId} className="muted">{description}</p>}
        </div>
        <button type="button" className="button button-icon button-plain" aria-label="Close dialog" onClick={onClose} disabled={busy}><X size={18} /></button>
      </div>
      {children}
    </dialog>
  );
}
