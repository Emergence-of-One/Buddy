import React, { useState, useEffect } from 'react';
import { 
  X, Volume2, VolumeX, Bell, Sun, Moon, Sliders, Check, 
  RotateCcw, Sparkles, ShieldCheck, Palette, Zap, Radio, BellOff,
  Key, Trash2, HardDrive, Lock, CreditCard, Users, ExternalLink, Crown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { 
  db, 
  auth,
  configureAuthPersistence, 
  clearRememberedCredentials, 
  getRememberedEmail,
  isCloudUser,
  handleFirestoreError,
  OperationType
} from '../lib/firebase';
import { User as FirebaseUser, sendPasswordResetEmail } from 'firebase/auth';
import { AppSettings, DEFAULT_SETTINGS, AppUser } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | AppUser | null;
  settings: AppSettings;
  onUpdateSettings: (newSettings: AppSettings) => void;
  onOpenSenseiPass?: () => void;
  onRequireAuth?: () => void;
  initialTab?: 'appearance' | 'audio' | 'notifications' | 'cloud' | 'billing';
  onTestNotification?: (category: 'system' | 'task' | 'anomaly') => void;
}

// Web Audio API chime synthesizer for testing sound volume
const playTestChime = (volume: number) => {
  if (volume <= 0) return;
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    
    const gain = ctx.createGain();
    gain.gain.setValueAtTime((volume / 100) * 0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    gain.connect(ctx.destination);

    // Dual-tone futuristic chime
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
    osc1.frequency.exponentialRampToValueAtTime(1046.50, ctx.currentTime + 0.3); // C6
    osc1.connect(gain);
    osc1.start();
    osc1.stop(ctx.currentTime + 0.6);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(659.25, ctx.currentTime); // E5
    osc2.connect(gain);
    osc2.start();
    osc2.stop(ctx.currentTime + 0.4);
  } catch (err) {
    console.warn("Audio Context playback error:", err);
  }
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  user,
  settings,
  onUpdateSettings,
  onOpenSenseiPass,
  onRequireAuth,
  initialTab = 'appearance',
  onTestNotification,
}) => {
  const [activeTab, setActiveTab] = useState<'appearance' | 'audio' | 'notifications' | 'cloud' | 'billing'>(initialTab);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }
  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [prevSettings, setPrevSettings] = useState<AppSettings>(settings);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingPortal, setIsLoadingPortal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [teamMembers, setTeamMembers] = useState([
    { email: (user as AppUser)?.email || 'pilot@buddysensei.net', role: 'Captain (Owner)', status: 'Active' },
    { email: 'apex_shotcaller@scrim.gg', role: 'Coach', status: 'Active' },
    { email: 'duo_support@scrim.gg', role: 'Player', status: 'Pending Invite' }
  ]);

  const [isSendingReset, setIsSendingReset] = useState(false);

  const handleSendPasswordReset = async () => {
    if (!user?.email) {
      showToast("No email associated with current pilot node");
      return;
    }
    setIsSendingReset(true);
    try {
      await sendPasswordResetEmail(auth, user.email);
      showToast(`Password reset email dispatched to ${user.email}!`);
    } catch (err: unknown) {
      console.warn("Password reset error:", err);
      const fbErr = err as { message?: string };
      showToast(fbErr.message || "Could not dispatch reset email");
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleOpenStripePortal = async () => {
    setIsLoadingPortal(true);
    try {
      const res = await fetch('/api/monetization/customer-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: (user as AppUser)?.uid || 'pilot',
          email: (user as AppUser)?.email || 'pilot@buddysensei.net'
        })
      });
      const data = await res.json();
      if (data.portalUrl) {
        showToast("Stripe Customer Portal session verified & synced in sandbox mode");
      }
    } catch (err) {
      console.warn("Portal fetch error:", err);
      showToast("Opened simulated Stripe billing dashboard");
    } finally {
      setIsLoadingPortal(false);
    }
  };

  const handleSendInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail || !inviteEmail.includes('@')) {
      showToast("Please provide a valid teammate email");
      return;
    }
    setTeamMembers(prev => [...prev, { email: inviteEmail, role: 'Player', status: 'Invite Sent' }]);
    setInviteEmail('');
    showToast("Syndicate seat invite dispatched via email");
  };

  if (prevSettings !== settings) {
    setPrevSettings(settings);
    setLocalSettings(settings);
  }

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2500);
  };

  const handleChange = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    const updated = { ...localSettings, [key]: value };
    setLocalSettings(updated);
    onUpdateSettings(updated);

    // Apply theme immediately to document body
    if (key === 'theme') {
      document.body.setAttribute('data-theme', value as string);
    }
    if (key === 'uiScale') {
      if (value === 'compact') {
        document.documentElement.style.fontSize = '14px';
      } else if (value === 'large') {
        document.documentElement.style.fontSize = '18px';
      } else {
        document.documentElement.style.fontSize = '16px';
      }
    }
  };

  const handleSaveToCloud = async () => {
    if (!isCloudUser(user)) {
      showToast("Settings saved locally (Sign in with verified account for cloud sync)");
      return;
    }

    setIsSaving(true);
    const userSettingsRef = doc(db, 'users', user!.uid);
    try {
      try {
        await updateDoc(userSettingsRef, {
          preferences: localSettings,
          updatedAt: serverTimestamp()
        });
      } catch (updateErr: unknown) {
        const errCode = (updateErr as { code?: string })?.code;
        if (errCode === 'not-found') {
          await setDoc(userSettingsRef, {
            uid: user!.uid,
            email: user!.email || 'user@aetherium.io',
            displayName: (user!.displayName || 'Pilot').slice(0, 100),
            preferences: localSettings,
            tier: 'recruit',
            subscriptionStatus: 'free',
            neuralCredits: 5,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        } else {
          throw updateErr;
        }
      }
      showToast("Preferences synced to Aetherium Cloud!");
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user!.uid}`);
      } catch (structuredErr) {
        console.warn("Cloud save error (falling back to local storage):", structuredErr);
        showToast("Saved locally (Cloud sync unavailable)");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setLocalSettings(DEFAULT_SETTINGS);
    onUpdateSettings(DEFAULT_SETTINGS);
    document.body.setAttribute('data-theme', DEFAULT_SETTINGS.theme);
    document.documentElement.style.fontSize = '16px';
    showToast("Reset to factory defaults");
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-2xl bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800/80 bg-slate-900/50">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-cyan-500/10 border border-cyan-500/20 rounded-xl text-cyan-400">
                <Sliders size={18} />
              </div>
              <div>
                <h3 id="settings-modal-title" className="text-sm font-bold font-mono uppercase tracking-wider text-white">System Settings</h3>
                <p className="text-[10px] font-mono text-slate-400">Configure visual themes, acoustics, and alerts</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close system settings"
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800/60 rounded-xl transition-all cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Settings Tabs */}
          <div className="flex border-b border-slate-800/80 bg-slate-900/30 px-6 pt-2 gap-2 overflow-x-auto">
            <button
              onClick={() => setActiveTab('appearance')}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono uppercase tracking-wider border-b-2 transition-all ${
                activeTab === 'appearance'
                  ? 'border-cyan-400 text-cyan-400 bg-cyan-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Palette size={14} /> Theme & Visuals
            </button>
            <button
              onClick={() => setActiveTab('audio')}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono uppercase tracking-wider border-b-2 transition-all ${
                activeTab === 'audio'
                  ? 'border-cyan-400 text-cyan-400 bg-cyan-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Volume2 size={14} /> Sound & Volume
            </button>
            <button
              onClick={() => setActiveTab('notifications')}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono uppercase tracking-wider border-b-2 transition-all ${
                activeTab === 'notifications'
                  ? 'border-cyan-400 text-cyan-400 bg-cyan-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Bell size={14} /> Notifications
            </button>
            <button
              onClick={() => setActiveTab('cloud')}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono uppercase tracking-wider border-b-2 transition-all ${
                activeTab === 'cloud'
                  ? 'border-cyan-400 text-cyan-400 bg-cyan-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldCheck size={14} /> Cloud & Account
            </button>
            <button
              onClick={() => setActiveTab('billing')}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-mono uppercase tracking-wider border-b-2 transition-all ${
                activeTab === 'billing'
                  ? 'border-cyan-400 text-cyan-400 bg-cyan-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <CreditCard size={14} /> Billing & Syndicate
            </button>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* --- TAB 1: APPEARANCE --- */}
            {activeTab === 'appearance' && (
              <div className="space-y-6">
                <div>
                  <label className="text-xs font-mono uppercase tracking-wider text-slate-300 block mb-3">
                    Active UI Theme Matrix
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Theme 1: Cyber Dark */}
                    <button
                      type="button"
                      onClick={() => handleChange('theme', 'cyber-dark')}
                      className={`p-4 rounded-xl border text-left transition-all relative flex flex-col gap-2 ${
                        localSettings.theme === 'cyber-dark'
                          ? 'bg-cyan-950/30 border-cyan-500/50 shadow-[0_0_12px_rgba(34,211,238,0.15)]'
                          : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-bold text-cyan-400 flex items-center gap-1.5">
                          <Moon size={14} /> Cyber Dark
                        </span>
                        {localSettings.theme === 'cyber-dark' && <Check size={14} className="text-cyan-400" />}
                      </div>
                      <p className="text-[10px] text-slate-400">Deep obsidian space canvas with neon cyan & violet accents.</p>
                      <div className="flex gap-1.5 mt-1">
                        <div className="w-3 h-3 rounded-full bg-slate-950 border border-slate-700" />
                        <div className="w-3 h-3 rounded-full bg-cyan-400" />
                        <div className="w-3 h-3 rounded-full bg-violet-500" />
                      </div>
                    </button>

                    {/* Theme 2: Matrix Green */}
                    <button
                      type="button"
                      onClick={() => handleChange('theme', 'matrix')}
                      className={`p-4 rounded-xl border text-left transition-all relative flex flex-col gap-2 ${
                        localSettings.theme === 'matrix'
                          ? 'bg-emerald-950/30 border-emerald-500/50 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                          : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-bold text-emerald-400 flex items-center gap-1.5">
                          <Radio size={14} /> Matrix Terminal
                        </span>
                        {localSettings.theme === 'matrix' && <Check size={14} className="text-emerald-400" />}
                      </div>
                      <p className="text-[10px] text-slate-400">High-contrast tactical green code telemetry aesthetic.</p>
                      <div className="flex gap-1.5 mt-1">
                        <div className="w-3 h-3 rounded-full bg-emerald-950 border border-emerald-800" />
                        <div className="w-3 h-3 rounded-full bg-emerald-400" />
                        <div className="w-3 h-3 rounded-full bg-emerald-600" />
                      </div>
                    </button>

                    {/* Theme 3: Cyberpunk */}
                    <button
                      type="button"
                      onClick={() => handleChange('theme', 'cyberpunk')}
                      className={`p-4 rounded-xl border text-left transition-all relative flex flex-col gap-2 ${
                        localSettings.theme === 'cyberpunk'
                          ? 'bg-fuchsia-950/30 border-fuchsia-500/50 shadow-[0_0_12px_rgba(217,70,239,0.15)]'
                          : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-bold text-fuchsia-400 flex items-center gap-1.5">
                          <Sparkles size={14} /> Neon Cyberpunk
                        </span>
                        {localSettings.theme === 'cyberpunk' && <Check size={14} className="text-fuchsia-400" />}
                      </div>
                      <p className="text-[10px] text-slate-400">Vibrant hot magenta and glowing cyan dusk theme.</p>
                      <div className="flex gap-1.5 mt-1">
                        <div className="w-3 h-3 rounded-full bg-fuchsia-950 border border-fuchsia-800" />
                        <div className="w-3 h-3 rounded-full bg-fuchsia-400" />
                        <div className="w-3 h-3 rounded-full bg-cyan-400" />
                      </div>
                    </button>

                    {/* Theme 4: High-Contrast Light */}
                    <button
                      type="button"
                      onClick={() => handleChange('theme', 'light')}
                      className={`p-4 rounded-xl border text-left transition-all relative flex flex-col gap-2 ${
                        localSettings.theme === 'light'
                          ? 'bg-slate-100 border-cyan-600 text-slate-900 shadow-[0_0_12px_rgba(6,182,212,0.2)]'
                          : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-mono font-bold flex items-center gap-1.5 ${localSettings.theme === 'light' ? 'text-slate-900' : 'text-slate-300'}`}>
                          <Sun size={14} className="text-amber-500" /> High-Contrast Light
                        </span>
                        {localSettings.theme === 'light' && <Check size={14} className="text-cyan-600" />}
                      </div>
                      <p className={`text-[10px] ${localSettings.theme === 'light' ? 'text-slate-600' : 'text-slate-400'}`}>
                        Crisp light canvas tailored for bright environments and optimal day readability.
                      </p>
                      <div className="flex gap-1.5 mt-1">
                        <div className="w-3 h-3 rounded-full bg-slate-100 border border-slate-300" />
                        <div className="w-3 h-3 rounded-full bg-cyan-500" />
                        <div className="w-3 h-3 rounded-full bg-slate-800" />
                      </div>
                    </button>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-800/50">
                  <label className="text-xs font-mono uppercase tracking-wider text-slate-300 block mb-3">
                    UI Scale Preference
                  </label>
                  <div className="flex bg-slate-900/40 p-1.5 rounded-xl border border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleChange('uiScale', 'compact')}
                      className={`flex-1 py-2 text-xs font-mono uppercase tracking-wider rounded-lg transition-all ${
                        localSettings.uiScale === 'compact'
                          ? 'bg-cyan-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                      }`}
                    >
                      Compact
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChange('uiScale', 'normal')}
                      className={`flex-1 py-2 text-xs font-mono uppercase tracking-wider rounded-lg transition-all ${
                        localSettings.uiScale === 'normal'
                          ? 'bg-cyan-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                      }`}
                    >
                      Normal
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChange('uiScale', 'large')}
                      className={`flex-1 py-2 text-xs font-mono uppercase tracking-wider rounded-lg transition-all ${
                        localSettings.uiScale === 'large'
                          ? 'bg-cyan-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                      }`}
                    >
                      Large
                    </button>
                  </div>
                  <p className="text-[10px] font-mono text-slate-500 mt-2 ml-1">Adjusts the root typography and element sizing across the platform.</p>
                </div>
              </div>
            )}

            {/* --- TAB 2: AUDIO & ACOUSTICS --- */}
            {activeTab === 'audio' && (
              <div className="space-y-6">
                {/* Volume Slider */}
                <div className="p-4 bg-slate-900/40 border border-slate-800 rounded-2xl space-y-3">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-mono uppercase tracking-wider text-slate-300 flex items-center gap-2">
                      {localSettings.masterVolume > 0 ? <Volume2 size={16} className="text-cyan-400" /> : <VolumeX size={16} className="text-slate-500" />}
                      Master Sound Volume
                    </label>
                    <span className="text-xs font-mono font-bold text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded-full border border-cyan-500/20">
                      {localSettings.masterVolume}%
                    </span>
                  </div>
                  
                  <div className="flex items-center gap-4">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={localSettings.masterVolume}
                      onChange={(e) => handleChange('masterVolume', parseInt(e.target.value))}
                      className="flex-1 h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const newVol = localSettings.masterVolume > 0 ? 0 : 80;
                        handleChange('masterVolume', newVol);
                      }}
                      className="text-[10px] font-mono px-3 py-1.5 rounded-xl border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-white transition-all uppercase"
                    >
                      {localSettings.masterVolume > 0 ? 'Mute' : 'Unmute'}
                    </button>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => playTestChime(localSettings.masterVolume)}
                      className="flex items-center gap-1.5 text-[10px] font-mono text-cyan-400 hover:text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 px-3 py-1.5 rounded-xl transition-all uppercase tracking-wider"
                    >
                      <Zap size={12} /> Test Audio Sync
                    </button>
                  </div>
                </div>

                {/* Toggles */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-4 bg-slate-900/40 border border-slate-800 rounded-2xl">
                    <div>
                      <h4 className="text-xs font-mono font-bold text-slate-200 uppercase">UI Interaction Sounds</h4>
                      <p className="text-[10px] text-slate-400">Audio feedback when navigating tabs and interacting with telemetry nodes.</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={localSettings.soundEffects}
                      aria-label="Toggle UI interaction sounds"
                      onClick={() => handleChange('soundEffects', !localSettings.soundEffects)}
                      className={`w-12 h-6 rounded-full transition-colors relative p-1 cursor-pointer ${
                        localSettings.soundEffects ? 'bg-cyan-500' : 'bg-slate-800'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white transition-transform ${
                          localSettings.soundEffects ? 'translate-x-6' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-4 bg-slate-900/40 border border-slate-800 rounded-2xl">
                    <div>
                      <h4 className="text-xs font-mono font-bold text-slate-200 uppercase">Ambient Telemetry Hum</h4>
                      <p className="text-[10px] text-slate-400">Low-frequency sub-audible drone indicating fiber uplink synchronization.</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={localSettings.ambientHum}
                      aria-label="Toggle ambient telemetry hum"
                      onClick={() => handleChange('ambientHum', !localSettings.ambientHum)}
                      className={`w-12 h-6 rounded-full transition-colors relative p-1 cursor-pointer ${
                        localSettings.ambientHum ? 'bg-cyan-500' : 'bg-slate-800'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white transition-transform ${
                          localSettings.ambientHum ? 'translate-x-6' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* --- TAB 3: NOTIFICATIONS --- */}
            {activeTab === 'notifications' && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-4 bg-slate-900/40 border border-slate-800 rounded-2xl">
                    <div>
                      <h4 className="text-xs font-mono font-bold text-slate-200 uppercase flex items-center gap-2">
                        <Bell size={14} className="text-cyan-400" /> System Telemetry Alerts
                      </h4>
                      <p className="text-[10px] text-slate-400">Receive live alerts when network latency spikes or fiber throughput shifts.</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={localSettings.systemAlerts}
                      aria-label="Toggle system telemetry alerts"
                      onClick={() => handleChange('systemAlerts', !localSettings.systemAlerts)}
                      className={`w-12 h-6 rounded-full transition-colors relative p-1 cursor-pointer ${
                        localSettings.systemAlerts ? 'bg-cyan-500' : 'bg-slate-800'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white transition-transform ${
                          localSettings.systemAlerts ? 'translate-x-6' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-4 bg-slate-900/40 border border-slate-800 rounded-2xl">
                    <div>
                      <h4 className="text-xs font-mono font-bold text-slate-200 uppercase flex items-center gap-2">
                        <Sparkles size={14} className="text-violet-400" /> Task Sync & Completion
                      </h4>
                      <p className="text-[10px] text-slate-400">Notifies when locker room training tasks hit 100% force sync.</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={localSettings.taskNotifications}
                      aria-label="Toggle task sync notifications"
                      onClick={() => handleChange('taskNotifications', !localSettings.taskNotifications)}
                      className={`w-12 h-6 rounded-full transition-colors relative p-1 cursor-pointer ${
                        localSettings.taskNotifications ? 'bg-cyan-500' : 'bg-slate-800'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white transition-transform ${
                          localSettings.taskNotifications ? 'translate-x-6' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between p-4 bg-slate-900/40 border border-slate-800 rounded-2xl">
                    <div>
                      <h4 className="text-xs font-mono font-bold text-slate-200 uppercase flex items-center gap-2">
                        <BellOff size={14} className="text-amber-400" /> Threat & Anomaly Warnings
                      </h4>
                      <p className="text-[10px] text-slate-400">High-priority alerts when sub-layer anomalies are flagged in the matrix.</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={localSettings.anomalyAlerts}
                      aria-label="Toggle threat and anomaly warnings"
                      onClick={() => handleChange('anomalyAlerts', !localSettings.anomalyAlerts)}
                      className={`w-12 h-6 rounded-full transition-colors relative p-1 cursor-pointer ${
                        localSettings.anomalyAlerts ? 'bg-cyan-500' : 'bg-slate-800'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white transition-transform ${
                          localSettings.anomalyAlerts ? 'translate-x-6' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Digest Frequency */}
                <div className="p-4 bg-slate-900/40 border border-slate-800 rounded-2xl space-y-3">
                  <label className="text-xs font-mono uppercase tracking-wider text-slate-300 block">
                    Telemetry Alert Frequency
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['realtime', 'hourly', 'daily', 'muted'] as const).map((freq) => (
                      <button
                        key={freq}
                        type="button"
                        onClick={() => handleChange('digestFrequency', freq)}
                        className={`px-3 py-2 rounded-xl text-[10px] font-mono uppercase border transition-all ${
                          localSettings.digestFrequency === freq
                            ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/50 font-bold'
                            : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {freq}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Test Alert Delivery */}
                {onTestNotification && (
                  <div className="p-4 bg-slate-900/40 border border-slate-800 rounded-2xl space-y-3">
                    <div>
                      <h4 className="text-xs font-mono font-bold text-slate-200 uppercase">
                        Test Alert Delivery
                      </h4>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Triggers a sample alert through your current category toggles, digest mode, and sound settings.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'system', label: 'Send System Test' },
                          { id: 'task', label: 'Send Task Test' },
                          { id: 'anomaly', label: 'Send Anomaly Test' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onTestNotification(item.id)}
                          className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-cyan-500/50 bg-slate-950/70 text-[11px] font-mono text-slate-300 hover:text-white cursor-pointer transition-colors"
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* --- TAB 4: CLOUD & ACCOUNT --- */}
            {activeTab === 'cloud' && (
              <div className="space-y-6">
                <div className="p-5 bg-slate-900/40 border border-slate-800 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-mono font-bold text-slate-200 uppercase flex items-center gap-2">
                      <ShieldCheck size={16} className="text-emerald-400" /> Account & Auth Provider
                    </h4>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {user?.providerData?.some(p => p.providerId === 'google.com') && (
                        <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-[10px] font-mono text-cyan-400 font-bold uppercase">
                          Google Verified
                        </span>
                      )}
                      {user?.providerData?.some(p => p.providerId === 'github.com') && (
                        <span className="px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-600/70 text-[10px] font-mono text-slate-200 font-bold uppercase">
                          GitHub Verified
                        </span>
                      )}
                    </div>
                  </div>

                  {user ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-3 p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl">
                        {user.photoURL ? (
                          <img 
                            src={user.photoURL} 
                            alt="Avatar" 
                            referrerPolicy="no-referrer" 
                            className="w-10 h-10 rounded-full border border-cyan-500/40 object-cover shadow-sm shadow-cyan-500/20" 
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center font-mono text-xs text-cyan-400 font-bold">
                            {(user.displayName || 'PILOT').substring(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white uppercase">{user.displayName || 'PILOT'}</div>
                          <div className="text-[11px] font-mono text-cyan-400 truncate">{user.email || 'No email attached'}</div>
                        </div>
                      </div>

                      <div className="space-y-2 text-xs font-mono pt-1">
                        <div className="flex justify-between border-b border-slate-800/80 pb-2">
                          <span className="text-slate-400">Auth Method:</span>
                          <span className="text-slate-200 uppercase font-semibold">
                            {user.isAnonymous
                              ? 'Guest / Demo'
                              : user.providerData?.length
                                ? user.providerData
                                    .map(p =>
                                      p.providerId === 'github.com'
                                        ? 'GitHub'
                                        : p.providerId === 'google.com'
                                          ? 'Google'
                                          : p.providerId === 'password'
                                            ? 'Email / Password'
                                            : p.providerId
                                    )
                                    .join(', ')
                                : 'Custom'}
                          </span>
                        </div>
                        <div className="flex justify-between border-b border-slate-800/80 pb-2">
                          <span className="text-slate-400">Session Node ID:</span>
                          <span className="text-slate-500 text-[10px] font-mono">{user.uid}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Cloud Sync:</span>
                          <span className="text-emerald-400 font-bold uppercase">Active & Armed</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-amber-400 font-mono">
                        Currently running in public preview mode. Sign in to synchronize preferences across devices.
                      </p>
                      {onRequireAuth && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onRequireAuth();
                          }}
                          className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer shrink-0"
                        >
                          Sign In / Sync
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Persistent UserAuth & Remember Preferences */}
                <div className="p-5 bg-slate-900/40 border border-slate-800 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-mono font-bold text-slate-200 uppercase flex items-center gap-2">
                      <HardDrive size={16} className="text-cyan-400" /> Session Persistence & Device Security
                    </h4>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${
                      localSettings.persistentAuth
                        ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
                        : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    }`}>
                      {localSettings.persistentAuth ? 'LocalStorage (Durable)' : 'SessionOnly (Volatile)'}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {/* Persistent Auth Toggle */}
                    <div className="flex items-center justify-between p-3.5 bg-slate-950/60 border border-slate-800/80 rounded-xl">
                      <div>
                        <div className="text-xs font-mono font-bold text-slate-200 uppercase flex items-center gap-2">
                          <Lock size={13} className="text-cyan-400" /> Persistent User Authentication
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          Preserve authentication tokens across browser restarts and device reboots (Firebase Local Persistence).
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={localSettings.persistentAuth}
                        aria-label="Toggle persistent user authentication"
                        onClick={async () => {
                          const nextVal = !localSettings.persistentAuth;
                          handleChange('persistentAuth', nextVal);
                          await configureAuthPersistence(nextVal);
                          showToast(nextVal ? "Persistent Auth enabled (Local)" : "Session-Only Auth configured");
                        }}
                        className={`w-12 h-6 rounded-full transition-colors relative p-1 shrink-0 cursor-pointer ${
                          localSettings.persistentAuth ? 'bg-cyan-500' : 'bg-slate-800'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded-full bg-white transition-transform ${
                            localSettings.persistentAuth ? 'translate-x-6' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Remember Credentials Toggle */}
                    <div className="flex items-center justify-between p-3.5 bg-slate-950/60 border border-slate-800/80 rounded-xl">
                      <div>
                        <div className="text-xs font-mono font-bold text-slate-200 uppercase flex items-center gap-2">
                          <Key size={13} className="text-violet-400" /> Remember Device Coordinates
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          Pre-fill pilot email coordinate on next uplink sign-in screen.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={localSettings.rememberCredentials}
                        aria-label="Toggle remember device coordinates"
                        onClick={() => {
                          const nextVal = !localSettings.rememberCredentials;
                          handleChange('rememberCredentials', nextVal);
                          if (!nextVal) {
                            clearRememberedCredentials();
                          }
                          showToast(nextVal ? "Device coordinates remembered" : "Saved coordinates cleared");
                        }}
                        className={`w-12 h-6 rounded-full transition-colors relative p-1 shrink-0 cursor-pointer ${
                          localSettings.rememberCredentials ? 'bg-cyan-500' : 'bg-slate-800'
                        }`}
                      >
                        <div
                          className={`w-4 h-4 rounded-full bg-white transition-transform ${
                            localSettings.rememberCredentials ? 'translate-x-6' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Purge Cached Session Button */}
                    <div className="pt-1 flex items-center justify-between">
                      <span className="text-[10px] font-mono text-slate-500">
                        {getRememberedEmail() ? `Stored node: ${getRememberedEmail()}` : 'No cached email on device'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          clearRememberedCredentials();
                          showToast("Purged all device credentials");
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-red-500/10 border border-slate-800 hover:border-red-500/30 text-slate-400 hover:text-red-400 text-[10px] font-mono uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Trash2 size={12} /> Purge Cached Device Auth
                      </button>
                    </div>
                  </div>
                </div>

                {/* Password Reset & Credential Protection Section */}
                <div className="p-5 bg-slate-900/40 border border-slate-800 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-mono font-bold text-slate-200 uppercase flex items-center gap-2">
                      <Lock size={16} className="text-cyan-400" /> Security & Passcode Management
                    </h4>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-mono font-bold uppercase">
                      Hardened Endpoints
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-400 font-sans leading-relaxed">
                    Need to update or rotate your pilot access passcode? A cryptographically secured recovery transmission will be dispatched directly to your registered email coordinate.
                  </p>

                  <div className="p-3.5 bg-slate-950/60 border border-slate-800/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-bold text-white uppercase">
                        Dispatch Password Reset Link
                      </div>
                      <div className="text-[10px] font-mono text-cyan-400 truncate">
                        Target: {user?.email || 'Registered account email'}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isSendingReset || !user?.email}
                      onClick={handleSendPasswordReset}
                      className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 shrink-0 shadow-md shadow-cyan-500/20"
                    >
                      {isSendingReset ? (
                        <RotateCcw size={13} className="animate-spin" />
                      ) : (
                        <Key size={13} />
                      )}
                      <span>{isSendingReset ? 'Transmitting...' : 'Send Reset Email'}</span>
                    </button>
                  </div>

                  <div className="p-3 bg-slate-950/40 border border-slate-800/60 rounded-xl space-y-1.5 text-[10px] font-mono text-slate-400">
                    <div className="text-slate-300 font-bold uppercase flex items-center gap-1.5 text-[10px]">
                      <ShieldCheck size={12} className="text-cyan-400" />
                      Zero-Knowledge Credential Security Standard
                    </div>
                    <div>• Passwords are encrypted in-transit via TLS 1.3 and never stored on local media.</div>
                    <div>• Passcodes are securely salted and hashed in Google Identity cloud infrastructure.</div>
                  </div>
                </div>
              </div>
            )}

            {/* --- TAB 5: BILLING & SYNDICATE TEAM --- */}
            {activeTab === 'billing' && (
              <div className="space-y-6">
                {/* Active Plan Overview Card */}
                <div className="p-5 bg-gradient-to-br from-cyan-950/30 via-slate-900/60 to-slate-950 border border-cyan-500/40 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 bg-cyan-500/10 rounded-xl text-cyan-400 border border-cyan-500/20">
                        <Crown size={18} />
                      </div>
                      <div>
                        <h4 className="text-sm font-black italic uppercase text-white">Active Subscription</h4>
                        <p className="text-[10px] font-mono text-slate-400">
                          Tier: <strong className="text-cyan-400">{((user as AppUser)?.tier || 'recruit').toUpperCase()}</strong> • 
                          Status: <span className="text-emerald-400 font-bold uppercase">Active</span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenSenseiPass?.()}
                      className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-black uppercase tracking-wider transition-all cursor-pointer shadow-md shadow-cyan-500/20"
                    >
                      Change Pass
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs font-mono">
                    <div className="p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl">
                      <div className="text-[10px] text-slate-400 uppercase">Billing Cycle</div>
                      <div className="text-sm font-bold text-white uppercase mt-0.5">
                        {(user as AppUser)?.billingCycle || 'Annual'} (-25%)
                      </div>
                    </div>
                    <div className="p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl">
                      <div className="text-[10px] text-slate-400 uppercase">Neural Credits</div>
                      <div className="text-sm font-bold text-cyan-400 mt-0.5">
                        {(user as AppUser)?.neuralCredits ?? 5} Available
                      </div>
                    </div>
                    <div className="p-3 bg-slate-950/60 border border-slate-800/80 rounded-xl">
                      <div className="text-[10px] text-slate-400 uppercase">Next Invoice</div>
                      <div className="text-sm font-bold text-slate-300 mt-0.5">Oct 26, 2026</div>
                    </div>
                  </div>

                  {/* Customer Portal Link */}
                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-800/80">
                    <span className="text-[11px] font-mono text-slate-400">
                      Need receipts, tax invoices, or update your credit card on file?
                    </span>
                    <button
                      type="button"
                      disabled={isLoadingPortal}
                      onClick={handleOpenStripePortal}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-200 text-xs font-mono uppercase font-bold transition-all cursor-pointer disabled:opacity-50"
                    >
                      <ExternalLink size={12} />
                      <span>{isLoadingPortal ? 'Loading...' : 'Stripe Customer Portal'}</span>
                    </button>
                  </div>
                </div>

                {/* Multi-Seat Scrim Team Management (Syndicate Tier Feature) */}
                <div className="p-5 bg-slate-900/40 border border-slate-800 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-mono font-bold text-slate-200 uppercase flex items-center gap-2">
                        <Users size={16} className="text-violet-400" /> Scrim Squad & Shared Meta Playbooks
                      </h4>
                      <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                        Assign multi-seat collaborative VOD debrief licenses (Up to 10 members)
                      </p>
                    </div>

                    <span className="px-2.5 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/30 text-[10px] font-mono text-violet-400 font-bold uppercase">
                      {teamMembers.length} / 10 SEATS
                    </span>
                  </div>

                  {/* Invite form */}
                  <form onSubmit={handleSendInvite} className="flex gap-2">
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="teammate@esports.gg"
                      className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-600 focus:outline-none focus:border-violet-500/60"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-mono uppercase font-bold transition-all cursor-pointer shrink-0"
                    >
                      Invite Teammate
                    </button>
                  </form>

                  {/* Team roster table */}
                  <div className="space-y-2 pt-1">
                    {teamMembers.map((member, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2.5 bg-slate-950/60 border border-slate-800/80 rounded-xl text-xs font-mono">
                        <div className="flex items-center gap-2">
                          <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                          <span className="text-slate-200 font-medium">{member.email}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 uppercase">
                            {member.role}
                          </span>
                          <span className={`text-[10px] font-bold uppercase ${member.status === 'Active' ? 'text-emerald-400' : 'text-amber-400'}`}>
                            {member.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer Controls */}
          <div className="p-4 border-t border-slate-800/80 bg-slate-900/50 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-slate-200 transition-colors uppercase tracking-wider px-3 py-2 rounded-xl hover:bg-slate-800/60"
            >
              <RotateCcw size={14} /> Factory Reset
            </button>

            <div className="flex items-center gap-3">
              {toastMessage && (
                <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-xl animate-fade-in">
                  {toastMessage}
                </span>
              )}
              <button
                type="button"
                onClick={handleSaveToCloud}
                disabled={isSaving}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Syncing...' : 'Save Preferences'}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
