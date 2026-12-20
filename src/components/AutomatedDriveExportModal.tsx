import React, { useState, useEffect } from 'react';
import {
  Clock,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  Crown,
  Sparkles,
  RefreshCw,
  ExternalLink,
  Download,
  X,
  ArrowRight,
  Check,
  Calendar,
  Lock,
  Layers,
  Folder,
  FileSpreadsheet,
  BookmarkPlus,
  Trash2,
  Zap,
  FileJson
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  TrainingTask,
  ClinicMarker,
  Entity,
  UserSubscriptionTier,
  ExportFrequency,
  ExportDatasetScope,
  AutomatedDriveExportConfig,
  DriveExportLogItem,
  DriveExportPreset
} from '../types';
import {
  googleSignInWithDrive,
  getCachedDriveToken
} from '../lib/googleDrive';
import {
  getFrequencyReadable,
  getNextScheduledExportDate,
  formatTimeUntilNextExport,
  executeTaskDriveExport,
  executeTelemetryJsonDriveBackup,
  generateTasksCSVContent,
  applyPresetToExportConfig,
  getDatasetScopeLabel
} from '../lib/taskExportUtils';

interface AutomatedDriveExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  userTier: UserSubscriptionTier;
  tasks: TrainingTask[];
  clinicMarkers?: ClinicMarker[];
  entities?: Entity[];
  config: AutomatedDriveExportConfig;
  onUpdateConfig: (updated: AutomatedDriveExportConfig) => void;
  presets: DriveExportPreset[];
  onSaveCustomPreset: (preset: Omit<DriveExportPreset, 'id' | 'isBuiltIn' | 'createdAt'>) => DriveExportPreset;
  onDeleteCustomPreset: (presetId: string) => void;
  exportHistory: DriveExportLogItem[];
  onAddHistoryItem: (item: DriveExportLogItem) => void;
  onClearHistory: () => void;
  onOpenSenseiPass: () => void;
  onShowNotification?: (msg: string) => void;
}

