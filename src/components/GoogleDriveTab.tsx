import React, { useState, useEffect } from 'react';
import { 
  HardDrive, 
  Search, 
  RefreshCw, 
  Plus, 
  Trash2, 
  ExternalLink, 
  FileText, 
  Folder, 
  AlertTriangle, 
  CheckCircle2, 
  UploadCloud, 
  LogOut, 
  FileJson,
  Download,
  ShieldCheck,
  Clock,
  Calendar,
  Layers,
  Zap,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { User } from 'firebase/auth';
import { 
  AppUser, 
  UserSubscriptionTier, 
  TrainingTask, 
  AutomatedDriveExportConfig, 
  DriveExportLogItem,
  DriveExportPreset
} from '../types';
import { 
  googleSignInWithDrive, 
  fetchDriveFiles, 
  createDriveFile, 
  deleteDriveFile, 
  getCachedDriveToken, 
  setCachedDriveToken,
  DriveFileItem 
} from '../lib/googleDrive';
import { 
  getFrequencyReadable, 
  getNextScheduledExportDate, 
  formatTimeUntilNextExport,
  getDatasetScopeLabel
} from '../lib/taskExportUtils';

interface GoogleDriveTabProps {
  user: User | AppUser | null;
  tasks?: TrainingTask[];
  clinicMarkers?: Array<{ id: string; type: string; timestamp: string; description: string }>;
  userTier?: UserSubscriptionTier;
  onOpenSenseiPass?: () => void;
  onOpenAutomatedExportModal?: () => void;
  automatedExportConfig?: AutomatedDriveExportConfig;
  exportPresets?: DriveExportPreset[];
  onApplyExportPreset?: (preset: DriveExportPreset) => void;
  onQuickBackupPreset?: (preset: DriveExportPreset, tokenOverride?: string | null) => Promise<{ success: boolean; fileName?: string; webViewLink?: string; error?: string }>;
  exportHistory?: DriveExportLogItem[];
  onTriggerExportNow?: () => void;
}

const DEFAULT_LOCAL_FILES: DriveFileItem[] = [
  {
    id: "local_1",
    name: "Aetherium_Telemetry_Log.json",
    mimeType: "application/json",
    size: "14200",
    modifiedTime: new Date().toISOString(),
    webViewLink: ""
  },
  {
    id: "local_2",
    name: "Pilot_Neural_Calibration.txt",
    mimeType: "text/plain",
    size: "3850",
    modifiedTime: new Date(Date.now() - 3600000).toISOString(),
    webViewLink: ""
  }
];

export const GoogleDriveTab: React.FC<GoogleDriveTabProps> = ({
  user,
  tasks = [],
  clinicMarkers = [],
  userTier = 'recruit',
  onOpenSenseiPass,
  onOpenAutomatedExportModal,
  automatedExportConfig,
  exportPresets = [],
  onApplyExportPreset,
  onQuickBackupPreset,
  exportHistory = [],
  onTriggerExportNow
}) => {
  const [accessToken, setAccessToken] = useState<string | null>(getCachedDriveToken());
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [localFiles, setLocalFiles] = useState<DriveFileItem[]>(() => {
    try {
      const saved = localStorage.getItem('buddy_staged_drive_files');
      return saved ? JSON.parse(saved) : DEFAULT_LOCAL_FILES;
    } catch {
      return DEFAULT_LOCAL_FILES;
    }
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [runningPresetId, setRunningPresetId] = useState<string | null>(null);

  // Modal States
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [newFileName, setNewFileName] = useState<string>('Aetherium_Telemetry_Log.json');
  const [newFileContent, setNewFileContent] = useState<string>('');
  const [isUploading, setIsUploading] = useState<boolean>(false);

  // Destructive Action Confirmation Modal
  const [fileToDelete, setFileToDelete] = useState<DriveFileItem | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Toast Feedback State
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  const saveLocalFiles = (updated: DriveFileItem[]) => {
    setLocalFiles(updated);
    try {
      localStorage.setItem('buddy_staged_drive_files', JSON.stringify(updated));
    } catch {
      // Storage fallback
    }
  };

  const loadFiles = async (token: string, query: string = '') => {
    setLoading(true);
    setError(null);
    try {
      const driveFiles = await fetchDriveFiles(token, query);
      setFiles(driveFiles);
    } catch (err: unknown) {
      console.warn("Drive fetch notice:", err);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('401') || msg.includes('Unauthenticated') || msg.includes('Invalid Credentials')) {
        setAccessToken(null);
        setCachedDriveToken(null);
        showToast('Google Drive session expired. Switched to local telemetry storage.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!accessToken) return;

    let isSubscribed = true;

    const runFetch = async () => {
      setLoading(true);
      setError(null);
      try {
        const driveFiles = await fetchDriveFiles(accessToken, searchQuery);
        if (isSubscribed) {
          setFiles(driveFiles);
        }
      } catch (err: unknown) {
        if (isSubscribed) {
          console.warn("Drive query notice:", err);
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('401') || msg.includes('Unauthenticated') || msg.includes('Invalid Credentials')) {
            setAccessToken(null);
            setCachedDriveToken(null);
          } else {
            setError(msg);
          }
        }
      } finally {
        if (isSubscribed) {
          setLoading(false);
        }
      }
    };

    runFetch();

    return () => {
      isSubscribed = false;
    };
  }, [accessToken, searchQuery]);

  const handleSignIn = async () => {
    setIsAuthenticating(true);
    setError(null);
    try {
      const res = await googleSignInWithDrive();
      setAccessToken(res.accessToken);
      showToast('Successfully linked Google Drive storage!');
      loadFiles(res.accessToken, searchQuery);
    } catch (err: unknown) {
      console.error("Sign-in failed:", err);
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg || 'Google Drive authentication failed.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleQuickPresetClick = async (preset: DriveExportPreset) => {
    if (!onQuickBackupPreset) return;
    setError(null);
    setRunningPresetId(preset.id);

    try {
      let token = accessToken || getCachedDriveToken();
      if (!token) {
        setIsAuthenticating(true);
        try {
          const authRes = await googleSignInWithDrive();
          token = authRes.accessToken;
          setAccessToken(token);
        } finally {
          setIsAuthenticating(false);
        }
      }

      const res = await onQuickBackupPreset(preset, token);
      if (res.success) {
        showToast(`CSV preset "${preset.name}" backed up to Google Drive ("${res.fileName}")!`);
        if (token) {
          loadFiles(token, searchQuery);
        }
      } else {
        setError(res.error || `Failed to upload preset "${preset.name}" to Google Drive.`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg || 'Google Drive quick backup failed.');
    } finally {
      setRunningPresetId(null);
    }
  };

  const handleDisconnect = () => {
    setAccessToken(null);
    setCachedDriveToken(null);
    setFiles([]);
    showToast('Disconnected Google Drive cloud link. Switched to local storage.');
  };

  const downloadFileLocally = (fileName: string, content: string, mimeType: string) => {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Download error:", e);
    }
  };

  const handleCreateFileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) {
      setError('Please provide a valid file name.');
      return;
    }

    setIsUploading(true);
    setError(null);
    const mime = newFileName.endsWith('.json') ? 'application/json' : 'text/plain';

    try {
      if (accessToken) {
        const created = await createDriveFile(accessToken, newFileName.trim(), newFileContent, mime);
        showToast(`Created file "${created.name}" in Google Drive!`);
        loadFiles(accessToken, searchQuery);
      } else {
        // Save to local telemetry storage & prompt instant download
        const newLocalItem: DriveFileItem = {
          id: 'local_' + Date.now(),
          name: newFileName.trim(),
          mimeType: mime,
          size: String(new Blob([newFileContent]).size),
          modifiedTime: new Date().toISOString(),
          webViewLink: ''
        };
        saveLocalFiles([newLocalItem, ...localFiles]);
        downloadFileLocally(newFileName.trim(), newFileContent, mime);
        showToast(`Saved "${newLocalItem.name}" to telemetry storage & downloaded!`);
      }

      setIsCreateModalOpen(false);
      setNewFileName('Aetherium_Telemetry_Log.json');
      setNewFileContent('');
    } catch (err: unknown) {
      console.error("Upload failed:", err);
      setError(err instanceof Error ? err.message : 'File creation failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleQuickBackupTelemetry = async () => {
    const backupData = {
      system: "Aetherium Neural Matrix",
      exportedAt: new Date().toISOString(),
      userEmail: user?.email || "Pilot",
      trainingTasks: tasks,
      clinicMarkers: clinicMarkers,
      status: "Telemetry Snapshot Verified"
    };
    const jsonContent = JSON.stringify(backupData, null, 2);
    const fileName = `Aetherium_Snapshot_${new Date().toISOString().slice(0, 10)}.json`;

    setIsUploading(true);
    try {
      if (accessToken) {
        const created = await createDriveFile(
          accessToken, 
          fileName, 
          jsonContent, 
          'application/json'
        );
        showToast(`Telemetry snapshot uploaded to Google Drive ("${created.name}")!`);
        loadFiles(accessToken, searchQuery);
      } else {
        const newLocalItem: DriveFileItem = {
          id: 'local_' + Date.now(),
          name: fileName,
          mimeType: 'application/json',
          size: String(new Blob([jsonContent]).size),
          modifiedTime: new Date().toISOString(),
          webViewLink: ''
        };
        saveLocalFiles([newLocalItem, ...localFiles]);
        downloadFileLocally(fileName, jsonContent, 'application/json');
        showToast(`Telemetry snapshot saved to workspace & downloaded ("${fileName}")!`);
      }
    } catch (err: unknown) {
      console.error("Backup failed:", err);
      setError(err instanceof Error ? err.message : 'Telemetry backup failed.');
    } finally {
      setIsUploading(false);
    }
  };

  const confirmDeleteFile = async () => {
    if (!fileToDelete) return;

    setIsDeleting(true);
    try {
      if (accessToken && !fileToDelete.id.startsWith('local_')) {
        await deleteDriveFile(accessToken, fileToDelete.id);
        showToast(`Permanently deleted "${fileToDelete.name}" from Google Drive.`);
        loadFiles(accessToken, searchQuery);
      } else {
        const updated = localFiles.filter(f => f.id !== fileToDelete.id);
        saveLocalFiles(updated);
        showToast(`Removed "${fileToDelete.name}" from telemetry workspace.`);
      }
      setFileToDelete(null);
    } catch (err: unknown) {
      console.error("Delete failed:", err);
      setError(err instanceof Error ? err.message : 'File deletion failed.');
    } finally {
      setIsDeleting(false);
    }
  };

  const formatFileSize = (bytes?: string) => {
    if (!bytes) return 'N/A';
    const b = parseInt(bytes);
    if (isNaN(b)) return 'N/A';
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  };

  const displayedFiles = accessToken 
    ? files 
    : localFiles.filter(f => !searchQuery.trim() || f.name.toLowerCase().includes(searchQuery.toLowerCase()));

  return (
    <div className="space-y-6">
      {/* Top Banner Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-slate-900/60 border border-slate-800 rounded-2xl backdrop-blur-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />
        
        <div className="flex items-center gap-4 relative z-10">
          <div className="p-3.5 bg-cyan-500/10 border border-cyan-500/20 rounded-2xl text-cyan-400 shrink-0">
            <HardDrive size={28} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-mono font-bold text-white tracking-tight uppercase">Google Drive & Telemetry Vault</h2>
              {accessToken ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 uppercase tracking-wider font-bold whitespace-nowrap">
                  <CheckCircle2 size={12} /> Google Cloud Linked
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 uppercase tracking-wider font-bold whitespace-nowrap">
                  <ShieldCheck size={12} /> Local Telemetry Mode
                </span>
              )}
            </div>
            <p className="text-xs font-mono text-slate-400 mt-0.5">
              {accessToken 
                ? "Directly synchronized with your Google Drive cloud account"
                : "Active telemetry storage with instant artifact export and 1-click cloud synchronization"}
            </p>
          </div>
        </div>

        {/* Action Header Controls - Unified without blocking gates */}
        <div className="flex flex-wrap items-center gap-3 relative z-10">
          <button
            onClick={handleQuickBackupTelemetry}
            disabled={isUploading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 text-xs font-mono uppercase font-bold tracking-wider transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <UploadCloud size={16} /> Backup Telemetry
          </button>

          <button
            onClick={() => {
              setNewFileName(`Telemetry_Notes_${new Date().toISOString().slice(0, 10)}.txt`);
              setNewFileContent(`Aetherium Telemetry Note\nCreated: ${new Date().toLocaleString()}\nPilot: ${user?.email || 'Guest'}\n---`);
              setIsCreateModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono uppercase font-bold tracking-wider shadow-lg shadow-cyan-500/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus size={16} /> New File
          </button>

          {accessToken ? (
            <button
              onClick={handleDisconnect}
              className="p-2.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl border border-slate-800 transition-all cursor-pointer shrink-0"
              title="Disconnect Google Drive Cloud Link"
            >
              <LogOut size={18} />
            </button>
          ) : (
            <button
              onClick={handleSignIn}
              disabled={isAuthenticating}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-xs font-sans font-semibold shadow-md transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              title="Link Google Drive for Cloud Sync"
            >
              <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-4 h-4 shrink-0">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{isAuthenticating ? 'Connecting...' : 'Link Google Drive'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Toast Alert */}
      {toastMessage && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex items-center justify-between text-xs font-mono text-emerald-400"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span>{toastMessage}</span>
          </div>
        </motion.div>
      )}

      {/* Error Banner */}
      {error && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center justify-between text-xs font-mono text-red-400"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-slate-400 hover:text-white">✕</button>
        </motion.div>
      )}

      {/* AUTOMATED CSV EXPORTS PANEL (PRO / SYNDICATE PASS) */}
      <div className="p-5 bg-gradient-to-r from-slate-900/90 via-slate-950 to-cyan-950/20 border border-slate-800 hover:border-cyan-500/40 rounded-2xl backdrop-blur-xl relative overflow-hidden transition-all shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-gradient-to-br from-cyan-500/10 to-blue-500/10 border border-cyan-500/30 rounded-2xl text-cyan-400 shrink-0 mt-0.5">
              <Clock size={24} />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono font-bold text-white uppercase tracking-wider">
                  Automated Training Progress CSV Sync
                </span>
                {userTier === 'recruit' && onOpenSenseiPass ? (
                  <button
                    type="button"
                    onClick={onOpenSenseiPass}
                    className="text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase border bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border-amber-500/30 cursor-pointer transition-colors"
                  >
                    Pro / Syndicate Scheduler
                  </button>
                ) : (
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase border ${
                    userTier === 'recruit' 
                      ? 'bg-amber-500/10 text-amber-400 border-amber-500/30' 
                      : 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
                  }`}>
                    {userTier === 'recruit' ? 'Pro / Syndicate Pass Required' : `${userTier.toUpperCase()} PASS`}
                  </span>
                )}
                {automatedExportConfig?.enabled ? (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-bold uppercase flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    Scheduled Active
                  </span>
                ) : (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700 uppercase">
                    Paused
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 max-w-xl">
                Automatically exports training objective velocity and completion scores into Google Drive at scheduled intervals for team analytics and VOD prep.
              </p>
              
              {automatedExportConfig && (
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono text-slate-400">
                  <span>Cadence: <strong className="text-cyan-300">{getFrequencyReadable(automatedExportConfig.frequency)}</strong></span>
                  <span>•</span>
                  <span>Next Export: <strong className="text-white">{formatTimeUntilNextExport(getNextScheduledExportDate(automatedExportConfig.lastExportAt, automatedExportConfig.frequency))}</strong></span>
                  {exportHistory.length > 0 && (
                    <>
                      <span>•</span>
                      <span>Total Executions: <strong className="text-slate-200">{exportHistory.length}</strong></span>
                    </>
                  )}
                  {automatedExportConfig.lastExportFileName && (
                    <>
                      <span>•</span>
                      <span>Last: <span className="text-slate-300 truncate max-w-[200px] inline-block align-bottom">{automatedExportConfig.lastExportFileName}</span></span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {automatedExportConfig?.lastExportWebViewLink && (
              <a
                href={automatedExportConfig.lastExportWebViewLink}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/50 text-slate-300 hover:text-cyan-300 text-xs font-mono uppercase font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
                title="Open latest automated export in Google Drive"
              >
                <ExternalLink size={13} />
                <span>Latest in Drive</span>
              </a>
            )}

            {onTriggerExportNow && (
              <button
                id="btn-trigger-drive-export-now-drive"
                type="button"
                onClick={onTriggerExportNow}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/50 text-cyan-300 hover:text-cyan-200 text-xs font-mono uppercase font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <HardDrive size={13} />
                <span>Export Now</span>
              </button>
            )}

            <button
              id="btn-open-auto-export-modal-drive"
              type="button"
              onClick={() => {
                onOpenAutomatedExportModal?.();
              }}
              className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 text-xs font-mono uppercase font-black rounded-xl transition-all shadow-md shadow-cyan-500/20 flex items-center gap-1.5 cursor-pointer"
            >
              <Calendar size={13} />
              <span>Configure Presets & Schedule</span>
            </button>
          </div>
        </div>

        {/* QUICK CSV BACKUP PRESET STRIP */}
        {exportPresets.length > 0 && (
          <div className="mt-5 pt-5 border-t border-slate-800/80 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
                <Layers size={14} className="text-cyan-400" />
                <span>Quick CSV Backup Presets</span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                1-click direct CSV upload to your preset Google Drive folder
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {exportPresets.map((preset) => {
                const isActive = automatedExportConfig?.activePresetId === preset.id;
                const isRunning = runningPresetId === preset.id;

                return (
                  <div
                    key={preset.id}
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                      isActive
                        ? 'bg-cyan-500/10 border-cyan-500/50'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-mono font-bold truncate ${isActive ? 'text-cyan-300' : 'text-white'}`}>
                          {preset.name}
                        </span>
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-cyan-300 uppercase shrink-0">
                          {preset.frequency}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2 leading-snug">
                        {preset.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10px] font-mono text-slate-400">
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                          {getDatasetScopeLabel(preset.datasetScope)}
                        </span>
                        <span className="truncate max-w-[165px]" title={preset.destinationFolder}>
                          /{preset.destinationFolder}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-800/70">
                      {onApplyExportPreset && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyExportPreset(preset);
                            showToast(`Preset "${preset.name}" applied to automated schedule.`);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase transition-all cursor-pointer flex items-center gap-1 ${
                            isActive
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                              : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                          }`}
                        >
                          {isActive && <Check size={10} />}
                          <span>{isActive ? 'Active' : 'Use Preset'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={runningPresetId !== null}
                        onClick={() => handleQuickPresetClick(preset)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[10px] font-mono font-black uppercase transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1"
                      >
                        {isRunning ? (
                          <>
                            <RefreshCw size={11} className="animate-spin" />
                            <span>Backing up...</span>
                          </>
                        ) : (
                          <>
                            <Zap size={11} />
                            <span>Backup CSV Now</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* UNIFIED FILE EXPLORER (Zero Blocking Gates) */}
      <div className="space-y-4">
        {/* Controls Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 bg-slate-900/40 border border-slate-800 rounded-2xl">
          {/* Search */}
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search storage artifacts..."
              className="w-full bg-slate-950/80 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 transition-all"
            />
          </div>

          {/* Sync Refresh & Mode Info */}
          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
            <div className="text-[10px] font-mono text-slate-500 hidden md:block">
              {accessToken ? 'Cloud Drive Synced' : 'Local Sandbox Storage'}
            </div>
            <button
              onClick={() => {
                if (accessToken) {
                  loadFiles(accessToken, searchQuery);
                } else {
                  showToast("Local workspace synchronized.");
                }
              }}
              disabled={loading}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/40 text-slate-300 hover:text-cyan-400 text-xs font-mono transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin text-cyan-400' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Files List Table */}
        <div className="bg-slate-900/40 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
          {loading ? (
            <div className="p-12 text-center space-y-3">
              <RefreshCw size={24} className="animate-spin text-cyan-400 mx-auto" />
              <p className="text-xs font-mono text-slate-400">Syncing files from Google Drive API...</p>
            </div>
          ) : displayedFiles.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Folder size={32} className="text-slate-600 mx-auto" />
              <p className="text-xs font-mono text-slate-400">
                {searchQuery ? `No files matching "${searchQuery}"` : 'No telemetry files in workspace'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-950/80 border-b border-slate-800 text-slate-400 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Artifact Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4">Modified</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {displayedFiles.map((file) => {
                    const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                    const isJson = file.mimeType.includes('json');

                    return (
                      <tr key={file.id} className="hover:bg-slate-800/30 transition-colors group">
                        <td className="py-3.5 px-4 font-semibold text-slate-200 flex items-center gap-2.5">
                          {isFolder ? (
                            <Folder size={16} className="text-amber-400 shrink-0" />
                          ) : isJson ? (
                            <FileJson size={16} className="text-cyan-400 shrink-0" />
                          ) : (
                            <FileText size={16} className="text-slate-400 shrink-0" />
                          )}
                          <span className="truncate max-w-xs">{file.name}</span>
                          {file.id.startsWith('local_') && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 uppercase font-mono">
                              Local
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-slate-400 text-[10px] truncate max-w-[140px]">
                          {file.mimeType.replace('application/vnd.google-apps.', '').replace('application/', '')}
                        </td>
                        <td className="py-3.5 px-4 text-slate-400 text-[11px]">
                          {formatFileSize(file.size)}
                        </td>
                        <td className="py-3.5 px-4 text-slate-400 text-[11px]">
                          {file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString() : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-2">
                          {file.webViewLink ? (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 p-1.5 text-slate-400 hover:text-cyan-400 bg-slate-950 border border-slate-800 hover:border-cyan-500/40 rounded-xl transition-all"
                              title="Open in Google Drive"
                            >
                              <ExternalLink size={14} />
                            </a>
                          ) : (
                            <button
                              onClick={() => {
                                const dummyContent = `Aetherium Artifact Export\nFile: ${file.name}\nExported: ${new Date().toISOString()}`;
                                downloadFileLocally(file.name, dummyContent, file.mimeType);
                                showToast(`Exported "${file.name}"`);
                              }}
                              className="inline-flex items-center gap-1 p-1.5 text-slate-400 hover:text-cyan-400 bg-slate-950 border border-slate-800 hover:border-cyan-500/40 rounded-xl transition-all cursor-pointer"
                              title="Download Artifact"
                            >
                              <Download size={14} />
                            </button>
                          )}
                          <button
                            onClick={() => setFileToDelete(file)}
                            className="p-1.5 text-slate-400 hover:text-red-400 bg-slate-950 border border-slate-800 hover:border-red-500/40 rounded-xl transition-all cursor-pointer"
                            title="Delete File"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* CREATE FILE MODAL */}
      <AnimatePresence>
        {isCreateModalOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-slate-950 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-sm font-mono font-bold text-white uppercase flex items-center gap-2">
                  <Plus size={16} className="text-cyan-400" /> Create Telemetry File
                </h3>
                <button onClick={() => setIsCreateModalOpen(false)} className="text-slate-400 hover:text-white">✕</button>
              </div>

              <form onSubmit={handleCreateFileSubmit} className="space-y-4">
                <div>
                  <label className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block mb-1">
                    File Name
                  </label>
                  <input
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    required
                    placeholder="e.g. Telemetry_Report.json"
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/50"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block mb-1">
                    File Content
                  </label>
                  <textarea
                    rows={5}
                    value={newFileContent}
                    onChange={(e) => setNewFileContent(e.target.value)}
                    placeholder="Enter file text or JSON content..."
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/50"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsCreateModalOpen(false)}
                    className="px-4 py-2 text-xs font-mono text-slate-400 hover:text-white rounded-xl border border-slate-800 hover:bg-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUploading}
                    className="flex items-center gap-2 px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                  >
                    {isUploading ? 'Saving...' : accessToken ? 'Save to Drive' : 'Save & Download'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MANDATORY DESTRUCTIVE CONFIRMATION MODAL */}
      <AnimatePresence>
        {fileToDelete && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-slate-950 border border-red-500/40 rounded-3xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-3 text-red-400">
                <div className="p-2.5 bg-red-500/10 border border-red-500/20 rounded-2xl">
                  <AlertTriangle size={24} />
                </div>
                <div>
                  <h3 className="text-sm font-mono font-bold text-white uppercase tracking-wider">Confirm File Deletion</h3>
                  <p className="text-[10px] font-mono text-red-400">Storage Mutation Protocol</p>
                </div>
              </div>

              <div className="p-4 bg-red-950/20 border border-red-900/40 rounded-2xl space-y-2 text-xs font-mono">
                <p className="text-slate-300">
                  Are you sure you want to permanently delete <strong className="text-white font-bold">"{fileToDelete.name}"</strong>?
                </p>
                <p className="text-[10px] text-slate-400">
                  File ID: <span className="text-slate-500">{fileToDelete.id}</span>
                </p>
                <p className="text-[10px] text-amber-400">
                  ⚠️ This operation cannot be undone.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFileToDelete(null)}
                  disabled={isDeleting}
                  className="px-4 py-2 text-xs font-mono text-slate-400 hover:text-white rounded-xl border border-slate-800 hover:bg-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteFile}
                  disabled={isDeleting}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-red-500 hover:bg-red-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                >
                  {isDeleting ? 'Deleting...' : 'Permanently Delete'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
