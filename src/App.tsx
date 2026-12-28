import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Shield, Activity, Database, Zap, AlertTriangle, Search,
  RefreshCw, Cpu, Link, ExternalLink, Box,
  BrainCircuit, Waves, HardDrive,
  LayoutDashboard,
  Plus, Monitor, LogOut, Lock, Globe, Settings,
  ChevronLeft, ChevronRight, ChevronDown, Sun, Moon,
  TrendingUp, Sparkles, Users,
  PanelLeftClose, PanelLeftOpen, Menu, X,
  Bot, Gamepad2, BookOpen, Key, Share2, CheckCircle2, Trophy, LogIn, Radio, Download, FileSpreadsheet, Youtube
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { onAuthStateChanged, User as FirebaseUser, signOut } from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  orderBy,
  limit,
  getCountFromServer,
  onSnapshot, 
  doc, 
  setDoc, 
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Unsubscribe 
} from 'firebase/firestore';
import { auth, db, isCloudUser, configureAuthPersistence, clearRememberedCredentials, handleFirestoreError, OperationType } from './lib/firebase';
import { setCachedDriveToken, getCachedDriveToken } from './lib/googleDrive';
import { autoEnrollAuthorizedAccount } from './lib/autoEnrollAthlete';
import { AuthScreen } from './components/AuthScreen';
import { CylinderCatalogue } from './components/CylinderCatalogue';
import { SettingsModal } from './components/SettingsModal';
import { GoogleDriveTab } from './components/GoogleDriveTab';
import { CreateTaskModal } from './components/CreateTaskModal';
import { AnomalyModal } from './components/AnomalyModal';
import { RigOptimizerTab } from './components/RigOptimizerTab';
import { ClientBaseTab } from './components/ClientBaseTab';
import { AutomatedDriveExportModal } from './components/AutomatedDriveExportModal';
import { LandingTab } from './components/LandingTab';
import { ChatTab } from './components/ChatTab';
import { GameLibraryTab } from './components/GameLibraryTab';
import { GuidesTab } from './components/GuidesTab';
import { RecommendationsTab } from './components/RecommendationsTab';
import { ClinicTab } from './components/ClinicTab';
import { InvitesTab } from './components/InvitesTab';
import { LockerRoomTab } from './components/LockerRoomTab';
import { CrossPostStudioTab } from './components/CrossPostStudioTab';
import { VerificationTestsTab } from './components/VerificationTestsTab';
import { TheSceneTab } from './components/TheSceneTab';
import { TwitchIntegrationTab } from './components/TwitchIntegrationTab';
import { YouTubeTab } from './components/YouTubeTab';
import { NotificationsCenter } from './components/NotificationsCenter';
import { ToastStack } from './components/ToastStack';
import { DashboardAnalyticsPanel } from './components/DashboardAnalyticsPanel';
import { NeuralMatrixExpandedModal } from './components/NeuralMatrixExpandedModal';
import {
  type AppAlert,
  type NotifyOptions,
  LAST_DIGEST_KEY,
  MAX_STORED_ALERTS,
  loadStoredAlerts,
  saveStoredAlerts,
  createAlertId,
  inferAlertCategory,
  inferAlertSeverity,
  inferAlertTarget,
  resolveAlertTarget,
  defaultTitleForCategory,
  shouldShowLiveToast,
  getDigestIntervalMs,
  playSubtleAlertTone,
  sendOptionalBrowserNotification,
} from './lib/notifications';
import { 
  AppSettings, 
  ThemeOption,
  DEFAULT_SETTINGS, 
  Tab, 
  Entity, 
  ClinicMarker, 
  TrainingTask, 
  TaskSubTask,
  AnomalyItem, 
  AppUser, 
  UserSubscriptionTier,
  AutomatedDriveExportConfig,
  DEFAULT_AUTOMATED_EXPORT_CONFIG,
  DriveExportLogItem,
  DriveExportPreset
} from './types';
import {
  executeTaskDriveExport,
  getFrequencyIntervalMs,
  BUILT_IN_EXPORT_PRESETS,
  applyPresetToExportConfig,
  exportSessionTelemetryToJson,
  generateTasksCSVContent
} from './lib/taskExportUtils';
import { googleSignInWithDrive } from './lib/googleDrive';

// --- Mock Data ---
const sanitizeTaskSubTasks = (raw: unknown): TaskSubTask[] => {
  if (!Array.isArray(raw)) return [];
  const validIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
  const seen = new Set<string>();
  const result: TaskSubTask[] = [];
  for (const item of raw) {
    if (result.length >= 30) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawId = typeof rec.id === 'string' && validIdRe.test(rec.id)
      ? rec.id
      : 'st_' + Math.random().toString(36).substring(2, 9) + '_' + result.length;
    if (seen.has(rawId)) continue;
    const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 160) : '';
    if (!title) continue;
    seen.add(rawId);
    result.push({
      id: rawId,
      title,
      completed: Boolean(rec.completed),
    });
  }
  return result;
};

const DEFAULT_TASKS: TrainingTask[] = [
  {
    id: "t1_default",
    title: "RPM Management",
    priority: "High",
    game: "Forza Horizon 4",
    progress: 67,
    timeSpent: 120,
    subTasks: [
      { id: "st_t1_1", title: "Calibrate deadzone and linearity curves", completed: true },
      { id: "st_t1_2", title: "Hold 7,200–7,800 RPM window through apex exits", completed: true },
      { id: "st_t1_3", title: "Log 3 clean standing-start launches under 8.81s", completed: false },
    ],
  },
  {
    id: "t2_default",
    title: "Stealth Architecture",
    priority: "Medium",
    game: "Dishonored",
    progress: 33,
    timeSpent: 85,
    subTasks: [
      { id: "st_t2_1", title: "Map vertical Blink sightlines for courtyard bypass", completed: true },
      { id: "st_t2_2", title: "Verify zero-alert patrol timing cycle", completed: false },
      { id: "st_t2_3", title: "Complete Clean Hands extraction without reloads", completed: false },
    ],
  },
  {
    id: "t3_default",
    title: "Economic Optimization",
    priority: "Low",
    game: "KCD",
    progress: 100,
    timeSpent: 45,
    subTasks: [
      { id: "st_t3_1", title: "Audit Rattay vendor buy/sell margin spread", completed: true },
      { id: "st_t3_2", title: "Establish alchemy potion restock loop", completed: true },
    ],
  }
];

const DEFAULT_CLINIC_MARKERS: ClinicMarker[] = [
  {
    id: "m_cb2077",
    type: "CB2077-001 Mirror Crash",
    timestamp: "00:35",
    confidence: 0.99,
    description: "Quick Resume VRAM heap deadlock during Brain Wash bridge Kabayan Foods scene (6:09 AM UTC). Photo Mode save conflict detected.",
    category: "cooldown"
  },
  {
    id: "m_hexakill",
    type: "Midtown Hexakill",
    timestamp: "04:22",
    confidence: 0.98,
    description: "Midtown right-side high-ground 45° flank by Psylocke/Thor. Gamma Overdrive timing synchronization.",
    category: "crosshair"
  },
  {
    id: "m2_default",
    type: "Gap Jump",
    timestamp: "12:15",
    confidence: 0.85,
    description: "Midtown central choke bypass executed successfully.",
    category: "positioning"
  },
  {
    id: "m3_default",
    type: "Neural Stability Drop",
    timestamp: "18:40",
    confidence: 0.92,
    description: "Response latency exceeded 12ms threshold during heavy teamfight.",
    category: "audio_sync"
  }
];

const ALLOWED_CLINIC_CATEGORIES = new Set<NonNullable<ClinicMarker['category']>>([
  'cooldown',
  'crosshair',
  'positioning',
  'comms',
  'audio_sync'
]);

const DEFAULT_META_ENTITIES: Entity[] = [
  { id: "e1_default", title: "Psylocke", type: "Hero", description: "High-mobility assassin. Hexakill threshold: 92%.", status: "Synced", meta: "Marvel Rivals" },
  { id: "e2_default", title: "The Void Engine", type: "Technology", description: "A core drive using negative-mass fluctuations for FTL.", status: "Synced", meta: "Aetherium" },
  { id: "e3_default", title: "Bari Barrier", type: "Tactic", description: "Defensive perimeter setup with 99.8% energy integrity.", status: "Pending", meta: "Aetherium" }
];

const MOCK_METRICS = Array.from({ length: 20 }, (_, i) => ({
  time: `${i}:00`,
  stability: 85 + Math.random() * 15,
  throughput: 300 + Math.random() * 100, // 400Mbps fiber target
  latency: 3 + Math.random() * 2, // 4ms latency target
}));

const iconMap: Record<string, React.ElementType> = {
  Zap,
  Activity,
  BrainCircuit,
  Box,
};

// --- Components ---

const CyberPanel = ({ children, title, icon: Icon, className = "" }: { children: React.ReactNode, title?: string, icon?: React.ElementType, className?: string }) => (
  <div className="relative group h-full">
    <div className="relative bg-slate-950/80 backdrop-blur-xl border border-slate-800/80 group-hover:border-cyan-500/35 rounded-2xl overflow-hidden shadow-lg transition-colors duration-200 h-full flex flex-col">
      {/* Header Bar */}
      {title && (
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/60 bg-slate-900/50">
          <div className="flex items-center gap-2 min-w-0">
            {Icon && <Icon size={15} className="text-cyan-400 shrink-0" />}
            <span className="text-[11px] font-mono font-medium uppercase tracking-[0.14em] text-slate-400 truncate">{title}</span>
          </div>
          <div className="flex gap-1.5 shrink-0">
            <div className="w-1.5 h-1.5 rounded-full bg-slate-700/80" />
            <div className="w-1.5 h-1.5 rounded-full bg-slate-700/80" />
          </div>
        </div>
      )}
      <div className={`flex-1 ${className}`}>
        {children}
      </div>
    </div>
  </div>
);

interface NavItemProps {
  active: boolean;
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  collapsed?: boolean;
  badgeCount?: number;
  badgeColor?: 'red' | 'cyan' | 'amber' | 'emerald';
}

const NavItem = ({ active, icon: Icon, label, onClick, collapsed, badgeCount, badgeColor = 'cyan' }: NavItemProps) => {
  const badgeColorStyles = {
    red: 'bg-red-500 text-white shadow-[0_0_8px_rgba(239,68,68,0.6)]',
    cyan: 'bg-cyan-500 text-slate-950 font-black shadow-[0_0_8px_rgba(34,211,238,0.6)]',
    amber: 'bg-amber-500 text-slate-950 font-black shadow-[0_0_8px_rgba(245,158,11,0.6)]',
    emerald: 'bg-emerald-500 text-slate-950 font-black shadow-[0_0_8px_rgba(16,185,129,0.6)]',
  }[badgeColor];

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      aria-label={label}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all relative group cursor-pointer ${
        active ? 'text-cyan-400 bg-cyan-500/10 shadow-sm shadow-cyan-500/10' : 'text-slate-500 hover:text-slate-200 hover:bg-slate-900/60'
      } ${collapsed ? 'justify-center px-2 py-3' : ''}`}
    >
      <div className="relative shrink-0">
        <Icon size={18} aria-hidden="true" className={`transition-transform ${active ? 'text-cyan-400 scale-105' : 'text-slate-500 group-hover:text-cyan-400 group-hover:scale-105'}`} />
        {collapsed && typeof badgeCount === 'number' && badgeCount > 0 && (
          <span className={`absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-1 text-[9px] font-mono rounded-full flex items-center justify-center font-black leading-none ${badgeColorStyles}`}>
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        )}
      </div>

      {!collapsed ? (
        <div className="flex-1 flex items-center justify-between min-w-0">
          <span className="text-xs font-mono uppercase tracking-widest leading-none truncate">{label}</span>
          {typeof badgeCount === 'number' && badgeCount > 0 && (
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase leading-none ${badgeColorStyles}`}>
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </div>
      ) : (
        <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900/95 border border-cyan-500/30 text-cyan-300 text-[11px] font-mono uppercase tracking-wider rounded-xl shadow-2xl shadow-cyan-950/50 opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-150 whitespace-nowrap z-50 backdrop-blur-md flex items-center gap-2">
          <span>{label}</span>
          {typeof badgeCount === 'number' && badgeCount > 0 && (
            <span className={`text-[9px] font-mono px-1.5 py-0.2 rounded-full font-black ${badgeColorStyles}`}>
              {badgeCount}
            </span>
          )}
        </div>
      )}
      {active && (
        <motion.div
          layoutId="nav-active"
          className="absolute left-0 w-1 h-1/2 bg-cyan-500 rounded-r-full shadow-[0_0_8px_rgba(34,211,238,0.8)]"
        />
      )}
    </button>
  );
};

const NavSectionHeader = ({ label, collapsed, first }: { label: string; collapsed?: boolean; first?: boolean }) => {
  if (collapsed) {
    return first ? null : <div className="my-2 mx-3 h-px bg-slate-800/80" aria-hidden="true" />;
  }
  return (
    <div className={`${first ? 'pt-1' : 'pt-4'} pb-1.5 px-4 text-[10px] font-mono uppercase tracking-[0.18em] text-slate-500/90 font-semibold`}>
      {label}
    </div>
  );
};

