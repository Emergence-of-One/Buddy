import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion, useDragControls, useMotionValue, useTransform, type PanInfo } from 'motion/react';
import {
  Bell,
  BellOff,
  CheckCheck,
  Trash2,
  Settings,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Info,
  X,
  ChevronRight,
} from 'lucide-react';
import type { AppSettings } from '../types';
import {
  type AppAlert,
  type AppAlertCategory,
  type AppAlertSeverity,
  formatRelativeAlertTime,
  resolveAlertTarget,
} from '../lib/notifications';

interface NotificationsCenterProps {
  alerts: AppAlert[];
  settings: AppSettings;
  isOpen: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDismissAlert: (id: string) => void;
  onClearAll: () => void;
  onOpenSettings: () => void;
  onTriggerDigest?: () => void;
  onSelectAlert?: (alert: AppAlert) => void;
}

type InboxFilter = 'all' | 'unread' | AppAlertCategory;

const FILTER_OPTIONS: { id: InboxFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'system', label: 'System' },
  { id: 'task', label: 'Tasks' },
  { id: 'anomaly', label: 'Anomalies' },
  { id: 'twitch', label: 'Twitch' },
];

const SEVERITY_ICON: Record<
  AppAlertSeverity,
  { Icon: React.FC<{ size?: number; className?: string }>; cls: string; surfaceCls: string }
> = {
  success: {
    Icon: CheckCircle2,
    cls: 'text-emerald-400',
    surfaceCls: 'bg-emerald-500/10 border-emerald-500/20',
  },
  warning: {
    Icon: AlertTriangle,
    cls: 'text-amber-400',
    surfaceCls: 'bg-amber-500/10 border-amber-500/20',
  },
  error: {
    Icon: AlertCircle,
    cls: 'text-rose-400',
    surfaceCls: 'bg-rose-500/10 border-rose-500/20',
  },
  info: {
    Icon: Info,
    cls: 'text-cyan-400',
    surfaceCls: 'bg-cyan-500/10 border-cyan-500/20',
  },
};

interface SwipeableAlertRowProps {
  alert: AppAlert;
  mobileSheet: boolean;
  nowMs: number;
  prefersReducedMotion: boolean | null;
  onMarkRead: (id: string) => void;
  onDismissAlert: (id: string) => void;
  onSelectAlert?: (alert: AppAlert) => void;
}

