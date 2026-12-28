import React, { useReducer, useState, useEffect, useRef, useMemo } from 'react';
import { 
  Shield, Zap, Trophy, Link, Plus,
  Layers, X, Trash2, RefreshCw, AlertTriangle, Check,
  Activity, Play, Pause, Clock,
  ChevronDown, ChevronRight, ListChecks, Lock, Pencil, ArrowUp, ArrowDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
  deleteField,
  serverTimestamp
} from 'firebase/firestore';
import { auth, db, isCloudUser, handleFirestoreError, OperationType } from '../lib/firebase';
import { calculateSyncEfficiency, formatMinutesReadable } from '../lib/taskExportUtils';
import { TrainingGoal, TrainingTask, TrainingTaskWithGoal, TaskSubTask, TaskGoalLinkState, TaskGoalAction } from '../types';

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
    progress: 67,
    timeSpent: 120,
    goalId: "g_1",
    subTasks: [
      { id: "st_i1_1", title: "Review Midtown first-choke sightline timings", completed: true },
      { id: "st_i1_2", title: "Hit 1,158+ average damage blocked in scrims", completed: true },
      { id: "st_i1_3", title: "Track ultimates before deploying Kinetic Dome", completed: false },
    ]
  },
  {
    id: "t_2",
    title: "Thor + Storm Lightning Relay Synchronization",
    priority: "High",
    game: "Marvel Rivals",
    progress: 50,
    timeSpent: 95,
    goalId: "g_1",
    subTasks: [
      { id: "st_i2_1", title: "Sync verbal 3-2-1 countdown cue in comms", completed: true },
      { id: "st_i2_2", title: "Execute 5 clean chained dives without stagger", completed: false },
    ]
  },
  {
    id: "t_3",
    title: "Koenigsegg Differential Lock Calibration",
    priority: "Medium",
    game: "Forza Horizon",
    progress: 100,
    timeSpent: 160,
    goalId: "g_2",
    subTasks: [
      { id: "st_i3_1", title: "Set rear differential lock to 78%", completed: true },
      { id: "st_i3_2", title: "Verify 12,000 continuous skill chain", completed: true },
    ]
  },
  {
    id: "t_4",
    title: "Skalitz Nettle Resistance Perk Farming",
    priority: "Low",
    game: "Kingdom Come: Deliverance",
    progress: 33,
    timeSpent: 45,
    subTasks: [
      { id: "st_i4_1", title: "Harvest initial 100 nettles along west road", completed: true },
      { id: "st_i4_2", title: "Unlock Resistance (+2 Vitality) perk", completed: false },
      { id: "st_i4_3", title: "Verify save-state stability checkpoint", completed: false },
    ]
  },
  {
    id: "t_5",
    title: "Dishonored 2 Ghost Run Clean Hands Timing",
    priority: "Medium",
    game: "Dishonored 2",
    progress: 50,
    timeSpent: 80,
    subTasks: [
      { id: "st_i5_1", title: "Scout rooftop chandelier bypass route", completed: true },
      { id: "st_i5_2", title: "Clear mission summary with zero detections", completed: false },
    ]
  }
];

function createGoalId(): string {
  return 'g_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
}

function createSubTaskId(): string {
  return 'st_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
}

type ExtendedTaskGoalAction =
  | TaskGoalAction
  | { type: 'DELETE_TASK'; taskId: string }
  | { type: 'FORCE_SYNC_TASK'; taskId: string }
  | { type: 'SET_GOALS'; goals: TrainingGoal[] }
  | { type: 'DELETE_GOAL'; goalId: string }
  | { type: 'SYNC_EXTERNAL_TASKS'; tasks: TrainingTaskWithGoal[] }
  | { type: 'UPDATE_TASK_TIME'; taskId: string; timeSpent: number };

