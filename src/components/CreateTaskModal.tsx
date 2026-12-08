import React, { useState, useEffect } from 'react';
import { Plus, X, Target } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { TrainingTask } from '../types';

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateTask: (task: Omit<TrainingTask, 'id'>) => void;
}

export const CreateTaskModal: React.FC<CreateTaskModalProps> = ({
  isOpen,
  onClose,
  onCreateTask,
}) => {
  const [title, setTitle] = useState('');
  const [game, setGame] = useState('Valorant');
  const [priority, setPriority] = useState<'High' | 'Medium' | 'Low'>('High');
  const [initialProgress, setInitialProgress] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    onCreateTask({
      title: title.trim(),
      game,
      priority,
      progress: initialProgress,
      timeSpent: 0,
    });

    // Reset and close
    setTitle('');
    setGame('Valorant');
    setPriority('High');
    setInitialProgress(0);
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-task-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="w-full max-w-md bg-slate-950 border border-slate-800 rounded-3xl p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/20 rounded-2xl text-cyan-400">
                  <Target size={20} />
                </div>
                <div>
                  <h3 id="create-task-modal-title" className="text-sm font-mono font-bold text-white uppercase tracking-wide">
                    New Neural Objective
                  </h3>
                  <p className="text-[10px] font-mono text-slate-400">
                    Deploy training task into neural telemetry queue
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close new objective modal"
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-900 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block mb-1.5">
                  Objective Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Micro-Flick Tracking Calibration"
                  className="w-full bg-slate-900/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block mb-1.5">
                    Target Environment
                  </label>
                  <select
                    value={game}
                    onChange={(e) => setGame(e.target.value)}
                    className="w-full bg-slate-900/80 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/50"
                  >
                    <option value="Valorant">Valorant</option>
                    <option value="CS2">CS2</option>
                    <option value="Apex Legends">Apex Legends</option>
                    <option value="Overwatch 2">Overwatch 2</option>
                    <option value="KovaaKs">KovaaK's</option>
                    <option value="Aetherium Core">Aetherium Core</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block mb-1.5">
                    Sync Priority
                  </label>
                  <div className="flex bg-slate-900/80 p-1 rounded-xl border border-slate-800">
                    {(['High', 'Medium', 'Low'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={`flex-1 py-1.5 text-[10px] font-mono uppercase tracking-wider rounded-lg transition-all ${
                          priority === p
                            ? p === 'High'
                              ? 'bg-red-500/20 border border-red-500/40 text-red-400 font-bold'
                              : p === 'Medium'
                              ? 'bg-amber-500/20 border border-amber-500/40 text-amber-400 font-bold'
                              : 'bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 font-bold'
                            : 'text-slate-500 hover:text-slate-300'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                    Initial Sync Progress
                  </label>
                  <span className="text-xs font-mono text-cyan-400 font-bold">{initialProgress}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={initialProgress}
                  onChange={(e) => setInitialProgress(parseInt(e.target.value))}
                  className="w-full h-1.5 bg-slate-900 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-mono text-slate-400 hover:text-white rounded-xl border border-slate-800 hover:bg-slate-900 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider shadow-lg shadow-cyan-500/20 transition-all"
                >
                  <Plus size={14} /> Create Objective
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
