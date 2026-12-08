import { TrainingTask, ExportFrequency, AutomatedDriveExportConfig, DriveExportLogItem } from '../types';
import { createDriveFile, getCachedDriveToken } from './googleDrive';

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

export const generateTasksCSVContent = (
  tasks: TrainingTask[],
  options?: { includeCompleted?: boolean; includeSyncEfficiency?: boolean }
): string => {
  let list = tasks;
  if (options?.includeCompleted === false) {
    list = tasks.filter(t => t.progress < 100);
  }

  const headers = [
    "Task ID",
    "Objective Title",
    "Game Discipline",
    "Priority Level",
    "Progress (%)",
    "Time Spent (hrs)",
    "Sync Efficiency Score (%)",
    "Sync Efficiency Tier",
    "Completion Status",
    "Automated Export Timestamp"
  ];

  const escapeCsv = (field: unknown): string => {
    if (field === null || field === undefined) return '""';
    const str = String(field);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return `"${str}"`;
  };

  const rows = list.map(t => {
    const eff = calculateSyncEfficiency(t.progress, t.timeSpent || 0, t.priority);
    const status = t.progress >= 100 ? 'COMPLETED' : t.progress > 0 ? 'IN PROGRESS' : 'NOT STARTED';
    return [
      escapeCsv(t.id),
      escapeCsv(t.title),
      escapeCsv(t.game),
      escapeCsv(t.priority),
      escapeCsv(t.progress),
      escapeCsv(t.timeSpent ? (t.timeSpent / 3600).toFixed(2) : '0.00'),
      escapeCsv(eff.percent),
      escapeCsv(eff.label),
      escapeCsv(status),
      escapeCsv(new Date().toISOString())
    ].join(",");
  });

  return "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
};

export interface ExportExecutionResult {
  success: boolean;
  logItem: DriveExportLogItem;
  error?: string;
}

export const executeTaskDriveExport = async (
  tasks: TrainingTask[],
  config: AutomatedDriveExportConfig,
  customAccessToken?: string | null,
  triggerType: 'automated_schedule' | 'manual_test' = 'automated_schedule'
): Promise<ExportExecutionResult> => {
  const token = customAccessToken || getCachedDriveToken();
  const timestamp = new Date();
  const formattedDate = timestamp.toISOString().replace(/[:.]/g, '-');
  const fileName = `Sensei_Training_Progress_${formattedDate}.csv`;
  
  const csvData = generateTasksCSVContent(tasks, {
    includeCompleted: config.includeCompleted,
    includeSyncEfficiency: config.includeSyncEfficiency
  });

  const byteLength = new Blob([csvData]).size;
  const fileSizeStr = byteLength > 1024 ? `${(byteLength / 1024).toFixed(1)} KB` : `${byteLength} B`;

  // If Google Drive token exists, upload directly to Google Drive
  if (token) {
    try {
      const createdFile = await createDriveFile(token, fileName, csvData, 'text/csv');
      const logItem: DriveExportLogItem = {
        id: 'export_' + Date.now(),
        timestamp: timestamp.toISOString(),
        fileName: createdFile.name || fileName,
        taskCount: tasks.length,
        status: 'synced_to_drive',
        fileId: createdFile.id,
        webViewLink: createdFile.webViewLink,
        fileSize: fileSizeStr,
        trigger: triggerType
      };
      return { success: true, logItem };
    } catch (err: unknown) {
      console.warn("Drive upload failed during automated export:", err);
      const errMsg = err instanceof Error ? err.message : String(err);
      
      const logItem: DriveExportLogItem = {
        id: 'export_' + Date.now(),
        timestamp: timestamp.toISOString(),
        fileName,
        taskCount: tasks.length,
        status: 'auth_required',
        fileSize: fileSizeStr,
        error: errMsg,
        trigger: triggerType
      };
      return { success: false, logItem, error: errMsg };
    }
  } else {
    // If not authenticated, stage locally
    const logItem: DriveExportLogItem = {
      id: 'export_' + Date.now(),
      timestamp: timestamp.toISOString(),
      fileName,
      taskCount: tasks.length,
      status: 'auth_required',
      fileSize: fileSizeStr,
      error: 'Google Drive authorization required to sync directly to cloud.',
      trigger: triggerType
    };
    return { 
      success: false, 
      logItem, 
      error: 'Google Drive not connected. Please connect your Google account to enable cloud sync.' 
    };
  }
};
