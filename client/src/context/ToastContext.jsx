import { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const TOAST_STYLES = {
  success: {
    Icon: CheckCircle2,
    container:
      'bg-white/95 dark:bg-[#13131a]/95 border-emerald-200 dark:border-emerald-500/30 text-slate-900 dark:text-zinc-100',
    icon: 'text-emerald-600 dark:text-emerald-400',
  },
  error: {
    Icon: AlertCircle,
    container:
      'bg-white/95 dark:bg-[#13131a]/95 border-rose-200 dark:border-rose-500/30 text-slate-900 dark:text-zinc-100',
    icon: 'text-rose-600 dark:text-rose-400',
  },
  info: {
    Icon: Info,
    container:
      'bg-white/95 dark:bg-[#13131a]/95 border-indigo-200 dark:border-indigo-500/30 text-slate-900 dark:text-zinc-100',
    icon: 'text-indigo-600 dark:text-indigo-400',
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    ({ title, description = '', variant = 'info', duration = 3500 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      if (duration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
      return id;
    },
    [dismissToast]
  );

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}

      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const style = TOAST_STYLES[toast.variant] || TOAST_STYLES.info;
          const { Icon } = style;
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto animate-fade-in-up rounded-xl border backdrop-blur-md p-3.5 shadow-xl flex items-start gap-3 ${style.container}`}
            >
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.icon}`} />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold">{toast.title}</p>
                {toast.description && (
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 break-words">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside a ToastProvider');
  }
  return ctx;
}
