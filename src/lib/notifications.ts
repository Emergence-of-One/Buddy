import type { AppSettings, Tab } from '../types';

export type AppAlertCategory = 'system' | 'task' | 'anomaly' | 'twitch' | 'info';
export type AppAlertSeverity = 'info' | 'success' | 'warning' | 'error';
export type AlertActionModal = 'drive_export' | 'settings_notifications' | 'anomaly';

export interface AlertTarget {
  tab?: Tab;
  modal?: AlertActionModal;
  anomalyId?: string;
  label?: string;
}

export interface AppAlert {
  id: string;
  title: string;
  message: string;
  category: AppAlertCategory;
  severity: AppAlertSeverity;
  timestampIso: string;
  read: boolean;
  source?: string;
  target?: AlertTarget;
}

export interface NotifyOptions {
  title?: string;
  category?: AppAlertCategory;
  severity?: AppAlertSeverity;
  source?: string;
  forceToast?: boolean;
  target?: AlertTarget;
}

export const ALERTS_STORAGE_KEY = 'buddy_app_notifications_v1';
export const LAST_DIGEST_KEY = 'buddy_app_last_digest_iso';
export const MAX_STORED_ALERTS = 50;

export function inferAlertCategory(message: string): AppAlertCategory {
  const lower = message.toLowerCase();
  if (/anomal|threat|remediat|warning|spike/.test(lower)) return 'anomaly';
  if (/twitch|clip|discord|short|chronicle|xcentricg|promoted/.test(lower)) return 'twitch';
  if (/task|goal|locker|marker|clinic|drill/.test(lower)) return 'task';
  if (/drive|export|backup|cloud|sync|settings|pass|credit|auth|session|sign in|verify/.test(lower)) {
    return 'system';
  }
  return 'info';
}

export function inferAlertSeverity(message: string): AppAlertSeverity {
  const lower = message.toLowerCase();
  if (/failed|error|unavailable|could not|unable to|expired|invalid|required/.test(lower)) {
    return 'error';
  }
  if (/warning|anomal|local|verify|skipped|limit|offline/.test(lower)) {
    return 'warning';
  }
  if (/resolved|synced|uploaded|updated|promoted|saved|created|linked|completed|success|connected|enabled/.test(lower)) {
    return 'success';
  }
  return 'info';
}

export function defaultTitleForCategory(category: AppAlertCategory, severity: AppAlertSeverity): string {
  if (severity === 'error') return 'Action Required';
  switch (category) {
    case 'anomaly':
      return 'Anomaly Alert';
    case 'task':
      return 'Task & Drill Update';
    case 'twitch':
      return 'Broadcast & Clips';
    case 'system':
      return 'System Update';
    default:
      return 'Notification';
  }
}

export function inferAlertTarget(
  message: string,
  category: AppAlertCategory,
  source?: string
): AlertTarget | undefined {
  const lower = message.toLowerCase();
  const srcLower = (source || '').toLowerCase();

  if (srcLower === 'alert test' || /notification settings|alert settings/.test(lower)) {
    return { modal: 'settings_notifications', label: 'Alert Settings' };
  }
  if (/auto-enroll|enrolled .* in clientbase|clientbase|athlete/.test(lower)) {
    return { tab: 'clientbase', label: 'Open ClientBase' };
  }
  if (/export preset|automated drive sync|csv backup|google drive|drive export|drive connection/.test(lower)) {
    return { tab: 'drive', label: 'Open Google Drive' };
  }
  if (/cross-post|crosspost/.test(lower)) {
    return { tab: 'crosspost', label: 'Open Cross-Post' };
  }
  if (/youtube|playlist|interest/.test(lower) || srcLower === 'youtube') {
    return { tab: 'youtube', label: 'Open YouTube' };
  }
  if (/twitch|chronicle|discord|xcentricg|promoted|clip|short/.test(lower) || srcLower === 'twitch') {
    return { tab: 'twitch', label: 'Open Twitch' };
  }
  if (/clinic|marker|vod/.test(lower)) {
    return { tab: 'clinic', label: 'Open The Clinic' };
  }
  if (/anomal|threat|remediat|resolved:|diagnostics/.test(lower)) {
    return { tab: 'anomalies', label: 'View Anomalies' };
  }
  if (/task|goal|locker|drill/.test(lower)) {
    return { tab: 'locker', label: 'Open Locker Room' };
  }
  if (/invite|skill issue|sensei pass/.test(lower)) {
    return { tab: 'invites', label: 'Open Skill Issue' };
  }
  if (/guide|tip/.test(lower)) {
    return { tab: 'guides', label: 'Open Guides' };
  }
  if (/rig|hardware|fps/.test(lower)) {
    return { tab: 'rig', label: 'Open Rig Optimizer' };
  }
  if (/session telemetry/.test(lower)) {
    return { tab: 'dashboard', label: 'Open Dashboard' };
  }
  if (srcLower === 'google drive') {
    return { tab: 'drive', label: 'Open Google Drive' };
  }

  switch (category) {
    case 'anomaly':
      return { tab: 'anomalies', label: 'View Anomalies' };
    case 'twitch':
      return { tab: 'twitch', label: 'Open Twitch' };
    case 'task':
      return { tab: 'locker', label: 'Open Locker Room' };
    case 'system':
      return { tab: 'dashboard', label: 'Open Dashboard' };
    default:
      return undefined;
  }
}

