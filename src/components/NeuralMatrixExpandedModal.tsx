import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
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
  TrendingUp,
  BrainCircuit,
  Zap,
  Activity,
  Box,
  Layers,
  Sparkles,
} from 'lucide-react';
import { NEURAL_MATRIX_HISTORICAL_DATA } from '../lib/historicalTelemetryUtils';

interface NeuralMatrixExpandedModalProps {
  selectedLabel: string | null;
  onClose: () => void;
}

const iconMapping: Record<string, React.ElementType> = {
  'Precision Weaves': Zap,
  'Forza peak': Activity,
  'Psylocke Hexas': BrainCircuit,
  'KCD world-states': Box,
};

export const NeuralMatrixExpandedModal: React.FC<NeuralMatrixExpandedModalProps> = ({
  selectedLabel,
  onClose,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (selectedLabel) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedLabel, onClose]);

  if (!selectedLabel) return null;

  const detail = NEURAL_MATRIX_HISTORICAL_DATA[selectedLabel];
  if (!detail) return null;

  const IconComp = iconMapping[selectedLabel] || Layers;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-md"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ duration: 0.2 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="neural-matrix-modal-title"
          className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto custom-scrollbar rounded-2xl bg-slate-950 border border-cyan-500/40 p-6 shadow-2xl shadow-cyan-950/50 space-y-6 text-slate-100"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800">
            <div className="flex items-start gap-3.5">
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 shrink-0">
                <IconComp size={24} aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400 font-bold">
                    Neural Matrix Telemetry Detail
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                    {detail.discipline}
                  </span>
                </div>
                <h2 id="neural-matrix-modal-title" className="text-xl font-bold text-white tracking-tight mt-1">
                  {detail.label}
                </h2>
                <p className="text-xs font-mono text-slate-400 mt-0.5">
                  {detail.headline}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close telemetry detail dialog"
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          {/* Current Value & Trend Header */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 font-mono">
              <span className="text-[11px] text-slate-500 uppercase block">Current Value</span>
              <span className="text-2xl font-black text-white italic tracking-tight tabular-nums mt-0.5 block">
                {detail.currentVal}
              </span>
              <span className="text-[11px] text-emerald-400 block mt-1 inline-flex items-center gap-1">
                <TrendingUp size={12} />
                {detail.changeRate}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 font-mono">
              <span className="text-[11px] text-slate-500 uppercase block">6-Session Delta</span>
              <span className="text-2xl font-black text-cyan-400 italic tracking-tight tabular-nums mt-0.5 block">
                {detail.historicalTrend[detail.historicalTrend.length - 1].metricValue} vs {detail.historicalTrend[0].metricValue}
              </span>
              <span className="text-[11px] text-slate-400 block mt-1">
                Trajectory: Upward Trend
              </span>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 font-mono">
              <span className="text-[11px] text-slate-500 uppercase block">Telemetry Fidelity</span>
              <span className="text-2xl font-black text-emerald-400 italic tracking-tight tabular-nums mt-0.5 block">
                100.0%
              </span>
              <span className="text-[11px] text-slate-400 block mt-1">
                Zero telemetry corruption
              </span>
            </div>
          </div>

          {/* Historical Trend Chart */}
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 space-y-3 font-mono">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-200 font-semibold flex items-center gap-1.5">
                <Sparkles size={14} className="text-cyan-400" />
                6-Session Historical Trajectory Curve vs Benchmark
              </span>
              <span className="text-slate-500 text-[11px]">
                Gold line: Protocol Target Benchmark
              </span>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={detail.historicalTrend} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="neuralTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                  <XAxis
                    dataKey="session"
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
                    domain={['dataMin - 1', 'dataMax + 2']}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '8px',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '11px',
                    }}
                    formatter={(val, name) => {
                      if (name === 'metricValue') return [`${val}`, 'Recorded Value'];
                      if (name === 'benchmark') return [`${val}`, 'Target Benchmark'];
                      return [String(val), String(name)];
                    }}
                  />
                  <ReferenceLine
                    y={detail.historicalTrend[0].benchmark}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                    label={{ value: 'Target', fill: '#f59e0b', fontSize: 10, position: 'right' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="metricValue"
                    stroke="#06b6d4"
                    strokeWidth={2.5}
                    fill="url(#neuralTrendGrad)"
                    activeDot={{ r: 5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Telemetry KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {detail.telemetryKpis.map((kpi, i) => (
              <div key={i} className="p-3.5 rounded-xl bg-slate-900/50 border border-slate-800 font-mono">
                <span className="text-[10px] text-slate-500 uppercase block tracking-wider">{kpi.label}</span>
                <span className="text-lg font-bold text-white tabular-nums mt-0.5 block">{kpi.val}</span>
                <span className="text-[11px] text-slate-400 block mt-0.5">{kpi.sub}</span>
              </div>
            ))}
          </div>

          {/* Dimension Breakdown Progress Bars */}
          <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-3 font-mono">
            <span className="text-xs font-semibold text-slate-200 block uppercase tracking-wider">
              Discipline Sub-Matrix Performance Breakdown
            </span>
            <div className="space-y-3">
              {detail.breakdown.map((item, i) => (
                <div key={i} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800/80 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{item.dimension}</span>
                    <span className="text-cyan-400 tabular-nums">{item.metric}</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 rounded-full transition-all duration-300"
                      style={{ width: `${item.performance}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Historical Telemetry Notes */}
          <div className="p-4 rounded-xl bg-slate-900/30 border border-slate-800/80 text-xs font-mono text-slate-400 space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 block font-semibold">
              Telemetry Diagnostics Log
            </span>
            <p className="leading-relaxed text-slate-300">
              {detail.notes}
            </p>
          </div>

          {/* Footer */}
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
            >
              Close Telemetry Detail
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