function taskGoalReducer(state: TaskGoalLinkState, action: ExtendedTaskGoalAction): TaskGoalLinkState {
  switch (action.type) {
    case 'SET_GOALS': {
      return {
        ...state,
        goals: action.goals
      };
    }

    case 'DELETE_GOAL': {
      const { goalId } = action;
      return {
        ...state,
        goals: state.goals.filter(g => g.id !== goalId),
        tasks: state.tasks.map(t => t.goalId === goalId ? { ...t, goalId: undefined } : t)
      };
    }

    case 'SYNC_EXTERNAL_TASKS': {
      return {
        ...state,
        tasks: action.tasks
      };
    }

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
          return { ...goal, linkedTaskIds: Array.from(currentIds).slice(0, 50) };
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

    case 'DELETE_TASK': {
      const { taskId } = action;
      return {
        ...state,
        tasks: state.tasks.filter(t => t.id !== taskId),
        selectedTaskIds: state.selectedTaskIds.filter(id => id !== taskId),
        goals: state.goals.map(g => ({
          ...g,
          linkedTaskIds: g.linkedTaskIds.filter(id => id !== taskId)
        }))
      };
    }

    case 'FORCE_SYNC_TASK': {
      // Mark or bump progress/sync timestamp for the task
      return {
        ...state,
        tasks: state.tasks.map(t => t.id === action.taskId ? { ...t, progress: Math.max(t.progress, 100) } : t)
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

    case 'UPDATE_TASK_SUBTASKS': {
      return {
        ...state,
        tasks: state.tasks.map(t =>
          t.id === action.taskId
            ? {
                ...t,
                subTasks: action.subTasks,
                ...(action.progress !== undefined ? { progress: action.progress } : {})
              }
            : t
        )
      };
    }

    case 'UPDATE_TASK_TIME': {
      return {
        ...state,
        tasks: state.tasks.map(t => t.id === action.taskId ? { ...t, timeSpent: action.timeSpent } : t)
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

interface LockerRoomTabProps {
  externalTasks?: TrainingTaskWithGoal[];
  isCloudSynced?: boolean;
  onCreateTask?: (task: Omit<TrainingTask, 'id'>) => Promise<void>;
  onUpdateTaskProgress?: (taskId: string, progress: number) => Promise<void>;
  onUpdateTaskSubTasks?: (taskId: string, subTasks: TaskSubTask[], nextProgress?: number) => Promise<void>;
  onUpdateTaskTime?: (taskId: string, timeSpentMinutes: number) => Promise<void>;
  onDeleteTask?: (taskId: string) => Promise<void>;
}

export const LockerRoomTab: React.FC<LockerRoomTabProps> = ({
  externalTasks,
  isCloudSynced = false,
  onUpdateTaskProgress,
  onUpdateTaskSubTasks,
  onUpdateTaskTime,
  onDeleteTask,
}) => {
  const [state, dispatch] = useReducer(taskGoalReducer, {
    tasks: externalTasks && externalTasks.length > 0 ? externalTasks : INITIAL_TASKS,
    goals: INITIAL_GOALS,
    selectedTaskIds: []
  });

  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(() => {
    const initialList = externalTasks && externalTasks.length > 0 ? externalTasks : INITIAL_TASKS;
    return initialList.length > 0 ? new Set([initialList[0].id]) : new Set();
  });
  const [newStepDrafts, setNewStepDrafts] = useState<Record<string, string>>({});
  const [editingStep, setEditingStep] = useState<{ taskId: string; stepId: string; title: string } | null>(null);

  const cloudGoalIdsRef = useRef<Set<string>>(new Set());

  const [teamUps, setTeamUps] = useState<TeamUpSynergy[]>([]);
  const [selectedGoalId, setSelectedGoalId] = useState<string>(INITIAL_GOALS[0].id);
  const [isLongPressModalOpen, setIsLongPressModalOpen] = useState(false);
  const [longPressItem, setLongPressItem] = useState<TrainingTaskWithGoal | TrainingGoal | null>(null);
  const [pressTimer, setPressTimer] = useState<ReturnType<typeof setTimeout> | null>(null);

  // Create Goal Modal State
  const [isNewGoalModalOpen, setIsNewGoalModalOpen] = useState(false);
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalDescription, setNewGoalDescription] = useState('');
  const [newGoalTargetDate, setNewGoalTargetDate] = useState('2026-12-01');
  const [newGoalCategory, setNewGoalCategory] = useState<TrainingGoal['category']>('Game Sense');
  const [isSavingGoal, setIsSavingGoal] = useState(false);

  // Confirmation Modal State for Deleting or Forcing Task Sync
  const [confirmModalState, setConfirmModalState] = useState<{
    isOpen: boolean;
    action: 'delete' | 'sync' | null;
    task: TrainingTaskWithGoal | null;
  }>({
    isOpen: false,
    action: null,
    task: null,
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [analyticsView, setAnalyticsView] = useState<'productivity' | 'by_game'>('productivity');
  const [activeTimerTaskId, setActiveTimerTaskId] = useState<string | null>(null);
  const [extraSecondsByTask, setExtraSecondsByTask] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!activeTimerTaskId) return;
    const interval = setInterval(() => {
      setExtraSecondsByTask((prev) => ({
        ...prev,
        [activeTimerTaskId]: (prev[activeTimerTaskId] || 0) + 1,
      }));
    }, 1000);
    return () => clearInterval(interval);
  }, [activeTimerTaskId]);

  const flushTaskTimer = async (taskId: string) => {
    const extraSec = extraSecondsByTask[taskId] || 0;
    const wholeMinutes = Math.floor(extraSec / 60);
    if (wholeMinutes <= 0) {
      if (extraSec > 0) {
        showToast(`Kept +${extraSec}s buffered locally (logs once a full minute completes).`);
      }
      return;
    }

    const targetTask = state.tasks.find((t) => t.id === taskId);
    if (!targetTask) return;

    const nextTimeSpent = Math.min(10000000, Math.round((targetTask.timeSpent || 0) + wholeMinutes));
    const remainderSec = extraSec % 60;

    dispatch({ type: 'UPDATE_TASK_TIME', taskId, timeSpent: nextTimeSpent });
    setExtraSecondsByTask((prev) => ({ ...prev, [taskId]: remainderSec }));

    if (onUpdateTaskTime) {
      await onUpdateTaskTime(taskId, nextTimeSpent);
    } else if (isCloudSynced && isCloudUser(auth.currentUser) && targetTask.progress !== 100) {
      try {
        await updateDoc(doc(db, 'tasks', taskId), {
          timeSpent: nextTimeSpent,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `tasks/${taskId}`);
        } catch (loggedErr) {
          console.error('Failed to persist task timer:', loggedErr);
        }
      }
    }

    showToast(
      targetTask.progress === 100
        ? `Saved +${wholeMinutes}m locally (completed task is sync-locked in cloud).`
        : `Saved +${wholeMinutes}m to "${targetTask.title}".`
    );
  };

  const productivityData = useMemo(
    () =>
      state.tasks.map((t, idx) => {
        const extraMins = (extraSecondsByTask[t.id] || 0) / 60;
        const totalMins = Math.round(((t.timeSpent || 0) + extraMins) * 10) / 10;
        const efficiency = calculateSyncEfficiency(t.progress, totalMins, t.priority).percent;
        const shortName = t.title.length > 14 ? `${t.title.slice(0, 12)}…` : t.title;
        return {
          label: `T${idx + 1}: ${shortName}`,
          title: t.title,
          game: t.game,
          progress: t.progress,
          timeSpentMin: totalMins,
          efficiency,
        };
      }),
    [state.tasks, extraSecondsByTask]
  );

  const gameBreakdownData = useMemo(() => {
    const map = new Map<string, { game: string; totalMins: number; progressSum: number; count: number }>();
    state.tasks.forEach((t) => {
      const extraMins = (extraSecondsByTask[t.id] || 0) / 60;
      const totalMins = (t.timeSpent || 0) + extraMins;
      const entry = map.get(t.game) || { game: t.game, totalMins: 0, progressSum: 0, count: 0 };
      entry.totalMins += totalMins;
      entry.progressSum += t.progress;
      entry.count += 1;
      map.set(t.game, entry);
    });
    return Array.from(map.values()).map((entry) => ({
      game: entry.game.length > 18 ? `${entry.game.slice(0, 16)}…` : entry.game,
      fullGame: entry.game,
      totalMins: Math.round(entry.totalMins * 10) / 10,
      avgProgress: Math.round(entry.progressSum / Math.max(1, entry.count)),
    }));
  }, [state.tasks, extraSecondsByTask]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    fetch('/api/meta/teamups')
      .then(res => res.json())
      .then(data => setTeamUps(data.teamUpSynergies || []))
      .catch(err => console.error("Failed to load team-ups", err));
  }, []);

  // Synchronize tasks from App.tsx Firestore state
  useEffect(() => {
    if (externalTasks) {
      dispatch({ type: 'SYNC_EXTERNAL_TASKS', tasks: externalTasks });
    }
  }, [externalTasks]);

  // Real-time /goals Firestore subscription for cloud users
  useEffect(() => {
    const currentUser = auth.currentUser;
    if (!isCloudSynced || !isCloudUser(currentUser) || !currentUser) {
      cloudGoalIdsRef.current = new Set();
      return;
    }

    const goalsQuery = query(
      collection(db, 'goals'),
      where('userId', '==', currentUser.uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      goalsQuery,
      (snapshot) => {
        const fetchedGoals: TrainingGoal[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            title: data.title || '',
            description: data.description || '',
            targetDate: data.targetDate || '',
            linkedTaskIds: Array.isArray(data.linkedTaskIds) ? data.linkedTaskIds : [],
            category: (data.category as TrainingGoal['category']) || 'Game Sense',
            progress: typeof data.progress === 'number' ? data.progress : 0,
          };
        });
        cloudGoalIdsRef.current = new Set(fetchedGoals.map(g => g.id));
        if (fetchedGoals.length > 0) {
          dispatch({ type: 'SET_GOALS', goals: fetchedGoals });
          setSelectedGoalId(prev => fetchedGoals.some(g => g.id === prev) ? prev : fetchedGoals[0].id);
        } else {
          dispatch({ type: 'SET_GOALS', goals: [] });
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'goals');
        } catch (loggedErr) {
          console.warn('Goals sync listener warning:', loggedErr);
        }
      }
    );

    return () => unsubscribe();
  }, [isCloudSynced]);

  const handleSeedStarterGoals = async () => {
    const currentUser = auth.currentUser;
    if (!isCloudSynced || !isCloudUser(currentUser) || !currentUser) {
      dispatch({ type: 'SET_GOALS', goals: INITIAL_GOALS });
      setSelectedGoalId(INITIAL_GOALS[0].id);
      return;
    }

    try {
      setIsSavingGoal(true);
      const batch = writeBatch(db);
      INITIAL_GOALS.forEach((g) => {
        const goalId = `g_${g.id.replace('g_', '')}_${Date.now().toString(36)}`;
        batch.set(doc(db, 'goals', goalId), {
          id: goalId,
          userId: currentUser.uid,
          title: g.title.slice(0, 200),
          description: g.description.slice(0, 1000),
          targetDate: g.targetDate.slice(0, 50),
          category: g.category,
          progress: Math.min(100, Math.max(0, Math.round(g.progress))),
          linkedTaskIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      showToast('Starter strategic goals provisioned to Firestore.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'goals');
      } catch (loggedErr) {
        console.error('Failed to seed starter goals:', loggedErr);
        showToast('Unable to seed starter goals right now.');
      }
    } finally {
      setIsSavingGoal(false);
    }
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = newGoalTitle.trim().slice(0, 200);
    if (!trimmedTitle) return;

    const goalId = createGoalId();
    const safeDesc = newGoalDescription.trim().slice(0, 1000);
    const safeTargetDate = (newGoalTargetDate || '2026-12-31').slice(0, 50);

    const localGoal: TrainingGoal = {
      id: goalId,
      title: trimmedTitle,
      description: safeDesc,
      targetDate: safeTargetDate,
      category: newGoalCategory,
      progress: 0,
      linkedTaskIds: [],
    };

    const currentUser = auth.currentUser;
    if (isCloudSynced && isCloudUser(currentUser) && currentUser) {
      try {
        setIsSavingGoal(true);
        await setDoc(doc(db, 'goals', goalId), {
          id: goalId,
          userId: currentUser.uid,
          title: trimmedTitle,
          description: safeDesc,
          targetDate: safeTargetDate,
          category: newGoalCategory,
          progress: 0,
          linkedTaskIds: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSelectedGoalId(goalId);
        showToast(`Goal "${trimmedTitle}" saved to Firestore.`);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, `goals/${goalId}`);
        } catch (loggedErr) {
          console.error('Failed to create goal in Firestore:', loggedErr);
          showToast('Could not save goal to cloud.');
        }
        setIsSavingGoal(false);
        return;
      } finally {
        setIsSavingGoal(false);
      }
    } else {
      dispatch({ type: 'ADD_GOAL', goal: localGoal });
      setSelectedGoalId(goalId);
      showToast(`Goal "${trimmedTitle}" added locally.`);
    }

    setNewGoalTitle('');
    setNewGoalDescription('');
    setIsNewGoalModalOpen(false);
  };

  const handleDeleteGoal = async (goal: TrainingGoal, e: React.MouseEvent) => {
    e.stopPropagation();
    dispatch({ type: 'DELETE_GOAL', goalId: goal.id });

    const currentUser = auth.currentUser;
    if (isCloudSynced && isCloudUser(currentUser) && currentUser && cloudGoalIdsRef.current.has(goal.id)) {
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'goals', goal.id));
        goal.linkedTaskIds.forEach((taskId) => {
          if (!taskId.endsWith('_default')) {
            batch.update(doc(db, 'tasks', taskId), {
              goalId: deleteField(),
              updatedAt: serverTimestamp(),
            });
          }
        });
        await batch.commit();
        showToast(`Goal "${goal.title}" deleted.`);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.DELETE, `goals/${goal.id}`);
        } catch (loggedErr) {
          console.error('Failed to delete goal:', loggedErr);
        }
      }
    } else {
      showToast(`Goal "${goal.title}" removed.`);
    }
  };

  const handleBulkLink = async () => {
    if (state.selectedTaskIds.length === 0 || !selectedGoalId) return;
    const taskIdsToLink = [...state.selectedTaskIds];
    const targetGoalId = selectedGoalId;

    dispatch({
      type: 'BULK_LINK_TASKS',
      goalId: targetGoalId,
      taskIds: taskIdsToLink
    });

    const currentUser = auth.currentUser;
    if (isCloudSynced && isCloudUser(currentUser) && currentUser && cloudGoalIdsRef.current.has(targetGoalId)) {
      try {
        const batch = writeBatch(db);
        const taskIdSet = new Set(taskIdsToLink);
        const targetGoal = state.goals.find(g => g.id === targetGoalId);
        if (targetGoal) {
          const merged = Array.from(new Set([...targetGoal.linkedTaskIds, ...taskIdsToLink])).slice(0, 50);
          batch.update(doc(db, 'goals', targetGoalId), {
            linkedTaskIds: merged,
            updatedAt: serverTimestamp(),
          });
        }

        state.goals.forEach((g) => {
          if (g.id !== targetGoalId && cloudGoalIdsRef.current.has(g.id)) {
            const hadAny = g.linkedTaskIds.some(id => taskIdSet.has(id));
            if (hadAny) {
              batch.update(doc(db, 'goals', g.id), {
                linkedTaskIds: g.linkedTaskIds.filter(id => !taskIdSet.has(id)),
                updatedAt: serverTimestamp(),
              });
            }
          }
        });

        taskIdsToLink.forEach((taskId) => {
          if (!taskId.endsWith('_default')) {
            batch.update(doc(db, 'tasks', taskId), {
              goalId: targetGoalId,
              updatedAt: serverTimestamp(),
            });
          }
        });

        await batch.commit();
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `goals/${targetGoalId}`);
        } catch (loggedErr) {
          console.error('Failed to sync bulk task linking:', loggedErr);
        }
      }
    }

    showToast(`Successfully linked ${taskIdsToLink.length} tasks to goal.`);
  };

  const handleUnlinkTask = async (taskId: string, taskTitle: string) => {
    dispatch({ type: 'UNLINK_TASK', taskId });

    const currentUser = auth.currentUser;
    if (isCloudSynced && isCloudUser(currentUser) && currentUser) {
      try {
        const batch = writeBatch(db);
        let hasOps = false;

        state.goals.forEach((g) => {
          if (cloudGoalIdsRef.current.has(g.id) && g.linkedTaskIds.includes(taskId)) {
            batch.update(doc(db, 'goals', g.id), {
              linkedTaskIds: g.linkedTaskIds.filter(id => id !== taskId),
              updatedAt: serverTimestamp(),
            });
            hasOps = true;
          }
        });

        if (!taskId.endsWith('_default')) {
          batch.update(doc(db, 'tasks', taskId), {
            goalId: deleteField(),
            updatedAt: serverTimestamp(),
          });
          hasOps = true;
        }

        if (hasOps) {
          await batch.commit();
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `tasks/${taskId}`);
        } catch (loggedErr) {
          console.error('Failed to unlink task in Firestore:', loggedErr);
        }
      }
    }

    showToast(`Unlinked task: ${taskTitle}`);
  };

  const handleConfirmAction = async () => {
    const { action, task } = confirmModalState;
    if (!task) return;

    if (action === 'delete') {
      dispatch({ type: 'DELETE_TASK', taskId: task.id });
      const currentUser = auth.currentUser;
      if (isCloudSynced && isCloudUser(currentUser) && currentUser) {
        try {
          const batch = writeBatch(db);
          let hasGoalOps = false;
          state.goals.forEach((g) => {
            if (cloudGoalIdsRef.current.has(g.id) && g.linkedTaskIds.includes(task.id)) {
              batch.update(doc(db, 'goals', g.id), {
                linkedTaskIds: g.linkedTaskIds.filter(id => id !== task.id),
                updatedAt: serverTimestamp(),
              });
              hasGoalOps = true;
            }
          });
          if (hasGoalOps) {
            await batch.commit();
          }
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.UPDATE, 'goals');
          } catch (loggedErr) {
            console.error('Failed to prune deleted task from goals:', loggedErr);
          }
        }
      }
      if (onDeleteTask) {
        await onDeleteTask(task.id);
      }
      showToast(`Training task "${task.title}" permanently deleted.`);
    } else if (action === 'sync') {
      if (task.progress === 100) {
        showToast(`Training task "${task.title}" is already synced at 100%.`);
      } else {
        dispatch({ type: 'FORCE_SYNC_TASK', taskId: task.id });
        if (onUpdateTaskProgress) {
          await onUpdateTaskProgress(task.id, 100);
        }
        showToast(`Training task "${task.title}" force-synced to Aetherium Cloud (100% completed).`);
      }
    }

    setConfirmModalState({ isOpen: false, action: null, task: null });
  };

  const toggleTaskExpanded = (taskId: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  };

  const allTasksExpanded = state.tasks.length > 0 && state.tasks.every((t) => expandedTaskIds.has(t.id));

  const handleToggleExpandAll = () => {
    if (allTasksExpanded) {
      setExpandedTaskIds(new Set());
    } else {
      setExpandedTaskIds(new Set(state.tasks.map((t) => t.id)));
    }
  };

  const commitSubTasks = async (
    task: TrainingTaskWithGoal,
    nextSubTasks: TaskSubTask[],
    toastText?: string
  ) => {
    if (task.progress === 100) {
      showToast('Completed task is sync-locked at 100%.');
      return;
    }

    const bounded = nextSubTasks.slice(0, 30);
    const nextProgress =
      bounded.length > 0
        ? Math.round((bounded.filter((st) => st.completed).length / bounded.length) * 100)
        : task.progress;

    dispatch({
      type: 'UPDATE_TASK_SUBTASKS',
      taskId: task.id,
      subTasks: bounded,
      progress: nextProgress,
    });

    if (onUpdateTaskSubTasks) {
      await onUpdateTaskSubTasks(task.id, bounded, nextProgress);
    } else if (isCloudSynced && isCloudUser(auth.currentUser) && !task.id.endsWith('_default')) {
      try {
        await updateDoc(doc(db, 'tasks', task.id), {
          subTasks: bounded,
          progress: nextProgress,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
        } catch (loggedErr) {
          console.error('Failed to persist sub-tasks:', loggedErr);
        }
      }
    }

    if (toastText) {
      showToast(toastText);
    }
  };

  const handleAddSubTask = async (task: TrainingTaskWithGoal) => {
    const draft = (newStepDrafts[task.id] || '').trim().slice(0, 160);
    if (!draft) return;
    const current = task.subTasks || [];
    if (current.length >= 30) {
      showToast('Maximum of 30 milestone steps per task reached.');
      return;
    }
    const nextSubTasks: TaskSubTask[] = [
      ...current,
      { id: createSubTaskId(), title: draft, completed: false },
    ];
    setNewStepDrafts((prev) => ({ ...prev, [task.id]: '' }));
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      next.add(task.id);
      return next;
    });
    await commitSubTasks(task, nextSubTasks, `Added step to "${task.title}".`);
  };

  const handleToggleSubTask = async (task: TrainingTaskWithGoal, stepId: string) => {
    const current = task.subTasks || [];
    const nextSubTasks = current.map((st) =>
      st.id === stepId ? { ...st, completed: !st.completed } : st
    );
    const completedCount = nextSubTasks.filter((st) => st.completed).length;
    const isNowComplete = nextSubTasks.length > 0 && completedCount === nextSubTasks.length;
    await commitSubTasks(
      task,
      nextSubTasks,
      isNowComplete ? `All milestones complete for "${task.title}" (100% synced)!` : undefined
    );
  };

  const handleDeleteSubTask = async (task: TrainingTaskWithGoal, stepId: string) => {
    const current = task.subTasks || [];
    const nextSubTasks = current.filter((st) => st.id !== stepId);
    await commitSubTasks(task, nextSubTasks);
  };

  const handleMoveSubTask = async (
    task: TrainingTaskWithGoal,
    index: number,
    direction: 'up' | 'down'
  ) => {
    const current = [...(task.subTasks || [])];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= current.length) return;
    [current[index], current[targetIndex]] = [current[targetIndex], current[index]];
    await commitSubTasks(task, current);
  };

  const handleSaveStepEdit = async (task: TrainingTaskWithGoal) => {
    if (!editingStep || editingStep.taskId !== task.id) return;
    const trimmed = editingStep.title.trim().slice(0, 160);
    if (!trimmed) {
      setEditingStep(null);
      return;
    }
    const nextSubTasks = (task.subTasks || []).map((st) =>
      st.id === editingStep.stepId ? { ...st, title: trimmed } : st
    );
    setEditingStep(null);
    await commitSubTasks(task, nextSubTasks);
  };

  const handleBulkToggleSubTasks = async (task: TrainingTaskWithGoal, completed: boolean) => {
    const current = task.subTasks || [];
    if (current.length === 0) return;
    const nextSubTasks = current.map((st) => ({ ...st, completed }));
    await commitSubTasks(
      task,
      nextSubTasks,
      completed ? `Marked all steps complete for "${task.title}".` : `Reset checklist for "${task.title}".`
    );
  };

  // Long-press toolbar modal simulation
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
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 bg-slate-900 border border-cyan-500/60 text-cyan-300 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 animate-fade-in font-mono text-xs">
          <Check size={16} className="text-cyan-400" />
          <span>{toastMessage}</span>
        </div>
      )}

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

      {/* Task Productivity & Game Breakdown Analytics */}
      <div className="rounded-2xl border border-slate-800 bg-slate-950/80 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-800/60 bg-slate-900/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <Activity className="w-4 h-4 text-cyan-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-white truncate">Task Productivity Analytics</h3>
              <p className="text-[11px] font-mono text-slate-400">
                Compare completion %, time invested (minutes), and efficiency across tasks or games
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-900/80 rounded-lg border border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setAnalyticsView('productivity')}
              className={`px-3 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                analyticsView === 'productivity'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              By Task
            </button>
            <button
              type="button"
              onClick={() => setAnalyticsView('by_game')}
              className={`px-3 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                analyticsView === 'by_game'
                  ? 'bg-cyan-500 text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              By Game
            </button>
          </div>
        </div>

        <div className="p-5">
          {state.tasks.length === 0 ? (
            <div className="h-60 flex flex-col items-center justify-center text-xs font-mono text-slate-500">
              Add a training task to visualize productivity and time invested.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {analyticsView === 'productivity' ? (
                  <LineChart data={productivityData} margin={{ top: 8, right: 16, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke="#64748b"
                      tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#64748b"
                      tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                      tickLine={false}
                      axisLine={false}
                      width={40}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: '10px',
                        fontSize: '11px',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-primary)',
                      }}
                      formatter={(value, name) => {
                        const num = Number(value ?? 0);
                        if (name === 'progress') return [`${num}%`, 'Completion'];
                        if (name === 'timeSpentMin') return [`${num} min`, 'Time Invested'];
                        if (name === 'efficiency') return [`${num}%`, 'Efficiency Score'];
                        return [String(value ?? ''), String(name ?? '')];
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '11px', fontFamily: 'var(--font-mono)', paddingTop: '6px' }}
                      formatter={(value) => {
                        if (value === 'progress') return 'Completion (%)';
                        if (value === 'timeSpentMin') return 'Time Invested (min)';
                        if (value === 'efficiency') return 'Efficiency (%)';
                        return value;
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="progress"
                      stroke="#06b6d4"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#06b6d4' }}
                      activeDot={{ r: 5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="timeSpentMin"
                      stroke="#8b5cf6"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#8b5cf6' }}
                      activeDot={{ r: 5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="efficiency"
                      stroke="#10b981"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3, fill: '#10b981' }}
                    />
                  </LineChart>
                ) : (
                  <BarChart data={gameBreakdownData} margin={{ top: 8, right: 16, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                    <XAxis
                      dataKey="game"
                      stroke="#64748b"
                      tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#64748b"
                      tick={{ fill: '#64748b', fontSize: 10, fontFamily: 'var(--font-mono)' }}
                      tickLine={false}
                      axisLine={false}
                      width={40}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: '10px',
                        fontSize: '11px',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-primary)',
                      }}
                      formatter={(value, name) => {
                        const num = Number(value ?? 0);
                        if (name === 'totalMins') return [`${num} min`, 'Time Invested'];
                        if (name === 'avgProgress') return [`${num}%`, 'Avg Progress'];
                        return [String(value ?? ''), String(name ?? '')];
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '11px', fontFamily: 'var(--font-mono)', paddingTop: '6px' }}
                      formatter={(value) => {
                        if (value === 'totalMins') return 'Time Invested (min)';
                        if (value === 'avgProgress') return 'Avg Progress (%)';
                        return value;
                      }}
                    />
                    <Bar dataKey="totalMins" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="avgProgress" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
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
            <button
              type="button"
              onClick={() => setIsNewGoalModalOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              New Goal
            </button>
          </div>

          <div className="space-y-3">
            {state.goals.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 text-center space-y-3">
                <p className="text-xs font-mono text-slate-400">No strategic goals configured in your Locker Room yet.</p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsNewGoalModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono font-bold cursor-pointer"
                  >
                    Create First Goal
                  </button>
                  <button
                    type="button"
                    onClick={handleSeedStarterGoals}
                    disabled={isSavingGoal}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono cursor-pointer disabled:opacity-50"
                  >
                    {isSavingGoal ? 'Loading...' : 'Load Starter Goals'}
                  </button>
                </div>
              </div>
            )}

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
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800/40">
                      {goal.category}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-400">
                        Target: {goal.targetDate}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteGoal(goal, e)}
                        className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title="Delete Strategic Goal"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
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
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUnlinkTask(t.id, t.title);
                              }}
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
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-base font-bold text-white font-mono flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400" />
              Assigned Training Tasks ({state.tasks.length})
            </h3>
            <div className="flex items-center gap-2">
              {state.tasks.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleExpandAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-[11px] font-mono text-slate-300 hover:text-cyan-300 transition-colors cursor-pointer"
                >
                  {allTasksExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  <span>{allTasksExpanded ? 'Collapse All' : 'Expand All'}</span>
                </button>
              )}
              <span className="text-xs text-slate-400 font-mono hidden sm:inline">Task &#123;goalId&#125;</span>
            </div>
          </div>

          <div className="space-y-3">
            {state.tasks.map((task) => {
              const isSelected = state.selectedTaskIds.includes(task.id);
              const parentGoal = state.goals.find(g => g.id === task.goalId);
              const subTasks = task.subTasks || [];
              const completedSteps = subTasks.filter(st => st.completed).length;
              const stepPct = subTasks.length > 0 ? Math.round((completedSteps / subTasks.length) * 100) : 0;
              const isExpanded = expandedTaskIds.has(task.id);
              const isLocked = task.progress === 100;
              const draftValue = newStepDrafts[task.id] || '';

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
                  <div className="flex items-start sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} // handled by div onClick
                        aria-label={`Select task ${task.title} for goal linking`}
                        className="rounded border-slate-700 bg-slate-950 text-cyan-500 cursor-pointer shrink-0"
                      />
                      <span className="text-sm font-bold text-white font-mono truncate">{task.title}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-[10px] font-mono px-2 py-0.5 rounded whitespace-nowrap ${
                        task.priority === 'High' ? 'bg-red-950 text-red-400 border border-red-800/40' :
                        task.priority === 'Medium' ? 'bg-yellow-950 text-yellow-400 border border-yellow-800/40' :
                        'bg-slate-800 text-slate-300'
                      }`}>
                        {task.priority} Priority
                      </span>

                      {/* Force Sync Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmModalState({ isOpen: true, action: 'sync', task });
                        }}
                        className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 transition-all cursor-pointer"
                        title="Force Task Sync to Cloud"
                      >
                        <RefreshCw size={13} />
                      </button>

                      {/* Delete Task Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmModalState({ isOpen: true, action: 'delete', task });
                        }}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 transition-all cursor-pointer"
                        title="Delete Training Task"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400 tabular-nums">
                    <span>{task.game}</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (activeTimerTaskId === task.id) {
                            setActiveTimerTaskId(null);
                            void flushTaskTimer(task.id);
                          } else {
                            if (activeTimerTaskId) {
                              void flushTaskTimer(activeTimerTaskId);
                            }
                            setActiveTimerTaskId(task.id);
                          }
                        }}
                        aria-label={activeTimerTaskId === task.id ? `Pause timer for ${task.title}` : `Start timer for ${task.title}`}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-mono transition-colors cursor-pointer ${
                          activeTimerTaskId === task.id
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-400'
                        }`}
                      >
                        {activeTimerTaskId === task.id ? <Pause size={11} /> : <Play size={11} />}
                        <Clock size={11} aria-hidden="true" />
                        <span>
                          {formatMinutesReadable((task.timeSpent || 0) + Math.floor((extraSecondsByTask[task.id] || 0) / 60))}
                          {(extraSecondsByTask[task.id] || 0) % 60 > 0
                            ? ` +${(extraSecondsByTask[task.id] || 0) % 60}s`
                            : ''}
                        </span>
                      </button>
                      <span>Progress: {task.progress}%</span>
                    </div>
                  </div>

                  <input
                    type="range"
                    min="0"
                    max="100"
                    disabled={isLocked}
                    value={task.progress}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => dispatch({
                      type: 'UPDATE_TASK_PROGRESS',
                      taskId: task.id,
                      progress: Number(e.target.value)
                    })}
                    onMouseUp={(e) => {
                      const val = Number((e.target as HTMLInputElement).value);
                      if (onUpdateTaskProgress && task.progress < 100) {
                        onUpdateTaskProgress(task.id, val);
                      }
                    }}
                    onTouchEnd={(e) => {
                      const val = Number((e.target as HTMLInputElement).value);
                      if (onUpdateTaskProgress && task.progress < 100) {
                        onUpdateTaskProgress(task.id, val);
                      }
                    }}
                    title={isLocked ? 'Task completed (sync-locked at 100%)' : 'Adjust task progress'}
                    className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  />

                  {/* Collapsible Sub-Tasks & Milestone Step Checklist */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="rounded-xl border border-slate-800/80 bg-slate-950/60 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleTaskExpanded(task.id)}
                      aria-expanded={isExpanded}
                      aria-controls={`task-checklist-${task.id}`}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-slate-900/70 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <ListChecks className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="text-[11px] font-mono font-semibold text-slate-200 uppercase tracking-wider truncate">
                          {subTasks.length > 0 ? 'Milestone Checklist' : 'Add Step Checklist'}
                        </span>
                        {isLocked && (
                          <Lock className="w-3 h-3 text-emerald-400 shrink-0" aria-label="Sync-locked at 100%" />
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {subTasks.length > 0 ? (
                          <>
                            <div className="hidden sm:block w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-200 ${
                                  stepPct === 100 ? 'bg-emerald-400' : 'bg-cyan-400'
                                }`}
                                style={{ width: `${stepPct}%` }}
                              />
                            </div>
                            <span className={`text-[11px] font-mono tabular-nums font-semibold ${
                              stepPct === 100 ? 'text-emerald-400' : 'text-slate-300'
                            }`}>
                              {completedSteps}/{subTasks.length} steps
                            </span>
                          </>
                        ) : (
                          <span className="text-[10px] font-mono text-slate-500">0 steps</span>
                        )}
                      </div>
                    </button>

                    <AnimatePresence initial={false}>
                      {isExpanded && (
                        <motion.div
                          id={`task-checklist-${task.id}`}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.18 }}
                          className="overflow-hidden border-t border-slate-800/70"
                        >
                          <div className="p-3 space-y-2.5">
                            {subTasks.length === 0 ? (
                              <p className="text-[11px] font-mono text-slate-500 italic px-1">
                                Break this objective into concrete steps to track granular milestones.
                              </p>
                            ) : (
                              <ul className="space-y-1.5">
                                {subTasks.map((step, idx) => {
                                  const isEditing = editingStep?.taskId === task.id && editingStep.stepId === step.id;
                                  return (
                                    <li
                                      key={step.id}
                                      className={`group/step flex items-center gap-2 px-2.5 py-2 rounded-lg border transition-colors ${
                                        step.completed
                                          ? 'bg-emerald-950/15 border-emerald-500/20'
                                          : 'bg-slate-900/60 border-slate-800/80 hover:border-slate-700'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={step.completed}
                                        disabled={isLocked}
                                        onChange={() => { void handleToggleSubTask(task, step.id); }}
                                        aria-label={`Mark "${step.title}" ${step.completed ? 'incomplete' : 'complete'}`}
                                        className="rounded border-slate-700 bg-slate-950 text-cyan-500 accent-emerald-400 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 shrink-0"
                                      />

                                      {isEditing ? (
                                        <input
                                          type="text"
                                          autoFocus
                                          maxLength={160}
                                          value={editingStep.title}
                                          onChange={(e) =>
                                            setEditingStep({ ...editingStep, title: e.target.value })
                                          }
                                          onBlur={() => { void handleSaveStepEdit(task); }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              void handleSaveStepEdit(task);
                                            } else if (e.key === 'Escape') {
                                              setEditingStep(null);
                                            }
                                          }}
                                          aria-label="Edit milestone step title"
                                          className="flex-1 min-w-0 bg-slate-950 border border-cyan-500/50 rounded-md px-2 py-0.5 text-xs font-mono text-white focus:outline-none"
                                        />
                                      ) : (
                                        <button
                                          type="button"
                                          disabled={isLocked}
                                          onDoubleClick={() =>
                                            setEditingStep({ taskId: task.id, stepId: step.id, title: step.title })
                                          }
                                          onClick={() => { void handleToggleSubTask(task, step.id); }}
                                          className={`flex-1 min-w-0 text-left text-xs font-mono leading-snug break-words cursor-pointer disabled:cursor-default ${
                                            step.completed ? 'line-through text-slate-500' : 'text-slate-200'
                                          }`}
                                        >
                                          {step.title}
                                        </button>
                                      )}

                                      {!isLocked && !isEditing && (
                                        <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover/step:opacity-100 sm:focus-within:opacity-100 transition-opacity shrink-0">
                                          <button
                                            type="button"
                                            disabled={idx === 0}
                                            onClick={() => { void handleMoveSubTask(task, idx, 'up'); }}
                                            aria-label={`Move step ${idx + 1} up`}
                                            className="p-1 text-slate-500 hover:text-cyan-400 disabled:opacity-30 cursor-pointer"
                                            title="Move up"
                                          >
                                            <ArrowUp size={12} />
                                          </button>
                                          <button
                                            type="button"
                                            disabled={idx === subTasks.length - 1}
                                            onClick={() => { void handleMoveSubTask(task, idx, 'down'); }}
                                            aria-label={`Move step ${idx + 1} down`}
                                            className="p-1 text-slate-500 hover:text-cyan-400 disabled:opacity-30 cursor-pointer"
                                            title="Move down"
                                          >
                                            <ArrowDown size={12} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setEditingStep({ taskId: task.id, stepId: step.id, title: step.title })
                                            }
                                            aria-label={`Edit step "${step.title}"`}
                                            className="p-1 text-slate-500 hover:text-cyan-400 cursor-pointer"
                                            title="Rename step"
                                          >
                                            <Pencil size={12} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => { void handleDeleteSubTask(task, step.id); }}
                                            aria-label={`Remove step "${step.title}"`}
                                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                                            title="Remove step"
                                          >
                                            <X size={12} />
                                          </button>
                                        </div>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}

                            {/* Inline Add Sub-Task Input */}
                            {!isLocked && (
                              <div className="flex items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  maxLength={160}
                                  value={draftValue}
                                  onChange={(e) =>
                                    setNewStepDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleAddSubTask(task);
                                    }
                                  }}
                                  placeholder="Add milestone step..."
                                  aria-label={`Add milestone step to ${task.title}`}
                                  className="flex-1 min-w-0 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                                />
                                <button
                                  type="button"
                                  disabled={!draftValue.trim() || subTasks.length >= 30}
                                  onClick={() => { void handleAddSubTask(task); }}
                                  aria-label={`Confirm new step for ${task.title}`}
                                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-[11px] font-mono font-bold disabled:opacity-40 cursor-pointer transition-colors"
                                >
                                  <Plus size={12} />
                                  <span>Add</span>
                                </button>
                              </div>
                            )}

                            {/* Checklist Footer Summary & Quick Actions */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/60 text-[10px] font-mono text-slate-400">
                              <span className="tabular-nums">
                                {isLocked ? (
                                  <span className="text-emerald-400 inline-flex items-center gap-1">
                                    <Lock size={10} /> Sync-locked at 100% ({completedSteps}/{subTasks.length} complete)
                                  </span>
                                ) : subTasks.length > 0 ? (
                                  `${completedSteps}/${subTasks.length} milestones complete · ${stepPct}% synced`
                                ) : (
                                  `0/30 milestone steps`
                                )}
                              </span>

                              {!isLocked && subTasks.length > 0 && (
                                <div className="flex items-center gap-2">
                                  {completedSteps < subTasks.length && (
                                    <button
                                      type="button"
                                      onClick={() => { void handleBulkToggleSubTasks(task, true); }}
                                      className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
                                    >
                                      Check all
                                    </button>
                                  )}
                                  {completedSteps > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => { void handleBulkToggleSubTasks(task, false); }}
                                      className="text-slate-400 hover:text-slate-200 cursor-pointer"
                                    >
                                      Reset
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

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

      {/* Confirmation Modal for Deleting or Forcing Task Sync */}
      {confirmModalState.isOpen && confirmModalState.task && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-fade-in">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className={`p-2 rounded-xl ${
                  confirmModalState.action === 'delete'
                    ? 'bg-rose-500/10 border border-rose-500/30 text-rose-400'
                    : 'bg-cyan-500/10 border border-cyan-500/30 text-cyan-400'
                }`}>
                  {confirmModalState.action === 'delete' ? <Trash2 size={20} /> : <RefreshCw size={20} />}
                </div>
                <div>
                  <h3 className="text-sm font-black font-mono uppercase tracking-wider text-white">
                    {confirmModalState.action === 'delete' ? 'Confirm Task Deletion' : 'Confirm Force Task Sync'}
                  </h3>
                  <p className="text-[10px] font-mono text-slate-400">
                    {confirmModalState.action === 'delete' ? 'Destructive action guard' : 'Cloud synchronization protocol'}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setConfirmModalState({ isOpen: false, action: null, task: null })}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-slate-300 font-sans leading-relaxed">
                {confirmModalState.action === 'delete' ? (
                  <>
                    Are you sure you want to permanently delete the training task <strong className="text-white font-mono">"{confirmModalState.task.title}"</strong>? This will remove all associated telemetry records and goal links.
                  </>
                ) : (
                  <>
                    Are you sure you want to force synchronize training task <strong className="text-white font-mono">"{confirmModalState.task.title}"</strong> to Aetherium Cloud? This will verify and set progress to 100%.
                  </>
                )}
              </p>

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-3">
                <AlertTriangle size={16} className={confirmModalState.action === 'delete' ? 'text-rose-400 shrink-0' : 'text-cyan-400 shrink-0'} />
                <span className="text-[11px] font-mono text-slate-400">
                  {confirmModalState.action === 'delete' ? 'This action cannot be undone once confirmed.' : 'Cloud relays will verify checksums upon sync.'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmModalState({ isOpen: false, action: null, task: null })}
                className="px-4 py-2 rounded-xl text-xs font-mono text-slate-300 hover:bg-slate-800 transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                className={`px-4 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition-all cursor-pointer shadow-lg ${
                  confirmModalState.action === 'delete'
                    ? 'bg-rose-500 hover:bg-rose-400 text-slate-950 shadow-rose-500/20'
                    : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-cyan-500/20'
                }`}
              >
                {confirmModalState.action === 'delete' ? 'Yes, Delete Task' : 'Yes, Force Sync'}
              </button>
            </div>
          </div>
        </div>
      )}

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
      {/* New Goal Creation Modal */}
      {isNewGoalModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white font-mono">Create Strategic Goal</h3>
              <button
                type="button"
                onClick={() => setIsNewGoalModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateGoal} className="space-y-4">
              <div>
                <label className="text-xs font-mono text-slate-400 block mb-1">Goal Title</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={newGoalTitle}
                  onChange={(e) => setNewGoalTitle(e.target.value)}
                  placeholder="e.g. Sub-00:08.809 Forza Apex Run"
                  className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-mono text-slate-400 block mb-1">Category</label>
                  <select
                    value={newGoalCategory}
                    onChange={(e) => setNewGoalCategory(e.target.value as TrainingGoal['category'])}
                    className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs font-mono text-white"
                  >
                    <option value="Game Sense">Game Sense</option>
                    <option value="Mechanics">Mechanics</option>
                    <option value="Hardware/Rig">Hardware/Rig</option>
                    <option value="Teamwork">Teamwork</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-mono text-slate-400 block mb-1">Target Date</label>
                  <input
                    type="date"
                    value={newGoalTargetDate}
                    onChange={(e) => setNewGoalTargetDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-mono text-slate-400 block mb-1">Success Criteria</label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={newGoalDescription}
                  onChange={(e) => setNewGoalDescription(e.target.value)}
                  placeholder="Define measurable telemetry targets..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsNewGoalModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-mono text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingGoal}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-xs font-mono font-bold text-slate-950 cursor-pointer disabled:opacity-50"
                >
                  {isSavingGoal ? 'Saving...' : 'Save Goal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
