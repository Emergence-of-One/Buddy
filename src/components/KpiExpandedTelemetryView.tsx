import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import {
  X,
  Zap,
  Gauge,
  Activity,
  Clock,
  BarChart3,
  Globe,
} from 'lucide-react';
import type { SessionMetricPoint, SessionSnapshot } from '../lib/taskExportUtils';
import type { TrainingTask } from '../types';
import {
  getThroughputHistoricalTelemetry,
  getStabilityHistoricalTelemetry,
  getLatencyHistoricalTelemetry,
  getTaskProgressHistoricalTelemetry,
} from '../lib/historicalTelemetryUtils';

export type KpiMetricType = 'throughput' | 'stability' | 'latency' | 'tasks';

interface KpiExpandedTelemetryViewProps {
  metricType: KpiMetricType;
  metrics: SessionMetricPoint[];
  tasks: TrainingTask[];
  baselineSnapshot: SessionSnapshot | null;
  onClose: () => void;
}

export const KpiExpandedTelemetryView: React.FC<KpiExpandedTelemetryViewProps> = ({
  metricType,
  metrics,
  tasks,
  baselineSnapshot,
  onClose,
}) => {
  const throughputData = useMemo(
    () => getThroughputHistoricalTelemetry(metrics, baselineSnapshot?.avgThroughput || 340),
    [metrics, baselineSnapshot]
  );

  const stabilityData = useMemo(
    () => getStabilityHistoricalTelemetry(metrics, baselineSnapshot?.avgStability || 90),
    [metrics, baselineSnapshot]
  );

  const latencyData = useMemo(
    () => getLatencyHistoricalTelemetry(metrics, baselineSnapshot?.avgLatency || 4.2),
    [metrics, baselineSnapshot]
  );

  const taskData = useMemo(
    () => getTaskProgressHistoricalTelemetry(tasks),
    [tasks]
  );

  // Configuration map for the active metric
  const meta = useMemo(() => {
    switch (metricType) {
      case 'throughput':
        return {
          title: 'Throughput Telemetry & Bandwidth Allocation',
          headline: 'High-Fidelity Transmission Rates & Saturation Analysis',
          icon: Zap,
          accentColor: '#06b6d4',
          unit: 'Mbps',
          currentVal: `${throughputData.stats.avg.toFixed(1)} Mbps`,
          peakVal: `${throughputData.stats.max.toFixed(1)} Mbps`,
          baselineVal: baselineSnapshot ? `${baselineSnapshot.avgThroughput.toFixed(1)} Mbps` : '340.0 Mbps',
          delta: throughputData.stats.avg - (baselineSnapshot?.avgThroughput || 340),
        };
      case 'stability':
        return {
          title: 'Stability Telemetry & Jitter Variance',
          headline: 'Packet Consistency, Pacing Fidelity & Buffer Health',
          icon: Gauge,
          accentColor: '#8b5cf6',
          unit: '%',
          currentVal: `${stabilityData.stats.avg.toFixed(1)}%`,
          peakVal: `${stabilityData.stats.max.toFixed(1)}%`,
          baselineVal: baselineSnapshot ? `${baselineSnapshot.avgStability.toFixed(1)}%` : '90.0%',
          delta: stabilityData.stats.avg - (baselineSnapshot?.avgStability || 90),
        };
      case 'latency':
        return {
          title: 'Latency Telemetry & Regional Routing',
          headline: 'Percentile Round-Trip Times, Bufferbloat & Node Drift',
          icon: Activity,
          accentColor: '#10b981',
          unit: 'ms',
          currentVal: `${latencyData.stats.avg.toFixed(2)} ms`,
          peakVal: `${latencyData.stats.min.toFixed(2)} ms (Best)`,
          baselineVal: baselineSnapshot ? `${baselineSnapshot.avgLatency.toFixed(2)} ms` : '4.20 ms',
          delta: latencyData.stats.avg - (baselineSnapshot?.avgLatency || 4.2),
        };
      case 'tasks':
        return {
          title: 'Task Progress Telemetry & Training Velocity',
          headline: 'Completion Velocity, Priority Distribution & Discipline Breakdown',
          icon: Clock,
          accentColor: '#38bdf8',
          unit: '%',
          currentVal: `${taskData.completedTasksCount}/${tasks.length} Completed`,
          peakVal: `${taskData.velocityPerHour} tasks/hr`,
          baselineVal: baselineSnapshot ? `${baselineSnapshot.avgTaskProgress.toFixed(0)}%` : '65%',
          delta: null,
        };
    }
  }, [metricType, throughputData, stabilityData, latencyData, taskData, baselineSnapshot, tasks.length]);

  const IconComponent = meta.icon;

  return (
    <motion.div
      initial={{ opacity: 0, y: -10, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.99 }}
      transition={{ duration: 0.2 }}
      className="relative rounded-2xl bg-slate-950 border border-cyan-500/40 p-5 shadow-2xl shadow-cyan-950/40 space-y-6"
    >
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-700/80 text-cyan-400 shrink-0">
            <IconComponent size={20} aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400 font-bold">
                Advanced Historical Telemetry
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                Live Data Stream
              </span>
            </div>
            <h3 className="text-base font-bold text-white tracking-tight mt-0.5">
              {meta.title}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 font-mono">
              {meta.headline}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 self-end sm:self-center">
          <div className="text-right font-mono text-xs hidden sm:block">
            <span className="text-slate-500 block text-[10px] uppercase">Telemetry State</span>
            <span className="text-emerald-400 font-bold">Synchronized Nominal</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Collapse historical telemetry view"
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-slate-600 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Metric-Specific Telemetry Panels */}
      {metricType === 'throughput' && (
        <div className="space-y-6">
          {/* Top Stat Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Average Throughput</span>
              <span className="text-lg font-bold text-white tabular-nums">{throughputData.stats.avg} Mbps</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Mean across samples</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Peak Throughput</span>
              <span className="text-lg font-bold text-cyan-400 tabular-nums">{throughputData.stats.max} Mbps</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Burst Factor {throughputData.burstFactor}x</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">95th Percentile</span>
              <span className="text-lg font-bold text-white tabular-nums">{throughputData.stats.p95} Mbps</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Sustained High Band</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Bandwidth Saturation</span>
              <span className="text-lg font-bold text-emerald-400 tabular-nums">{throughputData.saturationPct}%</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Relative to 500M Cap</span>
            </div>
          </div>

          {/* Interactive Historical Throughput Curve */}
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                <BarChart3 size={14} className="text-cyan-400" />
                Historical Throughput Timeline Curve
              </span>
              <span className="text-slate-500 text-[11px] tabular-nums">
                Reference Line: Baseline ({baselineSnapshot?.avgThroughput || 340} Mbps)
              </span>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="tpDetailGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                  <XAxis dataKey="time" stroke="#64748b" tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickLine={false} axisLine={false} />
                  <YAxis stroke="#64748b" tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickLine={false} axisLine={false} domain={['dataMin - 20', 'dataMax + 20']} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '8px',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                    }}
                    formatter={(val) => [`${Number(val).toFixed(1)} Mbps`, 'Throughput']}
                  />
                  <ReferenceLine y={baselineSnapshot?.avgThroughput || 340} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: 'Baseline', fill: '#f59e0b', fontSize: 10, position: 'right' }} />
                  <Area type="monotone" dataKey="throughput" stroke="#06b6d4" strokeWidth={2.5} fill="url(#tpDetailGrad)" activeDot={{ r: 5 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Historical Rollup Windows & Packet Telemetry */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3 font-mono">
              <span className="text-xs font-semibold text-slate-200 block uppercase tracking-wider">
                Historical Telemetry Intervals
              </span>
              <div className="space-y-2">
                {throughputData.intervals.map((pt) => (
                  <div key={pt.interval} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                    <span className="text-slate-300">{pt.interval}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white tabular-nums">{pt.value} Mbps</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded ${pt.status === 'optimal' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-cyan-500/10 text-cyan-400'}`}>
                        {pt.status.toUpperCase()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3 font-mono">
              <span className="text-xs font-semibold text-slate-200 block uppercase tracking-wider">
                Network Adapter &amp; Packet Layer
              </span>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                  <span className="text-slate-400">Packet Ingestion Rate</span>
                  <span className="text-white font-bold tabular-nums">{throughputData.packetRate}</span>
                </div>
                <div className="flex justify-between p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                  <span className="text-slate-400">Traffic Allocation</span>
                  <span className="text-cyan-400 font-bold tabular-nums">{throughputData.downlinkRatio}</span>
                </div>
                <div className="flex justify-between p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                  <span className="text-slate-400">MTU Fragmentation Status</span>
                  <span className="text-emerald-400 font-bold tabular-nums">{throughputData.mtuFidelity}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {metricType === 'stability' && (
        <div className="space-y-6">
          {/* Top Stat Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Average Stability</span>
              <span className="text-lg font-bold text-white tabular-nums">{stabilityData.stats.avg}%</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">StdDev ±{stabilityData.stats.stdDev}%</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Estimated Jitter</span>
              <span className="text-lg font-bold text-violet-400 tabular-nums">±{stabilityData.estimatedJitterMs} ms</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Ultra-low frame jitter</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Zero-Drop Duration</span>
              <span className="text-lg font-bold text-emerald-400 tabular-nums">{stabilityData.zeroDropStreakMinutes} mins</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Continuous integrity</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Buffer Health</span>
              <span className="text-lg font-bold text-white tabular-nums">{stabilityData.bufferHealthScore}/100</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Dynamic buffer depth</span>
            </div>
          </div>

          {/* Stability Trend Chart */}
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                <Gauge size={14} className="text-violet-400" />
                Historical Stability &amp; Consistency Trajectory
              </span>
              <span className="text-slate-500 text-[11px] tabular-nums">
                Nominal Floor: 85%
              </span>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="stabDetailGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                  <XAxis dataKey="time" stroke="#64748b" tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickLine={false} axisLine={false} />
                  <YAxis stroke="#64748b" domain={[70, 100]} tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '8px',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                    }}
                    formatter={(val) => [`${Number(val).toFixed(1)}%`, 'Stability']}
                  />
                  <ReferenceLine y={85} stroke="#ef4444" strokeDasharray="3 3" label={{ value: 'Floor (85%)', fill: '#ef4444', fontSize: 10, position: 'insideBottomRight' }} />
                  <Area type="monotone" dataKey="stability" stroke="#8b5cf6" strokeWidth={2.5} fill="url(#stabDetailGrad)" activeDot={{ r: 5 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Stability breakdown & Historical Rollup */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3 font-mono">
              <span className="text-xs font-semibold text-slate-200 block uppercase tracking-wider">
                Historical Stability Windows
              </span>
              <div className="space-y-2">
                {stabilityData.intervals.map((pt) => (
                  <div key={pt.interval} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                    <span className="text-slate-300">{pt.interval}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white tabular-nums">{pt.value}%</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded ${pt.status === 'optimal' ? 'bg-violet-500/10 text-violet-400' : 'bg-slate-800 text-slate-400'}`}>
                        {pt.status.toUpperCase()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3 font-mono">
              <span className="text-xs font-semibold text-slate-200 block uppercase tracking-wider">
                Signal &amp; Buffer Telemetry
              </span>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                  <span className="text-slate-400">Packet Drop Rate</span>
                  <span className="text-emerald-400 font-bold tabular-nums">{stabilityData.packetDropRate}</span>
                </div>
                <div className="flex justify-between p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                  <span className="text-slate-400">Fiber Pacing Fidelity</span>
                  <span className="text-white font-bold tabular-nums">{stabilityData.fiberPacingFidelity}</span>
                </div>
                <div className="flex justify-between p-2 rounded-lg bg-slate-950/60 border border-slate-800/80">
                  <span className="text-slate-400">Buffer Depth Capacity</span>
                  <span className="text-cyan-400 font-bold tabular-nums">4,096 Packets</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {metricType === 'latency' && (
        <div className="space-y-6">
          {/* Top Stat Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Average Latency</span>
              <span className="text-lg font-bold text-emerald-400 tabular-nums">{latencyData.stats.avg} ms</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">P50: {latencyData.stats.p50} ms</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Best Latency</span>
              <span className="text-lg font-bold text-white tabular-nums">{latencyData.stats.min} ms</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Near-instant frame gate</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">99th Percentile</span>
              <span className="text-lg font-bold text-amber-400 tabular-nums">{latencyData.stats.p99} ms</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Worst spike bound</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Bufferbloat Rating</span>
              <span className="text-lg font-bold text-white truncate text-[13px]">{latencyData.bufferbloatRating}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Drift: {latencyData.clockDriftMs}</span>
            </div>
          </div>

          {/* Latency Timeline Chart */}
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                <Activity size={14} className="text-emerald-400" />
                Latency Time-Series Telemetry &amp; Jitter Spikes
              </span>
              <span className="text-slate-500 text-[11px] tabular-nums">
                Target Ceiling: 10.0 ms
              </span>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="latDetailGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                  <XAxis dataKey="time" stroke="#64748b" tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickLine={false} axisLine={false} />
                  <YAxis stroke="#64748b" tick={{ fill: '#64748b', fontSize: 11, fontFamily: 'var(--font-mono)' }} tickLine={false} axisLine={false} domain={[0, 'dataMax + 2']} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '8px',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                    }}
                    formatter={(val) => [`${Number(val).toFixed(2)} ms`, 'Latency']}
                  />
                  <ReferenceLine y={10} stroke="#ef4444" strokeDasharray="3 3" label={{ value: 'Warning (10ms)', fill: '#ef4444', fontSize: 10, position: 'insideTopRight' }} />
                  <Area type="monotone" dataKey="latency" stroke="#10b981" strokeWidth={2.5} fill="url(#latDetailGrad)" activeDot={{ r: 5 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Regional Routing Latency Matrix */}
          <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3 font-mono">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                <Globe size={14} className="text-cyan-400" />
                Regional Relay Node Telemetry Comparison
              </span>
              <span className="text-slate-500 text-[11px]">Direct Hop Matrix</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {latencyData.regionalNodes.map((node) => (
                <div key={node.region} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800/80 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-white font-semibold truncate">{node.region}</span>
                    <span className={`w-2 h-2 rounded-full ${node.status === 'optimal' ? 'bg-emerald-400 shadow-[0_0_6px_#10b981]' : node.status === 'nominal' ? 'bg-cyan-400' : 'bg-amber-400'}`} />
                  </div>
                  <div className="text-[11px] text-slate-500">{node.datacenter}</div>
                  <div className="flex items-baseline justify-between pt-1 border-t border-slate-800/60">
                    <span className="text-sm font-bold text-white tabular-nums">{node.latencyMs} ms</span>
                    <span className="text-[10px] text-slate-400">Jitter: ±{node.jitterMs}ms</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {metricType === 'tasks' && (
        <div className="space-y-6">
          {/* Top Stat Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Completion Ratio</span>
              <span className="text-lg font-bold text-white tabular-nums">
                {taskData.completedTasksCount} / {tasks.length}
              </span>
              <span className="text-[10px] text-emerald-400 block mt-0.5">
                {tasks.length > 0 ? Math.round((taskData.completedTasksCount / tasks.length) * 100) : 0}% Fully Done
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Active Objectives</span>
              <span className="text-lg font-bold text-cyan-400 tabular-nums">{taskData.activeTasksCount}</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">In Progress</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Total Time Logged</span>
              <span className="text-lg font-bold text-white tabular-nums">{taskData.totalTimeHours} hrs</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Across all titles</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800">
              <span className="text-[10px] text-slate-500 uppercase block">Velocity Pacing</span>
              <span className="text-lg font-bold text-purple-400 tabular-nums">{taskData.velocityPerHour} / hr</span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Tasks/hr velocity</span>
            </div>
          </div>

          {/* Breakdown by Priority & Game */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 font-mono">
            {/* Priority Distribution */}
            <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3">
              <span className="text-xs font-semibold text-slate-200 block uppercase tracking-wider">
                Tasks by Priority Classification
              </span>
              <div className="space-y-3">
                {taskData.priorityBreakdown.map((pb) => (
                  <div key={pb.priority} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800/80 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{pb.priority} Priority</span>
                      <span className="text-slate-400 tabular-nums">
                        {pb.completed} / {pb.count} Done ({pb.avgProgress}% avg)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pb.priority === 'High' ? 'bg-red-400' : pb.priority === 'Medium' ? 'bg-amber-400' : 'bg-cyan-400'}`}
                        style={{ width: `${pb.avgProgress}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Game Breakdown */}
            <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3">
              <span className="text-xs font-semibold text-slate-200 block uppercase tracking-wider">
                Competitive Game Telemetry Allocation
              </span>
              <div className="space-y-3">
                {taskData.gameBreakdown.map((gb) => (
                  <div key={gb.game} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800/80 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white truncate max-w-[180px]">{gb.game}</span>
                      <span className="text-slate-400 tabular-nums">{gb.completed}/{gb.count} done · {gb.totalTimeMinutes}m</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${gb.avgProgress}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};
