import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Film, Play, Pause, Activity, Crosshair,
  Bot, Sparkles, Plus, Trash2, AlertCircle, Send, CheckCircle2, Cloud, X
} from 'lucide-react';
import { ClinicMarker, CB2077TelemetryReport } from '../types';

interface ClinicCoachResponse {
  success: boolean;
  timestamp: string;
  eventType?: string;
  source?: 'gemini' | 'telemetry_rules';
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

interface VodBreakdownSummary {
  overallScore: number;
  positioningScore: number;
  cooldownDiscipline: number;
  aimStability: number;
  recommendation: string;
}

interface ClinicTabProps {
  markers?: ClinicMarker[];
  onAddMarker?: (
    marker: Omit<ClinicMarker, 'id'>,
    options?: { silent?: boolean }
  ) => Promise<'cloud' | 'local' | 'fallback' | void> | void;
  onDeleteMarker?: (markerId: string) => Promise<void> | void;
  isCloudSynced?: boolean;
}

const TOTAL_DURATION_SEC = 1200; // 20:00 VOD timeline

const FALLBACK_CLINIC_MARKERS: ClinicMarker[] = [
  {
    id: 'm_cb2077',
    type: 'CB2077-001 Mirror Crash',
    timestamp: '00:35',
    confidence: 0.99,
    description: 'Quick Resume VRAM heap deadlock during Brain Wash bridge Kabayan Foods scene (6:09 AM UTC). Photo Mode save conflict detected.',
    category: 'cooldown'
  },
  {
    id: 'm_hexakill',
    type: 'Midtown Hexakill',
    timestamp: '04:22',
    confidence: 0.98,
    description: 'Midtown right-side high-ground 45° flank by Psylocke/Thor. Gamma Overdrive timing synchronization.',
    category: 'crosshair'
  },
  {
    id: 'm2_default',
    type: 'Gap Jump',
    timestamp: '12:15',
    confidence: 0.85,
    description: 'Midtown central choke bypass executed successfully.',
    category: 'positioning'
  },
  {
    id: 'm3_default',
    type: 'Neural Stability Drop',
    timestamp: '18:40',
    confidence: 0.92,
    description: 'Response latency exceeded 12ms threshold during heavy teamfight.',
    category: 'audio_sync'
  }
];

const parseTimestampToSeconds = (timeStr: string): number => {
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return 0;
  const mins = Number(match[1]);
  const secs = Number(match[2]);
  if (!Number.isInteger(mins) || !Number.isInteger(secs) || secs < 0 || secs >= 60) {
    return 0;
  }
  return Math.min(TOTAL_DURATION_SEC, Math.max(0, mins * 60 + secs));
};

const formatSeconds = (sec: number) => {
  const clamped = Math.max(0, Math.min(TOTAL_DURATION_SEC, Math.floor(sec)));
  const mins = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${mins.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

export const ClinicTab: React.FC<ClinicTabProps> = ({
  markers: propMarkers,
  onAddMarker,
  onDeleteMarker,
  isCloudSynced = false,
}) => {
  const [localMarkers, setLocalMarkers] = useState<ClinicMarker[]>(FALLBACK_CLINIC_MARKERS);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(35); // Start at 00:35 (CB2077-001 incident)
  const [cb2077Report, setCb2077Report] = useState<CB2077TelemetryReport | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [activeVisualMode, setActiveVisualMode] = useState<'frame_cv' | 'thumbnail' | 'hud'>('frame_cv');
  const [visualImageError, setVisualImageError] = useState<Record<string, boolean>>({});

  const [coachData, setCoachData] = useState<ClinicCoachResponse | null>(null);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [consultingCoach, setConsultingCoach] = useState(false);
  const [coachQuery, setCoachQuery] = useState('');

  const [scanningVod, setScanningVod] = useState(false);
  const [vodClipNotes, setVodClipNotes] = useState('');
  const [scanSummary, setScanSummary] = useState<VodBreakdownSummary | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusIsError, setStatusIsError] = useState(false);

  const [isAddMarkerOpen, setIsAddMarkerOpen] = useState(false);
  const [newMarkerType, setNewMarkerType] = useState('Precision Weave');
  const [newMarkerCategory, setNewMarkerCategory] = useState<NonNullable<ClinicMarker['category']>>('positioning');
  const [newMarkerDesc, setNewMarkerDesc] = useState('');
  const [newMarkerError, setNewMarkerError] = useState<string | null>(null);

  const currentTimeRef = useRef(currentTimeSec);
  const rawMarkers = propMarkers && propMarkers.length > 0 ? propMarkers : localMarkers;

  const sortedMarkers = useMemo(() => {
    return [...rawMarkers].sort(
      (a, b) => parseTimestampToSeconds(a.timestamp) - parseTimestampToSeconds(b.timestamp)
    );
  }, [rawMarkers]);

  const sortedMarkersRef = useRef(sortedMarkers);

  useEffect(() => {
    currentTimeRef.current = currentTimeSec;
  }, [currentTimeSec]);

  useEffect(() => {
    sortedMarkersRef.current = sortedMarkers;
  }, [sortedMarkers]);

  const [selectedMarkerId, setSelectedMarkerId] = useState<string>(
    () => sortedMarkers[0]?.id || 'm_cb2077'
  );

  const activeMarker = useMemo(() => {
    return (
      sortedMarkers.find(m => m.id === selectedMarkerId) ||
      sortedMarkers[0] ||
      FALLBACK_CLINIC_MARKERS[0]
    );
  }, [sortedMarkers, selectedMarkerId]);

  // Initial telemetry & coach load
  useEffect(() => {
    let active = true;

    const loadClinicData = async () => {
      try {
        const res = await fetch('/api/clinic/cb2077-telemetry');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (active) {
          setCb2077Report(data);
          setTelemetryError(null);
        }
      } catch (err) {
        console.error('Failed to load CB2077 telemetry', err);
        if (active) {
          setTelemetryError('Live CB2077 telemetry offline — showing cached incident snapshot.');
        }
      }

      try {
        const res = await fetch('/api/clinic-coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ timestamp: '00:35', eventType: 'CB2077-001 Mirror Crash' })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (active) {
          setCoachData(data);
          setCoachError(null);
        }
      } catch (err) {
        console.error('Failed to load clinic coach', err);
        if (active) {
          setCoachError('Clinic coach endpoint unreachable right now.');
        }
      }
    };

    loadClinicData();
    return () => {
      active = false;
    };
  }, []);

  // Real playback timer advancing playhead and syncing closest crossed marker without impure updaters
  useEffect(() => {
    if (!isPlaying) return;

    const timer = window.setInterval(() => {
      const prev = currentTimeRef.current;
      if (prev >= TOTAL_DURATION_SEC) {
        setIsPlaying(false);
        setCurrentTimeSec(TOTAL_DURATION_SEC);
        return;
      }
      const nextSec = prev + 1;
      currentTimeRef.current = nextSec;
      setCurrentTimeSec(nextSec);

      const matchedMarker = sortedMarkersRef.current.find(
        m => parseTimestampToSeconds(m.timestamp) === nextSec
      );
      if (matchedMarker) {
        setSelectedMarkerId(matchedMarker.id);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const handleTogglePlay = () => {
    if (!isPlaying && currentTimeSec >= TOTAL_DURATION_SEC) {
      currentTimeRef.current = 0;
      setCurrentTimeSec(0);
    }
    setIsPlaying(prev => !prev);
  };

  const handleSeek = (timeStr: string, explicitMarker?: ClinicMarker) => {
    const totalSec = parseTimestampToSeconds(timeStr);
    currentTimeRef.current = totalSec;
    setCurrentTimeSec(totalSec);

    const targetMarker =
      explicitMarker ||
      sortedMarkers.find(m => m.timestamp === timeStr) ||
      sortedMarkers.find(m => Math.abs(parseTimestampToSeconds(m.timestamp) - totalSec) <= 3);

    if (targetMarker) {
      setSelectedMarkerId(targetMarker.id);
    }

    if (timeStr === '00:35') {
      setActiveVisualMode('frame_cv');
    } else if ((explicitMarker || targetMarker) && activeVisualMode === 'frame_cv') {
      setActiveVisualMode('hud');
    }
  };

  const handleScrubberChange = (nextSec: number) => {
    currentTimeRef.current = nextSec;
    setCurrentTimeSec(nextSec);
    const nearbyMarker = sortedMarkers.find(
      m => Math.abs(parseTimestampToSeconds(m.timestamp) - nextSec) <= 5
    );
    if (nearbyMarker) {
      setSelectedMarkerId(nearbyMarker.id);
    }
  };

  const handleConsultCoach = async (customPrompt?: string) => {
    setConsultingCoach(true);
    setCoachError(null);
    setStatusIsError(false);
    try {
      const trimmedQuery = (customPrompt ?? coachQuery).trim();
      const res = await fetch('/api/clinic-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timestamp: formatSeconds(currentTimeSec),
          eventType: activeMarker.type,
          markerDescription: activeMarker.description,
          userQuery: trimmedQuery
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setCoachData(data);
      if (trimmedQuery) setCoachQuery('');
      setStatusIsError(false);
      setStatusNotice(`Coach telemetry updated for ${activeMarker.type} (${formatSeconds(currentTimeSec)}).`);
    } catch (err) {
      console.error('Clinic coach request error:', err);
      setCoachError('Unable to reach Clinic Coach service. Try again shortly.');
    } finally {
      setConsultingCoach(false);
    }
  };

  const handleRunVodScan = async () => {
    setScanningVod(true);
    setStatusNotice(null);
    setStatusIsError(false);
    try {
      const res = await fetch('/api/ai/vod-breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoName: 'Brain_Wash_Kabayan_Midtown_VOD.mp4',
          game: 'Marvel Rivals / Cyberpunk 2077',
          durationSeconds: TOTAL_DURATION_SEC,
          clipNotes: vodClipNotes.trim(),
          existingMarkers: sortedMarkers.slice(0, 10).map((m) => ({
            timestamp: m.timestamp,
            type: m.type,
            description: m.description,
          })),
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      if (data.summary) {
        setScanSummary(data.summary);
      }

      const scannedMarkers: ClinicMarker[] = Array.isArray(data.markers) ? data.markers : [];
      const existingKeys = new Set(
        sortedMarkers.map(m => `${m.timestamp.trim()}:${m.type.trim().toLowerCase()}`)
      );
      const newUnique = scannedMarkers.filter(
        m => !existingKeys.has(`${m.timestamp.trim()}:${m.type.trim().toLowerCase()}`)
      );

      let cloudCount = 0;
      let fallbackCount = 0;

      for (const marker of newUnique) {
        if (onAddMarker) {
          const outcome = await onAddMarker(
            {
              type: marker.type,
              timestamp: marker.timestamp,
              confidence: marker.confidence,
              description: marker.description,
              author: marker.author || 'Buddy Sensei AI',
              category: marker.category
            },
            { silent: true }
          );
          if (outcome === 'cloud') cloudCount += 1;
          if (outcome === 'fallback') fallbackCount += 1;
        } else {
          setLocalMarkers(prev => [...prev, marker]);
        }
      }

      if (newUnique.length > 0) {
        if (fallbackCount > 0) {
          setStatusIsError(true);
          setStatusNotice(
            `VOD Scan extracted ${newUnique.length} marker(s): ${cloudCount} synced to cloud, ${fallbackCount} kept locally (verify email to sync).`
          );
        } else {
          setStatusIsError(false);
          setStatusNotice(
            `Gemini VOD Scan extracted ${newUnique.length} new telemetry marker(s)${cloudCount > 0 ? ' (synced to cloud)' : ''}.`
          );
        }
      } else {
        setStatusIsError(false);
        setStatusNotice('Gemini VOD Scan complete — all detected events are already indexed.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AI VOD Scan failed to complete.';
      console.error('AI VOD Scan error:', err);
      setStatusIsError(true);
      setStatusNotice(msg);
    } finally {
      setScanningVod(false);
    }
  };

  const handleCreateCustomMarker = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedType = newMarkerType.trim();
    const trimmedDesc = newMarkerDesc.trim();
    if (!trimmedType || !trimmedDesc) {
      setNewMarkerError('Please enter both a marker title and a telemetry description.');
      return;
    }

    setNewMarkerError(null);
    const currentTs = formatSeconds(currentTimeSec);
    const payload: Omit<ClinicMarker, 'id'> = {
      type: trimmedType.slice(0, 200),
      timestamp: currentTs,
      confidence: 0.95,
      description: trimmedDesc.slice(0, 1000),
      author: 'Pilot Manual Mark',
      category: newMarkerCategory
    };

    if (onAddMarker) {
      const outcome = await onAddMarker(payload, { silent: true });
      if (outcome === 'fallback') {
        setStatusIsError(true);
        setStatusNotice(`Saved "${payload.type}" locally at ${currentTs}. Verify your email to sync markers to cloud.`);
      } else {
        setStatusIsError(false);
        setStatusNotice(`Added telemetry marker "${payload.type}" at ${currentTs}${outcome === 'cloud' ? ' (cloud synced)' : ''}.`);
      }
    } else {
      const id = `m_custom_${Date.now().toString(36)}`;
      setLocalMarkers(prev => [...prev, { ...payload, id }]);
      setSelectedMarkerId(id);
      setStatusIsError(false);
      setStatusNotice(`Added telemetry marker "${payload.type}" at ${currentTs}.`);
    }

    setNewMarkerDesc('');
    setIsAddMarkerOpen(false);
  };

  const handleDeleteMarkerItem = async (markerId: string) => {
    if (onDeleteMarker) {
      await onDeleteMarker(markerId);
    } else {
      setLocalMarkers(prev => prev.filter(m => m.id !== markerId));
    }
    if (selectedMarkerId === markerId && sortedMarkers.length > 1) {
      const fallback = sortedMarkers.find(m => m.id !== markerId);
      if (fallback) setSelectedMarkerId(fallback.id);
    }
    setStatusIsError(false);
    setStatusNotice('Telemetry marker removed.');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0 mt-0.5">
            <Film className="w-5 h-5 text-cyan-400" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-tight">
              The Clinic
            </h2>
            <p className="text-slate-400 text-xs sm:text-sm leading-relaxed">
              Multimodal VOD telemetry player for CB2077-001 triage, Midtown Hexakill analysis, and Xbox One OS 10.0.26100.7815 diagnostics.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto shrink-0">
          <input
            type="text"
            value={vodClipNotes}
            onChange={(e) => setVodClipNotes(e.target.value)}
            placeholder="Optional clip notes for AI scan..."
            aria-label="Optional clip notes for AI VOD scan"
            className="px-3 py-2.5 sm:py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500/60 focus:outline-none text-xs font-mono text-slate-200 placeholder-slate-500 w-full sm:w-56 min-h-[40px]"
          />
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              onClick={handleRunVodScan}
              disabled={scanningVod}
              className="px-3.5 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap min-h-[40px]"
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{scanningVod ? 'Scanning...' : 'AI VOD Scan'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleConsultCoach()}
              disabled={consultingCoach}
              className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-500/20 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap min-h-[40px]"
            >
              <Bot className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{consultingCoach ? 'Synthesizing...' : 'Consult Coach'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Status / Error Announcements */}
      {(statusNotice || telemetryError) && (
        <div
          role="status"
          aria-live="polite"
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-mono flex items-start sm:items-center justify-between gap-3 ${
            statusIsError || (telemetryError && !statusNotice)
              ? 'bg-amber-950/40 border-amber-500/40 text-amber-300'
              : 'bg-cyan-950/40 border-cyan-500/40 text-cyan-300'
          }`}
        >
          <span className="flex items-start sm:items-center gap-2 min-w-0">
            {statusIsError || (telemetryError && !statusNotice) ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            )}
            <span className="break-words">{statusNotice || telemetryError}</span>
          </span>
          {statusNotice && (
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              aria-label="Dismiss notification"
              className="shrink-0 text-slate-400 hover:text-white cursor-pointer whitespace-nowrap"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Main Player & Vision Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* VOD Player & Frame CV Simulation (2 Columns) */}
        <div className="lg:col-span-2 space-y-4 min-w-0">
          <div className="rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden shadow-2xl">
            {/* Top Telemetry Metadata & Mode Switcher Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3 py-2.5 sm:px-4 border-b border-slate-800/80 bg-slate-900/60">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-400 min-w-0">
                <span className="text-cyan-400 font-semibold whitespace-nowrap">Bedrock 400Mbps · 4ms</span>
                <span className="hidden sm:inline text-slate-600" aria-hidden="true">/</span>
                <span className="truncate">Xbox One 10.0.26100.7815</span>
              </div>

              {/* Mode Toggle Buttons */}
              <div
                role="group"
                aria-label="Visual analysis view mode"
                className="grid grid-cols-3 sm:flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setActiveVisualMode('frame_cv')}
                  aria-pressed={activeVisualMode === 'frame_cv'}
                  className={`px-2.5 py-1.5 sm:py-1 rounded text-[11px] sm:text-[10px] font-mono font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    activeVisualMode === 'frame_cv' ? 'bg-cyan-500 text-black' : 'text-slate-300 hover:text-white'
                  }`}
                  title="View computer vision analysis frame"
                >
                  CV Frame
                </button>
                <button
                  type="button"
                  onClick={() => setActiveVisualMode('thumbnail')}
                  aria-pressed={activeVisualMode === 'thumbnail'}
                  className={`px-2.5 py-1.5 sm:py-1 rounded text-[11px] sm:text-[10px] font-mono font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    activeVisualMode === 'thumbnail' ? 'bg-purple-500 text-black' : 'text-slate-300 hover:text-white'
                  }`}
                  title="View VOD episode poster"
                >
                  VOD Poster
                </button>
                <button
                  type="button"
                  onClick={() => setActiveVisualMode('hud')}
                  aria-pressed={activeVisualMode === 'hud'}
                  className={`px-2.5 py-1.5 sm:py-1 rounded text-[11px] sm:text-[10px] font-mono font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    activeVisualMode === 'hud' ? 'bg-emerald-500 text-black' : 'text-slate-300 hover:text-white'
                  }`}
                  title="View active marker telemetry HUD"
                >
                  HUD Scrim
                </button>
              </div>
            </div>

            {/* Pure Video / Frame Viewport */}
            <div className="relative aspect-video w-full bg-slate-950 overflow-hidden">
              {activeVisualMode === 'frame_cv' && !visualImageError.frame_cv && (
                <img
                  src="/frame_cv.svg"
                  alt="Computer Vision Analysis Frame showing Kabayan Foods bridge telemetry and CB2077-001 bounding boxes"
                  onError={() => setVisualImageError(prev => ({ ...prev, frame_cv: true }))}
                  className="w-full h-full object-cover opacity-90 transition-opacity"
                />
              )}
              {activeVisualMode === 'thumbnail' && !visualImageError.thumbnail && (
                <img
                  src="/xcg_brainwash_thumb_v2.svg"
                  alt="VOD Episode Thumbnail for Brain Wash Kabayan PISCES"
                  onError={() => setVisualImageError(prev => ({ ...prev, thumbnail: true }))}
                  className="w-full h-full object-cover opacity-90 transition-opacity"
                />
              )}
              {(activeVisualMode === 'hud' ||
                (activeVisualMode === 'frame_cv' && visualImageError.frame_cv) ||
                (activeVisualMode === 'thumbnail' && visualImageError.thumbnail)) && (
                <div className="w-full h-full bg-gradient-to-t from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center p-4 sm:p-6 text-center">
                  <div className="space-y-2 sm:space-y-3 max-w-lg min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-mono text-cyan-400">
                      <Crosshair className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>4ms Optical Flow HUD · {formatSeconds(currentTimeSec)}</span>
                    </div>
                    <div className="text-sm sm:text-xl font-bold font-mono text-white leading-snug break-words">
                      {activeMarker.type} <span className="text-cyan-400">[{activeMarker.timestamp}]</span>
                    </div>
                    <p className="text-[11px] sm:text-xs text-slate-300 font-mono leading-relaxed line-clamp-2 sm:line-clamp-3">
                      {activeMarker.description}
                    </p>
                    <div className="text-[10px] sm:text-[11px] text-slate-400 font-mono">
                      Confidence {Math.round(activeMarker.confidence * 100)}% ·{' '}
                      <span className={isPlaying ? 'text-emerald-400' : 'text-slate-300'}>
                        {isPlaying ? 'LIVE STREAM' : 'PAUSED'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Grid Lines Overlay */}
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-10 bg-[radial-gradient(#06b6d4_1px,transparent_1px)] [background-size:20px_20px] pointer-events-none"
              />
            </div>

            {/* Playback & Scrubber Bar (below frame to prevent any overlap) */}
            <div className="bg-slate-900/90 border-t border-slate-800/80 px-3 py-3 sm:px-4 space-y-3">
              {/* Scrubber Bar + Interactive Marker Pins */}
              <div className="relative flex items-center pt-3.5 pb-1">
                {sortedMarkers.map((marker, idx) => {
                  const sec = parseTimestampToSeconds(marker.timestamp);
                  const pct = (sec / TOTAL_DURATION_SEC) * 100;
                  const sameSpotCount = sortedMarkers
                    .slice(0, idx)
                    .filter(m => Math.abs(parseTimestampToSeconds(m.timestamp) - sec) <= 12).length;
                  const isCurrent = activeMarker.id === marker.id;
                  return (
                    <button
                      key={`pin-${marker.id}`}
                      type="button"
                      onClick={() => handleSeek(marker.timestamp, marker)}
                      aria-label={`Jump to ${marker.type} at ${marker.timestamp}`}
                      title={`${marker.type} (${marker.timestamp})`}
                      style={{
                        left: `${Math.min(97, Math.max(3, pct))}%`,
                        top: `${Math.max(-2, 4 - (sameSpotCount % 3) * 5)}px`,
                      }}
                      className={`absolute -translate-x-1/2 w-2.5 h-2.5 rounded-full border transition-transform cursor-pointer ${
                        isCurrent
                          ? 'z-20 bg-cyan-400 border-white scale-125 shadow-[0_0_8px_rgba(34,211,238,0.9)]'
                          : 'z-10 bg-amber-400 border-slate-950 hover:scale-125 hover:z-30'
                      }`}
                    />
                  );
                })}
                <input
                  type="range"
                  min={0}
                  max={TOTAL_DURATION_SEC}
                  value={currentTimeSec}
                  aria-label="VOD timeline scrubber"
                  aria-valuetext={`${formatSeconds(currentTimeSec)} of 20:00`}
                  onChange={(e) => handleScrubberChange(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs font-mono">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pause telemetry playback' : 'Play telemetry playback'}
                    className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-bold transition-all cursor-pointer shrink-0"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
                  </button>

                  <span className="text-slate-200 font-bold tabular-nums">
                    {formatSeconds(currentTimeSec)} <span className="text-slate-500">/ 20:00</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSeek('00:35')}
                    className="px-2.5 py-2 sm:py-1 rounded-lg bg-red-950/90 hover:bg-red-900 text-red-200 border border-red-800/50 text-[10px] font-bold cursor-pointer whitespace-nowrap truncate"
                  >
                    00:35 · CB2077
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSeek('04:22')}
                    className="px-2.5 py-2 sm:py-1 rounded-lg bg-cyan-950/90 hover:bg-cyan-900 text-cyan-200 border border-cyan-800/50 text-[10px] font-bold cursor-pointer whitespace-nowrap truncate"
                  >
                    04:22 · Hexakill
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* AI VOD Breakdown Summary Banner (if scanned) */}
          {scanSummary && (
            <div className="p-4 rounded-2xl border border-cyan-500/30 bg-cyan-950/20 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>AI Multimodal Breakdown Metrics</span>
                </h3>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-white tabular-nums">
                    Score {scanSummary.overallScore}/100
                  </span>
                  <button
                    type="button"
                    onClick={() => setScanSummary(null)}
                    aria-label="Dismiss VOD breakdown summary"
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 text-xs font-mono tabular-nums">
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-[10px] text-slate-400 block truncate">POSITIONING</span>
                  <span className="text-emerald-400 font-bold">{scanSummary.positioningScore}%</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-[10px] text-slate-400 block truncate">COOLDOWNS</span>
                  <span className="text-amber-400 font-bold">{scanSummary.cooldownDiscipline}%</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-[10px] text-slate-400 block truncate">AIM STABILITY</span>
                  <span className="text-cyan-400 font-bold">{scanSummary.aimStability}%</span>
                </div>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{scanSummary.recommendation}</p>
            </div>
          )}

          {/* Incident Telemetry Dossier (CB2077-001) */}
          <div className="p-4 sm:p-5 rounded-2xl border border-red-500/30 bg-slate-900/60 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <div className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0 mt-1.5 sm:mt-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white font-mono leading-snug">
                    Incident {cb2077Report?.incidentId || 'CB2077-001'}
                  </h3>
                  <p className="text-xs text-slate-400 truncate">
                    {cb2077Report?.incidentTitle || 'Mirror Crash & Brain Wash Kabayan PISCES'}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-emerald-400 whitespace-nowrap shrink-0 pl-5 sm:pl-0">
                {cb2077Report?.status || 'Resolved (Quarantined)'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 text-xs font-mono tabular-nums">
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[10px]">TIME OF CRASH</span>
                <span className="text-slate-200 font-bold break-words">
                  {cb2077Report ? `${cb2077Report.targetTimestamp} (${cb2077Report.occurrenceTime})` : '00:35 (6:09 AM UTC)'}
                </span>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[10px]">FRAME DROP</span>
                <span className="text-red-400 font-bold break-words">{cb2077Report?.telemetryData?.frameDrop || '60fps → 0fps (deadlock)'}</span>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[10px]">VRAM SPIKE</span>
                <span className="text-yellow-400 font-bold">{cb2077Report?.telemetryData?.vramSpikeMb ? `${cb2077Report.telemetryData.vramSpikeMb} MB` : '4,820 MB'}</span>
              </div>
              <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                <span className="text-slate-400 block text-[10px]">CONSOLE OS BUILD</span>
                <span className="text-cyan-400 font-bold break-all">{cb2077Report?.telemetryData?.xboxOneOsBuild || '10.0.26100.7815'}</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-sans space-y-2">
              <span className="text-cyan-400 font-mono font-bold block text-[11px] uppercase tracking-wide">
                Remediation Protocol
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

            {/* Live Coach Insights & Ask Coach Input */}
            <div className="p-3.5 rounded-xl bg-purple-950/30 border border-purple-500/40 text-xs font-mono space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-purple-300 font-bold">
                <span className="flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-purple-400" aria-hidden="true" />
                  LIVE SENSEI CLINIC COACH NOTE ({activeMarker.type})
                </span>
                <span className="text-[10px] text-purple-300">
                  Timestamp: {coachData?.timestamp || formatSeconds(currentTimeSec)}
                </span>
              </div>

              {coachError ? (
                <p role="alert" className="text-amber-300 font-sans">
                  {coachError}
                </p>
              ) : coachData ? (
                <>
                  <p className="text-slate-200 font-sans leading-relaxed">
                    {coachData.coachNote}
                  </p>
                  {(() => {
                    const contextLabel = (coachData.eventType || activeMarker.type).toLowerCase();
                    if (contextLabel.includes('hexakill') || contextLabel.includes('precision weave')) {
                      return (
                        <div className="text-[11px] text-cyan-300 pt-2 border-t border-purple-800/40">
                          Midtown Hexakill Advice: {coachData.analysis.midtownHexakill.technique} at{' '}
                          {coachData.analysis.midtownHexakill.timestamp} ({coachData.analysis.midtownHexakill.cooldownWindow})
                        </div>
                      );
                    }
                    if (contextLabel.includes('cb2077') || contextLabel.includes('crash')) {
                      return (
                        <div className="text-[11px] text-amber-300 pt-2 border-t border-purple-800/40">
                          Trigger: {coachData.analysis.crashAnomaly.trigger}
                        </div>
                      );
                    }
                    return null;
                  })()}
                </>
              ) : (
                <p className="text-slate-400 font-sans">Loading clinic coach analysis...</p>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleConsultCoach(coachQuery);
                }}
                className="flex flex-col sm:flex-row gap-2 pt-1"
              >
                <input
                  type="text"
                  value={coachQuery}
                  onChange={(e) => setCoachQuery(e.target.value)}
                  aria-label="Ask Clinic Coach a question about the current timestamp"
                  placeholder={`Ask Coach about ${activeMarker.type} @ ${formatSeconds(currentTimeSec)}...`}
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-950/90 border border-purple-500/30 text-slate-200 placeholder:text-slate-500 text-xs font-sans focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  disabled={consultingCoach}
                  className="px-3.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  Ask Coach
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Telemetry Markers Sidebar (1 Column) */}
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-3 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white font-mono flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                VOD Markers ({sortedMarkers.length})
              </h3>
              <div className="flex items-center gap-2">
                {isCloudSynced && (
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400"
                    title="Synced to Firestore"
                  >
                    <Cloud className="w-3 h-3" aria-hidden="true" />
                    Synced
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setIsAddMarkerOpen(prev => !prev)}
                  aria-expanded={isAddMarkerOpen}
                  className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-[10px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  Add
                </button>
              </div>
            </div>

            {isAddMarkerOpen && (
              <form
                onSubmit={handleCreateCustomMarker}
                className="p-3 rounded-xl bg-slate-950 border border-cyan-500/30 space-y-2.5 text-xs"
              >
                <div className="flex items-center justify-between font-mono text-[10px] text-cyan-400">
                  <span>NEW MARKER AT {formatSeconds(currentTimeSec)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddMarkerOpen(false);
                      setNewMarkerError(null);
                    }}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={newMarkerType}
                  onChange={(e) => {
                    setNewMarkerType(e.target.value);
                    if (newMarkerError) setNewMarkerError(null);
                  }}
                  aria-label="Marker type title"
                  placeholder="Marker title (e.g. Cooldown Waste)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-cyan-400"
                />
                <select
                  value={newMarkerCategory}
                  onChange={(e) => setNewMarkerCategory(e.target.value as NonNullable<ClinicMarker['category']>)}
                  aria-label="Marker category"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-cyan-400"
                >
                  <option value="positioning">Positioning</option>
                  <option value="cooldown">Cooldown</option>
                  <option value="crosshair">Crosshair</option>
                  <option value="audio_sync">Audio Sync</option>
                  <option value="comms">Comms</option>
                </select>
                <textarea
                  required
                  rows={2}
                  maxLength={1000}
                  value={newMarkerDesc}
                  onChange={(e) => {
                    setNewMarkerDesc(e.target.value);
                    if (newMarkerError) setNewMarkerError(null);
                  }}
                  aria-label="Marker telemetry description"
                  placeholder="Describe the frame anomaly or coaching cue..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-cyan-400 resize-none"
                />
                {newMarkerError && (
                  <p role="alert" className="text-[11px] text-amber-300 font-mono">
                    {newMarkerError}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold text-xs cursor-pointer"
                >
                  Save Marker @ {formatSeconds(currentTimeSec)}
                </button>
              </form>
            )}

            <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-1 custom-scrollbar">
              {sortedMarkers.map((marker) => {
                const isSelected = activeMarker.id === marker.id;
                const isProtectedBaseline =
                  marker.id === 'm_cb2077' ||
                  marker.id === 'm_hexakill' ||
                  marker.id.endsWith('_default');
                return (
                  <div
                    key={marker.id}
                    className={`rounded-xl border transition-all ${
                      isSelected
                        ? 'border-cyan-500/60 bg-cyan-950/20'
                        : 'border-slate-800 bg-slate-950/40 hover:bg-slate-950 hover:border-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSeek(marker.timestamp, marker)}
                      aria-pressed={isSelected}
                      className="w-full text-left p-3 space-y-1.5 cursor-pointer rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white font-mono">
                          {marker.type}
                        </span>
                        <span className="text-xs font-mono font-bold text-cyan-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800 shrink-0">
                          {marker.timestamp}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 font-sans leading-relaxed">
                        {marker.description}
                      </p>

                      <div className="flex items-center justify-between pt-1 text-[10px] font-mono text-slate-400">
                        <span>Confidence: {Math.round(marker.confidence * 100)}%</span>
                        {marker.author && <span>by {marker.author}</span>}
                      </div>
                    </button>

                    {!isProtectedBaseline && (
                      <div className="px-3 pb-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleDeleteMarkerItem(marker.id)}
                          aria-label={`Delete marker ${marker.type} at ${marker.timestamp}`}
                          className="text-[10px] font-mono text-slate-400 hover:text-red-400 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          Remove
                        </button>
                      </div>
                    )}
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
