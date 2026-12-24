import {
  TrainingTask,
  ClinicMarker,
  Entity,
  AnomalyItem,
  Tab,
  UserSubscriptionTier,
  ExportFrequency,
  ExportDatasetScope,
  AutomatedDriveExportConfig,
  DriveExportLogItem,
  DriveExportPreset
} from '../types';
import { createDriveFile, ensureDriveFolderPath, getCachedDriveToken } from './googleDrive';

export const BUILT_IN_EXPORT_PRESETS: DriveExportPreset[] = [
  {
    id: 'preset_hourly_standard',
    name: 'Hourly Standard Sync',
    description: 'Balanced hourly snapshot of all training objectives with Sync Velocity scores.',
    badge: 'Recommended',
    isBuiltIn: true,
    frequency: '1h',
    includeCompleted: true,
    includeSyncEfficiency: true,
    autoUploadToDrive: true,
    destinationFolder: 'Buddy_Sensei_Backups/Hourly_Sync',
    fileNamePrefix: 'Sensei_Training_Progress',
    datasetScope: 'tasks',
  },
  {
    id: 'preset_scrim_velocity',
    name: 'Scrim Velocity Burst',
    description: 'High-frequency 15-minute backup combining training tasks and Clinic VOD markers.',
    badge: '15m High-Freq',
    isBuiltIn: true,
    frequency: '15m',
    includeCompleted: true,
    includeSyncEfficiency: true,
    autoUploadToDrive: true,
    destinationFolder: 'Buddy_Sensei_Backups/Scrim_Logs',
    fileNamePrefix: 'Sensei_Scrim_Velocity',
    datasetScope: 'tasks_and_clinic',
  },
  {
    id: 'preset_active_grind',
    name: 'Active Grind Focus',
    description: 'Exports only incomplete training objectives (<100%) to keep focus sheets clean.',
    badge: 'Active Only',
    isBuiltIn: true,
    frequency: '1h',
    includeCompleted: false,
    includeSyncEfficiency: true,
    autoUploadToDrive: true,
    destinationFolder: 'Buddy_Sensei_Backups/Active_Grind',
    fileNamePrefix: 'Sensei_Active_Tasks',
    datasetScope: 'tasks',
  },
  {
    id: 'preset_daily_archive',
    name: 'Daily Nightly Archive',
    description: 'End-of-day CSV archive of training progress and VOD clinic telemetry annotations.',
    badge: '24h Snapshot',
    isBuiltIn: true,
    frequency: '24h',
    includeCompleted: true,
    includeSyncEfficiency: true,
    autoUploadToDrive: true,
    destinationFolder: 'Buddy_Sensei_Backups/Daily_Archives',
    fileNamePrefix: 'Sensei_Daily_Archive',
    datasetScope: 'tasks_and_clinic',
  },
  {
    id: 'preset_full_telemetry',
    name: 'Full Telemetry Matrix',
    description: 'Complete multi-record CSV backup covering tasks, Clinic VOD markers, and Meta entities.',
    badge: 'All Datasets',
    isBuiltIn: true,
    frequency: '6h',
    includeCompleted: true,
    includeSyncEfficiency: true,
    autoUploadToDrive: true,
    destinationFolder: 'Buddy_Sensei_Backups/Full_Telemetry',
    fileNamePrefix: 'Sensei_Full_Telemetry',
    datasetScope: 'full_telemetry',
  },
  {
    id: 'preset_weekly_digest',
    name: 'Weekly Match Digest',
    description: 'Comprehensive weekly CSV rollup for coach review, scrim debriefs, and Google Sheets.',
    badge: 'Weekly',
    isBuiltIn: true,
    frequency: 'weekly',
    includeCompleted: true,
    includeSyncEfficiency: true,
    autoUploadToDrive: true,
    destinationFolder: 'Buddy_Sensei_Backups/Weekly_Digests',
    fileNamePrefix: 'Sensei_Weekly_Digest',
    datasetScope: 'full_telemetry',
  },
];

export const getDatasetScopeLabel = (scope?: ExportDatasetScope): string => {
  switch (scope) {
    case 'tasks_and_clinic':
      return 'Tasks + Clinic VOD';
    case 'full_telemetry':
      return 'Full Telemetry (All)';
    case 'tasks':
    default:
      return 'Training Tasks';
  }
};

