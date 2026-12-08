import React, { useState, useEffect } from 'react';
import { 
  Film, Play, Pause, Activity, Crosshair,
  Bot
} from 'lucide-react';
import { ClinicMarker, CB2077TelemetryReport } from '../types';

interface ClinicCoachResponse {
  success: boolean;
  timestamp: string;
  analysis: {
    incidentId: string;
    scene: string;
    crashAnomaly: {
      timestamp: string;
      trigger: string;
      fpsDrop: string;
      bedrockHardware: string;
      remediation: string[];
    };
    midtownHexakill: {
      timestamp: string;
      technique: string;
      hero: string;
      angleDeg: number;
      cooldownWindow: string;
    };
  };
  coachNote: string;
}

export const ClinicTab: React.FC = () => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(35); // Start at 00:35 (CB2077-001 incident)
  const [cb2077Report, setCb2077Report] = useState<CB2077TelemetryReport | null>(null);
  const [activeVisualMode, setActiveVisualMode] = useState<'frame_cv' | 'thumbnail' | 'hud'>('frame_cv');
  const [coachData, setCoachData] = useState<ClinicCoachResponse | null>(null);
  const [consultingCoach, setConsultingCoach] = useState(false);

  const [markers] = useState<ClinicMarker[]>([
    {
      id: "m_cb2077",
      type: "CB2077-001 Mirror Crash",
      timestamp: "00:35",
      confidence: 0.99,
      description: "Quick Resume VRAM heap deadlock during Brain Wash bridge Kabayan Foods scene (6:09 AM UTC). Photo Mode save conflict detected.",
      category: "cooldown"
    },
    {
      id: "m_hexakill",
      type: "Midtown Hexakill",
      timestamp: "04:22",
      confidence: 0.98,
      description: "Midtown right-side high-ground 45° flank by Psylocke/Thor. Gamma Overdrive timing synchronization.",
      category: "crosshair"
    },
    {
      id: "m2",
      type: "Gap Jump",
      timestamp: "12:15",
      confidence: 0.85,
      description: "Midtown central choke bypass executed successfully.",
      category: "positioning"
    },
    {
      id: "m3",
      type: "Neural Stability Drop",
      timestamp: "18:40",
      confidence: 0.92,
      description: "Response latency exceeded 12ms threshold during heavy teamfight.",
      category: "audio_sync"
    }
  ]);

  const [activeMarker, setActiveMarker] = useState<ClinicMarker>(markers[0]);

  useEffect(() => {
    fetch('/api/clinic/cb2077-telemetry')
      .then(res => res.json())
      .then(data => setCb2077Report(data))
      .catch(err => console.error("Failed to load CB2077 telemetry", err));

    fetch('/api/clinic-coach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timestamp: "00:35", eventType: "CB2077-001 Mirror Crash" })
    })
      .then(res => res.json())
      .then(data => setCoachData(data))
      .catch(err => console.error("Failed to load clinic coach", err));
  }, []);

  const formatSeconds = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleSeek = (timeStr: string) => {
    const [m, s] = timeStr.split(':').map(Number);
    const totalSec = (m || 0) * 60 + (s || 0);
    setCurrentTimeSec(totalSec);
    if (timeStr === "00:35") {
      setActiveVisualMode('frame_cv');
    }
  };

  const handleConsultCoach = async () => {
    setConsultingCoach(true);
    try {
      const res = await fetch('/api/clinic-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timestamp: formatSeconds(currentTimeSec),
          eventType: activeMarker.type,
          userQuery: `Diagnose ${activeMarker.type} at ${formatSeconds(currentTimeSec)}`
        })
      });
      const data = await res.json();
      setCoachData(data);
    } catch (err) {
      console.error("Clinic coach request error:", err);
    } finally {
      setConsultingCoach(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <Film className="w-6 h-6 text-cyan-400" />
            The Clinic • Multimodal VOD Telemetry Player
          </h2>
          <p className="text-slate-400 text-sm">
            Bedrock telemetry indexing: Cyberpunk Kabayan Foods bridge CB2077-001 triage, Midtown Hexakill analysis, and Xbox One OS 10.0.26100.7815 diagnostics.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleConsultCoach}
            disabled={consultingCoach}
            className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-purple-500/20 disabled:opacity-50 transition-all cursor-pointer"
          >
            <Bot className="w-4 h-4" />
            {consultingCoach ? "Synthesizing Coach..." : "Consult Clinic Coach"}
          </button>
        </div>
      </div>

      {/* Main Player & Vision Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* VOD Player & Frame CV Simulation (2 Columns) */}
        <div className="lg:col-span-2 space-y-4">
          <div className="relative aspect-video rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden shadow-2xl flex flex-col justify-between p-4 group">
            {/* Visual Canvas Background */}
            <div className="absolute inset-0 bg-slate-950">
              {activeVisualMode === 'frame_cv' && (
                <img
                  src="/frame_cv.jpg"
                  alt="Computer Vision Analysis Frame (frame_cv.jpg)"
                  className="w-full h-full object-cover opacity-90 transition-opacity"
                />
              )}
              {activeVisualMode === 'thumbnail' && (
                <img
                  src="/xcg_brainwash_thumb_v2.png"
                  alt="VOD Episode Thumbnail (xcg_brainwash_thumb_v2.png)"
                  className="w-full h-full object-cover opacity-90 transition-opacity"
                />
              )}
              {activeVisualMode === 'hud' && (
                <div className="w-full h-full bg-gradient-to-t from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center p-6 text-center">
                  <div className="space-y-3">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 text-xs font-mono">
                      <Crosshair className="w-4 h-4" />
                      4ms OPTICAL FLOW HUD
                    </div>
                    <div className="text-xl font-bold font-mono text-white">
                      Midtown Hexakill Vector Track [04:22]
                    </div>
                    <p className="text-xs text-slate-400 font-mono max-w-md mx-auto">
                      Flank Angle: 45° • Gamma Overdrive Initiation Sync • Reaction Window: 128ms
                    </p>
                  </div>
                </div>
              )}

              {/* Grid Lines Overlay */}
              <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#06b6d4_1px,transparent_1px)] [background-size:20px_20px] pointer-events-none" />
            </div>

            {/* Top Badges & Asset View Switcher */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono px-3 py-1 rounded-lg bg-black/80 text-cyan-400 border border-slate-700 backdrop-blur-md">
                  BEDROCK: 400Mbps • 4ms
                </span>
                <span className="text-xs font-mono px-3 py-1 rounded-lg bg-black/80 text-slate-300 border border-slate-700 backdrop-blur-md">
                  Xbox One 10.0.26100.7815
                </span>
              </div>

              {/* Mode Toggle Buttons */}
              <div className="flex items-center gap-1 bg-black/80 p-1 rounded-xl border border-slate-700 backdrop-blur-md">
                <button
                  onClick={() => setActiveVisualMode('frame_cv')}
                  className={`px-2 py-1 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                    activeVisualMode === 'frame_cv' ? 'bg-cyan-500 text-black' : 'text-slate-400 hover:text-white'
                  }`}
                  title="View computer vision frame (frame_cv.jpg)"
                >
                  frame_cv.jpg
                </button>
                <button
                  onClick={() => setActiveVisualMode('thumbnail')}
                  className={`px-2 py-1 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                    activeVisualMode === 'thumbnail' ? 'bg-purple-500 text-black' : 'text-slate-400 hover:text-white'
                  }`}
                  title="View VOD episode poster (xcg_brainwash_thumb_v2.png)"
                >
                  xcg_thumb.png
                </button>
                <button
                  onClick={() => setActiveVisualMode('hud')}
                  className={`px-2 py-1 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                    activeVisualMode === 'hud' ? 'bg-emerald-500 text-black' : 'text-slate-400 hover:text-white'
                  }`}
                  title="View telemetry HUD"
                >
                  HUD Scrim
                </button>
              </div>
            </div>

            {/* Bottom Controls Bar */}
            <div className="relative z-10 bg-slate-900/95 backdrop-blur-md p-3 rounded-xl border border-slate-800 space-y-2 mt-auto">
              {/* Scrubber Bar */}
              <div className="relative flex items-center">
                <input
                  type="range"
                  min="0"
                  max="1200"
                  value={currentTimeSec}
                  onChange={(e) => setCurrentTimeSec(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
              </div>

              <div className="flex items-center justify-between text-xs font-mono">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setIsPlaying(!isPlaying)}
                    className="p-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-bold transition-all cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>

                  <span className="text-slate-300 font-bold">
                    {formatSeconds(currentTimeSec)} <span className="text-slate-500">/ 20:00</span>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleSeek("00:35")}
                    className="px-2.5 py-1 rounded bg-red-950/90 hover:bg-red-900 text-red-300 border border-red-800/40 text-[10px] font-bold cursor-pointer"
                  >
                    Jump to 00:35 (CB2077)
                  </button>
                  <button
                    onClick={() => handleSeek("04:22")}
                    className="px-2.5 py-1 rounded bg-cyan-950/90 hover:bg-cyan-900 text-cyan-300 border border-cyan-800/40 text-[10px] font-bold cursor-pointer"
                  >
                    Jump to 04:22 (Hexakill)
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Incident Telemetry Dossier (CB2077-001) */}
          <div className="p-5 rounded-2xl border border-red-500/30 bg-slate-900/60 space-y-4 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0" />
                <h3 className="text-base font-bold text-white font-mono truncate">
                  INCIDENT REPORT: {cb2077Report?.incidentId || "CB2077-001"} ({cb2077Report?.incidentTitle || "Mirror Crash & Brain Wash Kabayan PISCES"})
                </h3>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800/40 whitespace-nowrap shrink-0">
                {cb2077Report?.status || "Resolved (Quarantined)"}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-500 block text-[10px]">TIME OF CRASH</span>
                <span className="text-slate-200 font-bold">
                  {cb2077Report ? `${cb2077Report.targetTimestamp} (${cb2077Report.occurrenceTime})` : "00:35 (6:09 AM UTC)"}
                </span>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-500 block text-[10px]">FRAME DROP</span>
                <span className="text-red-400 font-bold">{cb2077Report?.telemetryData?.frameDrop || "60fps → 0fps (deadlock)"}</span>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-500 block text-[10px]">VRAM SPIKE</span>
                <span className="text-yellow-400 font-bold">{cb2077Report?.telemetryData?.vramSpikeMb ? `${cb2077Report.telemetryData.vramSpikeMb} MB` : "4,820 MB"}</span>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-500 block text-[10px]">CONSOLE OS BUILD</span>
                <span className="text-cyan-400 font-bold">{cb2077Report?.telemetryData?.xboxOneOsBuild || "10.0.26100.7815"}</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-sans space-y-2">
              <span className="text-cyan-400 font-mono font-bold block text-[11px]">
                REMEDIATION PROTOCOL (CHUNK 2 SPECIFICATION):
              </span>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-slate-300 font-mono text-[11px]">
                <div className="p-2 rounded bg-slate-900 border border-slate-800">
                  <strong className="text-white block mb-0.5">1. Cache Purge</strong>
                  Clear Photo Mode cache via 10-second power hold.
                </div>
                <div className="p-2 rounded bg-slate-900 border border-slate-800">
                  <strong className="text-white block mb-0.5">2. Quick Resume Lock</strong>
                  Disable Manual Quick Resume exclusively for Cyberpunk.
                </div>
                <div className="p-2 rounded bg-slate-900 border border-slate-800">
                  <strong className="text-white block mb-0.5">3. Fallback Loader</strong>
                  Preserve KCD Skalitz cache; isolate Photo Mode saves.
                </div>
              </div>
            </div>

            {/* Live Coach Insights from /api/clinic-coach */}
            {coachData && (
              <div className="p-3.5 rounded-xl bg-purple-950/30 border border-purple-500/40 text-xs font-mono space-y-2">
                <div className="flex items-center justify-between text-purple-300 font-bold">
                  <span className="flex items-center gap-1.5">
                    <Bot className="w-4 h-4 text-purple-400" />
                    LIVE SENSEI CLINIC COACH NOTE (/api/clinic-coach):
                  </span>
                  <span className="text-[10px] text-purple-400">Timestamp: {coachData.timestamp}</span>
                </div>
                <p className="text-slate-200 font-sans leading-relaxed">
                  {coachData.coachNote}
                </p>
                <div className="text-[11px] text-cyan-300 pt-1 border-t border-purple-800/40">
                  Midtown Hexakill Advice: {coachData.analysis.midtownHexakill.technique} at {coachData.analysis.midtownHexakill.timestamp} ({coachData.analysis.midtownHexakill.cooldownWindow})
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Telemetry Markers Sidebar (1 Column) */}
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white font-mono flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                VOD Markers ({markers.length})
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Click to Seek</span>
            </div>

            <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-1 custom-scrollbar">
              {markers.map((marker) => {
                const isSelected = activeMarker.id === marker.id;
                return (
                  <div
                    key={marker.id}
                    onClick={() => {
                      setActiveMarker(marker);
                      handleSeek(marker.timestamp);
                    }}
                    className={`p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'border-cyan-500/60 bg-cyan-950/20'
                        : 'border-slate-800 bg-slate-950/40 hover:bg-slate-950 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white font-mono">
                        {marker.type}
                      </span>
                      <span className="text-xs font-mono font-bold text-cyan-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                        {marker.timestamp}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 font-sans leading-relaxed">
                      {marker.description}
                    </p>

                    <div className="flex items-center justify-between pt-1 text-[10px] font-mono text-slate-500">
                      <span>Confidence: {Math.round(marker.confidence * 100)}%</span>
                      {marker.author && <span>by {marker.author}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
