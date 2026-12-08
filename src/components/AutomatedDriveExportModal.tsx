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
  Lock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  TrainingTask, 
  UserSubscriptionTier, 
  ExportFrequency, 
  AutomatedDriveExportConfig, 
  DriveExportLogItem 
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
  generateTasksCSVContent
} from '../lib/taskExportUtils';

interface AutomatedDriveExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  userTier: UserSubscriptionTier;
  tasks: TrainingTask[];
  config: AutomatedDriveExportConfig;
  onUpdateConfig: (updated: AutomatedDriveExportConfig) => void;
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
  config,
  onUpdateConfig,
  exportHistory,
  onAddHistoryItem,
  onClearHistory,
  onOpenSenseiPass,
  onShowNotification
}) => {
  const [driveToken, setDriveToken] = useState<string | null>(getCachedDriveToken());
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isRunningExport, setIsRunningExport] = useState(false);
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

  const isEligibleTier = userTier === 'pro' || userTier === 'syndicate';

  const handleConnectDrive = async () => {
    setIsAuthenticating(true);
    setStatusMessage(null);
    try {
      const res = await googleSignInWithDrive();
      setDriveToken(res.accessToken);
      setStatusMessage({
        type: 'success',
        text: 'Google Drive connected successfully! Cloud exports are now fully operational.'
      });
      onShowNotification?.('Google Drive linked to Sensei automated sync.');
    } catch (err: unknown) {
      console.error("Google Drive connection error:", err);
      const errMsg = err instanceof Error ? err.message : 'Google Drive authentication was canceled or failed.';
      setStatusMessage({
        type: 'error',
        text: errMsg
      });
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
    if (!isEligibleTier) {
      onOpenSenseiPass();
      return;
    }
    onUpdateConfig({
      ...config,
      frequency: freq
    });
  };

  const handleTriggerExportNow = async () => {
    if (!isEligibleTier) {
      onOpenSenseiPass();
      return;
    }

    setIsRunningExport(true);
    setStatusMessage(null);

    try {
      const result = await executeTaskDriveExport(
        tasks,
        config,
        driveToken,
        'manual_test'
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

  const handleDownloadCsvLocally = () => {
    const csvContent = generateTasksCSVContent(tasks, {
      includeCompleted: config.includeCompleted,
      includeSyncEfficiency: config.includeSyncEfficiency
    });
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    link.setAttribute('href', url);
    link.setAttribute('download', `Sensei_Training_Progress_${timestamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onShowNotification?.('Downloaded task progress CSV snapshot locally.');
  };

  const nextRunDate = getNextScheduledExportDate(config.lastExportAt, config.frequency);
  const timeUntilNext = formatTimeUntilNextExport(nextRunDate);

  const frequencies: Array<{ id: ExportFrequency; title: string; subtitle: string }> = [
    { id: '15m', title: 'Every 15m', subtitle: 'Active scrim logging' },
    { id: '1h', title: 'Every 1 Hour', subtitle: 'Standard training (Recommended)' },
    { id: '6h', title: 'Every 6 Hours', subtitle: 'Shift / session checkpoints' },
    { id: '12h', title: 'Every 12 Hours', subtitle: 'Bi-daily progress' },
    { id: '24h', title: 'Daily (24h)', subtitle: 'Nightly archive at 00:00' },
    { id: 'weekly', title: 'Weekly', subtitle: 'Sunday match digest' }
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
        className="relative w-full max-w-2xl bg-slate-950 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-6 flex flex-col"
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
              <div className="flex items-center gap-2">
                <h3 id="automated-export-modal-title" className="text-lg font-black italic uppercase tracking-tight text-white">
                  Automated Drive CSV Exports
                </h3>
                {isEligibleTier ? (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 flex items-center gap-1">
                    <Sparkles size={10} />
                    {userTier.toUpperCase()} PASS
                  </span>
                ) : (
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center gap-1">
                    <Lock size={10} />
                    PRO / SYNDICATE ONLY
                  </span>
                )}
              </div>
              <p className="text-xs font-mono text-slate-400 uppercase tracking-wider">
                Hands-free scheduled progress snapshots synced directly to Google Drive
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
          {/* TIER GATE CALLOUT (if Recruit) */}
          {!isEligibleTier && (
            <div className="p-5 rounded-2xl bg-gradient-to-r from-cyan-950/50 via-slate-900 to-amber-950/30 border border-cyan-500/30 relative overflow-hidden shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Crown size={18} className="text-cyan-400" />
                    <h4 className="text-sm font-black italic uppercase text-white tracking-wide">
                      Sensei Pro & Syndicate Exclusive
                    </h4>
                  </div>
                  <p className="text-xs text-slate-300">
                    Automated background exports directly push timestamped CSV telemetry into your Google Drive or team shared folder on an automated schedule.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono text-cyan-300">
                    <span className="flex items-center gap-1"><Check size={12} /> Auto-Sync to Google Drive</span>
                    <span className="flex items-center gap-1"><Check size={12} /> 15m to Weekly Cadences</span>
                    <span className="flex items-center gap-1"><Check size={12} /> Sync Velocity Scores</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSenseiPass();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider shadow-lg shadow-cyan-500/25 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                >
                  <span>Upgrade Sensei Pass</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* AUTOMATION TOGGLE & CONTROLS */}
          <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <label className="text-sm font-mono font-bold text-white uppercase flex items-center gap-2">
                  <Calendar size={15} className="text-cyan-400" />
                  Scheduled CSV Automation
                </label>
                <p className="text-xs font-mono text-slate-400 mt-0.5">
                  Continuously export training objectives & velocity metrics to Google Drive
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

            {/* Frequency Selection */}
            <div className="space-y-2 pt-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                Export Cadence / Interval:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {frequencies.map(f => (
                  <button
                    key={f.id}
                    type="button"
                    disabled={!isEligibleTier}
                    onClick={() => handleSelectFrequency(f.id)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      config.frequency === f.id
                        ? 'bg-cyan-500/15 border-cyan-500/60 shadow-sm'
                        : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                    } ${!isEligibleTier ? 'opacity-60 cursor-not-allowed' : ''}`}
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
                  onChange={(e) => isEligibleTier && onUpdateConfig({ ...config, includeCompleted: e.target.checked })}
                  disabled={!isEligibleTier}
                  className="rounded bg-slate-800 border-slate-700 text-cyan-500 focus:ring-0"
                />
                <span>Include completed tasks (100%)</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.includeSyncEfficiency}
                  onChange={(e) => isEligibleTier && onUpdateConfig({ ...config, includeSyncEfficiency: e.target.checked })}
                  disabled={!isEligibleTier}
                  className="rounded bg-slate-800 border-slate-700 text-cyan-500 focus:ring-0"
                />
                <span>Include Sync Velocity calculations</span>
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
                    ? "OAuth token verified. Files will be uploaded to root drive automatically."
                    : "Connect your Google account to authorize automated CSV uploads."}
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
              disabled={isRunningExport || !isEligibleTier}
              className={`w-full sm:w-auto px-5 py-2.5 rounded-xl font-mono text-xs font-bold uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2 ${
                isEligibleTier
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 shadow-cyan-500/20 cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
              }`}
            >
              {isRunningExport ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>Uploading to Drive...</span>
                </>
              ) : (
                <>
                  <HardDrive size={14} />
                  <span>Run Automated Export Now</span>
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
                No automated exports executed yet. Enable the scheduler or click "Run Automated Export Now".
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
                        <div className="font-bold text-white truncate">{log.fileName}</div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-2 mt-0.5">
                          <span>{new Date(log.timestamp).toLocaleString()}</span>
                          <span>•</span>
                          <span>{log.taskCount} tasks</span>
                          <span>•</span>
                          <span>{log.fileSize || 'N/A'}</span>
                          <span>•</span>
                          <span className="capitalize">{log.trigger.replace('_', ' ')}</span>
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
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-400"></span>
            <span>Cadence: <strong>{getFrequencyReadable(config.frequency)}</strong></span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-xl transition-all cursor-pointer"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );
};