export const applyPresetToExportConfig = (
  current: AutomatedDriveExportConfig,
  preset: DriveExportPreset
): AutomatedDriveExportConfig => ({
  ...current,
  activePresetId: preset.id,
  frequency: preset.frequency,
  includeCompleted: preset.includeCompleted,
  includeSyncEfficiency: preset.includeSyncEfficiency,
  autoUploadToDrive: preset.autoUploadToDrive,
  destinationFolder: preset.destinationFolder,
  fileNamePrefix: preset.fileNamePrefix,
  datasetScope: preset.datasetScope,
});

export const calculateSyncEfficiency = (progress: number, timeSpent: number, priority: 'High' | 'Medium' | 'Low') => {
  if (progress === 0) {
    return { label: 'Standby', percent: 100, color: 'text-slate-400 border-slate-800 bg-slate-800/10' };
  }
  
  const expectedSecs = progress * (priority === 'High' ? 2.0 : priority === 'Medium' ? 1.2 : 0.5);
  const actualSecs = Math.max(1, timeSpent);
  const percent = Math.min(100, Math.max(15, Math.round((expectedSecs / actualSecs) * 100)));
  
  let label = 'Struggling';
  let color = 'text-red-400 border-red-500/20 bg-red-500/5';
  
  if (percent >= 90) {
    label = 'Hyper-Sync';
    color = 'text-cyan-400 border-cyan-500/20 bg-cyan-500/5';
  } else if (percent >= 75) {
    label = 'Optimal';
    color = 'text-emerald-400 border-emerald-500/20 bg-emerald-500/5';
  } else if (percent >= 50) {
    label = 'Stable';
    color = 'text-amber-400 border-amber-500/20 bg-amber-500/5';
  }
  
  return { label, percent, color };
};

export const getFrequencyIntervalMs = (freq: ExportFrequency): number => {
  switch (freq) {
    case '15m': return 15 * 60 * 1000;
    case '1h': return 60 * 60 * 1000;
    case '6h': return 6 * 60 * 60 * 1000;
    case '12h': return 12 * 60 * 60 * 1000;
    case '24h': return 24 * 60 * 60 * 1000;
    case 'weekly': return 7 * 24 * 60 * 60 * 1000;
    default: return 60 * 60 * 1000;
  }
};

export const getFrequencyReadable = (freq: ExportFrequency): string => {
  switch (freq) {
    case '15m': return 'Every 15 Minutes (Scrim Mode)';
    case '1h': return 'Every 1 Hour (Standard)';
    case '6h': return 'Every 6 Hours (Session Sync)';
    case '12h': return 'Every 12 Hours (Bi-Daily)';
    case '24h': return 'Daily (24 Hours)';
    case 'weekly': return 'Weekly Digest';
    default: return '1 Hour';
  }
};

export const getNextScheduledExportDate = (lastExportAt: string | null, freq: ExportFrequency): Date => {
  const interval = getFrequencyIntervalMs(freq);
  if (!lastExportAt) {
    return new Date(Date.now() + 60000); // 1 minute from now if never run
  }
  const lastTime = new Date(lastExportAt).getTime();
  if (isNaN(lastTime)) {
    return new Date(Date.now() + interval);
  }
  return new Date(lastTime + interval);
};

export const formatTimeUntilNextExport = (nextDate: Date): string => {
  const diffMs = nextDate.getTime() - Date.now();
  if (diffMs <= 0) return 'Due now';
  const totalMins = Math.floor(diffMs / 60000);
  if (totalMins < 60) return `${Math.max(1, totalMins)}m`;
  const hours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  return `${hours}h ${remMins}m`;
};

const escapeCsv = (field: unknown): string => {
  if (field === null || field === undefined) return '""';
  const str = String(field);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return `"${str}"`;
};

