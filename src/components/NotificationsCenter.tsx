import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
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
} from 'lucide-react';
import type { AppSettings } from '../types';
import {
  type AppAlert,
  type AppAlertCategory,
  type AppAlertSeverity,
  formatRelativeAlertTime,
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
  { Icon: React.FC<{ size?: number; className?: string }>; cls: string }
> = {
  success: { Icon: CheckCircle2, cls: 'text-emerald-400' },
  warning: { Icon: AlertTriangle, cls: 'text-amber-400' },
  error: { Icon: AlertCircle, cls: 'text-rose-400' },
  info: { Icon: Info, cls: 'text-cyan-400' },
};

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
}) => {
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return window.Notification.permission;
  });
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadCount = useMemo(() => alerts.filter((a) => !a.read).length, [alerts]);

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

  // Close on outside click or Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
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

  const digestLabel =
    settings.digestFrequency === 'muted'
      ? 'Muted'
      : settings.digestFrequency === 'hourly'
        ? 'Hourly digest'
        : settings.digestFrequency === 'daily'
          ? 'Daily digest'
          : 'Realtime';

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
        className="p-2 hover:bg-slate-900 rounded-xl transition-all border border-transparent hover:border-slate-800 relative group cursor-pointer"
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
          <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            role="dialog"
            aria-label="Notifications and alerts"
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-12 w-[calc(100vw-1.5rem)] sm:w-96 max-h-[75vh] bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden z-50"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">Notifications</h3>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {unreadCount} unread
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">Mode: {digestLabel}</p>
              </div>
              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    title="Mark all as read"
                    aria-label="Mark all notifications as read"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-900 cursor-pointer"
                  >
                    <CheckCheck size={15} aria-hidden="true" />
                  </button>
                )}
                {alerts.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearAll}
                    title="Clear all"
                    aria-label="Clear all notifications"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer"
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
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 cursor-pointer"
                >
                  <Settings size={15} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Digest & Browser Notification Controls */}
            {((settings.digestFrequency === 'hourly' || settings.digestFrequency === 'daily') &&
              unreadCount > 0 &&
              onTriggerDigest) ||
            browserPerm === 'default' ? (
              <div className="px-4 py-2 border-b border-slate-800/80 bg-slate-900/40 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {(settings.digestFrequency === 'hourly' || settings.digestFrequency === 'daily') &&
                unreadCount > 0 &&
                onTriggerDigest ? (
                  <button
                    type="button"
                    onClick={onTriggerDigest}
                    className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                  >
                    Summarize {unreadCount} queued alert{unreadCount === 1 ? '' : 's'}
                  </button>
                ) : (
                  <span className="text-slate-400">Desktop alerts available</span>
                )}
                {browserPerm === 'default' && (
                  <button
                    type="button"
                    onClick={handleRequestBrowserAlerts}
                    className="text-slate-300 hover:text-white underline underline-offset-2 cursor-pointer"
                  >
                    Enable browser alerts
                  </button>
                )}
              </div>
            ) : null}

            {/* Category Filters */}
            <div className="px-3 py-2 border-b border-slate-800/80 flex items-center gap-1 overflow-x-auto">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    filter === opt.id
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Alert List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
              {filteredAlerts.length === 0 ? (
                <div className="py-12 px-6 text-center space-y-1.5">
                  <Bell size={22} className="mx-auto text-slate-600" aria-hidden="true" />
                  <p className="text-xs font-medium text-slate-300">All caught up</p>
                  <p className="text-[11px] text-slate-500">
                    System syncs, task completions, anomaly warnings, and Twitch events appear here.
                  </p>
                </div>
              ) : (
                filteredAlerts.map((alert) => {
                  const { Icon, cls } = SEVERITY_ICON[alert.severity];
                  return (
                    <div
                      key={alert.id}
                      onClick={() => {
                        if (!alert.read) onMarkRead(alert.id);
                      }}
                      className={`px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer hover:bg-slate-900/60 ${
                        alert.read ? 'opacity-70' : 'bg-slate-900/30'
                      }`}
                    >
                      <Icon size={15} className={`${cls} shrink-0 mt-0.5`} aria-hidden="true" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-white truncate flex items-center gap-1.5">
                            {!alert.read && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0"
                                aria-label="Unread"
                              />
                            )}
                            {alert.title}
                          </span>
                          <span className="text-[10px] text-slate-500 whitespace-nowrap tabular-nums">
                            {formatRelativeAlertTime(alert.timestampIso, nowMs)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 leading-relaxed break-words">
                          {alert.message}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDismissAlert(alert.id);
                        }}
                        aria-label={`Remove notification: ${alert.title}`}
                        className="text-slate-600 hover:text-slate-300 p-0.5 rounded cursor-pointer shrink-0"
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
