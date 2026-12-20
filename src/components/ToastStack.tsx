import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';
import type { AppAlert, AppAlertSeverity } from '../lib/notifications';

interface ToastStackProps {
  toasts: AppAlert[];
  onDismiss: (id: string) => void;
  onOpenInbox?: () => void;
}

const SEVERITY_STYLE: Record<
  AppAlertSeverity,
  { container: string; iconClass: string; Icon: React.FC<{ size?: number; className?: string }> }
> = {
  success: {
    container: 'border-emerald-500/40 bg-slate-950/95 text-emerald-100',
    iconClass: 'text-emerald-400',
    Icon: CheckCircle2,
  },
  warning: {
    container: 'border-amber-500/40 bg-slate-950/95 text-amber-100',
    iconClass: 'text-amber-400',
    Icon: AlertTriangle,
  },
  error: {
    container: 'border-rose-500/45 bg-slate-950/95 text-rose-100',
    iconClass: 'text-rose-400',
    Icon: AlertCircle,
  },
  info: {
    container: 'border-cyan-500/40 bg-slate-950/95 text-cyan-100',
    iconClass: 'text-cyan-400',
    Icon: Info,
  },
};

export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss, onOpenInbox }) => {
  return (
    <div
      className="fixed top-20 right-4 sm:right-6 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      aria-label="Active notifications"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const { container, iconClass, Icon } = SEVERITY_STYLE[toast.severity];
          const isUrgent = toast.severity === 'error' || toast.severity === 'warning';
          return (
            <motion.div
              key={toast.id}
              layout
              role={isUrgent ? 'alert' : 'status'}
              aria-live={isUrgent ? 'assertive' : 'polite'}
              initial={{ opacity: 0, x: 24, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className={`pointer-events-auto p-3.5 rounded-xl border shadow-2xl backdrop-blur-md flex items-start gap-3 ${container}`}
            >
              <Icon size={16} className={`${iconClass} shrink-0 mt-0.5`} aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold tracking-tight text-white">
                    {toast.title}
                  </span>
                  {toast.source && (
                    <span className="text-[10px] text-slate-400 truncate">{toast.source}</span>
                  )}
                </div>
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed break-words">
                  {toast.message}
                </p>
                {onOpenInbox && toast.severity === 'error' && (
                  <button
                    type="button"
                    onClick={() => {
                      onDismiss(toast.id);
                      onOpenInbox();
                    }}
                    className="mt-1.5 text-[11px] font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
                  >
                    Open Alerts
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label={`Dismiss ${toast.title}`}
                className="text-slate-500 hover:text-white p-0.5 rounded-md cursor-pointer shrink-0"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
