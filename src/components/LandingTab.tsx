import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Film,
  Mic,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Terminal,
  Plus
} from 'lucide-react';
import { Tab } from '../types';
import { AddGameModal } from './AddGameModal';
import heroStudioImg from '../assets/images/hero_coaching_studio_1798317006153.jpg';
import vodClinicImg from '../assets/images/capability_vod_clinic_1798317005784.jpg';
import broadcastStudioImg from '../assets/images/capability_broadcast_studio_1798317007098.jpg';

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

interface MediaFrameProps {
  src: string;
  alt: string;
  aspectClass: string;
  fallbackTitle: string;
  fallbackIcon: React.ReactNode;
  imgClassName?: string;
}

const MediaFrame: React.FC<MediaFrameProps> = ({
  src,
  alt,
  aspectClass,
  fallbackTitle,
  fallbackIcon,
  imgClassName = ''
}) => {
  const [hasError, setHasError] = useState(false);

  return (
    <div className={`relative w-full overflow-hidden rounded-xl bg-slate-900 ${aspectClass}`}>
      {!hasError ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setHasError(true)}
          className={`h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02] ${imgClassName}`}
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 bg-gradient-to-br from-slate-900 to-slate-950 p-6 text-center text-slate-400">
          {fallbackIcon}
          <span className="text-sm font-medium text-slate-300">{fallbackTitle}</span>
        </div>
      )}
    </div>
  );
};

const QUICK_DIRECTORY: Array<{ label: string; description: string; tab: Tab }> = [
  {
    label: 'Rig Optimizer',
    description: 'Estimate CPU and GPU bottlenecks across target resolutions and save hardware profiles.',
    tab: 'rig'
  },
  {
    label: 'Guides & Tips',
    description: 'Read structured playbooks, hero match notes, and console troubleshooting procedures.',
    tab: 'guides'
  },
  {
    label: 'ClientBase & Roster',
    description: 'Manage player dossiers, coaching assessments, and targeted skill interventions.',
    tab: 'clientbase'
  },
  {
    label: 'The Meta',
    description: 'Browse synchronized hero, tactic, and build entries across competitive titles.',
    tab: 'registry'
  },
  {
    label: 'Google Drive Sync',
    description: 'Inspect exported progress snapshots and scheduled replay backups.',
    tab: 'drive'
  },
  {
    label: '3D Catalogue',
    description: 'Explore interactive hero and tactical component entries in 3D space.',
    tab: 'catalogue'
  }
];