const SwipeableAlertRow: React.FC<SwipeableAlertRowProps> = ({
  alert,
  mobileSheet,
  nowMs,
  prefersReducedMotion,
  onMarkRead,
  onDismissAlert,
  onSelectAlert,
}) => {
  const { Icon, cls, surfaceCls } = SEVERITY_ICON[alert.severity];
  const target = resolveAlertTarget(alert);
  const canNavigate = Boolean(onSelectAlert && target);
  const x = useMotionValue(0);
  const revealOpacity = useTransform(x, [-110, -24, 0, 24, 110], [1, 0.35, 0, 0.35, 1]);
  const iconScale = useTransform(x, [-110, -50, 0, 50, 110], [1.1, 0.9, 0.75, 0.9, 1.1]);
  const didDragRef = useRef(false);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 10) {
      didDragRef.current = true;
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 250);
    }
    if (Math.abs(info.offset.x) > 85 || Math.abs(info.velocity.x) > 450) {
      onDismissAlert(alert.id);
    }
  };

  return (
    <motion.div
      layout
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 1, height: 'auto' }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: prefersReducedMotion ? 0.08 : 0.18 }}
      className="relative overflow-hidden bg-slate-950"
    >
      {/* Swipe reveal delete backdrop */}
      <motion.div
        aria-hidden="true"
        style={{ opacity: revealOpacity }}
        className="absolute inset-0 bg-rose-600/20 flex items-center justify-between px-5 pointer-events-none"
      >
        <motion.span style={{ scale: iconScale }} className="inline-flex items-center gap-1.5 text-rose-400 text-xs font-medium">
          <Trash2 size={14} />
          <span>Remove</span>
        </motion.span>
        <motion.span style={{ scale: iconScale }} className="inline-flex items-center gap-1.5 text-rose-400 text-xs font-medium">
          <span>Remove</span>
          <Trash2 size={14} />
        </motion.span>
      </motion.div>

      <motion.div
        style={{ x }}
        drag={prefersReducedMotion ? false : 'x'}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.75}
        onDragEnd={handleDragEnd}
        className={`relative z-10 flex items-start transition-colors hover:bg-slate-900 active:bg-slate-800 touch-pan-y ${
          alert.read ? 'bg-slate-950' : 'bg-slate-900'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (didDragRef.current) {
              didDragRef.current = false;
              return;
            }
            if (!alert.read) onMarkRead(alert.id);
            if (canNavigate && onSelectAlert) {
              onSelectAlert(alert);
            }
          }}
          aria-label={`${alert.title}: ${alert.message}${target?.label ? `. ${target.label}` : ''}`}
          className={`flex-1 min-w-0 px-4 pr-2 py-3.5 sm:py-3 flex items-start gap-3 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 focus-visible:ring-inset group ${
            alert.read ? 'opacity-75' : ''
          }`}
        >
          <div
            className={`${
              mobileSheet ? 'w-9 h-9 rounded-xl border flex items-center justify-center' : 'mt-0.5'
            } shrink-0 ${mobileSheet ? surfaceCls : ''}`}
          >
            <Icon size={mobileSheet ? 16 : 15} className={cls} aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {!alert.read && (
                  <span
                    className="w-2 h-2 sm:w-1.5 sm:h-1.5 rounded-full bg-cyan-400 shrink-0"
                    aria-label="Unread"
                  />
                )}
                <span className="text-[13px] sm:text-xs font-medium text-white truncate">
                  {alert.title}
                </span>
              </div>
              <span className="text-[11px] sm:text-[10px] text-slate-500 whitespace-nowrap tabular-nums shrink-0 mt-0.5">
                {formatRelativeAlertTime(alert.timestampIso, nowMs)}
              </span>
            </div>
            <p className="text-[13px] sm:text-xs text-slate-400 mt-1 sm:mt-0.5 leading-relaxed break-words">
              {alert.message}
            </p>
            {canNavigate && target?.label && (
              <span className="mt-1.5 inline-flex items-center gap-0.5 text-[11px] font-medium text-cyan-400/90 group-hover:text-cyan-300 transition-colors">
                <span>{target.label}</span>
                <ChevronRight size={12} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            )}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onDismissAlert(alert.id)}
          aria-label={`Remove notification: ${alert.title}`}
          className={`${
            mobileSheet
              ? 'min-w-[40px] min-h-[40px] my-2 mr-2 flex items-center justify-center rounded-xl hover:bg-slate-800/80'
              : 'mt-2.5 mr-3 p-1 rounded'
          } text-slate-500 hover:text-slate-200 cursor-pointer shrink-0 transition-colors`}
        >
          <X size={mobileSheet ? 16 : 13} aria-hidden="true" />
        </button>
      </motion.div>
    </motion.div>
  );
};

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(max-width: 639px)');
    const handleChange = (event: MediaQueryListEvent) => {
      setIsMobile(event.matches);
    };
    mql.addEventListener('change', handleChange);
    return () => mql.removeEventListener('change', handleChange);
  }, []);

  return isMobile;
}

export const NotificationsCenter: React.FC<NotificationsCenterProps> = ({
  alerts,
  settings,
  isOpen,
  onToggleOpen,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onDismissAlert,
  onClearAll,
  onOpenSettings,
  onTriggerDigest,
  onSelectAlert,
}) => {
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobileViewport();
  const prefersReducedMotion = useReducedMotion();
  const dragControls = useDragControls();

  const unreadCount = useMemo(() => alerts.filter((a) => !a.read).length, [alerts]);

  const filterCounts = useMemo<Record<InboxFilter, number>>(() => {
    const counts: Record<InboxFilter, number> = {
      all: alerts.length,
      unread: 0,
      system: 0,
      task: 0,
      anomaly: 0,
      twitch: 0,
      info: 0,
    };
    for (const alert of alerts) {
      if (!alert.read) counts.unread += 1;
      counts[alert.category] = (counts[alert.category] ?? 0) + 1;
    }
    return counts;
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (filter === 'all') return true;
      if (filter === 'unread') return !a.read;
      return a.category === filter;
    });
  }, [alerts, filter]);

  // Update relative timestamps while panel is open
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  // Close on outside click/touch or Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose]);

  const handleRequestBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await window.Notification.requestPermission();
      setBrowserPerm(result);
    } catch {
      setBrowserPerm('denied');
    }
  };

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 500) {
      onClose();
    }
  };

  const digestLabel =
    settings.digestFrequency === 'muted'
      ? 'Muted'
      : settings.digestFrequency === 'hourly'
        ? 'Hourly digest'
        : settings.digestFrequency === 'daily'
          ? 'Daily digest'
          : 'Realtime';

  const showDigestBanner =
    ((settings.digestFrequency === 'hourly' || settings.digestFrequency === 'daily') &&
      unreadCount > 0 &&
      Boolean(onTriggerDigest)) ||
    browserPerm === 'default';

  const renderPanelContent = (mobileSheet: boolean) => (
    <>
      {/* Mobile Bottom Sheet Grab Handle */}
      {mobileSheet && (
        <div
          onPointerDown={(e) => {
            if (!prefersReducedMotion) dragControls.start(e);
          }}
          className="pt-2.5 pb-1 flex justify-center shrink-0 cursor-grab active:cursor-grabbing touch-none"
          aria-hidden="true"
        >
          <span className="w-10 h-1.5 rounded-full bg-slate-700" />
        </div>
      )}

      {/* Header */}
      <div
        onPointerDown={(e) => {
          if (mobileSheet && !prefersReducedMotion && !(e.target as HTMLElement).closest('button')) {
            dragControls.start(e);
          }
        }}
        className={`px-4 py-2.5 sm:py-3 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 ${
          mobileSheet ? 'touch-none' : ''
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-base sm:text-sm font-semibold text-white">Notifications</h3>
            <span className="text-xs sm:text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
              {unreadCount} unread
            </span>
          </div>
          <p className="text-xs sm:text-[11px] text-slate-500 mt-0.5 truncate">
            Mode: {digestLabel}
          </p>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {/* On desktop keep quick bulk icons in header; on mobile move them to thumb-zone footer */}
          {!mobileSheet && unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              title="Mark all as read"
              aria-label="Mark all notifications as read"
              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-900 cursor-pointer transition-colors"
            >
              <CheckCheck size={15} aria-hidden="true" />
            </button>
          )}
          {!mobileSheet && alerts.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              title="Clear all"
              aria-label="Clear all notifications"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer transition-colors"
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            title="Alert settings"
            aria-label="Open alert settings"
            className={`${
              mobileSheet ? 'min-w-[44px] min-h-[44px] flex items-center justify-center' : 'p-1.5'
            } rounded-xl sm:rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 cursor-pointer transition-colors`}
          >
            <Settings size={mobileSheet ? 18 : 15} aria-hidden="true" />
          </button>
          {mobileSheet && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-900 cursor-pointer transition-colors"
            >
              <X size={20} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Digest & Browser Notification Controls */}
      {showDigestBanner && (
        <div className="px-4 py-2 border-b border-slate-800/80 bg-slate-900/40 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[11px] shrink-0">
          {(settings.digestFrequency === 'hourly' || settings.digestFrequency === 'daily') &&
          unreadCount > 0 &&
          onTriggerDigest ? (
            <button
              type="button"
              onClick={onTriggerDigest}
              className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer min-h-[36px] sm:min-h-0 flex items-center"
            >
              Summarize {unreadCount} queued alert{unreadCount === 1 ? '' : 's'}
            </button>
          ) : (
            <span className="text-slate-400">Browser alerts available</span>
          )}
          {browserPerm === 'default' && (
            <button
              type="button"
              onClick={handleRequestBrowserAlerts}
              className="text-slate-200 hover:text-white underline underline-offset-2 cursor-pointer min-h-[36px] sm:min-h-0 flex items-center"
            >
              Enable alerts
            </button>
          )}
        </div>
      )}

      {/* Category Filters */}
      <div
        role="tablist"
        aria-label="Filter notifications"
        className="px-3 py-2 border-b border-slate-800/80 flex items-center gap-1.5 overflow-x-auto scrollbar-hide shrink-0"
      >
        {FILTER_OPTIONS.map((opt) => {
          const count = filterCounts[opt.id];
          const isActive = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setFilter(opt.id)}
              className={`${
                mobileSheet ? 'min-h-[40px] px-3.5 text-xs' : 'px-2.5 py-1 text-[11px]'
              } rounded-lg sm:rounded-md font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors flex items-center gap-1.5 ${
                isActive
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <span>{opt.label}</span>
              {count > 0 && (
                <span
                  className={`tabular-nums text-[10px] ${
                    isActive ? 'text-cyan-400' : 'text-slate-500'
                  }`}
                >
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Alert List */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-800/70">
        {filteredAlerts.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <Bell size={24} className="mx-auto text-slate-600" aria-hidden="true" />
            <p className="text-sm sm:text-xs font-medium text-slate-300">All caught up</p>
            <p className="text-xs sm:text-[11px] text-slate-500 max-w-xs mx-auto leading-relaxed">
              System syncs, task completions, anomaly warnings, and Twitch events appear here.
            </p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {filteredAlerts.map((alert) => (
              <SwipeableAlertRow
                key={alert.id}
                alert={alert}
                mobileSheet={mobileSheet}
                nowMs={nowMs}
                prefersReducedMotion={prefersReducedMotion}
                onMarkRead={onMarkRead}
                onDismissAlert={onDismissAlert}
                onSelectAlert={onSelectAlert}
              />
            ))}
          </AnimatePresence>
        )}
      </div>

      {/* Mobile Thumb-Zone Footer Actions */}
      {mobileSheet && (
        <div className="px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-800 bg-slate-950/95 flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={unreadCount === 0}
            onClick={onMarkAllRead}
            className={`flex-1 min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
              unreadCount > 0
                ? 'bg-slate-800 hover:bg-slate-700 text-white cursor-pointer active:scale-[0.99]'
                : 'bg-slate-900/60 text-slate-600 cursor-not-allowed'
            }`}
          >
            <CheckCheck size={15} aria-hidden="true" />
            <span>Mark all read</span>
          </button>
          <button
            type="button"
            disabled={alerts.length === 0}
            onClick={onClearAll}
            className={`flex-1 min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
              alerts.length > 0
                ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer active:scale-[0.99]'
                : 'bg-slate-900/60 text-slate-600 cursor-not-allowed border border-transparent'
            }`}
          >
            <Trash2 size={15} aria-hidden="true" />
            <span>Clear all</span>
          </button>
        </div>
      )}
    </>
  );

  const mobileSheetPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {isOpen && isMobile && (
              <>
                {/* Backdrop overlay */}
                <motion.div
                  key="notif-mobile-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
                  onClick={onClose}
                  aria-hidden="true"
                  className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[80]"
                />

                {/* Bottom Sheet Drawer */}
                <motion.div
                  key="notif-mobile-sheet"
                  ref={panelRef}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Notifications and alerts"
                  drag={prefersReducedMotion ? false : 'y'}
                  dragControls={dragControls}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0, bottom: 0.45 }}
                  onDragEnd={handleSheetDragEnd}
                  initial={prefersReducedMotion ? { opacity: 0 } : { y: '100%' }}
                  animate={prefersReducedMotion ? { opacity: 1 } : { y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { y: '100%' }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.1 }
                      : { type: 'spring', damping: 32, stiffness: 360 }
                  }
                  className="fixed inset-x-0 bottom-0 z-[81] max-h-[82dvh] bg-slate-950 border-t border-slate-800 rounded-t-3xl shadow-2xl flex flex-col overflow-hidden"
                >
                  {renderPanelContent(true)}
                </motion.div>
              </>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          setNowMs(Date.now());
          onToggleOpen();
        }}
        aria-label={
          unreadCount > 0
            ? `Open notifications (${unreadCount} unread)`
            : 'Open notifications'
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-2 flex items-center justify-center hover:bg-slate-900 rounded-xl transition-all border border-transparent hover:border-slate-800 relative group cursor-pointer"
        title="Notifications & Alerts"
      >
        {settings.digestFrequency === 'muted' ? (
          <BellOff
            size={18}
            className={isOpen ? 'text-amber-400' : 'text-slate-500 group-hover:text-amber-400'}
            aria-hidden="true"
          />
        ) : (
          <Bell
            size={18}
            className={isOpen ? 'text-cyan-400' : 'text-slate-500 group-hover:text-cyan-400'}
            aria-hidden="true"
          />
        )}
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 sm:-top-0.5 sm:-right-0.5 min-w-[18px] h-[18px] sm:min-w-[17px] sm:h-[17px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Desktop Anchored Dropdown */}
      <AnimatePresence>
        {isOpen && !isMobile && (
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-label="Notifications and alerts"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.15 }}
            className="absolute right-0 top-12 w-96 max-h-[75vh] bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden z-50"
          >
            {renderPanelContent(false)}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Sheet Portal */}
      {mobileSheetPortal}
    </div>
  );
};