export function resolveAlertTarget(alert: AppAlert): AlertTarget | undefined {
  return alert.target ?? inferAlertTarget(alert.message, alert.category, alert.source);
}

export function isCategoryEnabled(settings: AppSettings, category: AppAlertCategory): boolean {
  switch (category) {
    case 'system':
      return settings.systemAlerts;
    case 'task':
      return settings.taskNotifications;
    case 'anomaly':
      return settings.anomalyAlerts;
    case 'twitch':
    case 'info':
    default:
      return true;
  }
}

/**
 * Determines whether an incoming alert should immediately pop a floating toast
 * based on the user's notification category toggles and digest frequency.
 * All alerts are still recorded in the Notifications Center inbox.
 */
export function shouldShowLiveToast(
  settings: AppSettings,
  category: AppAlertCategory,
  severity: AppAlertSeverity,
  forceToast?: boolean
): boolean {
  if (forceToast) return true;
  if (!isCategoryEnabled(settings, category)) return false;
  if (settings.digestFrequency === 'muted') {
    // Only surface high-priority errors when muted
    return severity === 'error';
  }
  if (settings.digestFrequency === 'hourly' || settings.digestFrequency === 'daily') {
    return severity === 'error';
  }
  return true;
}

export function getDigestIntervalMs(freq: AppSettings['digestFrequency']): number | null {
  if (freq === 'hourly') return 60 * 60 * 1000;
  if (freq === 'daily') return 24 * 60 * 60 * 1000;
  return null;
}

export function loadStoredAlerts(): AppAlert[] {
  try {
    const raw = localStorage.getItem(ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is AppAlert =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.message === 'string' &&
          typeof item.timestampIso === 'string'
      )
      .slice(0, MAX_STORED_ALERTS);
  } catch {
    return [];
  }
}

export function saveStoredAlerts(alerts: AppAlert[]): void {
  try {
    localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(alerts.slice(0, MAX_STORED_ALERTS)));
  } catch {
    // Ignore quota/storage errors
  }
}

export function createAlertId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `alert_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `alert_${Date.now().toString(36)}`;
}

export function formatRelativeAlertTime(iso: string, nowMs: number): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - then) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function playSubtleAlertTone(
  settings: AppSettings,
  severity: AppAlertSeverity
): void {
  if (!settings.soundEffects || settings.masterVolume <= 0) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.close().catch(() => {});
      return;
    }
    const gain = ctx.createGain();
    const vol = Math.min(0.12, (settings.masterVolume / 100) * 0.08);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    gain.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = severity === 'error' || severity === 'warning' ? 'triangle' : 'sine';
    const baseFreq =
      severity === 'error' ? 320 : severity === 'warning' ? 440 : severity === 'success' ? 660 : 540;
    osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
    osc.connect(gain);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Ignore autoplay or Web Audio restrictions
  }
}

export function sendOptionalBrowserNotification(alert: AppAlert): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;
  if (document.visibilityState === 'visible') return;
  try {
    new window.Notification(alert.title, {
      body: alert.message,
      tag: alert.id,
    });
  } catch {
    // Ignore iframe restrictions on Notification constructor
  }
}