export const generateTasksCSVContent = (
  tasks: TrainingTask[],
  options?: {
    includeCompleted?: boolean;
    includeSyncEfficiency?: boolean;
    datasetScope?: ExportDatasetScope;
    clinicMarkers?: ClinicMarker[];
    entities?: Entity[];
  }
): string => {
  const scope: ExportDatasetScope = options?.datasetScope || 'tasks';
  const includeSyncEfficiency = options?.includeSyncEfficiency !== false;
  const exportTimestamp = new Date().toISOString();

  let list = tasks;
  if (options?.includeCompleted === false) {
    list = tasks.filter(t => t.progress < 100);
  }

  if (scope === 'tasks') {
    const headers = [
      "Task ID",
      "Objective Title",
      "Game Discipline",
      "Priority Level",
      "Progress (%)",
      "Time Spent (hrs)",
      ...(includeSyncEfficiency ? ["Sync Efficiency Score (%)", "Sync Efficiency Tier"] : []),
      "Completion Status",
      "Automated Export Timestamp"
    ];

    const rows = list.map(t => {
      const eff = calculateSyncEfficiency(t.progress, t.timeSpent || 0, t.priority);
      const status = t.progress >= 100 ? 'COMPLETED' : t.progress > 0 ? 'IN PROGRESS' : 'NOT STARTED';
      return [
        escapeCsv(t.id),
        escapeCsv(t.title),
        escapeCsv(t.game),
        escapeCsv(t.priority),
        escapeCsv(t.progress),
        escapeCsv(t.timeSpent ? (t.timeSpent / 60).toFixed(2) : '0.00'),
        ...(includeSyncEfficiency ? [escapeCsv(eff.percent), escapeCsv(eff.label)] : []),
        escapeCsv(status),
        escapeCsv(exportTimestamp)
      ].join(",");
    });

    return "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
  }

  // Unified multi-dataset CSV for 'tasks_and_clinic' and 'full_telemetry'
  const headers = [
    "Record Type",
    "Record ID",
    "Title / Label",
    "Discipline / Category",
    "Priority / Confidence",
    "Progress / Timestamp",
    ...(includeSyncEfficiency ? ["Sync Efficiency"] : []),
    "Status",
    "Details / Notes",
    "Automated Export Timestamp"
  ];

  const rows: string[] = [];

  list.forEach(t => {
    const eff = calculateSyncEfficiency(t.progress, t.timeSpent || 0, t.priority);
    const status = t.progress >= 100 ? 'COMPLETED' : t.progress > 0 ? 'IN PROGRESS' : 'NOT STARTED';
    rows.push([
      escapeCsv('TRAINING_TASK'),
      escapeCsv(t.id),
      escapeCsv(t.title),
      escapeCsv(t.game),
      escapeCsv(t.priority),
      escapeCsv(`${t.progress}%`),
      ...(includeSyncEfficiency ? [escapeCsv(`${eff.percent}% (${eff.label})`)] : []),
      escapeCsv(status),
      escapeCsv(`Time spent: ${t.timeSpent ? (t.timeSpent / 60).toFixed(2) : '0.00'} hrs (${Math.round(t.timeSpent || 0)} min)`),
      escapeCsv(exportTimestamp)
    ].join(","));
  });

  (options?.clinicMarkers || []).forEach(m => {
    rows.push([
      escapeCsv('CLINIC_VOD_MARKER'),
      escapeCsv(m.id),
      escapeCsv(m.type),
      escapeCsv(m.category || 'telemetry'),
      escapeCsv(`${Math.round((m.confidence || 0) * 100)}%`),
      escapeCsv(m.timestamp),
      ...(includeSyncEfficiency ? [escapeCsv('VOD Telemetry')] : []),
      escapeCsv('ANNOTATED'),
      escapeCsv(m.description),
      escapeCsv(exportTimestamp)
    ].join(","));
  });

  if (scope === 'full_telemetry') {
    (options?.entities || []).forEach(e => {
      rows.push([
        escapeCsv('META_ENTITY'),
        escapeCsv(e.id),
        escapeCsv(e.title),
        escapeCsv(`${e.type}${e.meta ? ` (${e.meta})` : ''}`),
        escapeCsv('N/A'),
        escapeCsv('—'),
        ...(includeSyncEfficiency ? [escapeCsv('Registry Node')] : []),
        escapeCsv(e.status),
        escapeCsv(e.description),
        escapeCsv(exportTimestamp)
      ].join(","));
    });
  }

  return "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
};

export interface ExportExecutionResult {
  success: boolean;
  logItem: DriveExportLogItem;
  error?: string;
}

export interface ExportExtraData {
  clinicMarkers?: ClinicMarker[];
  entities?: Entity[];
  presetName?: string;
}

