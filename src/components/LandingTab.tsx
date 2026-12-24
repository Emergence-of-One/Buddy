import React, { useEffect, useState } from 'react';
import { 
  GitBranch, Server, Cpu, Zap, Activity, Shield, Terminal,
  Film, Users, Share2, ArrowRight, Gauge, CheckCircle2
} from 'lucide-react';
import { Tab } from '../types';

interface LandingTabProps {
  onNavigate: (tab: Tab) => void;
}

interface StackStatus {
  githubRepo: string;
  branch: string;
  syncStatus: string;
  framework: string;
  styling: string;
  cloudProvider: string;
  aiGateway: {
    model: string;
    provider: string;
    status: string;
  };
  bedrockHardware: {
    console: string;
    osBuild: string;
    networkThroughput: string;
    targetLatency: string;
    quickResumeMode: string;
  };
}

export const LandingTab: React.FC<LandingTabProps> = ({ onNavigate }) => {
  const [stackStatus, setStackStatus] = useState<StackStatus | null>(null);

  useEffect(() => {
    fetch('/api/stack/status')
      .then(res => res.json())
      .then(data => {
        setStackStatus(data);
      })
      .catch(err => {
        console.error("Failed to load stack status", err);
      });
  }, []);

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-slate-900 via-slate-950 to-cyan-950/40 p-8 shadow-2xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>
        <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-cyan-500/30 bg-cyan-950/40 text-cyan-400 text-xs font-mono tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
              BUDDY SENSEI • SKILL ISSUE CONCEPT
            </div>
            <h1 className="text-3xl md:text-5xl font-extrabold text-white tracking-tight">
              Aetherium Protocol & <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-emerald-400">Gaming Coach Hub</span>
            </h1>
            <p className="text-slate-400 max-w-2xl text-sm md:text-base leading-relaxed">
              Full-spectrum telemetry architecture for high-velocity competitive gaming. Live multimodal VOD analysis, 
              Marvel Rivals S0/S1 ledger synchronization, Forza 313 km/h apex benchmarking, and automated cross-platform dispatch.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto shrink-0">
            <button 
              onClick={() => onNavigate('clinic')}
              className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Film className="w-4 h-4 shrink-0" />
              Launch Clinic VOD
            </button>
            <button 
              onClick={() => onNavigate('chat')}
              className="px-5 py-3 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Terminal className="w-4 h-4 text-cyan-400 shrink-0" />
              AI Coach Terminal
            </button>
          </div>
        </div>

        {/* GitHub Sync Status Bar */}
        <div className="mt-8 pt-6 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono">
          <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex items-center gap-3">
            <GitBranch className="w-4 h-4 text-cyan-400 shrink-0" />
            <div>
              <div className="text-slate-500 text-[10px] uppercase">GitHub Sync</div>
              <div className="text-slate-200 font-semibold truncate">{stackStatus?.githubRepo || "emergenceofone-glitch/Buddy"}</div>
              <div className="text-emerald-400 text-[10px]">main branch connected</div>
            </div>
          </div>

          <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex items-center gap-3">
            <Server className="w-4 h-4 text-purple-400 shrink-0" />
            <div>
              <div className="text-slate-500 text-[10px] uppercase">Cloud Layer</div>
              <div className="text-slate-200 font-semibold">{stackStatus?.cloudProvider || "Firebase (Firestore + Auth)"}</div>
              <div className="text-purple-400 text-[10px]">Auth + Security Rules Active</div>
            </div>
          </div>

          <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex items-center gap-3">
            <Cpu className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <div className="text-slate-500 text-[10px] uppercase">Bedrock Console</div>
              <div className="text-slate-200 font-semibold">{stackStatus?.bedrockHardware?.console || "Xbox One"} {stackStatus?.bedrockHardware?.osBuild || "10.0.26100"}</div>
              <div className="text-emerald-400 text-[10px]">{stackStatus?.bedrockHardware?.networkThroughput || "400Mbps"} • {stackStatus?.bedrockHardware?.targetLatency || "4ms"} Target</div>
            </div>
          </div>

          <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800 flex items-center gap-3">
            <Zap className="w-4 h-4 text-yellow-400 shrink-0" />
            <div>
              <div className="text-slate-500 text-[10px] uppercase">AI Gateway</div>
              <div className="text-slate-200 font-semibold">{stackStatus?.aiGateway?.model || "gemini-3.8-flash"}</div>
              <div className="text-yellow-400 text-[10px]">SSE Stream Ready</div>
            </div>
          </div>
        </div>
      </div>

      {/* Feature Grid / Core Routing Navigators */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1: The Clinic */}
        <div 
          onClick={() => onNavigate('clinic')}
          className="group relative p-6 rounded-2xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900 hover:border-cyan-500/50 transition-all cursor-pointer space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
            <Film className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white group-hover:text-cyan-400 transition-colors">The Clinic (VOD Telemetry)</h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-red-950/60 text-red-400 border border-red-800/40">CB2077-001 Live</span>
            </div>
            <p className="text-slate-400 text-xs mt-1">
              Multimodal video frame analysis. Live breakdown of CB2077-001 mirror crash at 0:35, Brain Wash Kabayan PISCES fix, and precision weave markers.
            </p>
          </div>
          <div className="flex items-center text-xs font-mono text-cyan-400 group-hover:translate-x-1 transition-transform">
            Enter Clinic Player <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </div>
        </div>

        {/* Card 2: Game Tracker & Ledgers */}
        <div 
          onClick={() => onNavigate('library')}
          className="group relative p-6 rounded-2xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900 hover:border-emerald-500/50 transition-all cursor-pointer space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white group-hover:text-emerald-400 transition-colors">Game Tracker & Ledgers</h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">S0 vs S1</span>
            </div>
            <p className="text-slate-400 text-xs mt-1">
              Marvel Rivals S0 Iron Man 67.2% vs S1 Invisible Woman 213.9 XP/1158 block. Forza 00:08.809 dead-heat, 313 km/h apex, and 12k skill chains.
            </p>
          </div>
          <div className="flex items-center text-xs font-mono text-emerald-400 group-hover:translate-x-1 transition-transform">
            Inspect Ledgers <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </div>
        </div>

        {/* Card 3: Skill Issue & Pilot Dossiers */}
        <div 
          onClick={() => onNavigate('invites')}
          className="group relative p-6 rounded-2xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900 hover:border-purple-500/50 transition-all cursor-pointer space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 group-hover:scale-110 transition-transform">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white group-hover:text-purple-400 transition-colors">Skill Issue & Pilot Dossiers</h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-950/60 text-purple-400 border border-purple-800/40">Claiming Portal</span>
            </div>
            <p className="text-slate-400 text-xs mt-1">
              Issue and redeem 'Skill Issue' invite codes. Manage pilot dossiers, squad clearances, sync latencies, and syndicate seat assignments.
            </p>
          </div>
          <div className="flex items-center text-xs font-mono text-purple-400 group-hover:translate-x-1 transition-transform">
            Claim / Manage Invites <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </div>
        </div>

        {/* Card 4: Locker Room */}
        <div 
          onClick={() => onNavigate('locker')}
          className="group relative p-6 rounded-2xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900 hover:border-yellow-500/50 transition-all cursor-pointer space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center text-yellow-400 group-hover:scale-110 transition-transform">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white group-hover:text-yellow-400 transition-colors">Locker Room & Team-Ups</h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-yellow-950/60 text-yellow-400 border border-yellow-800/40">47 Heroes • 20 Maps</span>
            </div>
            <p className="text-slate-400 text-xs mt-1">
              Aetherium skeletons, team-up combos (Gamma Overdrive, Lightning Relay). Bidirectional Goal &lt;-&gt; Task useReducer with BULK_LINK_TASKS.
            </p>
          </div>
          <div className="flex items-center text-xs font-mono text-yellow-400 group-hover:translate-x-1 transition-transform">
            Open Locker Regimens <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </div>
        </div>

        {/* Card 5: Cross-Post Studio */}
        <div 
          onClick={() => onNavigate('crosspost')}
          className="group relative p-6 rounded-2xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900 hover:border-pink-500/50 transition-all cursor-pointer space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-pink-500/10 border border-pink-500/20 flex items-center justify-center text-pink-400 group-hover:scale-110 transition-transform">
            <Share2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white group-hover:text-pink-400 transition-colors">Cross-Post Studio</h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-pink-950/60 text-pink-400 border border-pink-800/40">Eklipse 9:16</span>
            </div>
            <p className="text-slate-400 text-xs mt-1">
              Twitch 'xcentricg' automated pipeline. Crop to 9:16 vertical and dispatch 3-in-1 to Instagram Reels, FB, Threads, YouTube Shorts, X &amp; PSN.
            </p>
          </div>
          <div className="flex items-center text-xs font-mono text-pink-400 group-hover:translate-x-1 transition-transform">
            Launch Broadcast Pipeline <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </div>
        </div>

        {/* Card 6: 33 Verification Tests */}
        <div 
          onClick={() => onNavigate('tests')}
          className="group relative p-6 rounded-2xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900 hover:border-cyan-400/50 transition-all cursor-pointer space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-cyan-400/10 border border-cyan-400/20 flex items-center justify-center text-cyan-400 group-hover:scale-110 transition-transform">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white group-hover:text-cyan-400 transition-colors">33 Verification Tests</h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">21 Logic + 12 UI</span>
            </div>
            <p className="text-slate-400 text-xs mt-1">
              Live automated test suite verifying all XCG v2.0 addendum specifications, Quick Resume segregation, differential calculations, and UI modals.
            </p>
          </div>
          <div className="flex items-center text-xs font-mono text-cyan-400 group-hover:translate-x-1 transition-transform">
            Run Test Suite <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </div>
        </div>
      </div>

      {/* Bedrock Hardware Telemetry Callout */}
      <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/50 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-cyan-400 uppercase tracking-wider">
            <Gauge className="w-4 h-4" />
            Bedrock Hardware Spec: {stackStatus?.bedrockHardware?.console || "Xbox One"} OS {stackStatus?.bedrockHardware?.osBuild || "10.0.26100.7815"}
          </div>
          <div className="text-sm text-slate-300">
            Telemetry Target: <span className="text-white font-mono font-semibold">{stackStatus?.bedrockHardware?.networkThroughput || "400Mbps"} Throughput</span> • <span className="text-white font-mono font-semibold">{stackStatus?.bedrockHardware?.targetLatency || "4ms"} Latency</span>. Manual Quick Resume rules:
            <span className="text-emerald-400 font-mono ml-2">Preserve KCD</span> • <span className="text-red-400 font-mono ml-1">Disable Cyberpunk for CB2077-001 Mirror Crash</span>.
          </div>
        </div>

        <button 
          onClick={() => onNavigate('dashboard')}
          className="px-4 py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 transition-all shrink-0 cursor-pointer"
        >
          View Live Telemetry Matrix
        </button>
      </div>
    </div>
  );
};
