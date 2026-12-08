import React, { useState, useEffect } from 'react';
import { 
  Sparkles, HelpCircle, RefreshCw, X, Check
} from 'lucide-react';
import { NeuralRecommendation } from '../types';

export const RecommendationsTab: React.FC = () => {
  const [recommendations, setRecommendations] = useState<NeuralRecommendation[]>([]);
  const [selectedRec, setSelectedRec] = useState<NeuralRecommendation | null>(null);
  const [explanationData, setExplanationData] = useState<{
    explanation?: {
      why?: string;
      dataPoint?: string;
      expectedGain?: string;
      riskIfNotApplied?: string;
    }
  } | null>(null);
  const [loadingExpl, setLoadingExpl] = useState(false);

  useEffect(() => {
    fetch('/api/recommendations')
      .then(res => res.json())
      .then(data => setRecommendations(data))
      .catch(err => console.error("Failed to load recommendations", err));
  }, []);

  const handleExplain = async (rec: NeuralRecommendation) => {
    setSelectedRec(rec);
    setLoadingExpl(true);
    try {
      const res = await fetch('/api/rec-explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recId: rec.id })
      });
      const data = await res.json();
      setExplanationData(data);
    } catch (err) {
      console.error("Failed to fetch rec explanation", err);
    } finally {
      setLoadingExpl(false);
    }
  };

  const toggleApply = (id: string) => {
    setRecommendations(prev => prev.map(r => 
      r.id === id ? { ...r, applied: !r.applied } : r
    ));
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-cyan-400" />
            Neural Recommendations &amp; Rec-Explain
          </h2>
          <p className="text-slate-400 text-sm">
            AI-driven playstyle calibrations grounded in real telemetry triggers, input latencies, and match win rates.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-slate-400 bg-slate-900/60 px-3 py-1.5 rounded-xl border border-slate-800">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          Engine: Aetherium Diagnostic V2 (4ms Sync)
        </div>
      </div>

      {/* Recommendations Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {recommendations.map((rec) => (
          <div
            key={rec.id}
            className={`p-5 rounded-2xl border transition-all flex flex-col justify-between space-y-4 ${
              rec.applied 
                ? 'border-emerald-500/40 bg-emerald-950/10' 
                : 'border-slate-800 bg-slate-900/40 hover:bg-slate-900/70 hover:border-slate-700'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  {rec.game}
                </span>

                <span className="text-[11px] font-mono text-cyan-400 font-bold">
                  {Math.round(rec.confidence * 100)}% Confidence
                </span>
              </div>

              <div className="text-xs font-mono text-slate-400 mb-1">
                Type: <span className="text-slate-200">{rec.type}</span>
              </div>

              <h3 className="text-base font-bold text-white tracking-tight leading-snug">
                {rec.title}
              </h3>

              <p className="text-xs text-slate-300 font-sans mt-2 leading-relaxed">
                {rec.summary}
              </p>

              <div className="mt-3 p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/80 text-[11px] text-slate-400 font-mono">
                <span className="text-yellow-400 font-semibold">Trigger:</span> {rec.telemetryTrigger}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800/60 flex items-center justify-between gap-2">
              <button
                onClick={() => handleExplain(rec)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-400 text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Rec-Explain
              </button>

              <button
                onClick={() => toggleApply(rec.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                  rec.applied 
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' 
                    : 'bg-cyan-500 hover:bg-cyan-400 text-black'
                }`}
              >
                {rec.applied ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Applied
                  </>
                ) : (
                  <>
                    Apply Fix
                  </>
                )}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Rec-Explain Diagnostic Drawer / Modal */}
      {selectedRec && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800/40">
                  REASONING ENGINE • {selectedRec.game}
                </span>
                <h3 className="text-lg font-bold text-white mt-1.5">{selectedRec.title}</h3>
                <div className="text-xs text-slate-400 font-mono">
                  Telemetry trigger: {selectedRec.telemetryTrigger}
                </div>
              </div>
              <button onClick={() => setSelectedRec(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingExpl ? (
              <div className="p-8 text-center text-xs font-mono text-cyan-400">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2" />
                Synthesizing telemetry neural reasoning...
              </div>
            ) : (
              <div className="space-y-4 text-xs font-mono">
                {/* 1. Why */}
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <div className="text-cyan-400 font-bold uppercase tracking-wider text-[10px]">
                    1. Why This Recommendation Was Generated
                  </div>
                  <p className="text-slate-200 font-sans leading-relaxed text-xs">
                    {explanationData?.explanation?.why || selectedRec.explanation.why}
                  </p>
                </div>

                {/* 2. Data Point */}
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <div className="text-purple-400 font-bold uppercase tracking-wider text-[10px]">
                    2. Grounded Telemetry Data Point
                  </div>
                  <p className="text-slate-200 font-sans leading-relaxed text-xs">
                    {explanationData?.explanation?.dataPoint || selectedRec.explanation.dataPoint}
                  </p>
                </div>

                {/* 3. Expected Gain */}
                <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-800/40 space-y-1">
                  <div className="text-emerald-400 font-bold uppercase tracking-wider text-[10px]">
                    3. Expected Performance Gain
                  </div>
                  <p className="text-emerald-200 font-sans leading-relaxed text-xs">
                    {explanationData?.explanation?.expectedGain || selectedRec.explanation.expectedGain}
                  </p>
                </div>

                {/* 4. Risk If Not Applied */}
                <div className="p-3.5 rounded-xl bg-red-950/20 border border-red-800/40 space-y-1">
                  <div className="text-red-400 font-bold uppercase tracking-wider text-[10px]">
                    4. Strategic Risk If Not Applied
                  </div>
                  <p className="text-red-200 font-sans leading-relaxed text-xs">
                    {explanationData?.explanation?.riskIfNotApplied || selectedRec.explanation.riskIfNotApplied}
                  </p>
                </div>
              </div>
            )}

            <div className="flex justify-between items-center pt-3 border-t border-slate-800">
              <span className="text-[11px] font-mono text-slate-500">
                Model: gemini-3.8-flash • Confidence: {Math.round(selectedRec.confidence * 100)}%
              </span>

              <button
                onClick={() => setSelectedRec(null)}
                className="px-4 py-2 rounded-xl bg-cyan-500 text-black font-bold text-xs cursor-pointer"
              >
                Close Explanation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
