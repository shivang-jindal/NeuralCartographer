import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

import { cx } from '../lib/format';

interface Toast {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  duration?: number;
  action?: { label: string; onClick: () => void };
}

interface ToastContextValue {
  toasts: Toast[];
  addToast: (toast: Omit<Toast, 'id'>) => string;
  removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TOAST_STYLE: Record<Toast['type'], { icon: typeof Info; tone: string; label: string }> = {
  success: { icon: CheckCircle2, tone: 'border-positive/35 text-positive', label: 'Success' },
  error: { icon: XCircle, tone: 'border-danger/35 text-danger', label: 'Error' },
  warning: { icon: AlertTriangle, tone: 'border-caution/35 text-caution', label: 'Warning' },
  info: { icon: Info, tone: 'border-info/35 text-info', label: 'Info' }
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((previous) => previous.filter((toast) => toast.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<Toast, 'id'>) => {
      const id = crypto.randomUUID();
      setToasts((previous) => [...previous, { ...toast, id }]);
      if (toast.duration !== 0) {
        window.setTimeout(() => removeToast(id), toast.duration ?? 5000);
      }
      return id;
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast }}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 right-4 z-[90] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
        aria-label="Notifications"
      >
        {toasts.map((toast) => {
          const style = TOAST_STYLE[toast.type];
          const Icon = style.icon;
          return (
            <div
              key={toast.id}
              role={toast.type === 'error' ? 'alert' : 'status'}
              className={cx(
                'pointer-events-auto flex animate-slide-in items-start gap-3 rounded-xl border bg-surface-raised px-3.5 py-3 shadow-[var(--shadow-pop)]',
                style.tone
              )}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{toast.title}</p>
                {toast.message ? <p className="mt-0.5 break-words text-xs text-ink-muted">{toast.message}</p> : null}
                {toast.action ? (
                  <button
                    type="button"
                    onClick={() => {
                      toast.action?.onClick();
                      removeToast(toast.id);
                    }}
                    className="mt-1.5 text-xs font-semibold text-brand-300 hover:text-brand-200"
                  >
                    {toast.action.label}
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                className="rounded-md p-1 text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
                aria-label={`Dismiss ${style.label.toLowerCase()} notification`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within a ToastProvider');
  return context;
}
