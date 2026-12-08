import React, { useState, useEffect } from 'react';
import { 
  Trophy, Users, Shield, Award, Search, Sparkles,
  Flame
} from 'lucide-react';
import { EsportsOrg, EsportsTeam, EsportsPlayer } from '../types';

export const TheSceneTab: React.FC = () => {
  const [orgs, setOrgs] = useState<EsportsOrg[]>([]);
  const [teams, setTeams] = useState<EsportsTeam[]>([]);
  const [players, setPlayers] = useState<EsportsPlayer[]>([]);
  const [activeFilter, setActiveFilter] = useState<'all' | 'orgs' | 'teams' | 'players'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/scene')
      .then(res => res.json())
      .then(data => {
        setOrgs(data.orgs || []);
        setTeams(data.teams || []);
        setPlayers(data.players || []);
      })
      .catch(err => console.error("Failed to load scene data", err));
  }, []);

  const filteredOrgs = orgs.filter(o => 
    o.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    o.tag.toLowerCase().includes(searchQuery.toLowerCase()) ||
    o.region.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredTeams = teams.filter(t =>
    t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.game.toLowerCase().includes(searchQuery.toLowerCase()) ||
    t.captain.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredPlayers = players.filter(p =>
    p.callsign.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.org.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.main.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.role.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <Trophy className="w-6 h-6 text-yellow-400" />
            The Scene • Competitive Orgs, Teams &amp; Players
          </h2>
          <p className="text-slate-400 text-sm">
            Official Aetherium competitive circuit: franchise standings, 6v6 team rosters, and verified pilot clearances.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search scene (org, team, player)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-64"
            />
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 border-b border-slate-800 pb-3">
        {(['all', 'orgs', 'teams', 'players'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveFilter(tab)}
            className={`px-4 py-2 rounded-xl text-xs font-mono uppercase font-bold tracking-wider transition-all cursor-pointer ${
              activeFilter === tab
                ? 'bg-gradient-to-r from-yellow-500 to-amber-600 text-black shadow-lg shadow-yellow-500/20'
                : 'bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* 1. Organizations Section */}
      {(activeFilter === 'all' || activeFilter === 'orgs') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Shield className="w-5 h-5 text-cyan-400" />
              Franchise Organizations ({filteredOrgs.length})
            </h3>
            <span className="text-xs font-mono text-slate-500">Tier 1 Aetherium Charter</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredOrgs.map((org) => (
              <div
                key={org.id}
                onClick={() => setSelectedOrgId(selectedOrgId === org.id ? null : org.id)}
                className={`p-5 rounded-2xl border transition-all cursor-pointer relative overflow-hidden group ${
                  selectedOrgId === org.id
                    ? 'border-yellow-500/60 bg-yellow-950/20 shadow-xl'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className={`absolute top-0 right-0 w-24 h-24 bg-gradient-to-br ${org.color} opacity-10 rounded-bl-full pointer-events-none group-hover:opacity-20 transition-opacity`} />
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-400">
                    [{org.tag}]
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">{org.region}</span>
                </div>

                <h4 className="text-base font-bold text-white tracking-tight">{org.name}</h4>
                <p className="text-xs text-slate-400 line-clamp-2 mt-1 leading-relaxed">{org.bio}</p>

                <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-800/80 text-xs font-mono">
                  <span className="text-slate-500">Win Rate:</span>
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" />
                    {org.winRate}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. Teams Section (6v6 Rosters) */}
      {(activeFilter === 'all' || activeFilter === 'teams') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-purple-400" />
              Active Squad Rosters ({filteredTeams.length})
            </h3>
            <span className="text-xs font-mono text-slate-500">Marvel Rivals 6v6 &amp; Forza Apex</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {filteredTeams.map((team) => (
              <div
                key={team.id}
                className="p-6 rounded-2xl border border-slate-800 bg-slate-950/70 space-y-4 shadow-xl"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-lg font-bold text-white tracking-tight">{team.name}</h4>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950/60 text-purple-300 border border-purple-800/40">
                        {team.division}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 font-mono mt-0.5">
                      Discipline: {team.game} • Captain: <strong className="text-cyan-400">{team.captain}</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 font-mono text-xs">
                    <div className="text-right">
                      <span className="text-slate-500 text-[10px] block">SCRIM RECORD</span>
                      <span className="text-white font-bold">{team.scrimRecord}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 text-[10px] block">WIN RATE</span>
                      <span className="text-emerald-400 font-bold">{team.winRate}%</span>
                    </div>
                  </div>
                </div>

                {/* 6-Player / Member Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {team.roster.map((member, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl border border-slate-800/70 bg-slate-900/60 flex items-center justify-between text-xs font-mono"
                    >
                      <div>
                        <div className="text-white font-bold tracking-tight">{member.callsign}</div>
                        <div className="text-[10px] text-slate-400">{member.role}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-cyan-300 text-[11px]">{member.mainHero}</div>
                        <div className="text-[10px] text-emerald-400">{member.accuracy}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Players Leaderboard Directory */}
      {(activeFilter === 'all' || activeFilter === 'players') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Award className="w-5 h-5 text-emerald-400" />
              Pilot Leaderboard &amp; Clearance Matrix ({filteredPlayers.length})
            </h3>
            <span className="text-xs font-mono text-slate-500">Live Scrim Telemetry</span>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/70 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-900/80 text-slate-400 border-b border-slate-800 uppercase text-[10px]">
                  <tr>
                    <th className="p-3.5">Pilot / Callsign</th>
                    <th className="p-3.5">Franchise Org</th>
                    <th className="p-3.5">Role</th>
                    <th className="p-3.5">Primary Main</th>
                    <th className="p-3.5">Rank</th>
                    <th className="p-3.5">Win Rate</th>
                    <th className="p-3.5">KDA</th>
                    <th className="p-3.5">Clearance Tier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredPlayers.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-900/40 transition-colors">
                      <td className="p-3.5 font-bold text-white flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                        {p.callsign}
                      </td>
                      <td className="p-3.5 text-cyan-300 font-bold">[{p.org}]</td>
                      <td className="p-3.5 text-slate-300">{p.role}</td>
                      <td className="p-3.5 text-slate-200">{p.main}</td>
                      <td className="p-3.5 text-yellow-400 font-bold">{p.rank}</td>
                      <td className="p-3.5 text-emerald-400 font-bold">{p.winRate}%</td>
                      <td className="p-3.5 text-white">{p.kda.toFixed(1)}</td>
                      <td className="p-3.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          p.clearance.includes('Syndicate')
                            ? 'bg-purple-950/60 text-purple-300 border-purple-800/40'
                            : 'bg-cyan-950/60 text-cyan-300 border-cyan-800/40'
                        }`}>
                          {p.clearance}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
