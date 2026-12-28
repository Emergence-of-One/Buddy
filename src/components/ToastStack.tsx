import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion, type PanInfo } from 'motion/react';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X, ArrowUpRight } from 'lucide-react';
import {
  resolveAlertTarget,
  type AppAlert,
  type AppAlertSeverity,
} from '../lib/notifications';

interface ToastStackProps {
  toasts: AppAlert[];
  onDismiss: (id: string) => void;
  onOpenInbox?: () => void;
  onSelectToast?: (alert: AppAlert) => void;
}

const SEVERITY_STYLE: Record<
  AppAlertSeverity,
  { container: string; hoverBorder: string; iconClass: string; Icon: React.FC<{ size?: number; className?: string }> }
> = {
  success: {
    container: 'border-emerald-500/40 bg-slate-950/95 text-emerald-100',
    hoverBorder: 'hover:border-emerald-400/70',
    iconClass: 'text-emerald-400',
    Icon: CheckCircle2,
  },
  warning: {
    container: 'border-amber-500/40 bg-slate-950/95 text-amber-100',
    hoverBorder: 'hover:border-amber-400/70',
    iconClass: 'text-amber-400',
    Icon: AlertTriangle,
  },
  error: {
    container: 'border-rose-500/45 bg-slate-950/95 text-rose-100',
    hoverBorder: 'hover:border-rose-400/75',
    iconClass: 'text-rose-400',
    Icon: AlertCircle,
  },
  info: {
    container: 'border-cyan-500/40 bg-slate-950/95 text-cyan-100',
    hoverBorder: 'hover:border-cyan-400/70',
    iconClass: 'text-cyan-400',
    Icon: Info,
  },
};

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(max-width: 639px)');
    const handleChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, []);

  return isMobile;
}

