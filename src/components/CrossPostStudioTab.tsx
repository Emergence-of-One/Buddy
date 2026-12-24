import React, { useState, useEffect } from 'react';
import { 
  Share2, Film, Send, Clock, Radio, Plus, RefreshCw, X,
  Waves, Volume2, Network
} from 'lucide-react';
import { CrossPostJob } from '../types';
import { collection, doc, query, where, orderBy, limit, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, isCloudUser, handleFirestoreError, OperationType } from '../lib/firebase';

interface CrossPostStudioTabProps {
  onOpenTwitch?: () => void;
  onOpenYouTube?: () => void;
}

export const CrossPostStudioTab: React.FC<CrossPostStudioTabProps> = ({ onOpenTwitch, onOpenYouTube }) => {
  const [queue, setQueue] = useState<CrossPostJob[]>([]);
  const [selectedJob, setSelectedJob] = useState<CrossPostJob | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [clipTitle, setClipTitle] = useState("");
  const [rawTimestamp, setRawTimestamp] = useState("04:22");
  const [duration, setDuration] = useState("30");
  const [dispatching, setDispatching] = useState(false);
  const [activeBpm, setActiveBpm] = useState<90 | 105 | 120 | 140>(120);
  const [isVisualizerPlaying, setIsVisualizerPlaying] = useState(true);

  useEffect(() => {
    const currentUser = auth.currentUser;
    if (isCloudUser(currentUser) && currentUser) {
      const q = query(
        collection(db, 'crossPostJobs'),
        where('userId', '==', currentUser.uid),
        orderBy('updatedAt', 'desc'),
        limit(50)
      );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const rows: CrossPostJob[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              sourceStream: 'Twitch xcentricg',
              clipTitle: data.clipTitle || 'Untitled Clip',
              rawTimestamp: data.rawTimestamp || '00:00',
              durationSeconds: typeof data.durationSeconds === 'number' ? data.durationSeconds : 30,
              eklipseAspectRatio: '9:16 Vertical',
              targets: data.targets || {
                instagramReels: 'Queued',
                facebookReels: 'Queued',
                threads: 'Queued',
                youtubeShorts: 'Queued',
                xPlatform: 'Queued',
                psnNetwork: 'Pending',
              },
              hashtags: Array.isArray(data.hashtags) ? data.hashtags : [],
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          });
          if (rows.length > 0) {
            setQueue(rows);
            setSelectedJob(prev => rows.find(r => r.id === prev?.id) || rows[0]);
          } else {
            fetch('/api/crosspost/queue')
              .then(res => res.json())
              .then(data => {
                setQueue(data);
                if (data.length > 0) setSelectedJob(data[0]);
              })
              .catch(err => console.error("Failed to load cross-post queue", err));
          }
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'crossPostJobs');
          } catch (loggedErr) {
            console.warn('Cross-Post Firestore listener warning:', loggedErr);
          }
        }
      );
      return () => unsub();
    }

    fetch('/api/crosspost/queue')
      .then(res => res.json())
      .then(data => {
        setQueue(data);
        if (data.length > 0) setSelectedJob(data[0]);
      })
      .catch(err => console.error("Failed to load cross-post queue", err));
  }, []);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setDispatching(true);

    const safeTitle = (clipTitle.trim() || 'Untitled Highlight').slice(0, 200);
    const safeTs = (rawTimestamp.trim() || '00:00').slice(0, 32);
    const safeDuration = Math.min(3600, Math.max(1, Math.round(Number(duration) || 30)));
    const hashtags = ["#MarvelRivals", "#XCentricGG", "#BuddySensei", "#Eklipse916"];

    const currentUser = auth.currentUser;
    if (isCloudUser(currentUser) && currentUser) {
      const jobId = 'cp_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
      try {
        await setDoc(doc(db, 'crossPostJobs', jobId), {
          id: jobId,
          userId: currentUser.uid,
          sourceStream: 'Twitch xcentricg',
          clipTitle: safeTitle,
          rawTimestamp: safeTs,
          durationSeconds: safeDuration,
          eklipseAspectRatio: '9:16 Vertical',
          targets: {
            instagramReels: 'Queued',
            facebookReels: 'Queued',
            threads: 'Queued',
            youtubeShorts: 'Queued',
            xPlatform: 'Queued',
            psnNetwork: 'Pending',
          },
          hashtags,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setIsModalOpen(false);
        setClipTitle("");
        setDispatching(false);
        return;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, `crossPostJobs/${jobId}`);
        } catch (loggedErr) {
          console.error('Failed to persist cross-post job:', loggedErr);
        }
      }
    }

    try {
      const res = await fetch('/api/crosspost/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clipTitle: safeTitle,
          sourceTimestamp: safeTs,
          durationSeconds: String(safeDuration),
          hashtags
        })
      });
      const data = await res.json();
      if (data.job) {
        setQueue([data.job, ...queue]);
        setSelectedJob(data.job);
      }
      setIsModalOpen(false);
      setClipTitle("");
    } catch (err) {
      console.error("Failed to dispatch clip", err);
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <Share2 className="w-6 h-6 text-pink-400" />
            Cross-Post Studio &amp; Eklipse 9:16 Pipeline
          </h2>
          <p className="text-slate-400 text-sm">
            Twitch <strong className="text-white">xcentricg</strong> &rarr; Eklipse vertical transformation &rarr; IG 3-in-1 (IG, FB, Threads) + YouTube Shorts + X + PSN <strong className="text-white">XCentricGG</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenYouTube && (
            <button
              type="button"
              onClick={onOpenYouTube}
              className="px-3.5 py-2.5 rounded-xl border border-slate-700 hover:border-rose-500/60 text-slate-200 hover:text-white font-medium text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Film className="w-4 h-4 text-rose-400" />
              Open YouTube Studio
            </button>
          )}
          {onOpenTwitch && (
            <button
              type="button"
              onClick={onOpenTwitch}
              className="px-3.5 py-2.5 rounded-xl border border-slate-700 hover:border-cyan-500/60 text-slate-200 hover:text-white font-medium text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Radio className="w-4 h-4 text-cyan-400" />
              Open Twitch Hub
            </button>
          )}
          <button
            onClick={() => setIsModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 hover:from-pink-400 hover:to-purple-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-pink-500/20 cursor-pointer w-fit"
          >
            <Plus className="w-4 h-4" />
            Queue VOD Clip for 9:16 Dispatch
          </button>
        </div>
      </div>

      {/* Main Studio Workstation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: 9:16 Vertical Video Preview Monitor */}
        <div className="space-y-4">
          <div className="p-4 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-pink-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                9:16 Vertical Preview Monitor
              </span>
              <span className="text-slate-400">1080 &times; 1920</span>
            </div>

            {/* Simulated Smartphone Screen with 9:16 aspect */}
            <div className="relative mx-auto w-full max-w-[260px] aspect-[9/16] rounded-3xl border-4 border-slate-700 bg-slate-950 overflow-hidden shadow-2xl flex flex-col justify-between p-4">
              {/* Background gradient simulating game video */}
              <div className="absolute inset-0 bg-gradient-to-b from-purple-950/40 via-slate-900 to-slate-950 flex items-center justify-center p-4">
                <div className="text-center space-y-2">
                  <div className="w-12 h-12 rounded-full bg-pink-500/20 border border-pink-500/40 flex items-center justify-center text-pink-400 mx-auto">
                    <Film className="w-6 h-6" />
                  </div>
                  <div className="text-xs font-mono text-white font-bold px-2 py-1 bg-slate-900/80 rounded border border-slate-800">
                    {selectedJob ? selectedJob.clipTitle : "Select a clip"}
                  </div>
                  <div className="text-[10px] font-mono text-cyan-400">
                    Source: Twitch xcentricg ({selectedJob?.rawTimestamp || "00:00"})
                  </div>
                </div>
              </div>

              {/* Top Watermark */}
              <div className="relative z-10 flex justify-between items-center text-[10px] font-mono">
                <span className="px-2 py-0.5 rounded bg-black/60 text-white backdrop-blur-sm border border-slate-700">
                  XCentricGG
                </span>
                <span className="px-2 py-0.5 rounded bg-pink-500/80 text-black font-bold">
                  9:16 AUTO
                </span>
              </div>

              {/* Bottom Captions & Social Icons */}
              <div className="relative z-10 space-y-2 bg-gradient-to-t from-black/90 to-transparent p-2 rounded-xl text-left">
                <p className="text-[11px] font-bold text-white line-clamp-2 leading-tight">
                  {selectedJob?.clipTitle}
                </p>
                <div className="flex flex-wrap gap-1">
                  {selectedJob?.hashtags.slice(0, 3).map((tag, i) => (
                    <span key={i} className="text-[9px] font-mono text-pink-300">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="text-center text-[11px] font-mono text-slate-500">
              Eklipse AI Smart Auto-Crop • Facecam &amp; Crosshair Locked
            </div>
          </div>
        </div>

        {/* Right 2 Columns: Multi-Target Dispatch Queue */}
        <div className="lg:col-span-2 space-y-4">
          <div className="p-4 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white font-mono flex items-center gap-2">
                <Clock className="w-4 h-4 text-cyan-400" />
                Multi-Platform Dispatch Stream ({queue.length} Clips)
              </h3>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded border border-emerald-800/40">
                IG 3-in-1 + YT + X + PSN
              </span>
            </div>

            <div className="space-y-3">
              {queue.map((job) => {
                const isSelected = selectedJob?.id === job.id;
                return (
                  <div
                    key={job.id}
                    onClick={() => setSelectedJob(job)}
                    className={`p-4 rounded-xl border transition-all cursor-pointer space-y-3 ${
                      isSelected
                        ? 'border-pink-500/60 bg-pink-950/20'
                        : 'border-slate-800 bg-slate-950/40 hover:bg-slate-950 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-white tracking-tight">{job.clipTitle}</h4>
                        <div className="text-xs text-slate-400 font-mono mt-0.5">
                          Source: {job.sourceStream} • Timestamp: {job.rawTimestamp} ({job.durationSeconds}s)
                        </div>
                      </div>

                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 w-fit">
                        {job.createdAt}
                      </span>
                    </div>

                    {/* Social Target Status Pills */}
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[10px] font-mono pt-2 border-t border-slate-800/60">
                      <div className="bg-slate-900 p-2 rounded border border-slate-800 text-center">
                        <span className="text-slate-500 block">IG REELS</span>
                        <span className="text-emerald-400 font-bold">{job.targets.instagramReels}</span>
                      </div>
                      <div className="bg-slate-900 p-2 rounded border border-slate-800 text-center">
                        <span className="text-slate-500 block">FB REELS</span>
                        <span className="text-emerald-400 font-bold">{job.targets.facebookReels}</span>
                      </div>
                      <div className="bg-slate-900 p-2 rounded border border-slate-800 text-center">
                        <span className="text-slate-500 block">THREADS</span>
                        <span className="text-emerald-400 font-bold">{job.targets.threads}</span>
                      </div>
                      <div className="bg-slate-900 p-2 rounded border border-slate-800 text-center">
                        <span className="text-slate-500 block">SHORTS</span>
                        <span className="text-emerald-400 font-bold">{job.targets.youtubeShorts}</span>
                      </div>
                      <div className="bg-slate-900 p-2 rounded border border-slate-800 text-center">
                        <span className="text-slate-500 block">X PLATFORM</span>
                        <span className="text-cyan-400 font-bold">{job.targets.xPlatform}</span>
                      </div>
                      <div className="bg-slate-900 p-2 rounded border border-slate-800 text-center">
                        <span className="text-slate-500 block">PSN SYNC</span>
                        <span className="text-purple-400 font-bold">{job.targets.psnNetwork}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Audio Visualizer Pack (90, 105, 120, 140 BPM) & Social Graph */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Audio Visualizer Pack */}
        <div className="p-6 rounded-2xl border border-slate-800 bg-slate-950/70 space-y-4 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
            <div>
              <h3 className="text-sm font-bold text-white font-mono flex items-center gap-2">
                <Waves className="w-4 h-4 text-cyan-400" />
                Audio Visualizer Pack • Stream Beat Synchronizer
              </h3>
              <p className="text-xs text-slate-400 font-mono mt-0.5">
                Targeting 4ms latency sync with OBS &amp; Eklipse audio stems.
              </p>
            </div>

            {/* BPM Switcher */}
            <div className="flex items-center gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
              {([90, 105, 120, 140] as const).map((bpm) => (
                <button
                  key={bpm}
                  onClick={() => setActiveBpm(bpm)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold cursor-pointer transition-all ${
                    activeBpm === bpm
                      ? 'bg-cyan-500 text-black shadow-md shadow-cyan-500/20'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {bpm} BPM
                </button>
              ))}
            </div>
          </div>

          {/* Animated Waveform Visualization */}
          <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-slate-400 flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-cyan-400" />
                {activeBpm === 90 && "90 BPM // Chill Lo-Fi Skalitz Drift"}
                {activeBpm === 105 && "105 BPM // Cyber Electro Mid-Tempo"}
                {activeBpm === 120 && "120 BPM // Midtown High-Tempo House"}
                {activeBpm === 140 && "140 BPM // Apex Overdrive Drum & Bass"}
              </span>
              <button
                onClick={() => setIsVisualizerPlaying(!isVisualizerPlaying)}
                className="text-[10px] text-cyan-300 font-bold uppercase tracking-wider hover:underline cursor-pointer"
              >
                {isVisualizerPlaying ? "Pause Stream" : "Resume Stream"}
              </button>
            </div>

            {/* Dynamic Equalizer Bars */}
            <div className="h-20 flex items-end justify-between gap-1.5 px-2">
              {Array.from({ length: 32 }).map((_, i) => {
                const heightPercent = isVisualizerPlaying 
                  ? Math.max(15, Math.sin((i / 4) + (activeBpm / 20)) * 40 + 50 + (i % 3 === 0 ? 15 : -10))
                  : 20;
                return (
                  <div
                    key={i}
                    style={{
                      height: `${heightPercent}%`,
                      transition: `height ${Math.round(60000 / activeBpm / 4)}ms ease-in-out`
                    }}
                    className={`w-full rounded-t-sm ${
                      i % 4 === 0 
                        ? 'bg-gradient-to-t from-cyan-500 to-blue-400' 
                        : i % 4 === 1 
                        ? 'bg-gradient-to-t from-purple-500 to-pink-400'
                        : 'bg-gradient-to-t from-slate-700 to-cyan-400'
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex justify-between items-center text-[10px] font-mono text-slate-500 pt-2 border-t border-slate-800">
              <span>Sample Rate: 48kHz / 24-bit Lossless</span>
              <span>Optical Beat Lock: <strong className="text-emerald-400">SYNCED</strong></span>
              <span>BPM Multiplier: 1.0x</span>
            </div>
          </div>
        </div>

        {/* Social Graph Distribution Topology */}
        <div className="p-6 rounded-2xl border border-slate-800 bg-slate-950/70 space-y-4 shadow-xl">
          <div className="border-b border-slate-800/80 pb-3">
            <h3 className="text-sm font-bold text-white font-mono flex items-center gap-2">
              <Network className="w-4 h-4 text-pink-400" />
              Social Graph &amp; Cross-Post Topology
            </h3>
            <p className="text-xs text-slate-400 font-mono mt-0.5">
              Live automated broadcast fan-out from Twitch origin to 5 target networks.
            </p>
          </div>

          <div className="space-y-3 font-mono text-xs">
            {/* Origin Node */}
            <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/40 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-400 animate-ping" />
                <span className="text-purple-300 font-bold">ROOT HUB: Twitch xcentricg</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded bg-purple-900/60 text-purple-200">1080p60 Broadcast</span>
            </div>

            {/* Transform Arrow */}
            <div className="flex items-center justify-center text-slate-500 gap-2 text-[11px]">
              <span>↓</span>
              <span>Eklipse AI 9:16 Auto-Crop Stems</span>
              <span>↓</span>
            </div>

            {/* 4 Downstream Network Channels */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-pink-400 font-bold">IG @XCENTRICG 3-in-1</div>
                <div className="text-[10px] text-slate-400">Reels + Facebook + Threads</div>
                <div className="text-[10px] text-emerald-400 mt-1 font-bold">● Published</div>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-red-400 font-bold">YouTube Shorts XCG</div>
                <div className="text-[10px] text-slate-400">1080x1920 Vertical Feed</div>
                <div className="text-[10px] text-emerald-400 mt-1 font-bold">● Published</div>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-cyan-400 font-bold">X @xcentricgmng</div>
                <div className="text-[10px] text-slate-400">Highlights &amp; Clip Thread</div>
                <div className="text-[10px] text-emerald-400 mt-1 font-bold">● Published</div>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="text-purple-400 font-bold">PSN XCentricGG</div>
                <div className="text-[10px] text-slate-400">Console Media Gallery Sync</div>
                <div className="text-[10px] text-purple-300 mt-1 font-bold">● Synced</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Queue Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">Queue Twitch Highlight for 9:16 Dispatch</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDispatch} className="space-y-4">
              <div>
                <label className="text-xs text-slate-400 font-mono block mb-1">Clip Title</label>
                <input
                  type="text"
                  required
                  value={clipTitle}
                  onChange={(e) => setClipTitle(e.target.value)}
                  placeholder="e.g. Iron Man Gamma Overdrive Hexakill"
                  className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 font-mono block mb-1">Twitch VOD Timestamp</label>
                  <input
                    type="text"
                    value={rawTimestamp}
                    onChange={(e) => setRawTimestamp(e.target.value)}
                    placeholder="04:22"
                    className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 font-mono block mb-1">Duration (Seconds)</label>
                  <input
                    type="number"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400 font-mono space-y-1">
                <span className="text-pink-400 font-bold block">Active Pipeline Target:</span>
                <div>&bull; Instagram 3-in-1 (Reels, Facebook Reels, Threads)</div>
                <div>&bull; YouTube Shorts (Vertical 1080x1920)</div>
                <div>&bull; X &amp; PSN Network (XCentricGG)</div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-mono text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={dispatching}
                  className="px-4 py-2 rounded-lg bg-pink-600 hover:bg-pink-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {dispatching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Dispatch Multi-Post
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
