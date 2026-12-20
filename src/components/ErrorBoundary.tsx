import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  operation?: string;
  path?: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed === 'object' && 'operationType' in parsed) {
        return {
          hasError: true,
          message: parsed.error || 'A cloud database operation could not be completed.',
          operation: parsed.operationType,
          path: parsed.path,
        };
      }
    } catch {
      // Non-JSON runtime error
    }
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-900/90 border border-rose-500/40 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-white">
                  Database Sync Interrupted
                </h2>
                {this.state.operation && (
                  <p className="text-[11px] font-mono text-slate-400">
                    {this.state.operation.toUpperCase()} {this.state.path ? `on ${this.state.path}` : ''}
                  </p>
                )}
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed font-sans">
              {this.state.message}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw size={14} />
                Reload Workspace
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
