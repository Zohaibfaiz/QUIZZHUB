import { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

const ToastContext = createContext(null);

const STYLES = {
  success: {
    icon: CheckCircle2,
    classes: 'border-jade-500/40 bg-obsidian-900 text-white',
    iconClass: 'text-jade-400',
  },
  error: {
    icon: XCircle,
    classes: 'border-crimson-500/50 bg-obsidian-900 text-white',
    iconClass: 'text-crimson-500',
  },
  warning: {
    icon: AlertTriangle,
    classes: 'border-amberburn-500/50 bg-obsidian-900 text-white',
    iconClass: 'text-amberburn-400',
  },
  info: {
    icon: Info,
    classes: 'border-obsidian-600 bg-obsidian-900 text-white',
    iconClass: 'text-jade-400',
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = 'info', duration = 4200) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration);
      }
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0">
        <AnimatePresence>
          {toasts.map((toast) => {
            const cfg = STYLES[toast.type] || STYLES.info;
            const Icon = cfg.icon;
            return (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: 0.2 }}
                className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3.5 shadow-editorial ${cfg.classes}`}
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconClass}`} />
                <p className="flex-1 text-xs font-medium leading-relaxed">{toast.message}</p>
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  className="text-alabaster-300/70 hover:text-white"
                  aria-label="Close notification"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