export const AutomatedDriveExportModal: React.FC<AutomatedDriveExportModalProps> = ({
  isOpen,
  onClose,
  userTier,
  tasks,
  clinicMarkers = [],
  entities = [],
  config,
  onUpdateConfig,
  presets,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  exportHistory,
  onAddHistoryItem,
  onClearHistory,
  onOpenSenseiPass,
  onShowNotification
}) => {
  const [driveTokenState, setDriveTokenState] = useState<string | null>(() => getCachedDriveToken());
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isRunningExport, setIsRunningExport] = useState(false);
  const [isRunningJsonBackup, setIsRunningJsonBackup] = useState(false);
  const [runningPresetId, setRunningPresetId] = useState<string | null>(null);
  const [isSavingPreset, setIsSavingPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetDesc, setNewPresetDesc] = useState('');
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string; link?: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const driveToken = driveTokenState || getCachedDriveToken();
  const isEligibleTier = userTier === 'pro' || userTier === 'syndicate';
  const activePreset = presets.find(p => p.id === config.activePresetId);

  const handleConnectDrive = async (): Promise<string | null> => {
    setIsAuthenticating(true);
    setStatusMessage(null);
    try {
      const res = await googleSignInWithDrive();
      setDriveTokenState(res.accessToken);
      setStatusMessage({
        type: 'success',
        text: 'Google Drive connected successfully! Cloud exports are now fully operational.'
      });
      onShowNotification?.('Google Drive linked to Sensei automated sync.');
      return res.accessToken;
    } catch (err: unknown) {
      console.error("Google Drive connection error:", err);
      const errMsg = err instanceof Error ? err.message : 'Google Drive authentication was canceled or failed.';
      setStatusMessage({
        type: 'error',
        text: errMsg
      });
      return null;
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleToggleEnable = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isEligibleTier) {
      onOpenSenseiPass();
      return;
    }
    const enabled = e.target.checked;
    onUpdateConfig({
      ...config,
      enabled,
      lastExportStatus: enabled ? 'idle' : config.lastExportStatus
    });
    if (enabled && !driveToken) {
      setStatusMessage({
        type: 'info',
        text: 'Automated exports activated! Remember to link Google Drive below for automatic cloud delivery.'
      });
    }
  };

  const handleSelectFrequency = (freq: ExportFrequency) => {
    onUpdateConfig({
      ...config,
      activePresetId: undefined,
      frequency: freq
    });
  };

  const handleApplyPreset = (preset: DriveExportPreset) => {
    const updated = applyPresetToExportConfig(config, preset);
    onUpdateConfig(updated);
    setStatusMessage({
      type: 'info',
      text: `Applied preset "${preset.name}" (${getFrequencyReadable(preset.frequency)} • Folder: ${preset.destinationFolder}).`
    });
    onShowNotification?.(`Export preset "${preset.name}" applied.`);
  };

  const handleQuickBackupPreset = async (preset: DriveExportPreset) => {
    let activeToken = driveToken || getCachedDriveToken();
    if (!activeToken) {
      activeToken = await handleConnectDrive();
      if (!activeToken) return;
    }

    const updatedConfig = applyPresetToExportConfig(config, preset);
    onUpdateConfig(updatedConfig);

    setRunningPresetId(preset.id);
    setIsRunningExport(true);
    setStatusMessage(null);

    try {
      const result = await executeTaskDriveExport(
        tasks,
        updatedConfig,
        activeToken,
        'quick_preset',
        {
          clinicMarkers,
          entities,
          presetName: preset.name
        }
      );

      onAddHistoryItem(result.logItem);

      if (result.success) {
        onUpdateConfig({
          ...updatedConfig,
          lastExportAt: result.logItem.timestamp,
          lastExportStatus: 'success',
          lastExportFileName: result.logItem.fileName,
          lastExportFileId: result.logItem.fileId,
          lastExportWebViewLink: result.logItem.webViewLink,
          totalExportRuns: (config.totalExportRuns || 0) + 1
        });

        setStatusMessage({
          type: 'success',
          text: `Quick backup "${result.logItem.fileName}" synced to Drive folder "${preset.destinationFolder}"!`,
          link: result.logItem.webViewLink
        });
        onShowNotification?.(`Uploaded "${result.logItem.fileName}" via ${preset.name} preset.`);
      } else {
        onUpdateConfig({
          ...updatedConfig,
          lastExportStatus: 'failed'
        });
        setStatusMessage({
          type: 'error',
          text: result.error || 'Quick backup failed. Check Google Drive permissions.'
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Quick backup execution failed';
      setStatusMessage({
        type: 'error',
        text: msg
      });
    } finally {
      setIsRunningExport(false);
      setRunningPresetId(null);
    }
  };

  const handleSavePresetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newPresetName.trim();
    if (!trimmedName) return;

    const saved = onSaveCustomPreset({
      name: trimmedName,
      description: newPresetDesc.trim() || `${getDatasetScopeLabel(config.datasetScope)} • ${getFrequencyReadable(config.frequency)}`,
      badge: 'Custom',
      frequency: config.frequency,
      includeCompleted: config.includeCompleted,
      includeSyncEfficiency: config.includeSyncEfficiency,
      autoUploadToDrive: config.autoUploadToDrive,
      destinationFolder: config.destinationFolder.trim() || 'Buddy_Sensei_Backups/Custom',
      fileNamePrefix: config.fileNamePrefix?.trim() || 'Sensei_Custom_Backup',
      datasetScope: config.datasetScope || 'tasks',
    });

    onUpdateConfig({
      ...config,
      activePresetId: saved.id,
    });
    setNewPresetName('');
    setNewPresetDesc('');
    setIsSavingPreset(false);
    setStatusMessage({
      type: 'success',
      text: `Saved custom preset "${saved.name}" for 1-click Google Drive backups.`
    });
    onShowNotification?.(`Saved export preset "${saved.name}".`);
  };

  const handleTriggerExportNow = async () => {
    let activeToken = driveToken || getCachedDriveToken();
    if (!activeToken) {
      activeToken = await handleConnectDrive();
      if (!activeToken) return;
    }

    setIsRunningExport(true);
    setStatusMessage(null);

    try {
      const result = await executeTaskDriveExport(
        tasks,
        config,
        activeToken,
        'manual_test',
        {
          clinicMarkers,
          entities,
          presetName: activePreset?.name || 'Custom Configuration'
        }
      );

      onAddHistoryItem(result.logItem);

      if (result.success) {
        onUpdateConfig({
          ...config,
          lastExportAt: result.logItem.timestamp,
          lastExportStatus: 'success',
          lastExportFileName: result.logItem.fileName,
          lastExportFileId: result.logItem.fileId,
          lastExportWebViewLink: result.logItem.webViewLink,
          totalExportRuns: (config.totalExportRuns || 0) + 1
        });

        setStatusMessage({
          type: 'success',
          text: `Export executed successfully! "${result.logItem.fileName}" is synced to Google Drive.`,
          link: result.logItem.webViewLink
        });
        onShowNotification?.(`Uploaded "${result.logItem.fileName}" to Google Drive.`);
      } else {
        onUpdateConfig({
          ...config,
          lastExportStatus: 'failed'
        });
        setStatusMessage({
          type: 'error',
          text: result.error || 'Export failed. Check Google Drive permissions.'
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Execution failed';
      setStatusMessage({
        type: 'error',
        text: msg
      });
    } finally {
      setIsRunningExport(false);
    }
  };

  const handleInstantJsonBackup = async () => {
    let activeToken = driveToken || getCachedDriveToken();
    if (!activeToken) {
      activeToken = await handleConnectDrive();
      if (!activeToken) return;
    }

    setIsRunningJsonBackup(true);
    setStatusMessage(null);

    try {
      const result = await executeTelemetryJsonDriveBackup(
        tasks,
        clinicMarkers,
        config,
        activeToken
      );

      onAddHistoryItem(result.logItem);

      if (result.success) {
        onUpdateConfig({
          ...config,
          lastExportAt: result.logItem.timestamp,
          lastExportStatus: 'success',
          lastExportFileName: result.logItem.fileName,
          lastExportFileId: result.logItem.fileId,
          lastExportWebViewLink: result.logItem.webViewLink,
          totalExportRuns: (config.totalExportRuns || 0) + 1
        });

        setStatusMessage({
          type: 'success',
          text: `JSON backup "${result.logItem.fileName}" (${tasks.length} tasks, ${clinicMarkers.length} clinic markers) saved to Google Drive!`,
          link: result.logItem.webViewLink
        });
        onShowNotification?.(`Saved JSON backup "${result.logItem.fileName}" to Google Drive.`);
      } else {
        onUpdateConfig({
          ...config,
          lastExportStatus: 'failed'
        });
        setStatusMessage({
          type: 'error',
          text: result.error || 'JSON backup failed. Check Google Drive permissions.'
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'JSON backup execution failed';
      setStatusMessage({
        type: 'error',
        text: msg
      });
    } finally {
      setIsRunningJsonBackup(false);
    }
  };

  const handleDownloadCsvLocally = () => {
    const csvContent = generateTasksCSVContent(tasks, {
      includeCompleted: config.includeCompleted,
      includeSyncEfficiency: config.includeSyncEfficiency,
      datasetScope: config.datasetScope || 'tasks',
      clinicMarkers,
      entities,
    });
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const prefix = (config.fileNamePrefix || 'Sensei_Training_Progress').replace(/[^a-zA-Z0-9_-]+/g, '_');
    link.setAttribute('href', url);
    link.setAttribute('download', `${prefix}_${timestamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowNotification?.('Downloaded CSV snapshot locally.');
  };

  const nextRunDate = getNextScheduledExportDate(config.lastExportAt, config.frequency);
  const timeUntilNext = formatTimeUntilNextExport(nextRunDate);

  const frequencies: Array<{ id: ExportFrequency; title: string; subtitle: string }> = [
    { id: '15m', title: 'Every 15m', subtitle: 'Active scrim logging' },
    { id: '1h', title: 'Every 1 Hour', subtitle: 'Standard training' },
    { id: '6h', title: 'Every 6 Hours', subtitle: 'Session checkpoints' },
    { id: '12h', title: 'Every 12 Hours', subtitle: 'Bi-daily progress' },
    { id: '24h', title: 'Daily (24h)', subtitle: 'Nightly archive' },
    { id: 'weekly', title: 'Weekly', subtitle: 'Sunday match digest' }
  ];

  const scopes: Array<{ id: ExportDatasetScope; label: string; desc: string }> = [
    { id: 'tasks', label: 'Training Tasks', desc: `${tasks.length} objectives` },
    { id: 'tasks_and_clinic', label: 'Tasks + Clinic VOD', desc: `${tasks.length + clinicMarkers.length} records` },
    { id: 'full_telemetry', label: 'Full Telemetry', desc: `${tasks.length + clinicMarkers.length + entities.length} records` },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="automated-export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="relative w-full max-w-3xl bg-slate-950 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-6 flex flex-col"
      >
        {/* Glow ambient header */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-24 bg-gradient-to-b from-cyan-500/20 via-blue-500/10 to-transparent blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div className="relative px-6 py-5 border-b border-slate-900 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 p-0.5 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
                <HardDrive size={18} className="text-cyan-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="automated-export-modal-title" className="text-lg font-black italic uppercase tracking-tight text-white">
                  Automated Drive CSV Presets & Sync
                </h3>
                {isEligibleTier ? (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 flex items-center gap-1">
                    <Sparkles size={10} />
                    {userTier.toUpperCase()} PASS
                  </span>
                ) : (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center gap-1">
                    <Lock size={10} />
                    QUICK BACKUP READY
                  </span>
                )}
              </div>
              <p className="text-xs font-mono text-slate-400 uppercase tracking-wider">
                1-click preset CSV backups & scheduled telemetry snapshots synced directly to Google Drive
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close automated exports modal"
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-900 rounded-xl transition-all cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Status Alert Banner */}
        <AnimatePresence>
          {statusMessage && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`px-6 py-3 border-b flex items-center justify-between text-xs font-mono ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                  : statusMessage.type === 'error'
                  ? 'bg-rose-950/40 border-rose-500/30 text-rose-300'
                  : 'bg-cyan-950/40 border-cyan-500/30 text-cyan-300'
              }`}
            >
              <div className="flex items-center gap-2">
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle size={15} className="text-amber-400 shrink-0" />
                )}
                <span>{statusMessage.text}</span>
              </div>
              <div className="flex items-center gap-3">
                {statusMessage.link && (
                  <a
                    href={statusMessage.link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] underline text-cyan-300 hover:text-cyan-100 font-bold"
                  >
                    <span>View in Drive</span>
                    <ExternalLink size={11} />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setStatusMessage(null)}
                  aria-label="Dismiss status message"
                  className="opacity-60 hover:opacity-100 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* QUICK ACTION: INSTANT JSON BACKUP (TASKS + CLINIC MARKERS) */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-violet-950/35 via-slate-900/80 to-cyan-950/35 border border-violet-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2.5 rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-300 shrink-0">
                <FileJson size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-xs font-mono font-bold text-white uppercase tracking-wide">
                    Quick Action: Instant JSON Backup
                  </h4>
                  <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-500/30 text-violet-300">
                    {tasks.length} Tasks • {clinicMarkers.length} Markers
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                  Instantly snapshot your current training task list &amp; clinic VOD markers as JSON to Google Drive
                </p>
              </div>
            </div>

            <button
              id="btn-quick-json-backup-drive"
              type="button"
              onClick={handleInstantJsonBackup}
              disabled={isRunningExport || isRunningJsonBackup}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-500 hover:from-violet-400 hover:to-cyan-400 text-slate-950 font-mono text-xs font-black uppercase tracking-wider shadow-md shadow-violet-500/20 flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-50 transition-all"
            >
              {isRunningJsonBackup ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>Saving JSON...</span>
                </>
              ) : (
                <>
                  <FileJson size={14} />
                  <span>Save JSON Backup</span>
                </>
              )}
            </button>
          </div>

          {/* PRESET CONFIGURATIONS FOR QUICK CSV BACKUPS */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-mono font-bold text-white uppercase flex items-center gap-2">
                  <Layers size={15} className="text-cyan-400" />
                  Export Preset Configurations
                </h4>
                <p className="text-xs font-mono text-slate-400 mt-0.5">
                  Apply a preset schedule or trigger an instant CSV backup directly to its Google Drive folder
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsSavingPreset(prev => !prev)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/40 text-cyan-300 text-[11px] font-mono font-bold uppercase flex items-center gap-1.5 shrink-0 cursor-pointer transition-all"
              >
                <BookmarkPlus size={13} />
                <span>{isSavingPreset ? 'Cancel Save' : 'Save Current as Preset'}</span>
              </button>
            </div>

            {/* Inline Save Custom Preset Form */}
            <AnimatePresence>
              {isSavingPreset && (
                <motion.form
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  onSubmit={handleSavePresetSubmit}
                  className="p-4 rounded-xl bg-slate-950/90 border border-cyan-500/30 space-y-3 overflow-hidden"
                >
                  <div className="text-[11px] font-mono uppercase text-cyan-300 font-bold">
                    Save Current Settings as Reusable Preset
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      placeholder="Preset name (e.g. Scrim Night Backup)"
                      required
                      maxLength={50}
                      className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                    <input
                      type="text"
                      value={newPresetDesc}
                      onChange={(e) => setNewPresetDesc(e.target.value)}
                      placeholder="Short description (optional)"
                      maxLength={100}
                      className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                    <span>
                      Captures: {getFrequencyReadable(config.frequency)} • {getDatasetScopeLabel(config.datasetScope)} • /{config.destinationFolder || 'Drive Root'}
                    </span>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold uppercase cursor-pointer"
                    >
                      Save Preset
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Presets Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {presets.map((preset) => {
                const isActive = config.activePresetId === preset.id;
                const isRunningThis = isRunningExport && runningPresetId === preset.id;

                return (
                  <div
                    key={preset.id}
                    className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                      isActive
                        ? 'bg-cyan-500/10 border-cyan-500/60 shadow-sm shadow-cyan-500/10'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`text-xs font-mono font-bold truncate ${isActive ? 'text-cyan-300' : 'text-white'}`}>
                            {preset.name}
                          </span>
                          {preset.badge && (
                            <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full uppercase font-bold shrink-0 ${
                              preset.isBuiltIn
                                ? 'bg-slate-800 text-cyan-300 border border-slate-700'
                                : 'bg-violet-500/20 text-violet-300 border border-violet-500/30'
                            }`}>
                              {preset.badge}
                            </span>
                          )}
                        </div>
                        {!preset.isBuiltIn && (
                          <button
                            type="button"
                            onClick={() => onDeleteCustomPreset(preset.id)}
                            aria-label={`Delete preset ${preset.name}`}
                            className="p-1 text-slate-500 hover:text-rose-400 rounded-lg cursor-pointer shrink-0"
                            title="Delete custom preset"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                        {preset.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-mono text-slate-400">
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                          {preset.frequency}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-300">
                          {getDatasetScopeLabel(preset.datasetScope)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400 truncate max-w-[160px]" title={preset.destinationFolder}>
                          /{preset.destinationFolder}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-800/70">
                      <button
                        type="button"
                        onClick={() => handleApplyPreset(preset)}
                        className={`flex-1 px-2.5 py-1.5 rounded-xl text-[10px] font-mono font-bold uppercase transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          isActive
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                        }`}
                      >
                        {isActive ? <Check size={11} /> : null}
                        <span>{isActive ? 'Applied' : 'Apply Config'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRunningExport || isRunningJsonBackup}
                        onClick={() => handleQuickBackupPreset(preset)}
                        className="flex-1 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 text-[10px] font-mono font-black uppercase transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1 shadow-sm"
                      >
                        {isRunningThis ? (
                          <>
                            <RefreshCw size={11} className="animate-spin" />
                            <span>Syncing...</span>
                          </>
                        ) : (
                          <>
                            <Zap size={11} />
                            <span>Quick Backup</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* TIER GATE CALLOUT (if Recruit, for background schedule automation) */}
          {!isEligibleTier && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-cyan-950/50 via-slate-900 to-amber-950/30 border border-cyan-500/30 relative overflow-hidden shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Crown size={16} className="text-cyan-400" />
                    <h4 className="text-xs font-black italic uppercase text-white tracking-wide">
                      Background Auto-Scheduler: Sensei Pro & Syndicate
                    </h4>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    1-click Quick CSV Backups above work immediately. Upgrade to unlock hands-free background timer intervals (15m to Weekly).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSenseiPass();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-mono text-[11px] font-bold uppercase tracking-wider shadow-lg shadow-cyan-500/25 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <span>Upgrade Pass</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>
          )}

          {/* AUTOMATION TOGGLE & CUSTOM PARAMETERS */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-sm font-mono font-bold text-white uppercase flex items-center gap-2">
                  <Calendar size={15} className="text-cyan-400" />
                  Scheduled CSV Automation
                </label>
                <p className="text-xs font-mono text-slate-400 mt-0.5">
                  Continuously export training objectives & telemetry metrics to Google Drive
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enabled}
                  onChange={handleToggleEnable}
                  disabled={!isEligibleTier}
                  className="sr-only peer"
                />
                <div className={`w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all ${
                  isEligibleTier ? 'peer-checked:bg-cyan-500 cursor-pointer' : 'opacity-40 cursor-not-allowed'
                }`}></div>
              </label>
            </div>

            {/* Next Scheduled Export Indicator */}
            {config.enabled && isEligibleTier && (
              <div className="p-3 bg-cyan-950/40 border border-cyan-500/30 rounded-xl flex items-center justify-between text-xs font-mono">
                <div className="flex items-center gap-2 text-cyan-300">
                  <Clock size={14} className="animate-spin text-cyan-400" style={{ animationDuration: '6s' }} />
                  <span>Next Automated Export:</span>
                  <strong className="text-white">{timeUntilNext}</strong>
                  <span className="text-slate-400">({nextRunDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})</span>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase font-bold">
                  ACTIVE
                </span>
              </div>
            )}

            {/* Dataset Scope & Target Drive Folder / File Prefix */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5">
                  <Folder size={12} className="text-cyan-400" />
                  Drive Destination Folder
                </label>
                <input
                  type="text"
                  value={config.destinationFolder}
                  onChange={(e) => onUpdateConfig({
                    ...config,
                    activePresetId: undefined,
                    destinationFolder: e.target.value
                  })}
                  placeholder="Buddy_Sensei_Backups/Hourly_Sync"
                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500/60 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-1.5">
                  <FileSpreadsheet size={12} className="text-cyan-400" />
                  CSV Filename Prefix
                </label>
                <input
                  type="text"
                  value={config.fileNamePrefix || 'Sensei_Training_Progress'}
                  onChange={(e) => onUpdateConfig({
                    ...config,
                    activePresetId: undefined,
                    fileNamePrefix: e.target.value
                  })}
                  placeholder="Sensei_Training_Progress"
                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500/60 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none"
                />
              </div>
            </div>

            {/* Dataset Scope Picker */}
            <div className="space-y-2 pt-1">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                CSV Dataset Scope:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {scopes.map(s => {
                  const selected = (config.datasetScope || 'tasks') === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onUpdateConfig({
                        ...config,
                        activePresetId: undefined,
                        datasetScope: s.id
                      })}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'bg-cyan-500/15 border-cyan-500/60'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className={`text-xs font-mono font-bold ${selected ? 'text-cyan-300' : 'text-slate-300'}`}>
                        {s.label}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">{s.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Frequency Selection */}
            <div className="space-y-2 pt-1">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Export Cadence / Interval:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {frequencies.map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => handleSelectFrequency(f.id)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      config.frequency === f.id
                        ? 'bg-cyan-500/15 border-cyan-500/60 shadow-sm'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-mono font-bold ${config.frequency === f.id ? 'text-cyan-300' : 'text-slate-300'}`}>
                        {f.title}
                      </span>
                      {config.frequency === f.id && (
                        <CheckCircle2 size={13} className="text-cyan-400" />
                      )}
                    </div>
                    <p className="text-[10px] font-mono text-slate-400 mt-1 line-clamp-1">
                      {f.subtitle}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Data Options */}
            <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-4 text-xs font-mono text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.includeCompleted}
                  onChange={(e) => onUpdateConfig({
                    ...config,
                    activePresetId: undefined,
                    includeCompleted: e.target.checked
                  })}
                  className="rounded bg-slate-800 border-slate-700 text-cyan-500 focus:ring-0"
                />
                <span>Include completed tasks (100%)</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.includeSyncEfficiency}
                  onChange={(e) => onUpdateConfig({
                    ...config,
                    activePresetId: undefined,
                    includeSyncEfficiency: e.target.checked
                  })}
                  className="rounded bg-slate-800 border-slate-700 text-cyan-500 focus:ring-0"
                />
                <span>Include Sync Velocity columns</span>
              </label>
            </div>
          </div>

          {/* GOOGLE DRIVE CONNECTION STATUS */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-cyan-400">
                <HardDrive size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-white uppercase">Google Drive Link:</span>
                  {driveToken ? (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold uppercase">
                      Connected
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-bold uppercase">
                      Not Linked
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                  {driveToken
                    ? `OAuth token verified. Files will upload to "${config.destinationFolder || 'Drive Root'}".`
                    : "Connect your Google account to authorize direct CSV uploads into Drive folders."}
                </p>
              </div>
            </div>

            {!driveToken ? (
              <button
                type="button"
                onClick={handleConnectDrive}
                disabled={isAuthenticating}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white font-mono text-xs font-bold uppercase rounded-xl transition-all border border-slate-700 hover:border-cyan-500/40 flex items-center gap-2 shrink-0 cursor-pointer"
              >
                <HardDrive size={13} className="text-cyan-400" />
                <span>{isAuthenticating ? "Connecting..." : "Connect Google Drive"}</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleConnectDrive}
                  className="px-2.5 py-1.5 text-[11px] font-mono text-slate-400 hover:text-white bg-slate-950 border border-slate-800 rounded-lg hover:border-slate-700 transition-all cursor-pointer"
                >
                  Re-Authenticate
                </button>
              </div>
            )}
          </div>

          {/* ACTION BUTTONS: RUN NOW & LOCAL DOWNLOAD */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
            <button
              id="btn-run-drive-export-now"
              type="button"
              onClick={handleTriggerExportNow}
              disabled={isRunningExport || isRunningJsonBackup}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl font-mono text-xs font-bold uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 shadow-cyan-500/20 cursor-pointer disabled:opacity-50"
            >
              {isRunningExport && !runningPresetId ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>Uploading to Drive...</span>
                </>
              ) : (
                <>
                  <HardDrive size={14} />
                  <span>Backup Active Config to Drive</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadCsvLocally}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-300 font-mono text-xs font-bold uppercase transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download size={13} className="text-cyan-400" />
              <span>Direct CSV Download</span>
            </button>
          </div>

          {/* RECENT RUNS & AUDIT LOG */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase text-slate-400 tracking-wider">
                Export Run Log ({exportHistory.length})
              </span>
              {exportHistory.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="text-[10px] font-mono text-slate-500 hover:text-slate-300 uppercase cursor-pointer"
                >
                  Clear Log
                </button>
              )}
            </div>

            {exportHistory.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 text-center text-xs font-mono text-slate-500">
                No exports executed yet. Click "Quick Backup" on any preset or "Backup Active Config to Drive".
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {exportHistory.slice(0, 10).map((log) => (
                  <div
                    key={log.id}
                    className="p-3 bg-slate-900/60 border border-slate-800/80 rounded-xl flex items-center justify-between gap-3 text-xs font-mono"
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <div className={`p-1.5 rounded-lg shrink-0 ${
                        log.status === 'synced_to_drive'
                          ? 'bg-emerald-500/10 text-emerald-400'
                          : 'bg-amber-500/10 text-amber-400'
                      }`}>
                        {log.status === 'synced_to_drive' ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                      </div>
                      <div className="truncate">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white truncate">{log.fileName}</span>
                          {log.presetName && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0">
                              {log.presetName}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                          <span>{new Date(log.timestamp).toLocaleString()}</span>
                          <span>•</span>
                          <span>{log.taskCount} records</span>
                          <span>•</span>
                          <span>{log.fileSize || 'N/A'}</span>
                          {log.destinationFolder && (
                            <>
                              <span>•</span>
                              <span className="text-slate-300">/{log.destinationFolder}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {log.webViewLink ? (
                        <a
                          href={log.webViewLink}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 bg-slate-950 hover:bg-slate-800 text-cyan-400 hover:text-cyan-300 rounded-lg border border-slate-800 transition-all flex items-center gap-1 text-[11px]"
                          title="Open directly in Google Drive"
                        >
                          <ExternalLink size={12} />
                          <span className="hidden sm:inline">Drive</span>
                        </a>
                      ) : (
                        <span className="text-[10px] text-slate-500">Local Only</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 px-6 border-t border-slate-900 bg-slate-950 flex items-center justify-between text-xs font-mono text-slate-400">
          <div className="flex items-center gap-2 truncate">
            <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0"></span>
            <span className="truncate">
              {activePreset ? `Preset: ${activePreset.name} (${getFrequencyReadable(config.frequency)})` : `Cadence: ${getFrequencyReadable(config.frequency)}`}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl transition-all cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );
};