export const executeTaskDriveExport = async (
  tasks: TrainingTask[],
  config: AutomatedDriveExportConfig,
  customAccessToken?: string | null,
  triggerType: 'automated_schedule' | 'manual_test' | 'quick_preset' = 'automated_schedule',
  extraData?: ExportExtraData
): Promise<ExportExecutionResult> => {
  const token = customAccessToken || getCachedDriveToken();
  const timestamp = new Date();
  const formattedDate = timestamp.toISOString().replace(/[:.]/g, '-');
  const sanitizedPrefix = (config.fileNamePrefix || 'Sensei_Training_Progress')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Sensei_Training_Progress';
  const fileName = `${sanitizedPrefix}_${formattedDate}.csv`;

  const scope = config.datasetScope || 'tasks';
  const filteredTaskCount = config.includeCompleted === false
    ? tasks.filter(t => t.progress < 100).length
    : tasks.length;
  const totalRecordCount =
    filteredTaskCount +
    (scope !== 'tasks' ? (extraData?.clinicMarkers?.length || 0) : 0) +
    (scope === 'full_telemetry' ? (extraData?.entities?.length || 0) : 0);

  const csvData = generateTasksCSVContent(tasks, {
    includeCompleted: config.includeCompleted,
    includeSyncEfficiency: config.includeSyncEfficiency,
    datasetScope: scope,
    clinicMarkers: extraData?.clinicMarkers,
    entities: extraData?.entities,
  });

  const byteLength = new Blob([csvData]).size;
  const fileSizeStr = byteLength > 1024 ? `${(byteLength / 1024).toFixed(1)} KB` : `${byteLength} B`;
  const destinationFolder = config.destinationFolder?.trim() || 'Drive Root';

  // If Google Drive token exists, resolve destination folder and upload directly to Google Drive
  if (token) {
    try {
      let folderId: string | null = null;
      if (config.destinationFolder?.trim()) {
        try {
          folderId = await ensureDriveFolderPath(token, config.destinationFolder.trim());
        } catch (folderErr) {
          console.warn("Drive folder resolution notice, uploading to root:", folderErr);
        }
      }

      const createdFile = await createDriveFile(token, fileName, csvData, 'text/csv', folderId);
      const logItem: DriveExportLogItem = {
        id: 'export_' + Date.now(),
        timestamp: timestamp.toISOString(),
        fileName: createdFile.name || fileName,
        taskCount: totalRecordCount,
        status: 'synced_to_drive',
        fileId: createdFile.id,
        webViewLink: createdFile.webViewLink,
        fileSize: fileSizeStr,
        trigger: triggerType,
        presetName: extraData?.presetName,
        destinationFolder,
      };
      return { success: true, logItem };
    } catch (err: unknown) {
      console.warn("Drive upload failed during automated export:", err);
      const errMsg = err instanceof Error ? err.message : String(err);

      const logItem: DriveExportLogItem = {
        id: 'export_' + Date.now(),
        timestamp: timestamp.toISOString(),
        fileName,
        taskCount: totalRecordCount,
        status: 'auth_required',
        fileSize: fileSizeStr,
        error: errMsg,
        trigger: triggerType,
        presetName: extraData?.presetName,
        destinationFolder,
      };
      return { success: false, logItem, error: errMsg };
    }
  } else {
    const logItem: DriveExportLogItem = {
      id: 'export_' + Date.now(),
      timestamp: timestamp.toISOString(),
      fileName,
      taskCount: totalRecordCount,
      status: 'auth_required',
      fileSize: fileSizeStr,
      error: 'Google Drive authorization required to sync directly to cloud.',
      trigger: triggerType,
      presetName: extraData?.presetName,
      destinationFolder,
    };
    return {
      success: false,
      logItem,
      error: 'Google Drive not connected. Please connect your Google account to enable cloud sync.'
    };
  }
};

export const generateTelemetryJSONBackupContent = (
  tasks: TrainingTask[],
  clinicMarkers: ClinicMarker[]
): string => {
  const payload = {
    system: 'Buddy_Sensei // Aetherium Neural Matrix',
    backupFormat: 'buddy_sensei_json_v1',
    exportedAt: new Date().toISOString(),
    summary: {
      trainingTasksCount: tasks.length,
      clinicMarkersCount: clinicMarkers.length,
    },
    trainingTasks: tasks,
    clinicMarkers: clinicMarkers,
  };
  return JSON.stringify(payload, null, 2);
};