export const LandingTab: React.FC<LandingTabProps> = ({ onNavigate }) => {
  const [stackStatus, setStackStatus] = useState<StackStatus | null>(null);
  const [trackedGamesCount, setTrackedGamesCount] = useState<number>(5);
  const [isAddGameOpen, setIsAddGameOpen] = useState(false);

  // Invite pass redemption form state (connected to POST /api/invites/claim)
  const [inviteCode, setInviteCode] = useState('');
  const [callsign, setCallsign] = useState('');
  const [claimState, setClaimState] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [claimMessage, setClaimMessage] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/stack/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setStackStatus(data);
        }
      })
      .catch(() => {
        // Keep baseline defaults if telemetry endpoint is temporarily unavailable
      });

    fetch('/api/games/library')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.games)) {
          setTrackedGamesCount(data.games.length);
        }
      })
      .catch(() => {
        // Keep baseline count if endpoint is unavailable
      });

    return () => {
      active = false;
    };
  }, []);

  const handleOpenAddGame = () => {
    setIsAddGameOpen(true);
  };

  const handleClaimInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCode = inviteCode.trim();
    const trimmedCallsign = callsign.trim();

    if (!trimmedCode) {
      setClaimState('error');
      setClaimMessage('Enter an invite code to redeem a squad seat.');
      return;
    }

    if (trimmedCallsign.length < 2) {
      setClaimState('error');
      setClaimMessage('Enter a call sign of at least 2 characters.');
      return;
    }

    setClaimState('submitting');
    setClaimMessage('');

    try {
      const res = await fetch('/api/invites/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: trimmedCode, callsign: trimmedCallsign })
      });
      const data = await res.json();
      if (!res.ok) {
        setClaimState('error');
        setClaimMessage(data?.error || 'Could not redeem invite code. Verify the code and try again.');
        return;
      }
      setClaimState('success');
      setClaimMessage(data?.message || `Invite ${trimmedCode} redeemed for ${trimmedCallsign}.`);
      setInviteCode('');
      setCallsign('');
    } catch {
      setClaimState('error');
      setClaimMessage('Network error while contacting the invite service. Please try again.');
    }
  };

  const consoleName = stackStatus?.bedrockHardware?.console || 'Xbox One';
  const osBuild = stackStatus?.bedrockHardware?.osBuild || '10.0.26100.7815';
  const throughput = stackStatus?.bedrockHardware?.networkThroughput || '400Mbps';
  const targetLatency = stackStatus?.bedrockHardware?.targetLatency || '4ms';
  const aiModel = stackStatus?.aiGateway?.model || 'gemini-helium';
  const repoName = stackStatus?.githubRepo || 'emergenceofone-glitch/Buddy';
  const branchName = stackStatus?.branch || 'main';

  return (
    <div className="mx-auto max-w-6xl space-y-16 pb-12 pt-2">
      {/* 1. Hero Section: Proposition + Single Focal Visual */}
      <section className="space-y-10">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-center space-y-6 lg:col-span-6">
            <p className="text-xs font-medium tracking-wide text-slate-400">
              Buddy Sensei
              <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
              Competitive coaching and match telemetry
            </p>

            <h1
              className="font-bold tracking-tight text-white"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.08, textWrap: 'balance' }}
            >
              Review every frame. Track every season. Fix what actually loses matches.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-400">
              Bring VOD breakdowns, seasonal performance ledgers, squad training plans, and automated
              highlight publishing into one disciplined workspace built for players and coaches.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('clinic')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-cyan-500 px-6 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 cursor-pointer"
              >
                Open Clinic VOD Review
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleOpenAddGame}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-700 bg-slate-900/60 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
                Add Game
              </button>

              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap shrink-0 px-1 text-sm font-medium text-slate-300 underline decoration-slate-700 underline-offset-4 transition-colors hover:text-white hover:decoration-cyan-400 cursor-pointer"
              >
                Ask AI Coach
                <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="group h-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/40 p-2">
              <MediaFrame
                src={heroStudioImg}
                alt="Minimalist esports coaching and match review desk displaying tactical contour maps and waveforms"
                aspectClass="aspect-[16/10] lg:h-full lg:min-h-[340px]"
                fallbackTitle="Coaching Review Studio"
                fallbackIcon={<Terminal className="h-8 w-8 text-cyan-400" aria-hidden="true" />}
              />
            </div>
          </div>
        </div>

        {/* Full-width 4-column Baseline Strip (unboxed, hairline-separated) */}
        <div className="grid grid-cols-2 gap-y-6 border-y border-slate-800/80 py-6 lg:grid-cols-4 lg:divide-x lg:divide-slate-800/80">
          <div className="pr-4 lg:pr-6">
            <div className="text-xs text-slate-400">Network target</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
              {throughput} · {targetLatency}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">Sustained uplink latency</div>
          </div>

          <div className="lg:px-6">
            <div className="text-xs text-slate-400">Console baseline</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-white">
              {consoleName}
            </div>
            <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">OS {osBuild}</div>
          </div>

          <div className="pr-4 lg:px-6">
            <div className="text-xs text-slate-400">AI coaching model</div>
            <div className="mt-1 font-mono text-lg font-semibold text-white truncate">
              {aiModel}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">Streaming session guidance</div>
          </div>

          <div className="lg:pl-6">
            <div className="text-xs text-slate-400">Cloud sync</div>
            <div className="mt-1 text-lg font-semibold text-white truncate">
              Firebase · {branchName}
            </div>
            <div className="mt-0.5 font-mono text-xs text-slate-500 truncate">{repoName}</div>
          </div>
        </div>
      </section>

      {/* 2. Core Capabilities: Asymmetric Bento Grid */}
      <section className="space-y-8">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Core Coaching Workflows
            </h2>
            <p className="max-w-2xl text-sm text-slate-400">
              Four tightly linked modules that take a session from raw capture to measurable adjustment.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 text-sm font-medium text-cyan-400 transition-colors hover:text-cyan-300 cursor-pointer"
          >
            Open Live Dashboard
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* 01. Wide Card: The Clinic VOD Review */}
          <article className="group flex flex-col justify-between gap-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-5 transition-colors hover:border-slate-700 lg:col-span-2">
            <MediaFrame
              src={vodClinicImg}
              alt="Precision video editing timeline workstation with multi-track frame markers"
              aspectClass="aspect-[16/9]"
              fallbackTitle="The Clinic VOD Timeline"
              fallbackIcon={<Film className="h-8 w-8 text-cyan-400" aria-hidden="true" />}
            />

            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-xl space-y-1.5">
                <p className="text-xs text-slate-400">
                  Marvel Rivals
                  <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                  Cyberpunk 2077
                  <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                  Timestamped markers
                </p>
                <h3 className="text-xl font-semibold tracking-tight text-white">
                  01. The Clinic VOD Review
                </h3>
                <p className="text-sm leading-relaxed text-slate-400">
                  Scrub match footage with frame-level notes for mistimed cooldowns, crosshair drift,
                  and console crash triggers including the 0:35 Brain Wash mirror deadlock.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('clinic')}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 text-sm font-medium text-cyan-400 transition-colors hover:text-cyan-300 cursor-pointer"
              >
                Launch Clinic Player
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </article>

          {/* 02. Narrow Card: AI Coach Terminal */}
          <article className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-800 bg-slate-900/40 p-6 transition-colors hover:border-slate-700">
            <div className="space-y-4">
              <p className="text-xs text-slate-400">
                Real-time dialogue
                <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                Streaming responses
              </p>
              <h3 className="text-xl font-semibold tracking-tight text-white">
                02. AI Coach Terminal
              </h3>
              <p className="text-sm leading-relaxed text-slate-400">
                Ask tactical questions grounded in your tracked matchups, tuning splits, and hardware
                constraints. Get direct adjustments and concrete drill checklists before queuing again.
              </p>

              <div className="divide-y divide-slate-800/80 border-t border-slate-800/80 pt-2 text-xs text-slate-300">
                <div className="py-2.5">Compare S0 Iron Man vs S1 Invisible Woman pacing</div>
                <div className="py-2.5">Diagnose Quick Resume memory crashes on Xbox One</div>
                <div className="py-2.5">Tighten Forza differential lock for faster corner exit</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 text-sm font-medium text-cyan-400 transition-colors hover:text-cyan-300 cursor-pointer"
            >
              Start Coaching Session
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </article>

          {/* 03. Narrow Card: Game Tracker & Ledgers */}
          <article className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-800 bg-slate-900/40 p-6 transition-colors hover:border-slate-700">
            <div className="space-y-4">
              <p className="text-xs text-slate-400">
                Season 0 vs Season 1
                <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{trackedGamesCount}</span> games tracked
              </p>
              <h3 className="text-xl font-semibold tracking-tight text-white">
                03. Game Tracker &amp; Ledgers
              </h3>
              <p className="text-sm leading-relaxed text-slate-400">
                Side-by-side records across competitive seasons so you can separate real progress from
                variance.
              </p>

              <dl className="divide-y divide-slate-800/80 border-t border-slate-800/80 text-sm">
                <div className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className="text-slate-400">S0 Iron Man win rate</dt>
                  <dd className="font-mono font-semibold tabular-nums text-white">67.2%</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className="text-slate-400">S1 Invisible Woman XP</dt>
                  <dd className="font-mono font-semibold tabular-nums text-white">213.9</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className="text-slate-400">Forza dead-heat run</dt>
                  <dd className="font-mono font-semibold tabular-nums text-white">00:08.809</dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 text-sm font-medium text-cyan-400 transition-colors hover:text-cyan-300 cursor-pointer"
              >
                Inspect Match Ledgers
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleOpenAddGame}
                className="inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap shrink-0 text-xs font-medium text-slate-300 transition-colors hover:text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
                Add game
              </button>
            </div>
          </article>

          {/* 04. Wide Card: Cross-Post Broadcast Studio */}
          <article className="group flex flex-col justify-between gap-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-5 transition-colors hover:border-slate-700 lg:col-span-2">
            <MediaFrame
              src={broadcastStudioImg}
              alt="Creator broadcast studio desk with microphone, audio mixer, and vertical smartphone framing monitor"
              aspectClass="aspect-[16/9]"
              imgClassName="object-[50%_20%]"
              fallbackTitle="Broadcast & Clip Studio"
              fallbackIcon={<Mic className="h-8 w-8 text-cyan-400" aria-hidden="true" />}
            />

            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-xl space-y-1.5">
                <p className="text-xs text-slate-400">
                  Twitch xcentricg
                  <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                  9:16 vertical framing
                  <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                  Multi-channel queue
                </p>
                <h3 className="text-xl font-semibold tracking-tight text-white">
                  04. Cross-Post Broadcast Studio
                </h3>
                <p className="text-sm leading-relaxed text-slate-400">
                  Turn captured stream highlights into vertical 9:16 cuts and queue dispatches across
                  Instagram Reels, YouTube Shorts, Facebook, Threads, X, and PSN in one pass.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('crosspost')}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 text-sm font-medium text-cyan-400 transition-colors hover:text-cyan-300 cursor-pointer"
              >
                Open Broadcast Studio
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </article>
        </div>
      </section>

      {/* 3. Proof of Impact: Grounded Benchmarks (adjacent to capabilities) */}
      <section className="space-y-6 border-y border-slate-800/80 py-10">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-10">
          <div className="space-y-2.5">
            <div className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
              47 Heroes · 20 Maps
            </div>
            <p className="text-sm leading-relaxed text-slate-400">
              Complete Locker Room coverage for team-up synergies, hero counters, and linked goals
              mapped directly to repeatable training tasks.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('locker')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 pt-1 text-sm font-medium text-slate-200 transition-colors hover:text-cyan-400 cursor-pointer"
            >
              Open Locker Room
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
              313 km/h · 12k Chains
            </div>
            <p className="text-sm leading-relaxed text-slate-400">
              Logged Forza Horizon top-speed and skill-chain baselines tracked beside active anomalies,
              live KPI charts, and session timers.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 pt-1 text-sm font-medium text-slate-200 transition-colors hover:text-cyan-400 cursor-pointer"
            >
              Inspect Telemetry
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2.5">
            <div className="font-mono text-3xl font-bold tracking-tight tabular-nums text-white">
              33 Automated Checks
            </div>
            <p className="text-sm leading-relaxed text-slate-400">
              21 logic checks and 12 interface tests verifying Quick Resume isolation, differential
              math, and modal flows before every scrim block.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('tests')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 pt-1 text-sm font-medium text-slate-200 transition-colors hover:text-cyan-400 cursor-pointer"
            >
              Run Test Suite
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* 4. Directory + Real Invite Pass Redemption */}
      <section className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <h2 className="text-xl font-bold tracking-tight text-white">
            More Modules
          </h2>
          <div className="divide-y divide-slate-800/80 border-t border-slate-800/80">
            {QUICK_DIRECTORY.map((item) => (
              <button
                key={item.tab}
                type="button"
                onClick={() => onNavigate(item.tab)}
                className="group flex w-full items-center justify-between gap-4 py-4 text-left transition-colors hover:bg-slate-900/30 cursor-pointer px-1"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-semibold text-white transition-colors group-hover:text-cyan-400">
                    {item.label}
                  </div>
                  <div className="text-xs text-slate-400 truncate sm:whitespace-normal">
                    {item.description}
                  </div>
                </div>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-400"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6 lg:col-span-5">
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold tracking-tight text-white">
              Redeem Squad Invite
            </h2>
            <p className="text-sm text-slate-400">
              Have a Skill Issue pass? Claim your seat and register your pilot dossier immediately.
            </p>
          </div>

          <form onSubmit={handleClaimInvite} className="mt-6 space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="landing-invite-code" className="block text-xs font-medium text-slate-300">
                Invite code
              </label>
              <input
                id="landing-invite-code"
                type="text"
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(e.target.value);
                  if (claimState !== 'idle') setClaimState('idle');
                }}
                placeholder="SKILL-ISSUE-1234"
                className="w-full min-h-[42px] rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2 font-mono text-sm text-white placeholder-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="landing-callsign" className="block text-xs font-medium text-slate-300">
                Call sign
              </label>
              <input
                id="landing-callsign"
                type="text"
                value={callsign}
                onChange={(e) => {
                  setCallsign(e.target.value);
                  if (claimState !== 'idle') setClaimState('idle');
                }}
                placeholder="Your in-game handle"
                className="w-full min-h-[42px] rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {claimState === 'error' && (
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-800/50 bg-red-950/40 p-3 text-xs text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{claimMessage}</span>
              </div>
            )}

            {claimState === 'success' && (
              <div role="status" className="flex items-start gap-2 rounded-lg border border-emerald-800/50 bg-emerald-950/40 p-3 text-xs text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{claimMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={claimState === 'submitting'}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {claimState === 'submitting' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                  Redeeming Pass...
                </>
              ) : (
                'Redeem Invite Pass'
              )}
            </button>

            <div className="pt-1 text-right">
              <button
                type="button"
                onClick={() => onNavigate('invites')}
                className="text-xs font-medium text-slate-400 underline decoration-slate-700 underline-offset-4 transition-colors hover:text-white cursor-pointer"
              >
                Manage all invites and dossiers
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* 5. Quiet Footer */}
      <footer className="flex flex-col items-start justify-between gap-4 border-t border-slate-800/80 pt-8 text-xs text-slate-500 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-slate-200">Buddy Sensei</div>
          <p className="font-mono tabular-nums">
            {consoleName} OS {osBuild} · KCD Quick Resume preserved · Cyberpunk 2077 manual cold boot
          </p>
        </div>

        <nav aria-label="Footer quick links" className="flex flex-wrap items-center gap-5">
          <button type="button" onClick={() => onNavigate('clinic')} className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-200 cursor-pointer">
            The Clinic
          </button>
          <button type="button" onClick={() => onNavigate('chat')} className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-200 cursor-pointer">
            AI Coach
          </button>
          <button type="button" onClick={() => onNavigate('library')} className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-200 cursor-pointer">
            Ledgers
          </button>
          <button type="button" onClick={() => onNavigate('rig')} className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-200 cursor-pointer">
            Rig Optimizer
          </button>
          <button type="button" onClick={() => onNavigate('tests')} className="whitespace-nowrap shrink-0 transition-colors hover:text-slate-200 cursor-pointer">
            Verification
          </button>
        </nav>
      </footer>

      <AddGameModal
        isOpen={isAddGameOpen}
        onClose={() => setIsAddGameOpen(false)}
        onGameAdded={(_game, totalGames) => {
          setTrackedGamesCount((prev) => (typeof totalGames === 'number' ? totalGames : prev + 1));
        }}
        onViewLibrary={() => onNavigate('library')}
      />
    </div>
  );
};
