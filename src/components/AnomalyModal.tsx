import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, X, Terminal, Zap } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { AnomalyItem } from '../types';

interface AnomalyModalProps {
  anomaly: AnomalyItem | null;
  isOpen: boolean;
  onClose: () => void;
  onResolve: (id: string) => void;
}

export const AnomalyModal: React.FC<AnomalyModalProps> = ({
  anomaly,
  isOpen,
  onClose,
  onResolve,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!anomaly) return null;

  const severityColors = {
    Critical: 'bg-red-500/10 border-red-500/30 text-red-400',
    Warning: 'bg-amber-500/10 border-amber-500/30 text-amber-400',
    Info: 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400',
  }[anomaly.severity];

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="anomaly-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="w-full max-w-lg max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] bg-slate-950 border border-slate-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`p-2.5 rounded-2xl border shrink-0 ${severityColors}`}>
                  <AlertTriangle size={20} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 id="anomaly-modal-title" className="text-sm font-mono font-bold text-white uppercase tracking-wide">
                      Anomaly Diagnostics
                    </h3>
                    <span className={`text-[9px] font-mono px-2 py-0.5 rounded-full border uppercase ${severityColors}`}>
                      {anomaly.severity}
                    </span>
                  </div>
                  <p className="text-[10px] font-mono text-slate-400 truncate">
                    Subsystem: {anomaly.subsystem} • Detected {anomaly.timestamp}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close anomaly diagnostics"
                className="shrink-0 p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-900 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Content Details */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5 space-y-4">
              <div>
                <label className="text-[10px] font-mono text-slate-500 uppercase tracking-wider block mb-1">
                  Incident Title
                </label>
                <h4 className="text-sm font-mono font-bold text-slate-100">{anomaly.title}</h4>
              </div>

              {/* Log Trace */}
              <div>
                <label className="text-[10px] font-mono text-slate-500 uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
                  <Terminal size={12} className="text-cyan-400" /> System Log Trace
                </label>
                <div className="p-3 bg-slate-900/90 border border-slate-800 rounded-xl font-mono text-[11px] text-cyan-300/90 leading-relaxed overflow-x-auto">
                  <code>{anomaly.logTrace}</code>
                </div>
              </div>

              {/* Remediation Protocol */}
              <div>
                <label className="text-[10px] font-mono text-slate-500 uppercase tracking-wider block mb-1.5 flex items-center gap-1.5">
                  <Zap size={12} className="text-amber-400" /> Recommended Action
                </label>
                <div className="p-3 bg-amber-500/5 border border-amber-500/20 rounded-xl font-mono text-xs text-amber-200/90 leading-relaxed">
                  {anomaly.remediationStep}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 border-t border-slate-800/80 bg-slate-950">
              <span className="text-[10px] font-mono text-slate-500">
                Status: {anomaly.resolved ? 'RESOLVED' : 'ACTIVE THREAT'}
              </span>
              <div className="flex items-center gap-3 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-mono text-slate-400 hover:text-white rounded-xl border border-slate-800 hover:bg-slate-900 transition-colors cursor-pointer"
                >
                  Dismiss
                </button>
                {!anomaly.resolved ? (
                  <button
                    type="button"
                    onClick={() => {
                      onResolve(anomaly.id);
                      onClose();
                    }}
                    className="flex items-center gap-2 px-4 sm:px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider shadow-lg shadow-emerald-500/20 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 size={14} /> Execute Resolution
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-xl font-bold">
                    <CheckCircle2 size={14} /> Resolved
                  </span>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
