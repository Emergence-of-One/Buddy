import React, { useMemo, useRef, useState } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  Activity,
  BookmarkPlus,
  Upload,
  Trash2,
  X,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Zap,
  Gauge,
} from 'lucide-react';
import type { AnomalyItem, TrainingTask } from '../types';
import {
  type SessionMetricPoint,
  type SessionSnapshot,
  buildSessionSnapshot,
  formatMinutesReadable,
  loadSessionSnapshots,
  parseSessionTelemetryJSON,
  saveSessionSnapshots,
} from '../lib/taskExportUtils';

type MetricView = 'all' | 'throughput' | 'stability' | 'latency';
type SampleWindow = '6' | '12' | 'all';

interface DashboardAnalyticsPanelProps {
  senseiMetrics: SessionMetricPoint[];
  tasks: TrainingTask[];
  anomalies: AnomalyItem[];
  onNotify: (msg: string, opts?: { category?: 'system'; severity?: 'success' | 'error' | 'info'; title?: string }) => void;
  rightRailSlot: React.ReactNode;
}

const formatDelta = (current: number, baseline: number, unit: string, lowerIsBetter = false) => {
  const diff = Math.round((current - baseline) * 10) / 10;
  if (Math.abs(diff) < 0.05) {
    return { text: `0${unit}`, positive: null as boolean | null };
  }
  const sign = diff > 0 ? '+' : '';
  const positive = lowerIsBetter ? diff < 0 : diff > 0;
  return { text: `${sign}${diff}${unit}`, positive };
};

