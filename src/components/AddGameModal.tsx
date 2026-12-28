import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';

export interface LibraryGameItem {
  id: string;
  title: string;
  platform: string;
  status: string;
  hoursLogged: number;
  syncEfficiency: number;
  activeBuild: string;
  specialNotice?: string;
  quickResumeStatus: string;
}

interface AddGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGameAdded: (game: LibraryGameItem, totalGames?: number) => void;
  onViewLibrary?: () => void;
}

export const AddGameModal: React.FC<AddGameModalProps> = ({
  isOpen,
  onClose,
  onGameAdded,
  onViewLibrary
}) => {
  const [gameTitle, setGameTitle] = useState('');
  const [gamePlatform, setGamePlatform] = useState('PC / Xbox Series');
  const [gameStatus, setGameStatus] = useState<'Active Mastery' | 'Telemetry Monitored' | 'Benchmark Sandbox' | 'Quarantined'>('Active Mastery');
  const [gameBuild, setGameBuild] = useState('');
  const [gameHours, setGameHours] = useState('');
  const [gameQuickResume, setGameQuickResume] = useState<'Enabled' | 'Preserved' | 'Disabled'>('Enabled');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const handleClose = () => {
    setStatus('idle');
    setMessage('');
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStatus('idle');
        setMessage('');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = gameTitle.trim();
    const trimmedPlatform = gamePlatform.trim();

    if (!trimmedTitle) {
      setStatus('error');
      setMessage('Enter a game title to add it to your library.');
      return;
    }

    if (!trimmedPlatform) {
      setStatus('error');
      setMessage('Specify the platform for this game.');
      return;
    }

    setStatus('submitting');
    setMessage('');

    try {
      const res = await fetch('/api/games/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: trimmedTitle,
          platform: trimmedPlatform,
          status: gameStatus,
          activeBuild: gameBuild.trim() || 'Standard Loadout',
          hoursLogged: gameHours ? Number(gameHours) : 0,
          quickResumeStatus: gameQuickResume
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus('error');
        setMessage(data?.error || 'Could not add game. Please try again.');
        return;
      }

      if (data?.game) {
        onGameAdded(data.game as LibraryGameItem, typeof data.totalGames === 'number' ? data.totalGames : undefined);
      }

      setStatus('success');
      setMessage(`Added "${trimmedTitle}" to your Game Tracker library.`);
      setGameTitle('');
      setGameBuild('');
      setGameHours('');
    } catch {
      setStatus('error');
      setMessage('Network error while saving the game. Please try again.');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-game-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
    >
      <div className="flex w-full max-w-md max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800/80 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0 space-y-0.5 sm:space-y-1">
            <h2 id="quick-add-game-title" className="text-base sm:text-lg font-bold tracking-tight text-white">
              Add Game to Library
            </h2>
            <p className="text-xs text-slate-400">
              Register a new title in Game Tracker with its platform and Quick Resume rule.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close add game dialog"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-900 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-3.5 sm:space-y-4 px-4 py-4 sm:px-6 sm:py-5">
            <div className="space-y-1.5">
              <label htmlFor="quick-game-title" className="block text-xs font-medium text-slate-300">
                Game title
              </label>
              <input
                id="quick-game-title"
                type="text"
                autoFocus
                value={gameTitle}
                onChange={(e) => {
                  setGameTitle(e.target.value);
                  if (status !== 'idle') setStatus('idle');
                }}
                placeholder="e.g. Valorant, Apex Legends, Elden Ring"
                className="w-full min-h-[42px] rounded-lg border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
              <div className="space-y-1.5">
                <label htmlFor="quick-game-platform" className="block text-xs font-medium text-slate-300">
                  Platform
                </label>
                <select
                  id="quick-game-platform"
                  value={gamePlatform}
                  onChange={(e) => setGamePlatform(e.target.value)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                >
                  <option value="PC / Xbox Series">PC / Xbox Series</option>
                  <option value="Xbox One / PC">Xbox One / PC</option>
                  <option value="Xbox One">Xbox One</option>
                  <option value="PC">PC</option>
                  <option value="PS5">PS5</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="quick-game-status" className="block text-xs font-medium text-slate-300">
                  Tracking status
                </label>
                <select
                  id="quick-game-status"
                  value={gameStatus}
                  onChange={(e) =>
                    setGameStatus(
                      e.target.value as 'Active Mastery' | 'Telemetry Monitored' | 'Benchmark Sandbox' | 'Quarantined'
                    )
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                >
                  <option value="Active Mastery">Active Mastery</option>
                  <option value="Telemetry Monitored">Telemetry Monitored</option>
                  <option value="Benchmark Sandbox">Benchmark Sandbox</option>
                  <option value="Quarantined">Quarantined</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="quick-game-build" className="block text-xs font-medium text-slate-300">
                Active build or role (optional)
              </label>
              <input
                id="quick-game-build"
                type="text"
                value={gameBuild}
                onChange={(e) => setGameBuild(e.target.value)}
                placeholder="e.g. Duelist Flex, Ranked Grind"
                className="w-full min-h-[42px] rounded-lg border border-slate-800 bg-slate-900/70 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
              <div className="space-y-1.5">
                <label htmlFor="quick-game-hours" className="block text-xs font-medium text-slate-300">
                  Hours logged (optional)
                </label>
                <input
                  id="quick-game-hours"
                  type="number"
                  min="0"
                  step="1"
                  value={gameHours}
                  onChange={(e) => setGameHours(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[42px] rounded-lg border border-slate-800 bg-slate-900/70 px-3.5 py-2 font-mono text-sm tabular-nums text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="quick-game-qr" className="block text-xs font-medium text-slate-300">
                  Quick Resume
                </label>
                <select
                  id="quick-game-qr"
                  value={gameQuickResume}
                  onChange={(e) =>
                    setGameQuickResume(e.target.value as 'Enabled' | 'Preserved' | 'Disabled')
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                >
                  <option value="Enabled">Enabled</option>
                  <option value="Preserved">Preserved</option>
                  <option value="Disabled">Disabled</option>
                </select>
              </div>
            </div>

            {status === 'error' && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-800/50 bg-red-950/40 p-3 text-xs text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{message}</span>
              </div>
            )}

            {status === 'success' && (
              <div role="status" className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-emerald-800/50 bg-emerald-950/40 p-3 text-xs text-emerald-300">
                <div className="flex items-start gap-2 min-w-0">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="break-words">{message}</span>
                </div>
                {onViewLibrary && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onViewLibrary();
                    }}
                    className="whitespace-nowrap shrink-0 font-semibold underline underline-offset-2 hover:text-white cursor-pointer"
                  >
                    View library
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-3 border-t border-slate-800/80 bg-slate-950 px-4 py-3 sm:px-6 sm:py-4">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[40px] rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-900 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={status === 'submitting'}
              className="inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-cyan-500 px-5 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {status === 'submitting' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  Saving...
                </>
              ) : (
                'Add Game'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