export const executeTelemetryJsonDriveBackup = async (
  tasks: TrainingTask[],
  clinicMarkers: ClinicMarker[],
  config: AutomatedDriveExportConfig,
  customAccessToken?: string | null
): Promise<ExportExecutionResult> => {
  const token = customAccessToken || getCachedDriveToken();
  const timestamp = new Date();
  const formattedDate = timestamp.toISOString().replace(/[:.]/g, '-');
  const fileName = `Sensei_Tasks_Clinic_Backup_${formattedDate}.json`;

  const jsonContent = generateTelemetryJSONBackupContent(tasks, clinicMarkers);
  const totalRecordCount = tasks.length + clinicMarkers.length;
  const byteLength = new Blob([jsonContent]).size;
  const fileSizeStr = byteLength > 1024 ? `${(byteLength / 1024).toFixed(1)} KB` : `${byteLength} B`;
  const destinationFolder = config.destinationFolder?.trim() || 'Drive Root';

  if (token) {
    try {
      let folderId: string | null = null;
      if (config.destinationFolder?.trim()) {
        try {
          folderId = await ensureDriveFolderPath(token, config.destinationFolder.trim());
        } catch (folderErr) {
          console.warn("Drive folder resolution notice, uploading JSON backup to root:", folderErr);
        }
      }

      const createdFile = await createDriveFile(token, fileName, jsonContent, 'application/json', folderId);
      const logItem: DriveExportLogItem = {
        id: 'export_json_' + Date.now(),
        timestamp: timestamp.toISOString(),
        fileName: createdFile.name || fileName,
        taskCount: totalRecordCount,
        status: 'synced_to_drive',
        fileId: createdFile.id,
        webViewLink: createdFile.webViewLink,
        fileSize: fileSizeStr,
        trigger: 'json_backup',
        presetName: 'JSON Backup',
        destinationFolder,
      };
      return { success: true, logItem };
    } catch (err: unknown) {
      console.warn("Drive upload failed during JSON backup:", err);
      const errMsg = err instanceof Error ? err.message : String(err);

      const logItem: DriveExportLogItem = {
        id: 'export_json_' + Date.now(),
        timestamp: timestamp.toISOString(),
        fileName,
        taskCount: totalRecordCount,
        status: 'auth_required',
        fileSize: fileSizeStr,
        error: errMsg,
        trigger: 'json_backup',
        presetName: 'JSON Backup',
        destinationFolder,
      };
      return { success: false, logItem, error: errMsg };
    }
  } else {
    const logItem: DriveExportLogItem = {
      id: 'export_json_' + Date.now(),
      timestamp: timestamp.toISOString(),
      fileName,
      taskCount: totalRecordCount,
      status: 'auth_required',
      fileSize: fileSizeStr,
      error: 'Google Drive authorization required to save JSON backup to cloud.',
      trigger: 'json_backup',
      presetName: 'JSON Backup',
      destinationFolder,
    };
    return {
      success: false,
      logItem,
      error: 'Google Drive not connected. Please connect your Google account to save JSON backup.'
    };
  }
};

export interface SessionMetricPoint {
  time: string;
  stability: number;
  throughput: number;
  latency: number;
}

export interface NeuralMatrixMetric {
  label: string;
  val: string;
  change: string;
  icon: string;
}

export interface SessionTelemetryExportInput {
  sessionStartedAt: string;
  exportedAt?: string;
  activeTab: Tab;
  pilot: {
    displayName: string;
    email: string | null;
    tier: UserSubscriptionTier;
    isAuthenticated: boolean;
    isCloudSynced: boolean;
  };
  realClientCount: number;
  neuralCredits: number;
  senseiMetrics: SessionMetricPoint[];
  neuralMatrix: NeuralMatrixMetric[];
  tasks: TrainingTask[];
  clinicMarkers: ClinicMarker[];
  anomalies: AnomalyItem[];
  entities: Entity[];
}

export interface SessionTelemetryExportResult {
  fileName: string;
  byteSize: number;
  formattedSize: string;
  jsonContent: string;
}

const roundTo = (value: number, decimals = 2): number => {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
};