export const DashboardAnalyticsPanel: React.FC<DashboardAnalyticsPanelProps> = ({
  senseiMetrics,
  tasks,
  anomalies,
  onNotify,
  rightRailSlot,
}) => {
  const [metricView, setMetricView] = useState<MetricView>('all');
  const [sampleWindow, setSampleWindow] = useState<SampleWindow>('all');
  const [snapshots, setSnapshots] = useState<SessionSnapshot[]>(() => loadSessionSnapshots());
  const [comparisonSnapshot, setComparisonSnapshot] = useState<SessionSnapshot | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const visibleMetrics = useMemo(() => {
    if (sampleWindow === 'all') return senseiMetrics;
    const count = Number(sampleWindow);
    return senseiMetrics.slice(-count);
  }, [senseiMetrics, sampleWindow]);

  const currentSnapshot = useMemo(
    () => buildSessionSnapshot({ senseiMetrics, tasks, anomalies, label: 'Current Session' }),
    [senseiMetrics, tasks, anomalies]
  );

  // Baseline is either imported comparison JSON, or the most recent saved snapshot
  const baseline = comparisonSnapshot || (snapshots.length > 0 ? snapshots[0] : null);

  const anomalyStats = useMemo(() => {
    const total = anomalies.length;
    const resolved = anomalies.filter((a) => a.resolved).length;
    const unresolved = total - resolved;
    const critical = anomalies.filter((a) => a.severity === 'Critical').length;
    const warning = anomalies.filter((a) => a.severity === 'Warning').length;
    const info = anomalies.filter((a) => a.severity === 'Info').length;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 100;
    return { total, resolved, unresolved, critical, warning, info, resolutionRate };
  }, [anomalies]);

  const handleSaveSnapshot = () => {
    const nextSnap = buildSessionSnapshot({
      senseiMetrics,
      tasks,
      anomalies,
    });
    const updated = [nextSnap, ...snapshots].slice(0, 20);
    setSnapshots(updated);
    saveSessionSnapshots(updated);
    onNotify(`Saved session snapshot (${nextSnap.label}).`, {
      category: 'system',
      severity: 'success',
      title: 'Snapshot Recorded',
    });
  };

  const handleClearSnapshots = () => {
    setSnapshots([]);
    saveSessionSnapshots([]);
    if (!comparisonSnapshot) {
      onNotify('Cleared saved session snapshots.', {
        category: 'system',
        severity: 'info',
        title: 'History Cleared',
      });
    }
  };

  const handleImportComparisonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseSessionTelemetryJSON(text);
      if (!parsed) {
        onNotify('Invalid session JSON file. Export a session telemetry file from Buddy Sensei first.', {
          category: 'system',
          severity: 'error',
          title: 'Import Failed',
        });
        return;
      }
      setComparisonSnapshot(parsed);
      onNotify(`Loaded comparison session: ${parsed.label}`, {
        category: 'system',
        severity: 'success',
        title: 'Comparison Loaded',
      });
    } catch {
      onNotify('Could not read the selected JSON file.', {
        category: 'system',
        severity: 'error',
        title: 'Import Failed',
      });
    }
  };

  const kpiCards = [
    {
      label: 'Avg Throughput',
      value: `${currentSnapshot.avgThroughput.toFixed(1)} Mbps`,
      sub: `Peak ${currentSnapshot.peakThroughput.toFixed(1)} Mbps`,
      icon: Zap,
      delta: baseline ? formatDelta(currentSnapshot.avgThroughput, baseline.avgThroughput, ' Mbps') : null,
    },
    {
      label: 'Avg Stability',
      value: `${currentSnapshot.avgStability.toFixed(1)}%`,
      sub: `${visibleMetrics.length} samples shown`,
      icon: Gauge,
      delta: baseline ? formatDelta(currentSnapshot.avgStability, baseline.avgStability, '%') : null,
    },
    {
      label: 'Avg Latency',
      value: `${currentSnapshot.avgLatency.toFixed(2)} ms`,
      sub: `Best ${currentSnapshot.minLatency.toFixed(2)} ms`,
      icon: Activity,
      delta: baseline ? formatDelta(currentSnapshot.avgLatency, baseline.avgLatency, ' ms', true) : null,
    },
    {
      label: 'Task Progress',
      value: `${currentSnapshot.avgTaskProgress.toFixed(0)}%`,
      sub: `${currentSnapshot.completedTasksCount}/${currentSnapshot.tasksCount} done · ${formatMinutesReadable(currentSnapshot.totalTaskTimeMinutes)} logged`,
      icon: Clock,
      delta: baseline ? formatDelta(currentSnapshot.avgTaskProgress, baseline.avgTaskProgress, '%') : null,
    },
  ];

  const renderDeltaBadge = (delta: { text: string; positive: boolean | null } | null) => {
    if (!delta) return null;
    const toneClass =
      delta.positive === true
        ? 'text-emerald-400'
        : delta.positive === false
          ? 'text-red-400'
          : 'text-slate-400';
    const IconComp = delta.positive === true ? TrendingUp : delta.positive === false ? TrendingDown : Minus;
    return (
      <span className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${toneClass}`}>
        <IconComp size={12} aria-hidden="true" />
        <span>{delta.text}</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Real Computed KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((kpi) => {
          const IconComp = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-2xl bg-slate-950/80 border border-slate-800/80 p-5 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-slate-400">{kpi.label}</span>
                <IconComp size={15} className="text-cyan-400 shrink-0" aria-hidden="true" />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold tracking-tight text-white tabular-nums">{kpi.value}</span>
                {renderDeltaBadge(kpi.delta)}
              </div>
              <div className="text-[11px] font-mono text-slate-500 tabular-nums">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Main Chart + Right Support Nodes */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 rounded-2xl bg-slate-950/80 border border-slate-800/80 overflow-hidden flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-800/60 bg-slate-900/40">
            <div className="flex items-center gap-2 min-w-0">
              <Activity size={16} className="text-cyan-400 shrink-0" aria-hidden="true" />
              <span className="text-sm font-semibold text-white truncate">Operational Tempo</span>
              <span className="text-xs font-mono text-slate-500 hidden sm:inline">
                ({visibleMetrics.length} samples)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Metric Switcher */}
              <div className="flex items-center gap-1 p-1 bg-slate-900/80 rounded-lg border border-slate-800">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'throughput', label: 'Throughput' },
                    { id: 'stability', label: 'Stability' },
                    { id: 'latency', label: 'Latency' },
                  ] as { id: MetricView; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMetricView(item.id)}
                    className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      metricView === item.id
                        ? 'bg-cyan-500 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Window Filter */}
              <div className="flex items-center gap-1 p-1 bg-slate-900/80 rounded-lg border border-slate-800">
                {(
                  [
                    { id: '6', label: '6' },
                    { id: '12', label: '12' },
                    { id: 'all', label: 'All' },
                  ] as { id: SampleWindow; label: string }[]
                ).map((win) => (
                  <button
                    key={win.id}
                    type="button"
                    onClick={() => setSampleWindow(win.id)}
                    aria-label={`Show last ${win.label} metric samples`}
                    className={`px-2 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                      sampleWindow === win.id
                        ? 'bg-slate-700 text-white font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {win.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-5 flex-1">
            {visibleMetrics.length === 0 ? (
              <div className="h-72 flex flex-col items-center justify-center text-center gap-2 text-slate-400 text-xs font-mono">
                <Activity size={24} className="text-slate-600" aria-hidden="true" />
                <span>No metric samples available yet.</span>
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={visibleMetrics} margin={{ top: 8, right: 16, left: -8, bottom: 0 }}>
                    <defs>
                      <linearGradient id="dashThroughputGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="dashStabilityGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="dashLatencyGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.24} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                    <XAxis
                      dataKey="time"
                      stroke="#64748b"
                      tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#64748b"
                      tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }}
                      tickLine={false}
                      axisLine={false}
                      width={44}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: '10px',
                        fontSize: '12px',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-primary)',
                      }}
                      formatter={(value, name) => {
                        const num = Number(value ?? 0);
                        if (name === 'throughput') return [`${num.toFixed(1)} Mbps`, 'Throughput'];
                        if (name === 'stability') return [`${num.toFixed(1)}%`, 'Stability'];
                        if (name === 'latency') return [`${num.toFixed(2)} ms`, 'Latency'];
                        return [String(value ?? ''), String(name ?? '')];
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '11px', fontFamily: 'var(--font-mono)', paddingTop: '8px' }}
                      formatter={(value) => {
                        if (value === 'throughput') return 'Throughput (Mbps)';
                        if (value === 'stability') return 'Stability (%)';
                        if (value === 'latency') return 'Latency (ms)';
                        return value;
                      }}
                    />
                    {(metricView === 'all' || metricView === 'throughput') && (
                      <Area
                        type="monotone"
                        dataKey="throughput"
                        stroke="#06b6d4"
                        strokeWidth={2}
                        fill="url(#dashThroughputGrad)"
                        activeDot={{ r: 4 }}
                      />
                    )}
                    {(metricView === 'all' || metricView === 'stability') && (
                      <Area
                        type="monotone"
                        dataKey="stability"
                        stroke="#8b5cf6"
                        strokeWidth={2}
                        fill="url(#dashStabilityGrad)"
                        activeDot={{ r: 4 }}
                      />
                    )}
                    {metricView === 'latency' && (
                      <Area
                        type="monotone"
                        dataKey="latency"
                        stroke="#10b981"
                        strokeWidth={2}
                        fill="url(#dashLatencyGrad)"
                        activeDot={{ r: 4 }}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col">{rightRailSlot}</div>
      </div>

      {/* Anomaly Diagnostics + Session History & Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Anomaly Diagnostics */}
        <div className="rounded-2xl bg-slate-950/80 border border-slate-800/80 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-amber-400 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-white">Anomaly Diagnostics</h3>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {anomalyStats.resolutionRate}% resolved
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                style={{ width: `${anomalyStats.resolutionRate}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 size={12} className="text-emerald-400" aria-hidden="true" />
                {anomalyStats.resolved} resolved
              </span>
              <span>{anomalyStats.unresolved} active of {anomalyStats.total} total</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="rounded-xl bg-slate-900/60 border border-slate-800/70 p-3 text-center">
              <div className="text-[11px] font-mono text-red-400">Critical</div>
              <div className="text-xl font-bold text-white tabular-nums mt-0.5">{anomalyStats.critical}</div>
            </div>
            <div className="rounded-xl bg-slate-900/60 border border-slate-800/70 p-3 text-center">
              <div className="text-[11px] font-mono text-amber-400">Warning</div>
              <div className="text-xl font-bold text-white tabular-nums mt-0.5">{anomalyStats.warning}</div>
            </div>
            <div className="rounded-xl bg-slate-900/60 border border-slate-800/70 p-3 text-center">
              <div className="text-[11px] font-mono text-cyan-400">Info</div>
              <div className="text-xl font-bold text-white tabular-nums mt-0.5">{anomalyStats.info}</div>
            </div>
          </div>
        </div>

        {/* Session History & JSON Comparison */}
        <div className="rounded-2xl bg-slate-950/80 border border-slate-800/80 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Session History &amp; Compare</h3>
              <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                {comparisonSnapshot
                  ? `Comparing against ${comparisonSnapshot.label}`
                  : snapshots.length > 0
                    ? `${snapshots.length} saved snapshot${snapshots.length === 1 ? '' : 's'} (deltas vs latest)`
                    : 'Save snapshots or import a session JSON to compare'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportComparisonFile}
                className="hidden"
                aria-label="Import session telemetry JSON for comparison"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload size={13} aria-hidden="true" />
                <span>Compare JSON</span>
              </button>
              <button
                type="button"
                onClick={handleSaveSnapshot}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookmarkPlus size={13} aria-hidden="true" />
                <span>Save Snapshot</span>
              </button>
            </div>
          </div>

          {comparisonSnapshot && (
            <div className="rounded-xl bg-slate-900/60 border border-cyan-500/30 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-cyan-400 font-semibold truncate">{comparisonSnapshot.label}</span>
                <button
                  type="button"
                  onClick={() => setComparisonSnapshot(null)}
                  aria-label="Clear comparison session"
                  className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                <div>
                  <span className="text-slate-500 block">Throughput</span>
                  <span className="text-slate-200">{comparisonSnapshot.avgThroughput.toFixed(1)} → {currentSnapshot.avgThroughput.toFixed(1)}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Stability</span>
                  <span className="text-slate-200">{comparisonSnapshot.avgStability.toFixed(1)}% → {currentSnapshot.avgStability.toFixed(1)}%</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Latency</span>
                  <span className="text-slate-200">{comparisonSnapshot.avgLatency.toFixed(2)} → {currentSnapshot.avgLatency.toFixed(2)} ms</span>
                </div>
              </div>
            </div>
          )}

          {snapshots.length > 0 ? (
            <div className="space-y-2">
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                {snapshots.slice(0, 6).map((snap) => (
                  <div
                    key={snap.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-900/50 border border-slate-800/70 text-[11px] font-mono tabular-nums"
                  >
                    <span className="text-slate-300 truncate">{snap.label}</span>
                    <span className="text-slate-400 whitespace-nowrap shrink-0">
                      {snap.avgThroughput.toFixed(0)} Mbps · {snap.avgStability.toFixed(0)}% · {snap.avgLatency.toFixed(1)} ms
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleClearSnapshots}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
                >
                  <Trash2 size={12} aria-hidden="true" />
                  <span>Clear History</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="py-4 text-center text-xs font-mono text-slate-500">
              No saved snapshots yet. Click <strong className="text-slate-300">Save Snapshot</strong> to start tracking trends.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
