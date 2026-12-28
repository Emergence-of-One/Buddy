import React, { useState, useEffect } from 'react';
import { Plus, X, Target, ListChecks, ChevronDown, ChevronRight, Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { TrainingTask, TaskSubTask } from '../types';

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateTask: (task: Omit<TrainingTask, 'id'>) => void;
}

const createSubTaskId = (): string =>
  'st_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);

export const CreateTaskModal: React.FC<CreateTaskModalProps> = ({
  isOpen,
  onClose,
  onCreateTask,
}) => {
  const [title, setTitle] = useState('');
  const [game, setGame] = useState('Valorant');
  const [priority, setPriority] = useState<'High' | 'Medium' | 'Low'>('High');
  const [initialProgress, setInitialProgress] = useState(0);
  const [isChecklistOpen, setIsChecklistOpen] = useState(false);
  const [subTasks, setSubTasks] = useState<TaskSubTask[]>([]);
  const [newStepTitle, setNewStepTitle] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const effectiveProgress = subTasks.length > 0
    ? Math.round((subTasks.filter(st => st.completed).length / subTasks.length) * 100)
    : initialProgress;

  const handleAddStep = () => {
    const trimmed = newStepTitle.trim().slice(0, 160);
    if (!trimmed || subTasks.length >= 30) return;
    setSubTasks(prev => [
      ...prev,
      { id: createSubTaskId(), title: trimmed, completed: false },
    ]);
    setNewStepTitle('');
    setIsChecklistOpen(true);
  };

  const handleToggleStep = (stepId: string) => {
    setSubTasks(prev =>
      prev.map(st => (st.id === stepId ? { ...st, completed: !st.completed } : st))
    );
  };

  const handleRemoveStep = (stepId: string) => {
    setSubTasks(prev => prev.filter(st => st.id !== stepId));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    onCreateTask({
      title: title.trim(),
      game,
      priority,
      progress: effectiveProgress,
      timeSpent: 0,
      ...(subTasks.length > 0 ? { subTasks } : {}),
    });

    // Reset and close
    setTitle('');
    setGame('Valorant');
    setPriority('High');
    setInitialProgress(0);
    setSubTasks([]);
    setNewStepTitle('');
    setIsChecklistOpen(false);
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
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] bg-slate-950 border border-slate-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-800/80 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/20 rounded-2xl text-cyan-400 shrink-0">
                  <Target size={20} />
                </div>
                <div className="min-w-0">
                  <h3 id="create-task-modal-title" className="text-sm font-mono font-bold text-white uppercase tracking-wide">
                    New Neural Objective
                  </h3>
                  <p className="text-[10px] font-mono text-slate-400 truncate">
                    Deploy training task into neural telemetry queue
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close new objective modal"
                className="shrink-0 p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-900 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5 space-y-4">
                <div>
                  <label className="text-[10px] font-mono text-slate-400 uppercase tracking-wider block mb-1.5">
                    Objective Title
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Micro-Flick Tracking Calibration"
                    className="w-full bg-slate-900/80 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/50"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                          className={`flex-1 py-1.5 text-[10px] font-mono uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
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

                {/* Collapsible Step Checklist / Sub-Tasks Builder */}
                <div className="rounded-2xl border border-slate-800/90 bg-slate-900/40 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setIsChecklistOpen(prev => !prev)}
                    aria-expanded={isChecklistOpen}
                    className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-900/70 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isChecklistOpen ? (
                        <ChevronDown size={14} className="text-cyan-400 shrink-0" />
                      ) : (
                        <ChevronRight size={14} className="text-slate-400 shrink-0" />
                      )}
                      <ListChecks size={14} className="text-cyan-400 shrink-0" />
                      <span className="text-[11px] font-mono font-semibold text-slate-200 uppercase tracking-wider truncate">
                        Milestone Checklist
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                      {subTasks.length}/30 steps
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {isChecklistOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18 }}
                        className="overflow-hidden border-t border-slate-800/80"
                      >
                        <div className="p-3 space-y-2.5">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              maxLength={160}
                              value={newStepTitle}
                              onChange={(e) => setNewStepTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddStep();
                                }
                              }}
                              placeholder="Add a milestone step..."
                              className="flex-1 min-w-0 bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                            />
                            <button
                              type="button"
                              onClick={handleAddStep}
                              disabled={!newStepTitle.trim() || subTasks.length >= 30}
                              aria-label="Add milestone step"
                              className="shrink-0 p-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 disabled:opacity-40 cursor-pointer transition-colors"
                            >
                              <Plus size={14} />
                            </button>
                          </div>

                          {subTasks.length > 0 ? (
                            <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                              {subTasks.map((step, idx) => (
                                <li
                                  key={step.id}
                                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800/80"
                                >
                                  <input
                                    type="checkbox"
                                    checked={step.completed}
                                    onChange={() => handleToggleStep(step.id)}
                                    aria-label={`Mark step ${idx + 1} complete`}
                                    className="rounded border-slate-700 bg-slate-950 text-cyan-500 accent-cyan-400 cursor-pointer shrink-0"
                                  />
                                  <span
                                    className={`flex-1 min-w-0 text-[11px] font-mono truncate ${
                                      step.completed ? 'line-through text-slate-500' : 'text-slate-200'
                                    }`}
                                  >
                                    {step.title}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveStep(step.id)}
                                    aria-label={`Remove step ${step.title}`}
                                    className="p-1 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer shrink-0"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-[10px] font-mono text-slate-500 italic px-1">
                              Break this objective into trackable steps. Initial progress auto-syncs when steps are added.
                            </p>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                      {subTasks.length > 0 ? 'Initial Progress (Synced from Steps)' : 'Initial Sync Progress'}
                    </label>
                    <span className="text-xs font-mono text-cyan-400 font-bold tabular-nums">{effectiveProgress}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    disabled={subTasks.length > 0}
                    value={effectiveProgress}
                    onChange={(e) => setInitialProgress(parseInt(e.target.value))}
                    className="w-full h-1.5 bg-slate-900 rounded-lg appearance-none cursor-pointer accent-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="shrink-0 flex items-center justify-end gap-3 px-4 py-3 sm:px-6 sm:py-4 border-t border-slate-800/80 bg-slate-950">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-mono text-slate-400 hover:text-white rounded-xl border border-slate-800 hover:bg-slate-900 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider shadow-lg shadow-cyan-500/20 transition-all cursor-pointer whitespace-nowrap"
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