export const generateSessionTelemetryJSON = (input: SessionTelemetryExportInput): string => {
  const exportedAt = input.exportedAt || new Date().toISOString();
  const startedMs = Date.parse(input.sessionStartedAt);
  const exportedMs = Date.parse(exportedAt);
  const durationSeconds = Number.isFinite(startedMs) && Number.isFinite(exportedMs)
    ? Math.max(0, Math.round((exportedMs - startedMs) / 1000))
    : 0;

  const samples = input.senseiMetrics;
  const sampleCount = samples.length;
  const avgStability = sampleCount > 0
    ? roundTo(samples.reduce((sum, s) => sum + s.stability, 0) / sampleCount)
    : 0;
  const avgThroughput = sampleCount > 0
    ? roundTo(samples.reduce((sum, s) => sum + s.throughput, 0) / sampleCount)
    : 0;
  const avgLatency = sampleCount > 0
    ? roundTo(samples.reduce((sum, s) => sum + s.latency, 0) / sampleCount)
    : 0;
  const peakThroughput = sampleCount > 0
    ? roundTo(Math.max(...samples.map(s => s.throughput)))
    : 0;
  const minLatency = sampleCount > 0
    ? roundTo(Math.min(...samples.map(s => s.latency)))
    : 0;

  const tasksCount = input.tasks.length;
  const activeTasksCount = input.tasks.filter(t => t.progress < 100).length;
  const completedTasksCount = tasksCount - activeTasksCount;
  const totalTaskTimeSpent = input.tasks.reduce((sum, t) => sum + (t.timeSpent || 0), 0);
  const avgTaskProgress = tasksCount > 0
    ? roundTo(input.tasks.reduce((sum, t) => sum + t.progress, 0) / tasksCount, 1)
    : 0;

  const unresolvedAnomaliesCount = input.anomalies.filter(a => !a.resolved).length;

  const payload = {
    system: 'Buddy Sensei',
    format: 'buddy_sensei_session_telemetry_v1',
    exportedAt,
    session: {
      startedAt: input.sessionStartedAt,
      durationSeconds,
      activeTab: input.activeTab,
      pilot: {
        displayName: input.pilot.displayName,
        email: input.pilot.email,
        tier: input.pilot.tier,
        mode: input.pilot.isCloudSynced ? 'cloud' : input.pilot.isAuthenticated ? 'local_sandbox' : 'public_preview',
      },
      realClientCount: input.realClientCount,
      neuralCredits: input.neuralCredits,
    },
    summary: {
      metricSamplesCount: sampleCount,
      avgStability,
      avgThroughput,
      avgLatency,
      peakThroughput,
      minLatency,
      tasksCount,
      activeTasksCount,
      completedTasksCount,
      totalTaskTimeSpent,
      avgTaskProgress,
      clinicMarkersCount: input.clinicMarkers.length,
      anomaliesCount: input.anomalies.length,
      unresolvedAnomaliesCount,
      metaEntitiesCount: input.entities.length,
    },
    metrics: {
      timeSeries: samples,
      neuralMatrix: input.neuralMatrix,
    },
    telemetry: {
      trainingTasks: input.tasks,
      clinicMarkers: input.clinicMarkers,
      anomalies: input.anomalies,
      metaEntities: input.entities,
    },
  };

  return JSON.stringify(payload, null, 2);
};

export const downloadJsonFile = (fileName: string, jsonContent: string): number => {
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return blob.size;
};

export const exportSessionTelemetryToJson = (
  input: SessionTelemetryExportInput
): SessionTelemetryExportResult => {
  const exportedAt = input.exportedAt || new Date().toISOString();
  const safeTimestamp = exportedAt.replace(/[:.]/g, '-').slice(0, 19);
  const fileName = `buddy_sensei_session_telemetry_${safeTimestamp}.json`;
  const jsonContent = generateSessionTelemetryJSON({ ...input, exportedAt });
  const byteSize = downloadJsonFile(fileName, jsonContent);
  const formattedSize = byteSize >= 1024 ? `${(byteSize / 1024).toFixed(1)} KB` : `${byteSize} B`;

  return { fileName, byteSize, formattedSize, jsonContent };
};

export const formatMinutesReadable = (totalMinutes: number): string => {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
};