export const ToastStack: React.FC<ToastStackProps> = ({
  toasts,
  onDismiss,
  onOpenInbox,
  onSelectToast,
}) => {
  const isMobile = useIsMobileViewport();
  const prefersReducedMotion = useReducedMotion();
  const draggedToastIdsRef = useRef<Set<string>>(new Set());

  if (typeof document === 'undefined') return null;

  // On mobile, show at most 2 stacked toasts to preserve screen space
  const maxVisible = isMobile ? 2 : 3;
  const visibleToasts = toasts.slice(0, maxVisible);
  const hiddenCount = Math.max(0, toasts.length - visibleToasts.length);

  const handleDragEnd = (id: string) => (_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 10) {
      draggedToastIdsRef.current.add(id);
      window.setTimeout(() => {
        draggedToastIdsRef.current.delete(id);
      }, 250);
    }
    if (Math.abs(info.offset.x) > 72 || Math.abs(info.velocity.x) > 420) {
      onDismiss(id);
    }
  };

  const handleToastClick = (toast: AppAlert) => {
    if (draggedToastIdsRef.current.has(toast.id)) {
      draggedToastIdsRef.current.delete(toast.id);
      return;
    }
    if (onSelectToast) {
      onSelectToast(toast);
    } else if (onOpenInbox) {
      onDismiss(toast.id);
      onOpenInbox();
    }
  };

  return createPortal(
    <div
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-3 right-3 sm:bottom-auto sm:left-auto sm:top-20 sm:right-6 z-[70] flex flex-col gap-2 sm:gap-2.5 sm:w-full sm:max-w-sm pointer-events-none"
      aria-label="Active notifications"
    >
      <AnimatePresence initial={false}>
        {hiddenCount > 0 && onOpenInbox && (
          <motion.button
            key="toast-overflow-hint"
            type="button"
            onClick={onOpenInbox}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
            className="pointer-events-auto self-center sm:self-end min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:py-1 rounded-full bg-slate-900/95 border border-slate-700 text-[11px] font-medium text-cyan-300 shadow-lg backdrop-blur-md cursor-pointer hover:border-cyan-500/50 transition-colors"
          >
            +{hiddenCount} more in inbox
          </motion.button>
        )}

        {visibleToasts.map((toast) => {
          const { container, hoverBorder, iconClass, Icon } = SEVERITY_STYLE[toast.severity];
          const isUrgent = toast.severity === 'error' || toast.severity === 'warning';
          const target = resolveAlertTarget(toast);
          const isInteractive = Boolean(onSelectToast || onOpenInbox);
          const actionLabel = target?.label || (onOpenInbox ? 'Open Alerts' : undefined);

          return (
            <motion.div
              key={toast.id}
              layout
              role={isUrgent ? 'alert' : 'status'}
              aria-live={isUrgent ? 'assertive' : 'polite'}
              drag={prefersReducedMotion ? false : 'x'}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.65}
              whileDrag={{ opacity: 0.72, scale: 0.98 }}
              onDragEnd={handleDragEnd(toast.id)}
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : isMobile
                    ? { opacity: 0, y: 20, scale: 0.97 }
                    : { opacity: 0, x: 24, scale: 0.96 }
              }
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : isMobile
                    ? { opacity: 0, y: 16, scale: 0.96 }
                    : { opacity: 0, x: 24, scale: 0.96 }
              }
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.18 }}
              className={`pointer-events-auto rounded-2xl sm:rounded-xl border shadow-2xl backdrop-blur-md flex items-start transition-colors group ${container} ${
                isInteractive ? hoverBorder : ''
              }`}
            >
              {isInteractive ? (
                <button
                  type="button"
                  onClick={() => handleToastClick(toast)}
                  aria-label={`${toast.title}: ${toast.message}${actionLabel ? `. ${actionLabel}` : ''}`}
                  className="flex-1 min-w-0 p-3.5 pr-2 text-left flex items-start gap-3 cursor-pointer rounded-l-2xl sm:rounded-l-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 focus-visible:ring-inset"
                >
                  <Icon size={17} className={`${iconClass} shrink-0 mt-0.5`} aria-hidden="true" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[13px] sm:text-[11px] font-semibold tracking-tight text-white truncate">
                        {toast.title}
                      </span>
                      {toast.source && (
                        <span className="text-[11px] sm:text-[10px] text-slate-400 truncate shrink-0 max-w-[110px]">
                          {toast.source}
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] sm:text-xs text-slate-300 mt-0.5 leading-relaxed break-words line-clamp-3 sm:line-clamp-none">
                      {toast.message}
                    </p>
                    {actionLabel && (
                      <span className="mt-1.5 inline-flex items-center gap-1 text-xs sm:text-[11px] font-medium text-cyan-400 group-hover:text-cyan-300 transition-colors">
                        <span>{actionLabel}</span>
                        <ArrowUpRight size={12} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                </button>
              ) : (
                <div className="flex-1 min-w-0 p-3.5 pr-2 flex items-start gap-3">
                  <Icon size={17} className={`${iconClass} shrink-0 mt-0.5`} aria-hidden="true" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[13px] sm:text-[11px] font-semibold tracking-tight text-white truncate">
                        {toast.title}
                      </span>
                      {toast.source && (
                        <span className="text-[11px] sm:text-[10px] text-slate-400 truncate shrink-0 max-w-[110px]">
                          {toast.source}
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] sm:text-xs text-slate-300 mt-0.5 leading-relaxed break-words line-clamp-3 sm:line-clamp-none">
                      {toast.message}
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label={`Dismiss ${toast.title}`}
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 m-1.5 sm:mt-3 sm:mr-3 sm:mb-0 sm:ml-0 flex items-center justify-center text-slate-400 sm:text-slate-500 hover:text-white rounded-xl sm:rounded-md hover:bg-slate-800/70 sm:hover:bg-transparent cursor-pointer shrink-0 transition-colors"
              >
                <X size={16} className="sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>,
    document.body
  );
};