const StatusBadge = ({ status }: { status: string }) => {
  const styles = {
    Synced: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    Pending: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    Processing: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20 animate-pulse",
  }[status] || "bg-slate-500/10 text-slate-400 border-slate-500/20";

  return (
    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${styles}`}>
      {status.toUpperCase()}
    </span>
  );
};

const App = () => {
  const [activeTab, setActiveTab] = useState<Tab>('landing');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('buddy_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Sync sidebar collapse state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('buddy_sidebar_collapsed', String(isSidebarCollapsed));
    } catch {
      // ignore
    }
  }, [isSidebarCollapsed]);

  // Global keyboard shortcuts (Ctrl+B sidebar toggle, Escape to close drawer/auth modal)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isMobileNavOpen) setIsMobileNavOpen(false);
        if (isAuthModalOpen) setIsAuthModalOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setIsSidebarCollapsed(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileNavOpen, isAuthModalOpen]);
  const [user, setUser] = useState<FirebaseUser | AppUser | null>(() => {
    try {
      const savedLocal = localStorage.getItem('buddy_local_pilot_session') || sessionStorage.getItem('buddy_local_pilot_session');
      if (savedLocal) {
        return JSON.parse(savedLocal);
      }
    } catch (e) {
      console.warn("Could not parse local pilot session:", e);
    }
    return null;
  });
  const [authLoading, setAuthLoading] = useState(true);
  const [entities, setEntities] = useState<Entity[]>(DEFAULT_META_ENTITIES);
  const [clinicMarkers, setClinicMarkers] = useState<ClinicMarker[]>(DEFAULT_CLINIC_MARKERS);
  const [tasks, setTasks] = useState<TrainingTask[]>(DEFAULT_TASKS);
  
  // Training Tasks Sorting States
  // App Settings State & Modal State
  const [appSettings, setAppSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('buddy_app_settings');
    if (saved) {
      try {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
      } catch (e) {
        console.warn("Failed to parse local app settings:", e);
      }
    }
    return DEFAULT_SETTINGS;
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  useEffect(() => {
    // Configure Firebase Auth persistence according to stored settings
    configureAuthPersistence(appSettings.persistentAuth);
  }, [appSettings.persistentAuth]);

  useEffect(() => {
    document.body.setAttribute('data-theme', appSettings.theme);
    if (appSettings.uiScale === 'compact') {
      document.documentElement.style.fontSize = '14px';
    } else if (appSettings.uiScale === 'large') {
      document.documentElement.style.fontSize = '18px';
    } else {
      document.documentElement.style.fontSize = '16px';
    }
  }, [appSettings.theme, appSettings.uiScale]);
  
  // Custom Dynamic Metrics States
  const [sessionStartedAt] = useState<string>(() => new Date().toISOString());
  const [senseiMetrics, setSenseiMetrics] = useState<{ time: string; stability: number; throughput: number; latency: number; }[]>(MOCK_METRICS);
  const [neuralMatrix, setNeuralMatrix] = useState<{ label: string; val: string; change: string; icon: string; }[]>([
    { label: "Precision Weaves", val: "14", change: "+2", icon: "Zap" },
    { label: "Forza peak", val: "313 km/h", change: "Record", icon: "Activity" },
    { label: "Psylocke Hexas", val: "3", change: "+1", icon: "BrainCircuit" },
    { label: "KCD world-states", val: "12", change: "Stable", icon: "Box" }
  ]);
  const [selectedNeuralMetric, setSelectedNeuralMetric] = useState<string | null>(null);
  const [expandedSupportNode, setExpandedSupportNode] = useState<number | null>(null);
  // Anomalies state & Modal states
  const [anomalies, setAnomalies] = useState<AnomalyItem[]>([
    {
      id: 'anom-1',
      title: 'Frame Drop Spikes in GPU Pipeline 2',
      severity: 'Critical',
      subsystem: 'Graphics Processing Unit (DirectX 12)',
      timestamp: '10:42:15 UTC',
      resolved: false,
      logTrace: 'ERR_GPU_HANG: D3D12_DEVICE_REMOVED_REASON_HUNG at Frame 14,208. Render thread latency exceeded 120ms threshold.',
      remediationStep: 'Re-initialize shader cache pipeline and balance draw call dispatch queues.',
    },
    {
      id: 'anom-2',
      title: 'Input Packet Desynchronization',
      severity: 'Warning',
      subsystem: 'Netcode & Interpolation Buffer',
      timestamp: '10:38:00 UTC',
      resolved: false,
      logTrace: 'NET_WARN: Packet drop rate spike 4.8%. Jitter buffer adjusted +12ms. Server tick synchronization drift detected.',
      remediationStep: 'Force UDP packet re-route through lowest-latency regional relay node.',
    },
    {
      id: 'anom-3',
      title: 'Audio Buffer Overrun in Spatial Engine',
      severity: 'Info',
      subsystem: 'Spatial Audio Matrix',
      timestamp: '09:15:30 UTC',
      resolved: true,
      logTrace: 'AUD_INFO: HRTF spatial processing latency normalized after clearing buffer allocation overflow.',
      remediationStep: 'Automated buffer flush completed successfully.',
    },
  ]);
  const [selectedAnomaly, setSelectedAnomaly] = useState<AnomalyItem | null>(null);
  const [isAnomalyModalOpen, setIsAnomalyModalOpen] = useState(false);
  const [isCreateTaskModalOpen, setIsCreateTaskModalOpen] = useState(false);
  const [isAddEntityModalOpen, setIsAddEntityModalOpen] = useState(false);
  const [newEntityTitle, setNewEntityTitle] = useState('');
  const [newEntityType, setNewEntityType] = useState('Hero');
  const [newEntityMeta, setNewEntityMeta] = useState('Marvel Rivals');
  const [newEntityDesc, setNewEntityDesc] = useState('');

  const unresolvedAnomaliesCount = useMemo(() => {
    return anomalies.filter(a => !a.resolved).length;
  }, [anomalies]);

  const activeTasksCount = useMemo(() => {
    return tasks.filter(t => t.progress < 100).length;
  }, [tasks]);

  // Pilot rank metadata (read-only from session/profile for exports)
  const [userTier, setUserTier] = useState<UserSubscriptionTier>(() => {
    try {
      const saved = localStorage.getItem('buddy_local_pilot_session');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.tier) return parsed.tier;
      }
    } catch {
      // ignore
    }
    return 'recruit';
  });
  const [neuralCredits, setNeuralCredits] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('buddy_local_pilot_session');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.neuralCredits !== undefined) return parsed.neuralCredits;
      }
    } catch {
      // ignore
    }
    return 5;
  });
  const [realClientCount, setRealClientCount] = useState<number>(0);
  const [alerts, setAlerts] = useState<AppAlert[]>(() => loadStoredAlerts());
  const [visibleToasts, setVisibleToasts] = useState<AppAlert[]>([]);
  const [isAlertsOpen, setIsAlertsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'appearance' | 'audio' | 'notifications' | 'cloud'>('appearance');
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const autoEnrolledUidRef = useRef<string | null>(null);
  const appSettingsRef = useRef<AppSettings>(appSettings);
  const userTierRef = useRef<UserSubscriptionTier>(userTier);
  useEffect(() => {
    appSettingsRef.current = appSettings;
  }, [appSettings]);
  useEffect(() => {
    userTierRef.current = userTier;
  }, [userTier]);

  useEffect(() => {
    saveStoredAlerts(alerts);
  }, [alerts]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const existing = toastTimersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      toastTimersRef.current.delete(id);
    }
    setVisibleToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToastOnly = useCallback(
    (alert: AppAlert) => {
      setVisibleToasts((prev) => [alert, ...prev.filter((t) => t.id !== alert.id)].slice(0, 3));
      const prevTimer = toastTimersRef.current.get(alert.id);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      const durationMs = alert.severity === 'error' || alert.severity === 'warning' ? 6000 : 4000;
      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(alert.id);
        setVisibleToasts((prev) => prev.filter((t) => t.id !== alert.id));
      }, durationMs);
      toastTimersRef.current.set(alert.id, timerId);
    },
    []
  );

  const pushNotification = useCallback(
    (msg: string, options?: NotifyOptions) => {
      const currentSettings = appSettingsRef.current;
      const category = options?.category ?? inferAlertCategory(msg);
      const severity = options?.severity ?? inferAlertSeverity(msg);
      const title = options?.title ?? defaultTitleForCategory(category, severity);
      const target = options?.target ?? inferAlertTarget(msg, category, options?.source);
      const alert: AppAlert = {
        id: createAlertId(),
        title,
        message: msg,
        category,
        severity,
        timestampIso: new Date().toISOString(),
        read: false,
        source: options?.source,
        target,
      };
      setAlerts((prev) => [alert, ...prev].slice(0, MAX_STORED_ALERTS));
      if (shouldShowLiveToast(currentSettings, category, severity, options?.forceToast)) {
        showToastOnly(alert);
        playSubtleAlertTone(currentSettings, severity);
        sendOptionalBrowserNotification(alert);
      }
    },
    [showToastOnly]
  );

  const showProNotification = useCallback(
    (msg: string) => {
      pushNotification(msg);
    },
    [pushNotification]
  );

  const handleExportSessionTelemetryJson = useCallback(() => {
    try {
      const isCloudSynced = Boolean(
        user && !user.uid.startsWith('sandbox_') && !user.uid.startsWith('local_')
      );
      const result = exportSessionTelemetryToJson({
        sessionStartedAt,
        activeTab,
        pilot: {
          displayName: user?.displayName || 'Public Explorer',
          email: user?.email || null,
          tier: userTier,
          isAuthenticated: Boolean(user),
          isCloudSynced,
        },
        realClientCount,
        neuralCredits,
        senseiMetrics,
        neuralMatrix,
        tasks,
        clinicMarkers,
        anomalies,
        entities,
      });
      pushNotification(`Exported session telemetry (${result.formattedSize}) to ${result.fileName}`, {
        category: 'system',
        severity: 'success',
        title: 'Session Telemetry Exported',
      });
    } catch (err) {
      console.error('Failed to export session telemetry JSON:', err);
      pushNotification('Failed to export session telemetry JSON. Please try again.', {
        category: 'system',
        severity: 'error',
        title: 'Export Failed',
      });
    }
  }, [
    user,
    sessionStartedAt,
    activeTab,
    userTier,
    realClientCount,
    neuralCredits,
    senseiMetrics,
    neuralMatrix,
    tasks,
    clinicMarkers,
    anomalies,
    entities,
    pushNotification,
  ]);

  const [chatSessionKey, setChatSessionKey] = useState(0);
  const [isDashboardExportMenuOpen, setIsDashboardExportMenuOpen] = useState(false);
  const dashboardExportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDashboardExportMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        dashboardExportMenuRef.current &&
        !dashboardExportMenuRef.current.contains(event.target as Node)
      ) {
        setIsDashboardExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsDashboardExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDashboardExportMenuOpen]);

  const handleLaunchNewCoachingSession = useCallback(() => {
    setIsDashboardExportMenuOpen(false);
    setChatSessionKey((prev) => prev + 1);
    setActiveTab('chat');
    pushNotification('Initialized a fresh AI Sensei coaching session.', {
      category: 'system',
      severity: 'info',
      title: 'New AI Session Launched',
    });
  }, [pushNotification]);

  const handleExportTelemetryCsv = useCallback(() => {
    try {
      const csvContent = generateTasksCSVContent(tasks, {
        includeCompleted: true,
        includeSyncEfficiency: true,
        datasetScope: 'tasks',
        clinicMarkers,
        entities,
      });
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const fileName = `sensei-telemetry-${stamp}.csv`;
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      pushNotification(`Exported ${tasks.length} task telemetry rows to ${fileName}`, {
        category: 'system',
        severity: 'success',
        title: 'CSV Telemetry Exported',
      });
    } catch (err) {
      console.error('Failed to export telemetry CSV:', err);
      pushNotification('Failed to export telemetry CSV. Please try again.', {
        category: 'system',
        severity: 'error',
        title: 'Export Failed',
      });
    }
  }, [tasks, clinicMarkers, entities, pushNotification]);

  const handleMarkAlertRead = useCallback((id: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)));
  }, []);

  const handleMarkAllAlertsRead = useCallback(() => {
    setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
  }, []);

  const handleDismissAlert = useCallback(
    (id: string) => {
      dismissToast(id);
      setAlerts((prev) => prev.filter((a) => a.id !== id));
    },
    [dismissToast]
  );

  const handleClearAllAlerts = useCallback(() => {
    toastTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    toastTimersRef.current.clear();
    setVisibleToasts([]);
    setAlerts([]);
  }, []);

  const handleTriggerDigest = useCallback(() => {
    const unread = alerts.filter((a) => !a.read);
    if (unread.length === 0) return;
    const summaryAlert: AppAlert = {
      id: createAlertId(),
      title: 'Alert Digest',
      message: `${unread.length} unread alert${unread.length === 1 ? '' : 's'} queued — latest: ${unread[0].message}`,
      category: 'info',
      severity: unread.some((a) => a.severity === 'error')
        ? 'error'
        : unread.some((a) => a.severity === 'warning')
          ? 'warning'
          : 'info',
      timestampIso: new Date().toISOString(),
      read: true,
      source: 'Digest',
    };
    showToastOnly(summaryAlert);
    try {
      localStorage.setItem(LAST_DIGEST_KEY, new Date().toISOString());
    } catch {
      // Ignore storage error
    }
  }, [alerts, showToastOnly]);

  // Scheduled digest check when hourly or daily alert frequency is selected
  useEffect(() => {
    const intervalMs = getDigestIntervalMs(appSettings.digestFrequency);
    if (!intervalMs) return;
    const checkDigest = () => {
      const unreadCount = alerts.filter((a) => !a.read).length;
      if (unreadCount === 0) return;
      let lastMs = 0;
      try {
        const raw = localStorage.getItem(LAST_DIGEST_KEY);
        if (raw) lastMs = Date.parse(raw) || 0;
      } catch {
        // Ignore storage error
      }
      if (Date.now() - lastMs >= intervalMs) {
        handleTriggerDigest();
      }
    };
    const timer = window.setInterval(checkDigest, 60000);
    return () => window.clearInterval(timer);
  }, [appSettings.digestFrequency, alerts, handleTriggerDigest]);

  // Automated Google Drive CSV Export States & Presets
  const [isAutomatedExportModalOpen, setIsAutomatedExportModalOpen] = useState(false);

  const handleActivateAlert = useCallback(
    (alert: AppAlert) => {
      handleMarkAlertRead(alert.id);
      dismissToast(alert.id);
      const target = resolveAlertTarget(alert);
      if (!target) {
        setIsAlertsOpen(true);
        return;
      }
      setIsAlertsOpen(false);
      setIsMobileNavOpen(false);
      if (target.modal === 'drive_export') {
        setIsAutomatedExportModalOpen(true);
      } else if (target.modal === 'settings_notifications') {
        setSettingsInitialTab('notifications');
        setIsSettingsOpen(true);
      } else if (target.modal === 'anomaly' && target.anomalyId) {
        const found = anomalies.find((a) => a.id === target.anomalyId);
        if (found) {
          setSelectedAnomaly(found);
          setIsAnomalyModalOpen(true);
        } else {
          setActiveTab('anomalies');
        }
      } else if (target.tab) {
        setActiveTab(target.tab);
      } else {
        setIsAlertsOpen(true);
      }
    },
    [anomalies, dismissToast, handleMarkAlertRead]
  );
  const [automatedExportConfig, setAutomatedExportConfig] = useState<AutomatedDriveExportConfig>(() => {
    try {
      const saved = localStorage.getItem('sensei_drive_export_config');
      return saved ? { ...DEFAULT_AUTOMATED_EXPORT_CONFIG, ...JSON.parse(saved) } : DEFAULT_AUTOMATED_EXPORT_CONFIG;
    } catch {
      return DEFAULT_AUTOMATED_EXPORT_CONFIG;
    }
  });
  const [customExportPresets, setCustomExportPresets] = useState<DriveExportPreset[]>(() => {
    try {
      const saved = localStorage.getItem('sensei_drive_export_presets');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const exportPresets = useMemo<DriveExportPreset[]>(
    () => [...BUILT_IN_EXPORT_PRESETS, ...customExportPresets],
    [customExportPresets]
  );

  const [exportHistory, setExportHistory] = useState<DriveExportLogItem[]>(() => {
    try {
      const saved = localStorage.getItem('sensei_drive_export_history');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const handleUpdateExportConfig = (updated: AutomatedDriveExportConfig) => {
    setAutomatedExportConfig(updated);
    try {
      localStorage.setItem('sensei_drive_export_config', JSON.stringify(updated));
    } catch {
      // ignore
    }
  };

  const handleSaveCustomPreset = (
    presetInput: Omit<DriveExportPreset, 'id' | 'isBuiltIn' | 'createdAt'>
  ): DriveExportPreset => {
    const newPreset: DriveExportPreset = {
      ...presetInput,
      id: 'preset_custom_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      isBuiltIn: false,
      createdAt: new Date().toISOString(),
    };
    setCustomExportPresets(prev => {
      const updated = [newPreset, ...prev];
      try {
        localStorage.setItem('sensei_drive_export_presets', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
    return newPreset;
  };

  const handleDeleteCustomPreset = (presetId: string) => {
    setCustomExportPresets(prev => {
      const updated = prev.filter(p => p.id !== presetId);
      try {
        localStorage.setItem('sensei_drive_export_presets', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
    if (automatedExportConfig.activePresetId === presetId) {
      handleUpdateExportConfig({
        ...automatedExportConfig,
        activePresetId: undefined,
      });
    }
    showProNotification('Removed custom export preset.');
  };

  const handleApplyExportPreset = (preset: DriveExportPreset) => {
    const updated = applyPresetToExportConfig(automatedExportConfig, preset);
    handleUpdateExportConfig(updated);
  };

  const handleAddExportHistoryItem = (item: DriveExportLogItem) => {
    setExportHistory(prev => {
      const updated = [item, ...prev].slice(0, 50);
      try {
        localStorage.setItem('sensei_drive_export_history', JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });
  };

  const handleClearExportHistory = () => {
    setExportHistory([]);
    try {
      localStorage.removeItem('sensei_drive_export_history');
    } catch {
      // ignore
    }
  };

  const handleQuickBackupPreset = async (
    preset: DriveExportPreset,
    tokenOverride?: string | null
  ): Promise<{ success: boolean; fileName?: string; webViewLink?: string; error?: string }> => {
    const updatedConfig = applyPresetToExportConfig(automatedExportConfig, preset);
    handleUpdateExportConfig(updatedConfig);

    const token = tokenOverride || getCachedDriveToken();
    const res = await executeTaskDriveExport(
      tasks,
      updatedConfig,
      token,
      'quick_preset',
      {
        clinicMarkers,
        entities,
        presetName: preset.name,
      }
    );
    handleAddExportHistoryItem(res.logItem);

    if (res.success) {
      handleUpdateExportConfig({
        ...updatedConfig,
        lastExportAt: res.logItem.timestamp,
        lastExportStatus: 'success',
        lastExportFileName: res.logItem.fileName,
        lastExportFileId: res.logItem.fileId,
        lastExportWebViewLink: res.logItem.webViewLink,
        totalExportRuns: (updatedConfig.totalExportRuns || 0) + 1,
      });
      showProNotification(`Quick CSV backup "${res.logItem.fileName}" synced to Google Drive (${preset.name})!`);
      return {
        success: true,
        fileName: res.logItem.fileName,
        webViewLink: res.logItem.webViewLink,
      };
    } else {
      handleUpdateExportConfig({
        ...updatedConfig,
        lastExportStatus: 'failed',
      });
      showProNotification(res.error || 'Quick CSV backup failed. Please link Google Drive.');
      return {
        success: false,
        error: res.error,
      };
    }
  };

  const handleTriggerAutomatedExportNow = async () => {
    let token = getCachedDriveToken();
    if (!token) {
      try {
        const authRes = await googleSignInWithDrive();
        token = authRes.accessToken;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Drive authentication canceled.';
        showProNotification(msg);
        return;
      }
    }

    const activePreset = exportPresets.find(p => p.id === automatedExportConfig.activePresetId);
    const res = await executeTaskDriveExport(
      tasks,
      automatedExportConfig,
      token,
      'manual_test',
      {
        clinicMarkers,
        entities,
        presetName: activePreset?.name || 'Active Config',
      }
    );
    handleAddExportHistoryItem(res.logItem);
    if (res.success) {
      handleUpdateExportConfig({
        ...automatedExportConfig,
        lastExportAt: res.logItem.timestamp,
        lastExportStatus: 'success',
        lastExportFileName: res.logItem.fileName,
        lastExportFileId: res.logItem.fileId,
        lastExportWebViewLink: res.logItem.webViewLink,
        totalExportRuns: (automatedExportConfig.totalExportRuns || 0) + 1
      });
      showProNotification(`CSV backup "${res.logItem.fileName}" uploaded to Google Drive!`);
    } else {
      handleUpdateExportConfig({
        ...automatedExportConfig,
        lastExportStatus: 'failed'
      });
      showProNotification(res.error || "Export failed. Please check Google Drive connection.");
    }
  };

  // Background timer for Automated Google Drive CSV Exports (unlocked for all users)
  useEffect(() => {
    if (!automatedExportConfig.enabled) {
      return;
    }

    const checkAndRunExport = async () => {
      const intervalMs = getFrequencyIntervalMs(automatedExportConfig.frequency);
      const lastExportMs = automatedExportConfig.lastExportAt 
        ? new Date(automatedExportConfig.lastExportAt).getTime() 
        : 0;
      const now = Date.now();

      if (now - lastExportMs >= intervalMs) {
        console.log("[AutomatedDriveExport] Scheduled export interval triggered. Running export...");
        const token = getCachedDriveToken();
        const activePreset = exportPresets.find(p => p.id === automatedExportConfig.activePresetId);
        const res = await executeTaskDriveExport(
          tasks,
          automatedExportConfig,
          token,
          'automated_schedule',
          {
            clinicMarkers,
            entities,
            presetName: activePreset?.name,
          }
        );
        handleAddExportHistoryItem(res.logItem);

        if (res.success) {
          handleUpdateExportConfig({
            ...automatedExportConfig,
            lastExportAt: res.logItem.timestamp,
            lastExportStatus: 'success',
            lastExportFileName: res.logItem.fileName,
            lastExportFileId: res.logItem.fileId,
            lastExportWebViewLink: res.logItem.webViewLink,
            totalExportRuns: (automatedExportConfig.totalExportRuns || 0) + 1
          });
          showProNotification(`[Automated Drive Sync] Uploaded progress snapshot to Google Drive ("${res.logItem.fileName}").`);
        } else {
          handleUpdateExportConfig({
            ...automatedExportConfig,
            lastExportStatus: 'failed'
          });
          if (res.logItem.status === 'auth_required') {
            showProNotification(`[Automated Drive Sync] Google Drive connection required for scheduled exports.`);
          }
        }
      }
    };

    const timer = setInterval(checkAndRunExport, 30000);
    return () => clearInterval(timer);
  }, [automatedExportConfig, tasks, clinicMarkers, entities, exportPresets, showProNotification]);

  const [anomalySeverityFilter, setAnomalySeverityFilter] = useState<'All' | 'Critical' | 'Warning' | 'Info'>('All');

  const handleAutoRemediateAnomalies = () => {
    setAnomalies(prev => prev.map(a => ({ ...a, resolved: true })));
    pushNotification("All active anomalies marked resolved.", {
      title: 'Anomalies Resolved',
      category: 'anomaly',
      severity: 'success',
      source: 'Buddy Diagnostics',
      target: { tab: 'anomalies', label: 'View Anomalies' },
    });
  };

  const handleResolveAnomaly = (id: string) => {
    const target = anomalies.find(a => a.id === id);
    setAnomalies(prev =>
      prev.map(a => (a.id === id ? { ...a, resolved: true } : a))
    );
    if (target && !target.resolved) {
      pushNotification(`Resolved: ${target.title}`, {
        title: 'Anomaly Cleared',
        category: 'anomaly',
        severity: 'success',
        target: { tab: 'anomalies', label: 'View Anomalies' },
      });
    }
  };

  const handleAddEntity = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newEntityTitle.trim().slice(0, 200);
    if (!title) return;
    const id = 'e_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
    const newEntity: Entity = {
      id,
      title,
      type: newEntityType.trim().slice(0, 100),
      description: newEntityDesc.trim().slice(0, 1000),
      status: 'Synced',
      meta: newEntityMeta.trim().slice(0, 100),
    };

    setEntities(prev => [...prev, newEntity]);
    setIsAddEntityModalOpen(false);
    setNewEntityTitle('');
    setNewEntityDesc('');

    if (!user || !isCloudUser(user)) return;
    try {
      await setDoc(doc(db, 'metaEntities', id), {
        id,
        userId: user.uid,
        title: newEntity.title,
        type: newEntity.type,
        description: newEntity.description,
        status: newEntity.status,
        meta: newEntity.meta,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `metaEntities/${id}`);
      } catch (loggedErr) {
        console.warn("Failed to persist entity to Firestore:", loggedErr);
      }
    }
  };

  const handleToggleEntityStatus = async (entity: Entity) => {
    const nextStatus: Entity['status'] = entity.status === 'Synced' ? 'Pending' : entity.status === 'Pending' ? 'Processing' : 'Synced';
    setEntities(prev => prev.map(e => e.id === entity.id ? { ...e, status: nextStatus } : e));

    if (!user || !isCloudUser(user) || entity.id.endsWith('_default')) return;
    try {
      await updateDoc(doc(db, 'metaEntities', entity.id), {
        status: nextStatus,
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `metaEntities/${entity.id}`);
      } catch (loggedErr) {
        console.warn("Failed to update entity status in Firestore:", loggedErr);
      }
    }
  };

  const handleDeleteEntity = async (entityId: string) => {
    setEntities(prev => prev.filter(e => e.id !== entityId));

    if (!user || !isCloudUser(user) || entityId.endsWith('_default')) return;
    try {
      await deleteDoc(doc(db, 'metaEntities', entityId));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `metaEntities/${entityId}`);
      } catch (loggedErr) {
        console.warn("Failed to delete entity from Firestore:", loggedErr);
      }
    }
  };

  const handleCreateTaskFromModal = async (taskData: Omit<TrainingTask, 'id'>) => {
    const taskId = 't_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
    const sanitizedSubTasks = sanitizeTaskSubTasks(taskData.subTasks);
    const computedProgress = sanitizedSubTasks.length > 0
      ? Math.round((sanitizedSubTasks.filter(st => st.completed).length / sanitizedSubTasks.length) * 100)
      : Math.min(100, Math.max(0, Math.round(taskData.progress)));

    const localTask: TrainingTask = {
      ...taskData,
      id: taskId,
      progress: computedProgress,
      ...(sanitizedSubTasks.length > 0 ? { subTasks: sanitizedSubTasks } : {}),
    };

    if (!user || !isCloudUser(user)) {
      setTasks(prev => {
        const filtered = prev.filter(t => t.id !== taskId);
        return [...filtered, localTask];
      });
      return;
    }

    const newTask = {
      id: taskId,
      userId: user.uid,
      title: taskData.title.trim().slice(0, 200),
      priority: taskData.priority,
      game: taskData.game.trim().slice(0, 200),
      progress: computedProgress,
      timeSpent: Math.min(10000000, Math.max(0, Math.round(taskData.timeSpent || 0))),
      ...(sanitizedSubTasks.length > 0 ? { subTasks: sanitizedSubTasks } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    try {
      await setDoc(doc(db, 'tasks', taskId), newTask);
      setTasks(prev => {
        const filtered = prev.filter(t => t.id !== taskId);
        return [...filtered, localTask];
      });
    } catch (e) {
      try {
        handleFirestoreError(e, OperationType.CREATE, `tasks/${taskId}`);
      } catch (loggedErr) {
        console.error("Error creating task:", loggedErr);
      }
      setTasks(prev => {
        const filtered = prev.filter(t => t.id !== taskId);
        return [...filtered, localTask];
      });
    }
  };

  const handleUpdateTaskProgress = async (taskId: string, progress: number) => {
    const safeProgress = Math.min(100, Math.max(0, Math.round(progress)));
    const targetTask = tasks.find(t => t.id === taskId);
    setTasks(prev => prev.map(t => (t.id === taskId ? { ...t, progress: safeProgress } : t)));

    if (!user || !isCloudUser(user) || taskId.endsWith('_default')) {
      return;
    }
    if (targetTask && targetTask.progress === 100) {
      return;
    }

    try {
      await updateDoc(doc(db, 'tasks', taskId), {
        progress: safeProgress,
        updatedAt: serverTimestamp(),
      });
    } catch (e) {
      try {
        handleFirestoreError(e, OperationType.UPDATE, `tasks/${taskId}`);
      } catch (loggedErr) {
        console.warn("Could not sync task progress to Firestore:", loggedErr);
      }
    }
  };

  const handleUpdateTaskSubTasks = async (
    taskId: string,
    subTasks: TaskSubTask[],
    nextProgress?: number
  ) => {
    const sanitizedSubTasks = sanitizeTaskSubTasks(subTasks);
    const targetTask = tasks.find(t => t.id === taskId);
    const safeProgress =
      typeof nextProgress === 'number'
        ? Math.min(100, Math.max(0, Math.round(nextProgress)))
        : undefined;

    setTasks(prev =>
      prev.map(t =>
        t.id === taskId
          ? {
              ...t,
              subTasks: sanitizedSubTasks,
              ...(safeProgress !== undefined ? { progress: safeProgress } : {}),
            }
          : t
      )
    );

    if (!user || !isCloudUser(user) || taskId.endsWith('_default')) {
      return;
    }
    if (targetTask && targetTask.progress === 100) {
      return;
    }

    try {
      await updateDoc(doc(db, 'tasks', taskId), {
        subTasks: sanitizedSubTasks,
        ...(safeProgress !== undefined ? { progress: safeProgress } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (e) {
      try {
        handleFirestoreError(e, OperationType.UPDATE, `tasks/${taskId}`);
      } catch (loggedErr) {
        console.warn("Could not sync task sub-tasks to Firestore:", loggedErr);
      }
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setTasks(prev => prev.filter(t => t.id !== taskId));

    if (!user || !isCloudUser(user) || taskId.endsWith('_default')) {
      return;
    }

    try {
      await deleteDoc(doc(db, 'tasks', taskId));
    } catch (e) {
      try {
        handleFirestoreError(e, OperationType.DELETE, `tasks/${taskId}`);
      } catch (loggedErr) {
        console.warn("Could not delete task from Firestore:", loggedErr);
      }
    }
  };

  const handleUpdateTaskTime = async (taskId: string, timeSpentMinutes: number) => {
    const safeMinutes = Math.min(10000000, Math.max(0, Math.round(timeSpentMinutes)));
    const targetTask = tasks.find(t => t.id === taskId);
    setTasks(prev => prev.map(t => (t.id === taskId ? { ...t, timeSpent: safeMinutes } : t)));

    if (!user || !isCloudUser(user)) {
      return;
    }
    if (targetTask && targetTask.progress === 100) {
      return;
    }
    if (taskId.endsWith('_default')) {
      return;
    }

    try {
      await updateDoc(doc(db, 'tasks', taskId), {
        timeSpent: safeMinutes,
        updatedAt: serverTimestamp()
      });
    } catch (e) {
      console.warn("Could not sync task timeSpent to Firestore:", e);
    }
  };

  const handleAddClinicMarker = async (
    markerInput: Omit<ClinicMarker, 'id'>,
    options?: { silent?: boolean }
  ): Promise<'cloud' | 'local' | 'fallback'> => {
    const markerId = 'm_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
    const sanitizedAuthor = markerInput.author?.trim().slice(0, 100);
    const sanitizedCategory =
      markerInput.category && ALLOWED_CLINIC_CATEGORIES.has(markerInput.category)
        ? markerInput.category
        : undefined;

    const sanitizedMarker: ClinicMarker = {
      id: markerId,
      type: markerInput.type.trim().slice(0, 200) || 'Telemetry Marker',
      timestamp: markerInput.timestamp.trim().slice(0, 50) || '00:00',
      confidence: Math.min(1, Math.max(0, Number.isFinite(Number(markerInput.confidence)) ? Number(markerInput.confidence) : 0.9)),
      description: markerInput.description.trim().slice(0, 1000) || 'Custom VOD telemetry annotation.',
      ...(sanitizedAuthor ? { author: sanitizedAuthor } : {}),
      ...(sanitizedCategory ? { category: sanitizedCategory } : {}),
    };

    setClinicMarkers(prev => {
      const filtered = prev.filter(m => m.id !== markerId);
      return [...filtered, sanitizedMarker];
    });

    if (!user || !isCloudUser(user)) {
      return 'local';
    }

    try {
      await setDoc(doc(db, 'clinicMarkers', markerId), {
        id: markerId,
        userId: user.uid,
        type: sanitizedMarker.type,
        timestamp: sanitizedMarker.timestamp,
        confidence: sanitizedMarker.confidence,
        description: sanitizedMarker.description,
        ...(sanitizedAuthor ? { author: sanitizedAuthor } : {}),
        ...(sanitizedCategory ? { category: sanitizedCategory } : {}),
        createdAt: serverTimestamp()
      });
      return 'cloud';
    } catch (e) {
      try {
        handleFirestoreError(e, OperationType.CREATE, `clinicMarkers/${markerId}`);
      } catch (loggedErr) {
        console.warn("Clinic marker stored locally (cloud sync skipped):", loggedErr);
        if (!options?.silent) {
          showProNotification("Saved marker locally. Verify your email or sign in to sync markers to cloud.");
        }
      }
      return 'fallback';
    }
  };

  const handleDeleteClinicMarker = async (markerId: string) => {
    setClinicMarkers(prev => prev.filter(m => m.id !== markerId));

    if (!user || !isCloudUser(user)) {
      return;
    }
    // Baseline default markers are local-only unless persisted
    if (markerId === 'm_cb2077' || markerId === 'm_hexakill' || markerId.endsWith('_default')) {
      return;
    }

    try {
      await deleteDoc(doc(db, 'clinicMarkers', markerId));
    } catch (e) {
      try {
        handleFirestoreError(e, OperationType.DELETE, `clinicMarkers/${markerId}`);
      } catch (loggedErr) {
        console.warn("Clinic marker deletion cloud sync notice:", loggedErr);
      }
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
        localStorage.removeItem('buddy_local_pilot_session');
        sessionStorage.removeItem('buddy_local_pilot_session');
      } else {
        const savedLocal = localStorage.getItem('buddy_local_pilot_session') || sessionStorage.getItem('buddy_local_pilot_session');
        if (savedLocal) {
          try {
            setUser(JSON.parse(savedLocal));
          } catch {
            setUser(null);
          }
        } else {
          setUser(null);
        }
      }
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const currentUserId = user?.uid;

  // Fetch public telemetry metrics & server client count on initial mount
  useEffect(() => {
    let active = true;
    const fetchPublicMetrics = async () => {
      try {
        const metricsResponse = await fetch('/api/metrics');
        if (metricsResponse.ok && active) {
          const metricsResData = await metricsResponse.json();
          if (metricsResData.senseiMetrics) {
            setSenseiMetrics(metricsResData.senseiMetrics);
          }
          if (metricsResData.neuralMatrix) {
            setNeuralMatrix(metricsResData.neuralMatrix);
          }
        }
      } catch (apiError) {
        console.warn("Unable to fetch real-time metrics from /api/metrics:", apiError);
      }

      try {
        const clientsCountRes = await fetch('/api/clients/count');
        if (clientsCountRes.ok && active) {
          const countData = await clientsCountRes.json();
          if (typeof countData.count === 'number') {
            setRealClientCount(prev => (prev === 0 ? countData.count : prev));
          }
        }
      } catch (err) {
        console.warn("Unable to fetch client count from /api/clients/count:", err);
      }
    };
    fetchPublicMetrics();
    return () => {
      active = false;
    };
  }, []);

  // Real-time Firestore synchronizers (authenticated cloud users only)
  useEffect(() => {
    if (!currentUserId) return;

    // Sandbox / local demo users retain rich initial local state without cloud calls
    if (currentUserId.startsWith('sandbox_') || currentUserId.startsWith('local_')) {
      return;
    }

    const unsubs: Unsubscribe[] = [];

    // 1. Subscribe to Tasks collection (realtime, deduplicated)
    try {
      const tasksQuery = query(
        collection(db, 'tasks'),
        where('userId', '==', currentUserId),
        orderBy('updatedAt', 'desc'),
        limit(50)
      );
      const unsubTasks = onSnapshot(
        tasksQuery, 
        (snapshot) => {
          if (!snapshot.empty) {
            const fetchedTasks = snapshot.docs.map(docSnap => {
              const data = docSnap.data();
              const subTasks = sanitizeTaskSubTasks(data.subTasks);
              return {
                id: docSnap.id,
                title: data.title || '',
                priority: data.priority || 'Medium',
                game: data.game || '',
                progress: typeof data.progress === 'number' ? data.progress : 0,
                timeSpent: typeof data.timeSpent === 'number' ? data.timeSpent : 0,
                ...(typeof data.goalId === 'string' ? { goalId: data.goalId } : {}),
                ...(subTasks.length > 0 ? { subTasks } : {}),
              } as TrainingTask;
            });
            const taskMap = new Map<string, TrainingTask>();
            fetchedTasks.forEach(t => taskMap.set(t.id, t));
            setTasks(Array.from(taskMap.values()));
          }
        }, 
        (err) => {
          console.warn("Tasks sync notification:", err.message);
        }
      );
      unsubs.push(unsubTasks);
    } catch (e) {
      console.warn("Could not attach tasks listener:", e);
    }

    // 2. Subscribe to Clinic Markers collection (realtime, deduplicated, bounded)
    try {
      const markersQuery = query(
        collection(db, 'clinicMarkers'),
        where('userId', '==', currentUserId),
        orderBy('createdAt', 'desc'),
        limit(50)
      );
      const unsubMarkers = onSnapshot(
        markersQuery,
        (snapshot) => {
          const fetchedMarkers = snapshot.docs.map(docSnap => {
            const data = docSnap.data();
            const rawCategory = data.category;
            const category =
              typeof rawCategory === 'string' &&
              ALLOWED_CLINIC_CATEGORIES.has(rawCategory as NonNullable<ClinicMarker['category']>)
                ? (rawCategory as ClinicMarker['category'])
                : undefined;
            return {
              id: docSnap.id,
              type: data.type || '',
              timestamp: data.timestamp || '',
              confidence: typeof data.confidence === 'number' ? data.confidence : 0,
              description: data.description || '',
              ...(typeof data.author === 'string' && data.author ? { author: data.author } : {}),
              ...(category ? { category } : {}),
            } as ClinicMarker;
          });
          const fetchedKeys = new Set(
            fetchedMarkers.map(m => `${m.timestamp.trim()}:${m.type.trim().toLowerCase()}`)
          );
          const markerMap = new Map<string, ClinicMarker>();
          DEFAULT_CLINIC_MARKERS.forEach(m => {
            const key = `${m.timestamp.trim()}:${m.type.trim().toLowerCase()}`;
            if (!fetchedKeys.has(key)) {
              markerMap.set(m.id, m);
            }
          });
          fetchedMarkers.forEach(m => markerMap.set(m.id, m));
          setClinicMarkers(Array.from(markerMap.values()));
        },
        (err) => {
          console.warn("Clinic markers sync notification:", err.message);
        }
      );
      unsubs.push(unsubMarkers);
    } catch (e) {
      console.warn("Could not attach clinic markers listener:", e);
    }

    // 3. Subscribe to Meta Entities collection (realtime, deduplicated)
    try {
      const entitiesQuery = query(
        collection(db, 'metaEntities'),
        where('userId', '==', currentUserId),
        orderBy('createdAt', 'desc'),
        limit(50)
      );
      const unsubEntities = onSnapshot(
        entitiesQuery,
        (snapshot) => {
          if (!snapshot.empty) {
            const fetchedEntities = snapshot.docs.map(docSnap => {
              const data = docSnap.data();
              return {
                id: docSnap.id,
                title: data.title || '',
                type: data.type || '',
                description: data.description || '',
                status: data.status || 'Synced',
                meta: data.meta || ''
              } as Entity;
            });
            const entityMap = new Map<string, Entity>();
            fetchedEntities.forEach(e => entityMap.set(e.id, e));
            setEntities(Array.from(entityMap.values()));
          }
        },
        (err) => {
          console.warn("Meta entities sync notification:", err.message);
        }
      );
      unsubs.push(unsubEntities);
    } catch (e) {
      console.warn("Could not attach meta entities listener:", e);
    }

    // 4. Subscribe to User Profile & Preferences doc (realtime, deduplicated)
    try {
      const unsubUserDoc = onSnapshot(
        doc(db, 'users', currentUserId),
        (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            if (data?.preferences) {
              const userPrefs = data.preferences as AppSettings;
              setAppSettings(userPrefs);
              try {
                localStorage.setItem('buddy_app_settings', JSON.stringify(userPrefs));
                document.body.setAttribute('data-theme', userPrefs.theme);
              } catch {
                // Ignore storage errors
              }
            }
            if (data?.tier) {
              setUserTier(data.tier as UserSubscriptionTier);
            }
            if (data?.neuralCredits !== undefined) {
              setNeuralCredits(data.neuralCredits);
            }
          }
        },
        (err) => {
          console.warn("User profile sync notification:", err.message);
        }
      );
      unsubs.push(unsubUserDoc);
    } catch (e) {
      console.warn("Could not attach user document listener:", e);
    }

    // 5. Auto-enroll authorized account as a real athlete (once per sign-in, idempotent) then fetch count
    let activeCountQuery = true;
    const autoEnrollAndCount = async () => {
      const activeAuthUser = auth.currentUser;
      if (activeAuthUser && isCloudUser(activeAuthUser) && autoEnrolledUidRef.current !== currentUserId) {
        autoEnrolledUidRef.current = currentUserId;
        const enrollResult = await autoEnrollAuthorizedAccount(activeAuthUser, { tier: userTierRef.current });
        if (activeCountQuery && enrollResult.status === 'enrolled') {
          pushNotification(
            `Enrolled ${enrollResult.gamerTag || 'your account'} in ClientBase${
              enrollResult.enrichedFromYouTube ? ' (linked with YouTube)' : ''
            }.`,
            {
              title: 'Athlete Auto-Enrolled',
              category: 'system',
              severity: 'success',
              target: { tab: 'clientbase', label: 'Open ClientBase' },
            }
          );
        }
      }
      try {
        const countQuery = query(collection(db, 'clients'), where('userId', '==', currentUserId));
        const countSnap = await getCountFromServer(countQuery);
        if (activeCountQuery) {
          setRealClientCount(countSnap.data().count);
        }
      } catch (err) {
        console.warn("Clients count aggregation notice:", err);
      }
    };
    void autoEnrollAndCount();

    return () => {
      activeCountQuery = false;
      unsubs.forEach(unsub => unsub());
    };
  }, [currentUserId, pushNotification]);

  const handleSignOut = async () => {
    autoEnrolledUidRef.current = null;
    try {
      setCachedDriveToken(null);
      localStorage.removeItem('buddy_local_pilot_session');
      sessionStorage.removeItem('buddy_local_pilot_session');
      if (!appSettings.rememberCredentials) {
        clearRememberedCredentials();
      }
    } catch {
      // Ignore storage errors
    }
    setUser(null);
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch (e) {
      console.warn("Sign out notice:", e);
    }
  };

  if (authLoading) {
    return (
      <div role="status" aria-live="polite" className="min-h-screen bg-slate-950 text-slate-400 flex flex-col items-center justify-center font-mono text-[10px] uppercase tracking-[0.2em] gap-4">
        <RefreshCw size={24} className="animate-spin text-cyan-400" aria-hidden="true" />
        Stabilizing Neural Uplink...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 selection:bg-cyan-500/30 font-sans overflow-hidden flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[200] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-cyan-500 focus:text-slate-950 focus:font-mono focus:text-xs focus:font-bold focus:shadow-xl"
      >
        Skip to main content
      </a>

      {/* Visual background layers */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div className="absolute top-0 left-0 w-full h-[460px] bg-gradient-to-b from-cyan-900/10 via-violet-950/5 to-transparent" />
        {/* Theme-aware subtle grid */}
        <div className="absolute inset-0 theme-grid-backdrop" />
      </div>

      {/* Sidebar navigation (Desktop) */}
      <aside 
        id="app-collapsible-sidebar"
        aria-label="Primary Sidebar Navigation"
        className={`hidden md:flex ${isSidebarCollapsed ? 'w-20 px-3 py-5' : 'w-72 p-5'} transition-all duration-300 ease-in-out border-r border-slate-900/80 bg-slate-950/70 backdrop-blur-3xl flex-col relative z-50 shrink-0 h-screen sticky top-0 select-none shadow-2xl`}
      >
        {/* Toggle Collapse Button on Edge */}
        <button
          id="btn-toggle-sidebar"
          type="button"
          onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!isSidebarCollapsed}
          className="absolute top-12 -right-3.5 w-7 h-7 rounded-full bg-slate-900 border border-slate-700/80 hover:border-cyan-400 text-slate-400 hover:text-cyan-300 flex items-center justify-center transition-all cursor-pointer shadow-xl z-50 group hover:shadow-cyan-500/20 hover:scale-110"
          title={isSidebarCollapsed ? "Expand Sidebar (Ctrl+B)" : "Collapse Sidebar (Ctrl+B)"}
        >
          {isSidebarCollapsed ? (
            <ChevronRight size={14} aria-hidden="true" className="group-hover:translate-x-0.5 transition-transform" />
          ) : (
            <ChevronLeft size={14} aria-hidden="true" className="group-hover:-translate-x-0.5 transition-transform" />
          )}
        </button>

        {/* Sidebar Header: Logo, Title, and Collapse Icon */}
        <div className={`flex items-center gap-3 mb-6 ${isSidebarCollapsed ? 'justify-center px-0' : 'px-2'}`}>
          <button
            type="button"
            onClick={() => (isSidebarCollapsed ? setIsSidebarCollapsed(false) : setActiveTab('landing'))}
            aria-label={isSidebarCollapsed ? "Expand sidebar" : "Buddy Sensei Overview"}
            className="w-10 h-10 shrink-0 rounded-xl bg-gradient-to-br from-cyan-500 to-violet-600 flex items-center justify-center p-0.5 shadow-lg shadow-cyan-500/20 cursor-pointer hover:scale-105 transition-transform"
            title={isSidebarCollapsed ? "Click to Expand Sidebar" : "Buddy_Sensei Protocol"}
          >
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
              <BrainCircuit size={20} className="text-cyan-400" aria-hidden="true" />
            </div>
          </button>
          {!isSidebarCollapsed && (
            <motion.div
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
              className="min-w-0 flex-1 flex items-center justify-between"
            >
              <div>
                <h1 className="text-sm font-black italic tracking-tighter uppercase text-white leading-none truncate">Buddy_Sensei</h1>
                <p className="text-[10px] font-mono text-cyan-500/80 mt-1 uppercase tracking-widest leading-none truncate">Aetherium Protocol</p>
              </div>
              <button
                id="btn-sidebar-header-collapse"
                type="button"
                onClick={() => setIsSidebarCollapsed(true)}
                aria-label="Collapse sidebar"
                aria-expanded={!isSidebarCollapsed}
                className="p-1.5 rounded-lg text-slate-500 hover:text-cyan-400 hover:bg-slate-900 transition-colors cursor-pointer"
                title="Collapse Sidebar (Ctrl+B)"
              >
                <PanelLeftClose size={16} aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </div>

        {/* Scrollable Navigation List */}
        <nav aria-label="Main Navigation" className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden pr-0.5 custom-scrollbar">
          <NavSectionHeader label="Core Coaching" collapsed={isSidebarCollapsed} first />
          <NavItem active={activeTab === 'landing'} icon={Sparkles} label="Overview" onClick={() => setActiveTab('landing')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'dashboard'} icon={LayoutDashboard} label="Dashboard" onClick={() => setActiveTab('dashboard')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'chat'} icon={Bot} label="AI Coach" onClick={() => setActiveTab('chat')} collapsed={isSidebarCollapsed} badgeColor="cyan" />
          <NavItem active={activeTab === 'clinic'} icon={Monitor} label="The Clinic" onClick={() => setActiveTab('clinic')} collapsed={isSidebarCollapsed} badgeCount={1} badgeColor="red" />
          <NavItem active={activeTab === 'locker'} icon={Waves} label="Locker Room" onClick={() => setActiveTab('locker')} collapsed={isSidebarCollapsed} badgeCount={activeTasksCount} badgeColor="cyan" />

          <NavSectionHeader label="Squad & Meta" collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'invites'} icon={Key} label="Skill Issue" onClick={() => setActiveTab('invites')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'clientbase'} icon={Users} label="ClientBase" onClick={() => setActiveTab('clientbase')} collapsed={isSidebarCollapsed} badgeCount={realClientCount} badgeColor="cyan" />
          <NavItem active={activeTab === 'scene'} icon={Trophy} label="The Scene" onClick={() => setActiveTab('scene')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'library'} icon={Gamepad2} label="Game Tracker" onClick={() => setActiveTab('library')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'guides'} icon={BookOpen} label="Guides & Tips" onClick={() => setActiveTab('guides')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'recommendations'} icon={Sparkles} label="Recommendations" onClick={() => setActiveTab('recommendations')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'registry'} icon={Database} label="The Meta" onClick={() => setActiveTab('registry')} collapsed={isSidebarCollapsed} />

          <NavSectionHeader label="Tools & Sync" collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'rig'} icon={Cpu} label="Rig Optimizer" onClick={() => setActiveTab('rig')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'drive'} icon={HardDrive} label="Google Drive" onClick={() => setActiveTab('drive')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'twitch'} icon={Radio} label="Twitch" onClick={() => setActiveTab('twitch')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'youtube'} icon={Youtube} label="YouTube" onClick={() => setActiveTab('youtube')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'crosspost'} icon={Share2} label="Cross-Post" onClick={() => setActiveTab('crosspost')} collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'catalogue'} icon={Box} label="3D Catalogue" onClick={() => setActiveTab('catalogue')} collapsed={isSidebarCollapsed} />

          <NavSectionHeader label="System" collapsed={isSidebarCollapsed} />
          <NavItem active={activeTab === 'tests'} icon={CheckCircle2} label="33 Tests" onClick={() => setActiveTab('tests')} collapsed={isSidebarCollapsed} badgeCount={33} badgeColor="emerald" />
          <NavItem active={activeTab === 'anomalies'} icon={AlertTriangle} label="Anomalies" onClick={() => setActiveTab('anomalies')} collapsed={isSidebarCollapsed} badgeCount={unresolvedAnomaliesCount} badgeColor="red" />
          <NavItem active={isSettingsOpen} icon={Settings} label="Settings" onClick={() => setIsSettingsOpen(true)} collapsed={isSidebarCollapsed} />
        </nav>

        {/* Bottom Sidebar Footer */}
        <div className="mt-auto pt-4 border-t border-slate-900/60 shrink-0">
          {!isSidebarCollapsed ? (
            <>
              <CyberPanel className="p-3 bg-slate-900/30">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[9px] font-mono text-slate-500 uppercase tracking-widest">Fiber Uplink</span>
                  <span className="text-[10px] font-mono text-emerald-400">402 MBPS</span>
                </div>
                <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                  <motion.div initial={{ width: 0 }} animate={{ width: '92%' }} className="h-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
                </div>
              </CyberPanel>
              <button className="flex items-center gap-2 mt-3 text-[10px] font-mono text-slate-500 hover:text-slate-300 transition-colors uppercase tracking-widest px-2 w-full text-left">
                <Lock size={12} /> Cipher Vault
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-3 text-slate-500 mb-1">
              <div 
                className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse relative group cursor-help shadow-[0_0_8px_rgba(16,185,129,0.6)]"
              >
                <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900/95 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono uppercase tracking-wider rounded-xl shadow-2xl opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-150 whitespace-nowrap z-50 backdrop-blur-md">
                  Uplink: 402 MBPS
                </div>
              </div>
            </div>
          )}
          
          <div className={`flex items-center justify-between mt-3 border-t border-slate-900/60 pt-3 ${isSidebarCollapsed ? 'flex-col gap-2.5 px-0' : 'px-2'}`}>
            {user ? (
              <>
                {!isSidebarCollapsed ? (
                  <div className="flex items-center gap-2.5 min-w-0">
                    {user.photoURL ? (
                      <img 
                        src={user.photoURL} 
                        alt="Pilot Avatar" 
                        referrerPolicy="no-referrer" 
                        className="w-8 h-8 rounded-full border border-cyan-500/40 object-cover shrink-0 shadow-sm shadow-cyan-500/20" 
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center font-mono text-[9px] text-cyan-400 font-bold shrink-0">
                        {(user.displayName || 'PILOT').substring(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="flex flex-col min-w-0">
                      <span className="text-[10px] font-mono text-white truncate uppercase font-extrabold tracking-tight">{user.displayName || 'PILOT'}</span>
                      <span className="text-[8px] font-mono text-slate-500 truncate">{user.email || 'Local Node'}</span>
                    </div>
                  </div>
                ) : (
                  <div className="relative group cursor-pointer">
                    {user.photoURL ? (
                      <img 
                        src={user.photoURL} 
                        alt="Pilot Avatar" 
                        referrerPolicy="no-referrer" 
                        className="w-8 h-8 rounded-full border border-cyan-500/40 object-cover shrink-0" 
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center font-mono text-[9px] text-cyan-400 font-bold">
                        {(user.displayName || 'PILOT').substring(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900/95 border border-cyan-500/30 text-white text-[11px] font-mono rounded-xl shadow-2xl opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-150 whitespace-nowrap z-50 backdrop-blur-md">
                      <div className="font-bold uppercase text-cyan-300">{user.displayName || 'PILOT'}</div>
                      <div className="text-[9px] text-slate-400">{user.email || 'Local Node'}</div>
                    </div>
                  </div>
                )}
                <div className="relative group">
                  <button 
                    type="button"
                    onClick={handleSignOut}
                    aria-label="Sign out and disconnect protocol"
                    className="p-2 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 rounded-xl text-slate-500 hover:text-red-400 transition-all cursor-pointer shrink-0"
                    title={!isSidebarCollapsed ? "Disconnect Protocol" : undefined}
                  >
                    <LogOut size={14} aria-hidden="true" />
                  </button>
                  {isSidebarCollapsed && (
                    <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900/95 border border-red-500/30 text-red-300 text-[11px] font-mono uppercase tracking-wider rounded-xl shadow-2xl opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-150 whitespace-nowrap z-50 backdrop-blur-md">
                      Disconnect Protocol
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {!isSidebarCollapsed ? (
                  <div className="flex items-center justify-between gap-2 w-full">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center font-mono text-[9px] text-cyan-400 font-bold shrink-0">
                        PUB
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-[10px] font-mono text-white truncate uppercase font-extrabold tracking-tight">Public Explorer</span>
                        <span className="text-[8px] font-mono text-cyan-400 truncate">Open Preview Mode</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAuthModalOpen(true)}
                      aria-label="Sign in or create account"
                      className="px-2.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer shrink-0 flex items-center gap-1"
                    >
                      <LogIn size={12} aria-hidden="true" />
                      <span>Sign In</span>
                    </button>
                  </div>
                ) : (
                  <div className="relative group">
                    <button
                      type="button"
                      onClick={() => setIsAuthModalOpen(true)}
                      aria-label="Sign in or create account"
                      className="p-2 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 rounded-xl text-cyan-400 transition-all cursor-pointer shrink-0"
                    >
                      <LogIn size={14} aria-hidden="true" />
                    </button>
                    <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900/95 border border-cyan-500/30 text-cyan-300 text-[11px] font-mono uppercase tracking-wider rounded-xl shadow-2xl opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-150 whitespace-nowrap z-50 backdrop-blur-md">
                      Sign In / Sync
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Backdrop & Sliding Drawer (<768px) */}
      <AnimatePresence>
        {isMobileNavOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileNavOpen(false)}
              className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[99] md:hidden"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Mobile Navigation Menu"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 220 }}
              className="fixed inset-y-0 left-0 w-72 bg-slate-950/95 border-r border-slate-900/90 z-[100] p-5 flex flex-col md:hidden shadow-2xl"
            >
              {/* Mobile Drawer Header */}
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-900/80">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 to-violet-600 flex items-center justify-center p-0.5 shadow-lg shadow-cyan-500/20">
                    <div className="w-full h-full bg-slate-950 rounded-[9px] flex items-center justify-center">
                      <BrainCircuit size={18} className="text-cyan-400" aria-hidden="true" />
                    </div>
                  </div>
                  <div>
                    <h2 className="text-sm font-black italic tracking-tighter uppercase text-white leading-none">Buddy_Sensei</h2>
                    <p className="text-[10px] font-mono text-cyan-500/80 mt-1 uppercase tracking-widest leading-none">Mobile Protocol</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              {/* Mobile Navigation List */}
              <nav aria-label="Mobile Navigation" className="flex-1 space-y-1 overflow-y-auto pr-0.5 custom-scrollbar">
                <NavSectionHeader label="Core Coaching" first />
                <NavItem active={activeTab === 'landing'} icon={Sparkles} label="Overview" onClick={() => { setActiveTab('landing'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'dashboard'} icon={LayoutDashboard} label="Dashboard" onClick={() => { setActiveTab('dashboard'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'chat'} icon={Bot} label="AI Coach" onClick={() => { setActiveTab('chat'); setIsMobileNavOpen(false); }} badgeColor="cyan" />
                <NavItem active={activeTab === 'clinic'} icon={Monitor} label="The Clinic" onClick={() => { setActiveTab('clinic'); setIsMobileNavOpen(false); }} badgeCount={1} badgeColor="red" />
                <NavItem active={activeTab === 'locker'} icon={Waves} label="Locker Room" onClick={() => { setActiveTab('locker'); setIsMobileNavOpen(false); }} badgeCount={activeTasksCount} badgeColor="cyan" />

                <NavSectionHeader label="Squad & Meta" />
                <NavItem active={activeTab === 'invites'} icon={Key} label="Skill Issue" onClick={() => { setActiveTab('invites'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'clientbase'} icon={Users} label="ClientBase" onClick={() => { setActiveTab('clientbase'); setIsMobileNavOpen(false); }} badgeCount={realClientCount} badgeColor="cyan" />
                <NavItem active={activeTab === 'scene'} icon={Trophy} label="The Scene" onClick={() => { setActiveTab('scene'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'library'} icon={Gamepad2} label="Game Tracker" onClick={() => { setActiveTab('library'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'guides'} icon={BookOpen} label="Guides & Tips" onClick={() => { setActiveTab('guides'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'recommendations'} icon={Sparkles} label="Recommendations" onClick={() => { setActiveTab('recommendations'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'registry'} icon={Database} label="The Meta" onClick={() => { setActiveTab('registry'); setIsMobileNavOpen(false); }} />

                <NavSectionHeader label="Tools & Sync" />
                <NavItem active={activeTab === 'rig'} icon={Cpu} label="Rig Optimizer" onClick={() => { setActiveTab('rig'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'drive'} icon={HardDrive} label="Google Drive" onClick={() => { setActiveTab('drive'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'twitch'} icon={Radio} label="Twitch" onClick={() => { setActiveTab('twitch'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'youtube'} icon={Youtube} label="YouTube" onClick={() => { setActiveTab('youtube'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'crosspost'} icon={Share2} label="Cross-Post" onClick={() => { setActiveTab('crosspost'); setIsMobileNavOpen(false); }} />
                <NavItem active={activeTab === 'catalogue'} icon={Box} label="3D Catalogue" onClick={() => { setActiveTab('catalogue'); setIsMobileNavOpen(false); }} />

                <NavSectionHeader label="System" />
                <NavItem active={activeTab === 'tests'} icon={CheckCircle2} label="33 Tests" onClick={() => { setActiveTab('tests'); setIsMobileNavOpen(false); }} badgeCount={33} badgeColor="emerald" />
                <NavItem active={activeTab === 'anomalies'} icon={AlertTriangle} label="Anomalies" onClick={() => { setActiveTab('anomalies'); setIsMobileNavOpen(false); }} badgeCount={unresolvedAnomaliesCount} badgeColor="red" />
                <NavItem active={isSettingsOpen} icon={Settings} label="Settings" onClick={() => { setIsSettingsOpen(true); setIsMobileNavOpen(false); }} />
              </nav>

              {/* Mobile Drawer Footer */}
              <div className="pt-4 border-t border-slate-900/60 mt-auto">
                {user ? (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {user.photoURL ? (
                        <img src={user.photoURL} alt="Avatar" className="w-8 h-8 rounded-full border border-cyan-500/40 object-cover" />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center font-mono text-[9px] text-cyan-400 font-bold">
                          {(user.displayName || 'PILOT').substring(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono text-white truncate font-extrabold">{user.displayName || 'PILOT'}</div>
                        <div className="text-[9px] font-mono text-cyan-400 font-bold uppercase">Skill Issue Pilot</div>
                      </div>
                    </div>
                    <button 
                      type="button"
                      onClick={handleSignOut}
                      aria-label="Sign out and disconnect"
                      className="p-2 hover:bg-red-500/10 rounded-xl text-slate-500 hover:text-red-400 cursor-pointer"
                      title="Disconnect"
                    >
                      <LogOut size={16} aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono text-white truncate font-extrabold uppercase">Public Explorer</div>
                      <div className="text-[9px] font-mono text-cyan-400 font-bold uppercase">Open Preview</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileNavOpen(false);
                        setIsAuthModalOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer flex items-center gap-1.5 shrink-0"
                    >
                      <LogIn size={13} aria-hidden="true" />
                      <span>Sign In</span>
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <main id="main-content" tabIndex={-1} className="flex-1 relative z-10 flex flex-col overflow-hidden min-w-0 focus:outline-none">
        {/* Top Header */}
        <header aria-label="Top Telemetry Bar" className="relative z-30 h-16 border-b border-slate-900/80 bg-slate-950/40 backdrop-blur-xl flex items-center justify-between px-3 sm:px-8 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            {/* Mobile Hamburger Button (<768px) */}
            <button
              id="btn-mobile-nav-hamburger"
              type="button"
              onClick={() => setIsMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={isMobileNavOpen}
              className="p-2 -ml-1 rounded-xl text-slate-400 hover:text-cyan-400 hover:bg-slate-900 transition-colors border border-transparent hover:border-slate-800 flex md:hidden items-center cursor-pointer"
              title="Open Navigation Menu"
            >
              <Menu size={20} aria-hidden="true" />
            </button>

            {/* Desktop Header Sidebar Collapse/Expand Toggle Button (>=768px) */}
            <button
              id="btn-header-toggle-sidebar"
              type="button"
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!isSidebarCollapsed}
              className="hidden md:flex p-2 -ml-2 rounded-xl text-slate-400 hover:text-cyan-400 hover:bg-slate-900 transition-colors border border-transparent hover:border-slate-800 items-center gap-2 cursor-pointer"
              title={isSidebarCollapsed ? "Expand Sidebar (Ctrl+B)" : "Collapse Sidebar (Ctrl+B)"}
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen size={18} className="text-cyan-400" aria-hidden="true" />
              ) : (
                <PanelLeftClose size={18} aria-hidden="true" />
              )}
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 hidden sm:inline">
                {isSidebarCollapsed ? 'Expand' : 'Collapse'}
              </span>
            </button>

            <div className="h-4 w-px bg-slate-800 hidden sm:block" />

            <div className="flex items-center gap-2 shrink-0">
              <div className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse shadow-[0_0_8px_rgba(34,211,238,0.5)]" aria-hidden="true" />
              <span className="text-[10px] font-mono text-slate-400 uppercase tracking-[0.2em] hidden sm:inline">Buddy: Active</span>
            </div>
            <div className="h-4 w-px bg-slate-800 mx-1 hidden sm:block" />
            <button
              id="header-client-count-pill"
              type="button"
              onClick={() => setActiveTab('clientbase')}
              className="text-[10px] font-mono text-cyan-300 hover:text-white bg-cyan-950/40 hover:bg-cyan-900/50 border border-cyan-500/30 hover:border-cyan-400 px-2.5 py-1 rounded-full uppercase tracking-wider hidden sm:flex items-center gap-1.5 cursor-pointer transition-all shadow-[0_0_8px_rgba(34,211,238,0.15)] group"
              title="Real-Time Active Clients in Protocol (Click to open ClientBase)"
            >
              <Users size={12} className="text-cyan-400 group-hover:scale-110 transition-transform" aria-hidden="true" />
              <span>Clients: <strong className="text-white font-bold">{realClientCount}</strong></span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_#34d399]" aria-hidden="true" />
            </button>
            <div className="h-4 w-px bg-slate-800 mx-1 hidden sm:block" />
            <div className="text-[10px] font-mono text-slate-500 uppercase tracking-widest hidden sm:flex items-center gap-2">
              <Zap size={12} aria-hidden="true" /> Latency: <span className="text-cyan-500">4ms</span>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
             {!user && (
               <button
                 id="btn-header-sign-in"
                 type="button"
                 onClick={() => setIsAuthModalOpen(true)}
                 aria-label="Sign in to sync account"
                 className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap shrink-0 shadow-sm shadow-cyan-500/20"
               >
                 <LogIn size={13} aria-hidden="true" />
                 <span>Sign In</span>
               </button>
             )}

             <div className="relative hidden md:block">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
                <input 
                  type="text" 
                  placeholder="Scan Telemetry..." 
                  aria-label="Scan telemetry search"
                  className="bg-slate-900/50 border border-slate-800 rounded-full py-1.5 pl-9 pr-4 text-xs font-mono focus:outline-none focus:border-cyan-500/50 transition-all w-40 focus:w-56"
                />
             </div>
             <button 
                type="button"
                onClick={() => {
                  const newTheme: ThemeOption = appSettings.theme === 'light' ? 'cyber-dark' : 'light';
                  const newSettings: AppSettings = { ...appSettings, theme: newTheme };
                  setAppSettings(newSettings);
                  localStorage.setItem('buddy_app_settings', JSON.stringify(newSettings));
                  document.body.setAttribute('data-theme', newTheme);
                }}
                aria-label={appSettings.theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-2 flex items-center justify-center hover:bg-slate-900 rounded-xl transition-all border border-transparent hover:border-slate-800 relative group cursor-pointer shrink-0"
                title={`Switch to ${appSettings.theme === 'light' ? 'Dark' : 'Light'} Mode`}
             >
                {appSettings.theme === 'light' ? (
                  <Moon size={18} className="text-slate-500 group-hover:text-cyan-400" aria-hidden="true" />
                ) : (
                  <Sun size={18} className="text-slate-500 group-hover:text-amber-400" aria-hidden="true" />
                )}
             </button>
             <NotificationsCenter
                alerts={alerts}
                settings={appSettings}
                isOpen={isAlertsOpen}
                onToggleOpen={() => setIsAlertsOpen((prev) => !prev)}
                onClose={() => setIsAlertsOpen(false)}
                onMarkRead={handleMarkAlertRead}
                onMarkAllRead={handleMarkAllAlertsRead}
                onDismissAlert={handleDismissAlert}
                onClearAll={handleClearAllAlerts}
                onTriggerDigest={handleTriggerDigest}
                onSelectAlert={handleActivateAlert}
                onOpenSettings={() => {
                  setSettingsInitialTab('notifications');
                  setIsSettingsOpen(true);
                }}
             />
             <button 
                type="button"
                onClick={() => {
                  setSettingsInitialTab('appearance');
                  setIsSettingsOpen(true);
                }}
                aria-label="Open system settings"
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-2 flex items-center justify-center hover:bg-slate-900 rounded-xl transition-all border border-transparent hover:border-slate-800 relative group cursor-pointer shrink-0"
                title="System Settings"
             >
                <Settings size={18} className="text-slate-500 group-hover:text-cyan-400" aria-hidden="true" />
             </button>
          </div>
        </header>

        {/* Scrollable Viewport */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 relative">
          <ToastStack
            toasts={visibleToasts}
            onDismiss={dismissToast}
            onOpenInbox={() => setIsAlertsOpen(true)}
            onSelectToast={handleActivateAlert}
          />

          <AnimatePresence mode="wait">
            {activeTab === 'landing' && (
              <motion.div 
                key="landing"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <LandingTab onNavigate={(tab) => setActiveTab(tab)} />
              </motion.div>
            )}

            {activeTab === 'chat' && (
              <motion.div 
                key="chat"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <ChatTab key={chatSessionKey} onNavigateTab={(tab) => setActiveTab(tab)} />
              </motion.div>
            )}

            {activeTab === 'library' && (
              <motion.div 
                key="library"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <GameLibraryTab />
              </motion.div>
            )}

            {activeTab === 'guides' && (
              <motion.div 
                key="guides"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <GuidesTab />
              </motion.div>
            )}

            {activeTab === 'recommendations' && (
              <motion.div 
                key="recommendations"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <RecommendationsTab />
              </motion.div>
            )}

            {activeTab === 'invites' && (
              <motion.div 
                key="invites"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <InvitesTab />
              </motion.div>
            )}

            {activeTab === 'scene' && (
              <motion.div 
                key="scene"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <TheSceneTab />
              </motion.div>
            )}

            {activeTab === 'twitch' && (
              <motion.div
                key="twitch"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <TwitchIntegrationTab user={user} onNotify={showProNotification} />
              </motion.div>
            )}

            {activeTab === 'youtube' && (
              <motion.div
                key="youtube"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <YouTubeTab
                  user={user}
                  onNotify={showProNotification}
                  onOpenCrossPost={() => setActiveTab('crosspost')}
                />
              </motion.div>
            )}

            {activeTab === 'crosspost' && (
              <motion.div 
                key="crosspost"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <CrossPostStudioTab
                  onOpenTwitch={() => setActiveTab('twitch')}
                  onOpenYouTube={() => setActiveTab('youtube')}
                />
              </motion.div>
            )}

            {activeTab === 'tests' && (
              <motion.div 
                key="tests"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
              >
                <VerificationTestsTab />
              </motion.div>
            )}

            {activeTab === 'dashboard' && (
              <motion.div 
                key="dashboard"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8"
              >
                {/* Dashboard Header & Quick-Action Toolbar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-white">Dashboard</h2>
                    <p className="text-xs font-mono text-slate-400 mt-1">
                      Live operational metrics, support nodes, and session telemetry
                    </p>
                  </div>
                  <div
                    role="toolbar"
                    aria-label="Dashboard quick actions"
                    className="flex flex-wrap items-center gap-2 shrink-0"
                  >
                    <button
                      id="btn-launch-new-ai-session"
                      type="button"
                      onClick={handleLaunchNewCoachingSession}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-[0_0_16px_rgba(34,211,238,0.2)]"
                    >
                      <Bot size={14} aria-hidden="true" />
                      <span>New AI Session</span>
                    </button>

                    <div ref={dashboardExportMenuRef} className="relative inline-flex shrink-0">
                      <button
                        id="btn-export-session-telemetry-json"
                        type="button"
                        onClick={handleExportSessionTelemetryJson}
                        aria-label="Export current session telemetry and metrics as JSON"
                        className="inline-flex items-center justify-center gap-2 pl-3.5 pr-3 py-2 rounded-l-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/50 text-cyan-400 text-xs font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Download size={14} aria-hidden="true" />
                        <span>Export Telemetry</span>
                      </button>
                      <button
                        id="btn-export-telemetry-menu"
                        type="button"
                        onClick={() => setIsDashboardExportMenuOpen((prev) => !prev)}
                        aria-label="More telemetry export options"
                        aria-haspopup="menu"
                        aria-expanded={isDashboardExportMenuOpen}
                        className="inline-flex items-center justify-center px-2.5 py-2 rounded-r-xl bg-slate-900 hover:bg-slate-800 border border-l-0 border-slate-700 hover:border-cyan-500/50 text-cyan-400 transition-colors cursor-pointer"
                      >
                        <ChevronDown
                          size={14}
                          aria-hidden="true"
                          className={`transition-transform duration-150 ${isDashboardExportMenuOpen ? 'rotate-180' : ''}`}
                        />
                      </button>

                      <AnimatePresence>
                        {isDashboardExportMenuOpen && (
                          <motion.div
                            role="menu"
                            aria-label="Telemetry export formats"
                            initial={{ opacity: 0, y: 6, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 4, scale: 0.98 }}
                            transition={{ duration: 0.14 }}
                            className="absolute right-0 top-full mt-2 w-60 rounded-xl bg-slate-950/95 backdrop-blur-md border border-cyan-500/30 shadow-2xl shadow-black/60 py-1.5 z-40"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setIsDashboardExportMenuOpen(false);
                                handleExportSessionTelemetryJson();
                              }}
                              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-mono text-slate-200 hover:bg-slate-900 hover:text-cyan-300 transition-colors cursor-pointer"
                            >
                              <Download size={14} className="text-cyan-400 shrink-0" aria-hidden="true" />
                              <div>
                                <div className="font-semibold">Session Telemetry (JSON)</div>
                                <div className="text-[10px] text-slate-400">Metrics, matrix &amp; snapshot</div>
                              </div>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setIsDashboardExportMenuOpen(false);
                                handleExportTelemetryCsv();
                              }}
                              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-mono text-slate-200 hover:bg-slate-900 hover:text-cyan-300 transition-colors cursor-pointer"
                            >
                              <FileSpreadsheet size={14} className="text-emerald-400 shrink-0" aria-hidden="true" />
                              <div>
                                <div className="font-semibold">Tasks &amp; Metrics (CSV)</div>
                                <div className="text-[10px] text-slate-400">Spreadsheet-ready export</div>
                              </div>
                            </button>
                            <div className="my-1 border-t border-slate-800" />
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setIsDashboardExportMenuOpen(false);
                                setIsAutomatedExportModalOpen(true);
                              }}
                              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-mono text-slate-200 hover:bg-slate-900 hover:text-cyan-300 transition-colors cursor-pointer"
                            >
                              <HardDrive size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
                              <div>
                                <div className="font-semibold">Google Drive Sync...</div>
                                <div className="text-[10px] text-slate-400">Configure automated backup</div>
                              </div>
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </div>

                {/* Interactive Analytics Panel */}
                <DashboardAnalyticsPanel
                  senseiMetrics={senseiMetrics}
                  tasks={tasks}
                  anomalies={anomalies}
                  onNotify={pushNotification}
                  rightRailSlot={
                    <CyberPanel title="Lead support Nodes" icon={Link} className="p-4">
                       <div className="space-y-3 py-2">
                          {[
                            { name: "BaNano core", status: "Connected", icon: Cpu, type: "Replit", pingMs: 3.8, jitterMs: 0.4, uptime: "99.98%", stream: "Direct Pipe", syncRate: "1,240 pkt/s" },
                            { name: "Archive Prime", status: "Synced", icon: Database, type: "Airtable", pingMs: 8.2, jitterMs: 0.9, uptime: "100.0%", stream: "Delta Replicate", syncRate: "428 pkt/s" },
                            { name: "Skill Issue Engine", status: "Active", icon: BrainCircuit, type: "VOD Review", pingMs: 11.4, jitterMs: 1.2, uptime: "99.92%", stream: "CV Frame Pipeline", syncRate: "60 fps sync" }
                          ].map((conn, i) => {
                            const isExpanded = expandedSupportNode === i;
                            return (
                              <div
                                key={i}
                                role="button"
                                tabIndex={0}
                                aria-expanded={isExpanded}
                                onClick={() => setExpandedSupportNode(isExpanded ? null : i)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setExpandedSupportNode(isExpanded ? null : i);
                                  }
                                }}
                                className={`p-3 rounded-xl border transition-all cursor-pointer ${
                                  isExpanded
                                    ? 'bg-slate-900/90 border-cyan-500/60 shadow-lg shadow-cyan-950/30'
                                    : 'bg-slate-900/40 border-slate-800/50 hover:border-cyan-500/40 hover:bg-slate-900/60'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-3">
                                    <conn.icon size={16} className="text-cyan-400" />
                                    <div>
                                      <div className="text-[11px] font-bold text-white uppercase italic">{conn.name}</div>
                                      <div className="text-[9px] font-mono text-slate-500 uppercase">{conn.type}</div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <div className={`w-1.5 h-1.5 rounded-full ${conn.status === 'Connected' || conn.status === 'Active' ? 'bg-cyan-500 animate-pulse shadow-[0_0_5px_#06b6d4]' : 'bg-emerald-500 shadow-[0_0_5px_#10b981]'}`} />
                                    <span className="text-[9px] font-mono text-slate-400 uppercase tracking-tighter">{conn.status}</span>
                                  </div>
                                </div>
                                {isExpanded && (
                                  <div className="mt-2.5 pt-2 border-t border-slate-800/80 grid grid-cols-2 gap-2 text-[10px] font-mono">
                                    <div className="p-1.5 rounded bg-slate-950/80 border border-slate-800/60">
                                      <span className="text-slate-500 block text-[9px]">PING LATENCY</span>
                                      <span className="text-white font-bold tabular-nums">{conn.pingMs} ms (±{conn.jitterMs}ms)</span>
                                    </div>
                                    <div className="p-1.5 rounded bg-slate-950/80 border border-slate-800/60">
                                      <span className="text-slate-500 block text-[9px]">UPTIME SLA</span>
                                      <span className="text-emerald-400 font-bold tabular-nums">{conn.uptime}</span>
                                    </div>
                                    <div className="p-1.5 rounded bg-slate-950/80 border border-slate-800/60 col-span-2 flex justify-between">
                                      <span className="text-slate-500">{conn.stream}</span>
                                      <span className="text-cyan-400 font-bold tabular-nums">{conn.syncRate}</span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                       </div>
                    </CyberPanel>
                  }
                />

                {/* ClientBase Cohort Assessment Banner */}
                <div className="relative group overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900/90 via-slate-950 to-cyan-950/40 border border-cyan-500/30 p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
                  <div className="flex items-center gap-4">
                    <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 shrink-0">
                      <Users size={24} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400 font-bold">Buddy ClientBase Telemetry Audit</span>
                        <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                          {realClientCount > 0 ? 'LIVE COHORT ACTIVE' : 'REAL TELEMETRY ONLY'}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white uppercase mt-0.5 tracking-wide flex flex-wrap items-center gap-2">
                        <span>{realClientCount} Coached Athletes & Syndicate Teams Active in Protocol</span>
                        <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-normal">
                          REAL CLIENT COUNT LIVE
                        </span>
                      </h4>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {realClientCount === 0
                          ? 'Zero synthetic or demo athletes loaded. Open ClientBase to enroll your first real athlete into Firestore.'
                          : `Tracking live Firestore telemetry across ${realClientCount} enrolled athlete${realClientCount === 1 ? '' : 's'}.`}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => setActiveTab('clientbase')}
                    className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-black text-xs font-mono uppercase tracking-wider rounded-xl transition-all shadow-md shadow-cyan-500/20 cursor-pointer shrink-0 flex items-center gap-1.5"
                  >
                    <span>Assess ClientBase</span>
                    <TrendingUp size={14} />
                  </button>
                </div>

                {/* Sub Panels (Expandable to reveal advanced historical telemetry) */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  {neuralMatrix.map((stat, i) => {
                    const IconComponent = iconMap[stat.icon] || Box;
                    return (
                      <div
                        key={i}
                        role="button"
                        tabIndex={0}
                        aria-label={`Open advanced historical telemetry for ${stat.label}`}
                        onClick={() => setSelectedNeuralMetric(stat.label)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedNeuralMetric(stat.label);
                          }
                        }}
                        className="cursor-pointer group focus:outline-none focus:ring-2 focus:ring-cyan-500/50 rounded-2xl transition-all"
                      >
                        <CyberPanel className="p-5 transition-all duration-200 group-hover:border-cyan-500/60 group-hover:bg-slate-900/60 group-hover:shadow-lg group-hover:shadow-cyan-950/30">
                          <div className="flex items-center justify-between mb-3">
                            <div className="p-2 bg-cyan-500/10 rounded-lg text-cyan-400 group-hover:text-cyan-300 group-hover:bg-cyan-500/20 transition-colors">
                              <IconComponent size={18} />
                            </div>
                            <span className="text-[10px] font-mono text-emerald-500 uppercase">{stat.change}</span>
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 uppercase tracking-widest mb-1 group-hover:text-slate-400 transition-colors">{stat.label}</div>
                          <div className="text-xl font-black italic uppercase text-white tracking-tighter">{stat.val}</div>
                          <div className="flex items-center justify-between pt-2.5 border-t border-slate-800/60 mt-3 text-[10px] font-mono text-slate-500 group-hover:text-cyan-400 transition-colors">
                            <span>Historical Telemetry</span>
                            <TrendingUp size={12} />
                          </div>
                        </CyberPanel>
                      </div>
                    );
                  })}
                </div>

                {/* Neural Matrix Historical Telemetry Modal */}
                <NeuralMatrixExpandedModal
                  selectedLabel={selectedNeuralMetric}
                  onClose={() => setSelectedNeuralMetric(null)}
                />
              </motion.div>
            )}

            {activeTab === 'clientbase' && (
              <motion.div 
                key="clientbase"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <ClientBaseTab 
                  onAssignRemediationTask={handleCreateTaskFromModal}
                  onNavigateToLocker={() => setActiveTab('locker')}
                  onClientCountChange={(count) => setRealClientCount(count)}
                />
              </motion.div>
            )}

            {activeTab === 'registry' && (
              <motion.div 
                key="registry"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between mb-8">
                   <div>
                      <h2 className="text-3xl font-black italic tracking-tighter uppercase text-white">The Meta</h2>
                      <p className="text-xs font-mono text-slate-500 uppercase tracking-widest mt-1">Hero signatures & Tactical geometry</p>
                   </div>
                   <button
                     onClick={() => setIsAddEntityModalOpen(true)}
                     className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-2 px-6 rounded-xl transition-all shadow-lg shadow-cyan-500/20 text-xs uppercase tracking-widest flex items-center gap-2 cursor-pointer"
                   >
                       <Plus size={16} /> Add Protocol
                   </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {entities.map((entity) => (
                    <CyberPanel key={entity.id} className="p-6">
                      <div className="flex items-center justify-between mb-4">
                        <div className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">{entity.type}</div>
                        <div className="text-[9px] font-mono px-2 py-0.5 rounded-full border border-violet-500/20 text-violet-400">{entity.meta}</div>
                        <StatusBadge status={entity.status} />
                      </div>
                      <h4 className="text-xl font-black italic uppercase text-white tracking-tight mb-2 group-hover:text-cyan-400 transition-colors">
                        {entity.title}
                      </h4>
                      <p className="text-sm text-slate-500 line-clamp-2 italic font-light mb-6">
                        "{entity.description}"
                      </p>
                      <div className="flex items-center justify-between pt-4 border-t border-slate-900">
                        <button
                          onClick={() => handleToggleEntityStatus(entity)}
                          className="text-[10px] font-mono text-slate-400 hover:text-cyan-400 uppercase tracking-widest flex items-center gap-1.5 transition-colors cursor-pointer"
                          title="Toggle Sync Status"
                        >
                           <ExternalLink size={12} /> Sync Link ({entity.status})
                        </button>
                        {!entity.id.endsWith('_default') && (
                          <button
                            onClick={() => handleDeleteEntity(entity.id)}
                            className="text-[10px] font-mono text-rose-400 hover:text-rose-300 uppercase tracking-widest flex items-center gap-1 transition-colors cursor-pointer"
                            title="Delete Protocol"
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        )}
                      </div>
                    </CyberPanel>
                  ))}
                </div>
              </motion.div>
            )}

            {activeTab === 'clinic' && (
              <motion.div 
                key="clinic"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <ClinicTab
                  markers={clinicMarkers}
                  onAddMarker={handleAddClinicMarker}
                  onDeleteMarker={handleDeleteClinicMarker}
                  isCloudSynced={Boolean(user && isCloudUser(user))}
                />
              </motion.div>
            )}

            {activeTab === 'locker' && (
              <motion.div 
                key="locker"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-6"
              >
                <LockerRoomTab
                  externalTasks={tasks}
                  isCloudSynced={Boolean(user && isCloudUser(user))}
                  onUpdateTaskProgress={handleUpdateTaskProgress}
                  onUpdateTaskSubTasks={handleUpdateTaskSubTasks}
                  onUpdateTaskTime={handleUpdateTaskTime}
                  onDeleteTask={handleDeleteTask}
                />
              </motion.div>
            )}

            {activeTab === 'catalogue' && (
              <motion.div 
                key="catalogue"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between mb-8">
                   <div>
                      <h2 className="text-3xl font-black italic tracking-tighter uppercase text-white">3D Cylinder Catalogue</h2>
                      <p className="text-xs font-mono text-slate-500 uppercase tracking-widest mt-1">Volumetric Hologram character visualization</p>
                   </div>
                </div>

                <CylinderCatalogue currentUserUid={user?.uid || 'public_guest'} />
              </motion.div>
            )}
            
            {activeTab === 'drive' && (
              <motion.div 
                key="drive"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <GoogleDriveTab 
                  user={user} 
                  tasks={tasks} 
                  clinicMarkers={clinicMarkers} 
                  onOpenAutomatedExportModal={() => setIsAutomatedExportModalOpen(true)}
                  automatedExportConfig={automatedExportConfig}
                  exportPresets={exportPresets}
                  onApplyExportPreset={handleApplyExportPreset}
                  onQuickBackupPreset={handleQuickBackupPreset}
                  exportHistory={exportHistory}
                  onTriggerExportNow={handleTriggerAutomatedExportNow}
                  onExportSessionJson={handleExportSessionTelemetryJson}
                />
              </motion.div>
            )}

            {activeTab === 'anomalies' && (
              <motion.div 
                key="anomalies"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h2 className="text-3xl font-black italic tracking-tighter uppercase text-white">Anomalies & Telemetry</h2>
                    <p className="text-xs font-mono text-slate-500 uppercase tracking-widest mt-1">Real-time system diagnostics & threat response</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportSessionTelemetryJson}
                      aria-label="Export session telemetry and anomalies as JSON"
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/50 text-slate-200 hover:text-cyan-400 font-mono text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download size={13} aria-hidden="true" />
                      <span>Export JSON</span>
                    </button>
                    <button
                      onClick={handleAutoRemediateAnomalies}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-violet-500/20 hover:from-cyan-500/30 hover:to-violet-500/30 border border-cyan-500/40 text-cyan-300 font-mono text-xs font-bold uppercase transition-all shadow-sm cursor-pointer whitespace-nowrap shrink-0"
                      title="Mark all active anomalies as resolved"
                    >
                      <Sparkles size={13} className="text-cyan-400" />
                      <span>Resolve All</span>
                    </button>
                    <span className="text-[10px] font-mono px-3 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 font-bold whitespace-nowrap">
                      {anomalies.filter(a => !a.resolved).length} ACTIVE INCIDENTS
                    </span>
                  </div>
                </div>

                {/* Filter bar */}
                <div className="flex items-center justify-between gap-4 p-4 bg-slate-900/60 border border-slate-800 rounded-2xl">
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">Severity Filter:</span>
                    <select
                      value={anomalySeverityFilter}
                      onChange={(e) => setAnomalySeverityFilter(e.target.value as 'All' | 'Critical' | 'Warning' | 'Info')}
                      className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60 cursor-pointer"
                    >
                      <option value="All">All Severities ({anomalies.length})</option>
                      <option value="Critical">Critical ({anomalies.filter(a => a.severity === 'Critical').length})</option>
                      <option value="Warning">Warning ({anomalies.filter(a => a.severity === 'Warning').length})</option>
                      <option value="Info">Info ({anomalies.filter(a => a.severity === 'Info').length})</option>
                    </select>
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    Showing {anomalySeverityFilter === 'All' ? anomalies.length : anomalies.filter(a => a.severity === anomalySeverityFilter).length} incidents
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {anomalies.filter(anom => anomalySeverityFilter === 'All' || anom.severity === anomalySeverityFilter).map((anom) => (
                    <div
                      key={anom.id}
                      onClick={() => {
                        setSelectedAnomaly(anom);
                        setIsAnomalyModalOpen(true);
                      }}
                      className="p-5 bg-slate-900/50 border border-slate-800 rounded-2xl hover:border-cyan-500/40 transition-all cursor-pointer group flex flex-col justify-between space-y-4"
                    >
                      <div>
                        <div className="flex justify-between items-center mb-3">
                          <span className={`text-[9px] font-mono px-2 py-0.5 rounded-full border uppercase font-bold ${
                            anom.severity === 'Critical' ? 'bg-red-500/10 text-red-400 border-red-500/20' :
                            anom.severity === 'Warning' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
                            'bg-cyan-500/10 text-cyan-400 border-cyan-500/20'
                          }`}>
                            {anom.severity}
                          </span>
                          <span className="text-[9px] font-mono text-slate-500">{anom.timestamp}</span>
                        </div>
                        <h4 className="text-sm font-bold text-white group-hover:text-cyan-400 transition-colors mb-1.5">
                          {anom.title}
                        </h4>
                        <p className="text-[11px] text-slate-400 font-mono">
                          {anom.subsystem}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 text-[10px] font-mono">
                        <span className={anom.resolved ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold animate-pulse'}>
                          {anom.resolved ? 'RESOLVED' : 'INSPECT LOGS →'}
                        </span>
                        <AlertTriangle size={14} className={anom.resolved ? 'text-slate-600' : 'text-amber-400'} />
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {activeTab === 'rig' && (
              <motion.div 
                key="rig"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <RigOptimizerTab />
              </motion.div>
            )}

          </AnimatePresence>
        </div>
      </main>

      {/* Right Intelligence Rail */}
      <aside aria-label="Operational Intelligence Rail" className="w-80 border-l border-slate-900/80 bg-slate-950/40 backdrop-blur-xl p-6 hidden xl:flex flex-col gap-8">
         <CyberPanel title="Operational Intel" icon={Shield} className="p-4">
            <div className="space-y-6 py-2">
               <div>
                  <div className="text-[9px] font-mono text-slate-500 uppercase mb-2 tracking-widest">Active Extraction Mission</div>
                  <div className="flex items-center gap-3">
                     <div className="w-2 h-2 rounded-full bg-cyan-500 shrink-0" />
                     <span className="text-sm font-bold text-white uppercase italic tracking-tight">Mission: Void_Pulse</span>
                  </div>
               </div>
               
               <div className="space-y-2">
                  <div className="text-[9px] font-mono text-slate-500 uppercase tracking-widest">Team Syncing Stats</div>
                  {[
                    { label: "Core Uplink", val: "Active" },
                    { label: "Lore Parser", val: "Streaming" },
                    { label: "Anomaly Scan", val: "Running" }
                  ].map((item, i) => (
                    <div key={i} className="flex items-center justify-between text-[10px] font-mono">
                       <span className="text-slate-500">{item.label}</span>
                       <span className="text-cyan-400">{item.val}</span>
                    </div>
                  ))}
               </div>

               <div className="pt-4 border-t border-slate-900">
                  <div className="text-[9px] font-mono text-slate-500 uppercase tracking-widest mb-3">Recent Lore Anomalies</div>
                  <div className="space-y-3">
                     <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
                        <div className="flex items-center gap-2 text-red-400 mb-1">
                           <AlertTriangle size={12} />
                           <span className="text-[10px] font-bold uppercase">Critical Divergence</span>
                        </div>
                        <p className="text-[9px] text-slate-400">Lore entity 'Alpha' state conflict detected between Replit and local cache.</p>
                     </div>
                  </div>
               </div>
            </div>
         </CyberPanel>

         <div className="mt-auto">
            <CyberPanel className="p-4 bg-gradient-to-br from-violet-900/20 to-cyan-900/20">
               <div className="flex flex-col items-center text-center gap-3">
                  <div className="p-3 bg-white/5 rounded-full">
                    <Globe size={24} className="text-violet-400 animate-pulse" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono text-violet-300 uppercase tracking-[0.2em]">Ecosystem Scale</div>
                    <div className="text-lg font-black italic text-white underline decoration-violet-500/50 underline-offset-4">PRIME SECTOR</div>
                  </div>
               </div>
            </CyberPanel>
         </div>
      </aside>

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        user={user}
        settings={appSettings}
        initialTab={settingsInitialTab}
        onTestNotification={(category) => {
          const messages = {
            system: 'Sample telemetry check completed — cloud link healthy.',
            task: 'Sample drill reached 100% completion and synced.',
            anomaly: 'Sample latency spike detected on relay node (demo alert).',
          } as const;
          pushNotification(messages[category], {
            category,
            severity: category === 'anomaly' ? 'warning' : 'success',
            source: 'Alert Test',
            target: { modal: 'settings_notifications', label: 'Alert Settings' },
          });
        }}
        onUpdateSettings={(newSettings) => {
          setAppSettings(newSettings);
          localStorage.setItem('buddy_app_settings', JSON.stringify(newSettings));
          document.body.setAttribute('data-theme', newSettings.theme);
        }}
        onRequireAuth={() => setIsAuthModalOpen(true)}
      />

      <CreateTaskModal
        isOpen={isCreateTaskModalOpen}
        onClose={() => setIsCreateTaskModalOpen(false)}
        onCreateTask={handleCreateTaskFromModal}
      />

      {isAddEntityModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white font-mono uppercase">Add Meta Protocol</h3>
              <button onClick={() => setIsAddEntityModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddEntity} className="space-y-4">
              <div>
                <label className="text-xs font-mono text-slate-400 block mb-1">Protocol Title</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={newEntityTitle}
                  onChange={(e) => setNewEntityTitle(e.target.value)}
                  placeholder="e.g. Psionic Breach Matrix"
                  className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-mono text-slate-400 block mb-1">Type</label>
                  <select
                    value={newEntityType}
                    onChange={(e) => setNewEntityType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs font-mono text-white"
                  >
                    <option value="Hero">Hero</option>
                    <option value="Technology">Technology</option>
                    <option value="Tactic">Tactic</option>
                    <option value="Character">Character</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-mono text-slate-400 block mb-1">Game / Universe</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={newEntityMeta}
                    onChange={(e) => setNewEntityMeta(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs font-mono text-white"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-mono text-slate-400 block mb-1">Description / Notes</label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={newEntityDesc}
                  onChange={(e) => setNewEntityDesc(e.target.value)}
                  placeholder="Describe tactical advantages..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddEntityModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-mono text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-xs font-mono font-bold text-slate-950 cursor-pointer"
                >
                  Publish Protocol
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AnomalyModal
        anomaly={selectedAnomaly}
        isOpen={isAnomalyModalOpen}
        onClose={() => setIsAnomalyModalOpen(false)}
        onResolve={handleResolveAnomaly}
      />

      <AutomatedDriveExportModal
        isOpen={isAutomatedExportModalOpen}
        onClose={() => setIsAutomatedExportModalOpen(false)}
        tasks={tasks}
        clinicMarkers={clinicMarkers}
        entities={entities}
        config={automatedExportConfig}
        onUpdateConfig={handleUpdateExportConfig}
        presets={exportPresets}
        onSaveCustomPreset={handleSaveCustomPreset}
        onDeleteCustomPreset={handleDeleteCustomPreset}
        exportHistory={exportHistory}
        onAddHistoryItem={handleAddExportHistoryItem}
        onClearHistory={handleClearExportHistory}
        onShowNotification={showProNotification}
      />

      {isAuthModalOpen && (
        <AuthScreen
          onAuthSuccess={() => setIsAuthModalOpen(false)}
          onLocalAuthSuccess={(localUser) => {
            setUser(localUser);
            setIsAuthModalOpen(false);
          }}
          onClose={() => setIsAuthModalOpen(false)}
        />
      )}
    </div>
  );
};

export default App;