export interface SessionSnapshot {
  id: string;
  recordedAt: string;
  label: string;
  avgThroughput: number;
  avgStability: number;
  avgLatency: number;
  peakThroughput: number;
  minLatency: number;
  avgTaskProgress: number;
  completedTasksCount: number;
  tasksCount: number;
  totalTaskTimeMinutes: number;
  unresolvedAnomaliesCount: number;
  anomaliesCount: number;
}

export const SESSION_SNAPSHOTS_KEY = 'buddy_sensei_session_snapshots_v1';
const MAX_SESSION_SNAPSHOTS = 20;

export const loadSessionSnapshots = (): SessionSnapshot[] => {
  try {
    const raw = localStorage.getItem(SESSION_SNAPSHOTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const saveSessionSnapshots = (snapshots: SessionSnapshot[]): void => {
  try {
    localStorage.setItem(
      SESSION_SNAPSHOTS_KEY,
      JSON.stringify(snapshots.slice(0, MAX_SESSION_SNAPSHOTS))
    );
  } catch {
    // ignore storage errors
  }
};

export const buildSessionSnapshot = (input: {
  label?: string;
  senseiMetrics: SessionMetricPoint[];
  tasks: TrainingTask[];
  anomalies: AnomalyItem[];
}): SessionSnapshot => {
  const samples = input.senseiMetrics;
  const count = samples.length;
  const avgThroughput = count > 0 ? roundTo(samples.reduce((s, p) => s + p.throughput, 0) / count, 1) : 0;
  const avgStability = count > 0 ? roundTo(samples.reduce((s, p) => s + p.stability, 0) / count, 1) : 0;
  const avgLatency = count > 0 ? roundTo(samples.reduce((s, p) => s + p.latency, 0) / count, 2) : 0;
  const peakThroughput = count > 0 ? roundTo(Math.max(...samples.map(p => p.throughput)), 1) : 0;
  const minLatency = count > 0 ? roundTo(Math.min(...samples.map(p => p.latency)), 2) : 0;

  const tasksCount = input.tasks.length;
  const completedTasksCount = input.tasks.filter(t => t.progress >= 100).length;
  const avgTaskProgress = tasksCount > 0 ? roundTo(input.tasks.reduce((s, t) => s + t.progress, 0) / tasksCount, 1) : 0;
  const totalTaskTimeMinutes = roundTo(input.tasks.reduce((s, t) => s + (t.timeSpent || 0), 0), 1);

  const anomaliesCount = input.anomalies.length;
  const unresolvedAnomaliesCount = input.anomalies.filter(a => !a.resolved).length;
  const now = new Date();

  return {
    id: `snap_${now.getTime()}`,
    recordedAt: now.toISOString(),
    label: input.label || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    avgThroughput,
    avgStability,
    avgLatency,
    peakThroughput,
    minLatency,
    avgTaskProgress,
    completedTasksCount,
    tasksCount,
    totalTaskTimeMinutes,
    unresolvedAnomaliesCount,
    anomaliesCount,
  };
};

export const parseSessionTelemetryJSON = (rawJson: string): SessionSnapshot | null => {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') return null;
    const summary = parsed.summary;
    if (!summary || typeof summary !== 'object') return null;

    const exportedAt = typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString();
    const dateLabel = (() => {
      const d = new Date(exportedAt);
      return Number.isFinite(d.getTime())
        ? d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
        : 'Imported Session';
    })();

    return {
      id: `imported_${Date.now()}`,
      recordedAt: exportedAt,
      label: `Imported (${dateLabel})`,
      avgThroughput: Number(summary.avgThroughput) || 0,
      avgStability: Number(summary.avgStability) || 0,
      avgLatency: Number(summary.avgLatency) || 0,
      peakThroughput: Number(summary.peakThroughput) || 0,
      minLatency: Number(summary.minLatency) || 0,
      avgTaskProgress: Number(summary.avgTaskProgress) || 0,
      completedTasksCount: Number(summary.completedTasksCount) || 0,
      tasksCount: Number(summary.tasksCount) || 0,
      totalTaskTimeMinutes: Number(summary.totalTaskTimeSpent) || 0,
      unresolvedAnomaliesCount: Number(summary.unresolvedAnomaliesCount) || 0,
      anomaliesCount: Number(summary.anomaliesCount) || 0,
    };
  } catch {
    return null;
  }
};



