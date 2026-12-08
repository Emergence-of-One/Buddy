import React, { useReducer, useState, useEffect } from 'react';
import { 
  Shield, Zap, Trophy, Link,
  Layers, X
} from 'lucide-react';
import { TrainingGoal, TrainingTaskWithGoal, TaskGoalLinkState, TaskGoalAction } from '../types';

interface TeamUpSynergy {
  name: string;
  pair: string;
  effect: string;
  s0WinRateImpact: string;
}

const INITIAL_GOALS: TrainingGoal[] = [
  {
    id: "g_1",
    title: "Master S1 Invisible Woman Kinetic Dome",
    description: "Achieve 1158+ average damage blocked and 10.1 assists per competitive engagement.",
    targetDate: "2026-10-15",
    linkedTaskIds: ["t_1", "t_2"],
    category: "Game Sense",
    progress: 75
  },
  {
    id: "g_2",
    title: "Sub-00:08.809 Forza Apex Run",
    description: "Lock differential at 78% and achieve a verified 12,000 continuous skill chain.",
    targetDate: "2026-10-20",
    linkedTaskIds: ["t_3"],
    category: "Mechanics",
    progress: 90
  },
  {
    id: "g_3",
    title: "Skalitz Paladin Vitality Lock",
    description: "Max vitality to level 10 and maintain 12 stable world-states in KCD.",
    targetDate: "2026-10-30",
    linkedTaskIds: [],
    category: "Game Sense",
    progress: 40
  }
];

const INITIAL_TASKS: TrainingTaskWithGoal[] = [
  {
    id: "t_1",
    title: "Midtown Escort Kinetic Barrier Placement",
    priority: "High",
    game: "Marvel Rivals",
    progress: 80,
    timeSpent: 120,
    goalId: "g_1"
  },
  {
    id: "t_2",
    title: "Thor + Storm Lightning Relay Synchronization",
    priority: "High",
    game: "Marvel Rivals",
    progress: 70,
    timeSpent: 95,
    goalId: "g_1"
  },
  {
    id: "t_3",
    title: "Koenigsegg Differential Lock Calibration",
    priority: "Medium",
    game: "Forza Horizon",
    progress: 95,
    timeSpent: 160,
    goalId: "g_2"
  },
  {
    id: "t_4",
    title: "Skalitz Nettle Resistance Perk Farming",
    priority: "Low",
    game: "Kingdom Come: Deliverance",
    progress: 35,
    timeSpent: 45
  },
  {
    id: "t_5",
    title: "Dishonored 2 Ghost Run Clean Hands Timing",
    priority: "Medium",
    game: "Dishonored 2",
    progress: 60,
    timeSpent: 80
  }
];

function taskGoalReducer(state: TaskGoalLinkState, action: TaskGoalAction): TaskGoalLinkState {
  switch (action.type) {
    case 'BULK_LINK_TASKS': {
      const { goalId, taskIds } = action;
      // Set O1 optimization using Set
      const taskIdSet = new Set(taskIds);

      // Update tasks
      const updatedTasks = state.tasks.map(task => {
        if (taskIdSet.has(task.id)) {
          return { ...task, goalId };
        }
        return task;
      });

      // Update goals
      const updatedGoals = state.goals.map(goal => {
        if (goal.id === goalId) {
          const currentIds = new Set(goal.linkedTaskIds);
          taskIds.forEach(id => currentIds.add(id));
          return { ...goal, linkedTaskIds: Array.from(currentIds) };
        } else {
          // Remove if assigned to another goal
          return {
            ...goal,
            linkedTaskIds: goal.linkedTaskIds.filter(id => !taskIdSet.has(id))
          };
        }
      });

      return {
        ...state,
        tasks: updatedTasks,
        goals: updatedGoals,
        selectedTaskIds: []
      };
    }

    case 'UNLINK_TASK': {
      const { taskId } = action;
      return {
        ...state,
        tasks: state.tasks.map(t => t.id === taskId ? { ...t, goalId: undefined } : t),
        goals: state.goals.map(g => ({
          ...g,
          linkedTaskIds: g.linkedTaskIds.filter(id => id !== taskId)
        }))
      };
    }

    case 'TOGGLE_TASK_SELECTION': {
      const { taskId } = action;
      const isSelected = state.selectedTaskIds.includes(taskId);
      return {
        ...state,
        selectedTaskIds: isSelected
          ? state.selectedTaskIds.filter(id => id !== taskId)
          : [...state.selectedTaskIds, taskId]
      };
    }

    case 'CLEAR_SELECTION': {
      return {
        ...state,
        selectedTaskIds: []
      };
    }

    case 'UPDATE_TASK_PROGRESS': {
      return {
        ...state,
        tasks: state.tasks.map(t => t.id === action.taskId ? { ...t, progress: action.progress } : t)
      };
    }

    case 'ADD_TASK': {
      return {
        ...state,
        tasks: [action.task, ...state.tasks]
      };
    }

    case 'ADD_GOAL': {
      return {
        ...state,
        goals: [action.goal, ...state.goals]
      };
    }

    default:
      return state;
  }
}

