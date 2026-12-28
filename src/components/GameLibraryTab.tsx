import React, { useState, useEffect, useMemo } from 'react';
import { 
  Gamepad2, Plus, Search, Filter, Clock, Zap,
  Download, Check, AlertTriangle
} from 'lucide-react';
import { ForzaRecordItem, MarvelRivalsHeroStat } from '../types';
import { AddGameModal, LibraryGameItem } from './AddGameModal';

type GameItem = LibraryGameItem;

interface RivalsSeasonData {
  heroes: MarvelRivalsHeroStat[];
  topHero: string;
  avgWinRate?: number;
  kdaAvg?: number;
  matchesPlayed: number;
  xpAccumulated?: number;
  avgAssists?: number;
  totalDamageBlocked?: number;
}

interface RivalsComparisonData {
  season0: RivalsSeasonData;
  season1: RivalsSeasonData;
  totalHeroesInMeta: number;
  totalMapsInMeta: number;
}

export const GameLibraryTab: React.FC = () => {
  const [games, setGames] = useState<GameItem[]>([]);
  const [rivalsData, setRivalsData] = useState<RivalsComparisonData | null>(null);
  const [forzaRecords, setForzaRecords] = useState<ForzaRecordItem[]>([]);
  const [activeTab, setActiveTab] = useState<'overview' | 'rivals' | 'forza'>('overview');
  const [isAddGameOpen, setIsAddGameOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    fetch('/api/games/library')
      .then(res => res.json())
      .then(data => {
        setGames(data.games || []);
        setRivalsData(data.rivalsComparison || null);
        setForzaRecords(data.forzaTelemetryLedger || []);
      })
      .catch(err => {
        console.error("Failed to load game library", err);
      });
  }, []);

  const filteredGames = useMemo(() => {
    return games.filter(g => {
      const matchesSearch = g.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            g.platform.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            g.activeBuild.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = statusFilter === 'all' || g.status === statusFilter;
      const matchesPlatform = platformFilter === 'all' || g.platform.toLowerCase().includes(platformFilter.toLowerCase());
      return matchesSearch && matchesStatus && matchesPlatform;
    });
  }, [games, searchQuery, statusFilter, platformFilter]);

  const totalHours = useMemo(() => games.reduce((sum, g) => sum + g.hoursLogged, 0), [games]);
  const avgSync = useMemo(() => games.length > 0 ? Math.round(games.reduce((sum, g) => sum + g.syncEfficiency, 0) / games.length) : 0, [games]);
  const activeResumes = useMemo(() => games.filter(g => g.quickResumeStatus.includes('Enabled') || g.quickResumeStatus.includes('Preserved')).length, [games]);

  const handleExportLibraryJson = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(games, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `sensei_game_library_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast("Game library telemetry exported as JSON.");
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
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
            <Gamepad2 className="w-6 h-6 text-cyan-400" />
            Game Tracker &amp; Telemetry Ledgers
          </h2>
          <p className="text-slate-400 text-sm">
            Performance ledgers, Quick Resume profiles, and season-over-season competitive tracking.
          </p>
        </div>

        {/* Actions & View Switcher */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex bg-slate-900/80 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-4 py-2 rounded-lg text-xs font-mono transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'overview'
                  ? 'bg-cyan-500 text-black font-bold shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Library Overview ({games.length})
            </button>
            <button
              onClick={() => setActiveTab('rivals')}
              className={`px-4 py-2 rounded-lg text-xs font-mono transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'rivals'
                  ? 'bg-cyan-500 text-black font-bold shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Marvel Rivals S0 vs S1
            </button>
            <button
              onClick={() => setActiveTab('forza')}
              className={`px-4 py-2 rounded-lg text-xs font-mono transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'forza'
                  ? 'bg-cyan-500 text-black font-bold shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Forza 313 km/h Split
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportLibraryJson}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-cyan-500/60 hover:bg-slate-800 cursor-pointer"
            title="Export Library JSON"
          >
            <Download className="h-4 w-4 shrink-0 text-cyan-400" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => setIsAddGameOpen(true)}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-300 transition-colors hover:bg-cyan-500/20 cursor-pointer"
          >
            <Plus className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
            Add Game
          </button>
        </div>
      </div>

      {/* VIEW 1: Overview Grid */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* KPI Summary Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 space-y-1">
              <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Tracked Titles</span>
              <div className="text-2xl font-black font-mono text-white">{games.length}</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 space-y-1">
              <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Total Hours Logged</span>
              <div className="text-2xl font-black font-mono text-cyan-400">{totalHours} hrs</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 space-y-1">
              <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Average Sync Efficiency</span>
              <div className="text-2xl font-black font-mono text-emerald-400">{avgSync}%</div>
            </div>
            <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/60 space-y-1">
              <span className="text-[10px] font-mono text-slate-500 uppercase tracking-widest">Quick Resumes Active</span>
              <div className="text-2xl font-black font-mono text-violet-400">{activeResumes} / {games.length}</div>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between p-4 rounded-2xl border border-slate-800 bg-slate-900/60">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search games by title, platform or active build..."
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-800 bg-slate-950 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800">
                <Filter size={13} className="text-cyan-400" />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-transparent text-xs font-mono text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="all">All Statuses</option>
                  <option value="Active Mastery">Active Mastery</option>
                  <option value="Telemetry Monitored">Telemetry Monitored</option>
                  <option value="Benchmark Sandbox">Benchmark Sandbox</option>
                  <option value="Quarantined">Quarantined</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800">
                <select
                  value={platformFilter}
                  onChange={(e) => setPlatformFilter(e.target.value)}
                  className="bg-transparent text-xs font-mono text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value="all">All Platforms</option>
                  <option value="PC">PC</option>
                  <option value="Xbox">Xbox</option>
                  <option value="PlayStation">PlayStation</option>
                </select>
              </div>
            </div>
          </div>

          {/* Games Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredGames.length === 0 ? (
              <div className="col-span-full p-12 text-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 space-y-3">
                <Gamepad2 className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-xs font-mono text-slate-400">No games matched your search criteria.</p>
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); setStatusFilter('all'); setPlatformFilter('all'); }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-mono text-slate-300 hover:bg-slate-700"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              filteredGames.map((game) => (
                <div 
                  key={game.id}
                  className="p-5 rounded-2xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900/70 hover:border-slate-700 transition-all flex flex-col justify-between space-y-4 shadow-xl"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full border ${
                        game.status === 'Active Mastery'
                          ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800/40'
                          : game.status === 'Quarantined'
                            ? 'bg-red-950/60 text-red-400 border-red-800/40'
                            : 'bg-cyan-950/60 text-cyan-400 border-cyan-800/40'
                      }`}>
                        {game.status}
                      </span>

                      <span className="text-xs font-mono text-slate-400">
                        {game.platform}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold text-white tracking-tight">{game.title}</h3>
                    <div className="text-xs text-slate-400 font-mono mt-1">
                      Active Build: <span className="text-slate-200">{game.activeBuild}</span>
                    </div>

                    {game.specialNotice && (
                      <div className="mt-3 p-2.5 rounded-lg border border-yellow-800/40 bg-yellow-950/30 text-yellow-300 text-xs flex items-start gap-2">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5 text-yellow-400" />
                        <span>{game.specialNotice}</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 pt-3 border-t border-slate-800/60">
                    {/* Metrics */}
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                      <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 flex items-center gap-2">
                        <Clock size={14} className="text-slate-500" />
                        <div>
                          <div className="text-[9px] text-slate-500">HOURS LOGGED</div>
                          <div className="text-slate-200 font-semibold">{game.hoursLogged} hrs</div>
                        </div>
                      </div>
                      <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 flex items-center gap-2">
                        <Zap size={14} className="text-emerald-400" />
                        <div>
                          <div className="text-[9px] text-slate-500">SYNC EFFICIENCY</div>
                          <div className="text-emerald-400 font-semibold">{game.syncEfficiency}%</div>
                        </div>
                      </div>
                    </div>

                    {/* Quick Resume Status */}
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-slate-500">Quick Resume:</span>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        game.quickResumeStatus.includes('Disabled')
                          ? 'bg-red-950 text-red-400 border border-red-800/40'
                          : game.quickResumeStatus.includes('Preserved')
                            ? 'bg-yellow-950 text-yellow-400 border border-yellow-800/40'
                            : 'bg-emerald-950 text-emerald-400 border border-emerald-800/40'
                      }`}>
                        {game.quickResumeStatus}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: Marvel Rivals Season 0 vs Season 1 Ledger */}
      {activeTab === 'rivals' && rivalsData && (
        <div className="space-y-6">
          {/* Header Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-mono text-slate-500">META ROSTER SIZE</div>
              <div className="text-2xl font-bold text-cyan-400 mt-1">47 Heroes</div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">Expanded from 41 in S0</div>
            </div>
            <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-mono text-slate-500">META MAP COUNT</div>
              <div className="text-2xl font-bold text-white mt-1">20 Maps</div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">Escort, Domination &amp; Convoy</div>
            </div>
            <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-mono text-slate-500">S0 APEX WIN RATE</div>
              <div className="text-2xl font-bold text-emerald-400 mt-1">67.2%</div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">Iron Man (13.0 KDA)</div>
            </div>
            <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-800">
              <div className="text-xs font-mono text-slate-500">S1 SHIELD LEADER</div>
              <div className="text-2xl font-bold text-purple-400 mt-1">1158 Block</div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">Invisible Woman (213.9 XP)</div>
            </div>
          </div>

          {/* Comparison Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Season 0 Card */}
            <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/50 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div>
                  <h3 className="text-lg font-bold text-white">Season 0: Aerial &amp; Vanguard Dominance</h3>
                  <div className="text-xs text-slate-400 font-mono">284 matches analyzed • 41-Hero Meta</div>
                </div>
                <span className="px-2.5 py-1 rounded bg-blue-950 text-blue-400 border border-blue-800/40 text-xs font-mono font-bold">
                  S0 LEDGER
                </span>
              </div>

              <div className="space-y-3">
                {rivalsData.season0.heroes.map((hero, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-sm">{hero.hero}</span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                          {hero.role}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-sm font-bold text-emerald-400 font-mono">{hero.winRate}% WR</span>
                        <span className="text-xs text-slate-500 font-mono ml-2">({hero.kda} KDA)</span>
                      </div>
                    </div>
                    {/* Progress Bar */}
                    <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-emerald-500 h-full rounded-full" 
                        style={{ width: `${hero.winRate}%` }}
                      ></div>
                    </div>
                    <div className="text-[11px] text-slate-400 font-sans">
                      {hero.notes}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Season 1 Card */}
            <div className="p-6 rounded-2xl border border-purple-500/30 bg-purple-950/10 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-purple-900/40">
                <div>
                  <h3 className="text-lg font-bold text-white">Season 1: Strategist &amp; Barrier Evolution</h3>
                  <div className="text-xs text-slate-400 font-mono">196 matches analyzed • 47-Hero Meta</div>
                </div>
                <span className="px-2.5 py-1 rounded bg-purple-950 text-purple-400 border border-purple-800/40 text-xs font-mono font-bold">
                  S1 LEDGER
                </span>
              </div>

              <div className="space-y-3">
                {rivalsData.season1.heroes.map((hero, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-sm">{hero.hero}</span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950 text-purple-300">
                          {hero.role}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-sm font-bold text-purple-400 font-mono">{hero.winRate}% WR</span>
                        <span className="text-xs text-slate-500 font-mono ml-2">({hero.kda} KDA)</span>
                      </div>
                    </div>
                    {/* Progress Bar */}
                    <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="bg-purple-500 h-full rounded-full" 
                        style={{ width: `${hero.winRate}%` }}
                      ></div>
                    </div>
                    <div className="text-[11px] text-slate-400 font-sans">
                      {hero.notes}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: Forza 313 km/h Split & Telemetry */}
      {activeTab === 'forza' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-slate-900 via-slate-950 to-cyan-950/30">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <div className="text-xs font-mono text-cyan-400 uppercase tracking-wider">Apex Kinetic Benchmark</div>
                <h3 className="text-2xl font-bold text-white mt-1">Koenigsegg Agera RS • 00:08.809 Dead-Heat</h3>
                <p className="text-slate-400 text-xs mt-1 max-w-xl">
                  Synchronized with Buddy Telemetry V2 on Xbox One 10.0.26100.7815. Continuous 12,000 skill chain achieved with locked rear differential.
                </p>
              </div>

              <div className="flex gap-4 font-mono text-right">
                <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                  <div className="text-[10px] text-slate-500">PEAK SPEED</div>
                  <div className="text-2xl font-extrabold text-cyan-400">313 km/h</div>
                </div>
                <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                  <div className="text-[10px] text-slate-500">SKILL CHAIN</div>
                  <div className="text-2xl font-extrabold text-emerald-400">12,000</div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {forzaRecords.map((rec) => (
              <div key={rec.id} className="p-5 rounded-xl border border-slate-800 bg-slate-900/50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-base">{rec.track}</span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-cyan-400">
                    {rec.class}
                  </span>
                </div>

                <div className="text-xs text-slate-400 font-mono">
                  Car: <span className="text-slate-200">{rec.car}</span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 font-mono text-xs">
                  <div>
                    <span className="text-slate-500 text-[10px] block">LAP TIME</span>
                    <span className="text-slate-200 font-bold">{rec.lapTime}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">SPLIT DELTA</span>
                    <span className="text-emerald-400 font-bold">{rec.splitDelta}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">TOP SPEED</span>
                    <span className="text-cyan-400 font-bold">{rec.topSpeedKmh} km/h</span>
                  </div>
                </div>

                <div className="text-[10px] font-mono text-slate-500 flex justify-between pt-1">
                  <span>Verified: {rec.verifiedBy}</span>
                  <span>{rec.date}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <AddGameModal
        isOpen={isAddGameOpen}
        onClose={() => setIsAddGameOpen(false)}
        onGameAdded={(newGame) => {
          setGames((prev) => [newGame, ...prev.filter((g) => g.id !== newGame.id)]);
          setActiveTab('overview');
          showToast(`Successfully added "${newGame.title}" to library.`);
        }}
      />
    </div>
  );
};