export const LockerRoomTab: React.FC = () => {
  const [state, dispatch] = useReducer(taskGoalReducer, {
    tasks: INITIAL_TASKS,
    goals: INITIAL_GOALS,
    selectedTaskIds: []
  });

  const [teamUps, setTeamUps] = useState<TeamUpSynergy[]>([]);
  const [selectedGoalId, setSelectedGoalId] = useState<string>(INITIAL_GOALS[0].id);
  const [isLongPressModalOpen, setIsLongPressModalOpen] = useState(false);
  const [longPressItem, setLongPressItem] = useState<TrainingTaskWithGoal | TrainingGoal | null>(null);
  const [pressTimer, setPressTimer] = useState<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fetch('/api/meta/teamups')
      .then(res => res.json())
      .then(data => setTeamUps(data.teamUpSynergies || []))
      .catch(err => console.error("Failed to load team-ups", err));
  }, []);

  const handleBulkLink = () => {
    if (state.selectedTaskIds.length === 0 || !selectedGoalId) return;
    dispatch({
      type: 'BULK_LINK_TASKS',
      goalId: selectedGoalId,
      taskIds: state.selectedTaskIds
    });
  };

  // Long-press toolbar modal simulation (safe-no-op)
  const handleTouchStart = (item: TrainingTaskWithGoal | TrainingGoal) => {
    const timer = setTimeout(() => {
      setLongPressItem(item);
      setIsLongPressModalOpen(true);
    }, 600);
    setPressTimer(timer);
  };

  const handleTouchEnd = () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <Shield className="w-6 h-6 text-yellow-400" />
            Locker Room &amp; Aetherium Team-Up Regimens
          </h2>
          <p className="text-slate-400 text-sm">
            Bi-directional Goal &lt;-&gt; Task dispatching, Marvel Rivals 47-Hero synergy detection, and training routines.
          </p>
        </div>

        {/* Selected Tasks Bulk Actions Floating Bar */}
        {state.selectedTaskIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-slate-900 px-4 py-2.5 rounded-xl border border-cyan-500/60 ring-1 ring-cyan-500/30 shadow-xl">
            <span className="text-xs font-mono text-cyan-400 font-bold tabular-nums">
              {state.selectedTaskIds.length} Tasks Selected
            </span>
            <select
              value={selectedGoalId}
              onChange={(e) => setSelectedGoalId(e.target.value)}
              className="px-2 py-1 rounded bg-slate-950 text-xs font-mono text-white border border-slate-700"
            >
              {state.goals.map(g => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
            </select>
            <button
              onClick={handleBulkLink}
              className="px-3 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-mono font-bold cursor-pointer"
            >
              BULK_LINK
            </button>
            <button
              onClick={() => dispatch({ type: 'CLEAR_SELECTION' })}
              className="p-1 rounded text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Team-Up Synergies Detection Bar (47 Heroes Meta) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white font-mono flex items-center gap-2">
            <Zap className="w-4 h-4 text-yellow-400" />
            Active Team-Up Detection (Marvel Rivals 47-Hero Meta)
          </h3>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-yellow-950 text-yellow-400 border border-yellow-800/40">
            5 Signature Combos
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {teamUps.map((tu, idx) => (
            <div key={idx} className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-white font-mono">{tu.name}</span>
                <span className="text-[10px] font-mono text-emerald-400">{tu.s0WinRateImpact}</span>
              </div>
              <div className="text-[11px] font-mono text-cyan-400">{tu.pair}</div>
              <p className="text-[11px] text-slate-300 font-sans leading-tight">{tu.effect}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Bidirectional Linking Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Goals Column */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white font-mono flex items-center gap-2">
              <Trophy className="w-4 h-4 text-cyan-400" />
              Strategic Goals ({state.goals.length})
            </h3>
            <span className="text-xs text-slate-400 font-mono">Goal &#123;linkedTaskIds&#125;</span>
          </div>

          <div className="space-y-3">
            {state.goals.map((goal) => {
              const linkedTasks = state.tasks.filter(t => goal.linkedTaskIds.includes(t.id));
              return (
                <div 
                  key={goal.id} 
                  className="p-5 rounded-2xl border border-slate-800 bg-slate-900/50 space-y-3"
                  onMouseDown={() => handleTouchStart(goal)}
                  onMouseUp={handleTouchEnd}
                  onTouchStart={() => handleTouchStart(goal)}
                  onTouchEnd={handleTouchEnd}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800/40">
                      {goal.category}
                    </span>
                    <span className="text-xs font-mono text-slate-400">
                      Target: {goal.targetDate}
                    </span>
                  </div>

                  <h4 className="text-base font-bold text-white tracking-tight">{goal.title}</h4>
                  <p className="text-xs text-slate-300 font-sans leading-relaxed">{goal.description}</p>

                  {/* Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono text-slate-400">
                      <span>Progression</span>
                      <span className="text-emerald-400 font-bold">{goal.progress}%</span>
                    </div>
                    <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${goal.progress}%` }}></div>
                    </div>
                  </div>

                  {/* Linked Tasks Badges */}
                  <div className="pt-2 border-t border-slate-800/60 space-y-1.5">
                    <div className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">
                      Linked Tasks ({linkedTasks.length}):
                    </div>
                    {linkedTasks.length === 0 ? (
                      <div className="text-xs text-slate-500 font-mono italic">No tasks linked. Select tasks on right to link.</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {linkedTasks.map(t => (
                          <span 
                            key={t.id}
                            className="inline-flex items-center gap-1.5 text-xs font-mono px-2.5 py-1 rounded-lg bg-slate-950 text-slate-300 border border-slate-800"
                          >
                            <span>{t.title}</span>
                            <button
                              onClick={() => dispatch({ type: 'UNLINK_TASK', taskId: t.id })}
                              className="text-slate-500 hover:text-red-400 cursor-pointer"
                              title="Unlink"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Tasks Column */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white font-mono flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400" />
              Assigned Training Tasks ({state.tasks.length})
            </h3>
            <span className="text-xs text-slate-400 font-mono">Task &#123;goalId&#125;</span>
          </div>

          <div className="space-y-3">
            {state.tasks.map((task) => {
              const isSelected = state.selectedTaskIds.includes(task.id);
              const parentGoal = state.goals.find(g => g.id === task.goalId);
              return (
                <div
                  key={task.id}
                  onClick={() => dispatch({ type: 'TOGGLE_TASK_SELECTION', taskId: task.id })}
                  className={`p-4 rounded-xl border transition-all cursor-pointer space-y-3 ${
                    isSelected
                      ? 'border-cyan-500 bg-cyan-950/20'
                      : 'border-slate-800 bg-slate-900/40 hover:bg-slate-900/70'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} // handled by div onClick
                        className="rounded border-slate-700 bg-slate-950 text-cyan-500"
                      />
                      <span className="text-sm font-bold text-white font-mono">{task.title}</span>
                    </div>

                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                      task.priority === 'High' ? 'bg-red-950 text-red-400 border border-red-800/40' :
                      task.priority === 'Medium' ? 'bg-yellow-950 text-yellow-400 border border-yellow-800/40' :
                      'bg-slate-800 text-slate-300'
                    }`}>
                      {task.priority} Priority
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs font-mono text-slate-400 tabular-nums">
                    <span>{task.game}</span>
                    <span>Progress: {task.progress}%</span>
                  </div>

                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={task.progress}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => dispatch({
                      type: 'UPDATE_TASK_PROGRESS',
                      taskId: task.id,
                      progress: Number(e.target.value)
                    })}
                    className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                  />

                  {parentGoal ? (
                    <div className="text-[11px] font-mono text-cyan-400 flex items-center gap-1">
                      <Link className="w-3 h-3" />
                      Linked to: {parentGoal.title}
                    </div>
                  ) : (
                    <div className="text-[11px] font-mono text-slate-500 italic">
                      Unlinked task (click to select for batch linking)
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Long-Press Modal (Safe No-Op) */}
      {isLongPressModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-mono text-cyan-400 font-bold uppercase">
                Goal Context Toolbar (Safe No-Op)
              </span>
              <button onClick={() => setIsLongPressModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-300 font-mono">
              Action triggered for: <strong>{longPressItem?.title}</strong>
            </div>
            <div className="space-y-2">
              <button
                onClick={() => setIsLongPressModalOpen(false)}
                className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 text-left px-3"
              >
                1. Re-evaluate Neural Accuracy
              </button>
              <button
                onClick={() => setIsLongPressModalOpen(false)}
                className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 text-left px-3"
              >
                2. Export to Google Drive JSON
              </button>
              <button
                onClick={() => setIsLongPressModalOpen(false)}
                className="w-full py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-xs font-mono text-black font-bold text-center"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
