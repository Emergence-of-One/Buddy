import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Radio,
  RefreshCw,
  ExternalLink,
  Plus,
  X,
  Upload,
  Download,
  Copy,
  Check,
  Send,
  ArrowUpRight,
  HardDrive,
  FileCode2,
  Trash2,
  Sparkles,
  Film,
  Tv,
  AlertCircle,
  KeyRound,
  FolderSync,
} from 'lucide-react';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  documentId,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
  getDoc,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { User as FirebaseUser } from 'firebase/auth';
import {
  db,
  isCloudUser,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  getCachedDriveToken,
  googleSignInWithDrive,
  ensureDriveFolderPath,
  createDriveFile,
} from '../lib/googleDrive';
import { AppUser } from '../types';
import {
  TwitchIntegrationStatus,
  TwitchStreamInfo,
  TwitchUserInfo,
  TwitchClipInfo,
  TwitchAlertHistoryEntry,
  ClipTelemetryRecord,
  DISCORD_SERVER_CHANNELS,
  CLOUDFLARE_WORKER_SOURCE,
  DEFAULT_VESSELS_REGISTERED,
  COORDINATOR_NODE,
  CHANNEL_FREQUENCY,
  XCG_LINKS,
  extractYouTubeVideoId,
  sanitizeRecordId,
  computeFileSha256,
  inspectVideoFileDimensions,
  parseJsonlTelemetry,
  serializeJsonlTelemetry,
  buildChronicleMarkdown,
  triggerBrowserDownload,
} from '../lib/xcgChronicle';
import {
  getCachedYouTubeToken,
  fetchYouTubeVideoById,
  updateYouTubeVideo,
} from '../lib/youtube';

type SubView = 'live' | 'pipeline' | 'chronicle' | 'discord' | 'worker';
type WorkerTab = 'wrangler' | 'worker' | 'env' | 'powershell' | 'deploy';

const LOCAL_RECORDS_KEY = 'xcg_clip_telemetry_records_v1';
const LOCAL_CONFIG_KEY = 'xcg_twitch_config_v1';
const TWITCH_LOGIN_RE = /^[a-zA-Z0-9_]{3,25}$/;

interface TwitchIntegrationTabProps {
  user?: FirebaseUser | AppUser | null;
  onNotify?: (message: string) => void;
}

interface WorkerBundle {
  logins: string[];
  wranglerJsonc: string;
  envTemplate: string;
  powershellTask: string;
  deployCommands: string;
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatShortTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function safeHref(url?: string): string {
  if (!url) return '#';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString() : '#';
  } catch {
    return '#';
  }
}

export const TwitchIntegrationTab: React.FC<TwitchIntegrationTabProps> = ({ user, onNotify }) => {
  const [subView, setSubView] = useState<SubView>('live');
  const [workerTab, setWorkerTab] = useState<WorkerTab>('wrangler');

  // Server config status (booleans only)
  const [status, setStatus] = useState<TwitchIntegrationStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [alertHistory, setAlertHistory] = useState<TwitchAlertHistoryEntry[]>([]);

  // Live Helix data
  const [watchedLogins, setWatchedLogins] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_CONFIG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.watchedLogins) && parsed.watchedLogins.length > 0) {
          return parsed.watchedLogins;
        }
      }
    } catch {
      // Ignore storage error
    }
    return ['xcentricg'];
  });
  const [newLoginInput, setNewLoginInput] = useState('');
  const [autoPollEnabled, setAutoPollEnabled] = useState(false);
  const [dispatchAlertsOnPoll, setDispatchAlertsOnPoll] = useState(false);
  const [checkingLive, setCheckingLive] = useState(false);
  const [lastCheckError, setLastCheckError] = useState<string | null>(null);
  const [lastCheckMessage, setLastCheckMessage] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [liveStreams, setLiveStreams] = useState<TwitchStreamInfo[]>([]);
  const [promoCandidate, setPromoCandidate] = useState<ClipTelemetryRecord | null>(null);
  const [promotingLive, setPromotingLive] = useState(false);
  const [twitchUsers, setTwitchUsers] = useState<TwitchUserInfo[]>([]);
  const [twitchClips, setTwitchClips] = useState<TwitchClipInfo[]>([]);
  const [showLiveEmbed, setShowLiveEmbed] = useState(false);
  const [embedChannel, setEmbedChannel] = useState('xcentricg');

  // Operator routing preferences (non-secret)
  const [discordRoleId, setDiscordRoleId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_CONFIG_KEY);
      if (saved) return JSON.parse(saved).discordRoleId || '';
    } catch {
      // Ignore
    }
    return '';
  });
  const [chronicleDriveFolderId, setChronicleDriveFolderId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_CONFIG_KEY);
      if (saved) return JSON.parse(saved).chronicleDriveFolderId || '';
    } catch {
      // Ignore
    }
    return '';
  });
  const [vesselsCount, setVesselsCount] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_CONFIG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.vesselsCount === 'number' && parsed.vesselsCount >= 0) {
          return parsed.vesselsCount;
        }
      }
    } catch {
      // Ignore
    }
    return DEFAULT_VESSELS_REGISTERED;
  });

  // One-time test webhook URL (strictly kept in memory — never persisted)
  const [testWebhookUrl, setTestWebhookUrl] = useState('');
  const [previewChannel, setPreviewChannel] = useState<'live_now' | 'public_shorts' | 'pipeline_logs'>('live_now');
  const [sendingWebhook, setSendingWebhook] = useState(false);
  const [webhookFeedback, setWebhookFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Clip Pipeline records
  const [records, setRecords] = useState<ClipTelemetryRecord[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_RECORDS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return [];
  });
  const [recordsFilter, setRecordsFilter] = useState<'all' | 'staging' | 'public'>('all');
  const [recordsSearch, setRecordsSearch] = useState('');
  const [showJsonlImport, setShowJsonlImport] = useState(false);
  const [jsonlPasteText, setJsonlPasteText] = useState('');
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [lastClipDoc, setLastClipDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreClips, setHasMoreClips] = useState(false);
  const [loadingMoreClips, setLoadingMoreClips] = useState(false);
  const cloudClipIdsRef = useRef<Set<string>>(new Set());
  const CLIPS_PAGE_SIZE = 25;

  // Stage Clip form
  const [clipGame, setClipGame] = useState('Marvel Rivals');
  const [clipSourceFile, setClipSourceFile] = useState('');
  const [clipSha256, setClipSha256] = useState('');
  const [clipResolution, setClipResolution] = useState('1920x1080');
  const [clipConverted9x16, setClipConverted9x16] = useState(true);
  const [clipVideoInput, setClipVideoInput] = useState('');
  const [clipPrivacy, setClipPrivacy] = useState<'unlisted' | 'private' | 'public'>('unlisted');
  const [clipTitle, setClipTitle] = useState('');
  const [clipDescription, setClipDescription] = useState('');
  const [clipTagsInput, setClipTagsInput] = useState('');
  const [clipNotes, setClipNotes] = useState('');
  const [inspectingFile, setInspectingFile] = useState(false);
  const [generatingMeta, setGeneratingMeta] = useState(false);
  const [pipelineFeedback, setPipelineFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const jsonlInputRef = useRef<HTMLInputElement>(null);

  // Chronicle Sync state
  const [perClipRows, setPerClipRows] = useState(true);
  const [sinceDate, setSinceDate] = useState('');
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [driveSyncResult, setDriveSyncResult] = useState<{ name: string; link?: string } | null>(null);
  const [driveSyncError, setDriveSyncError] = useState<string | null>(null);

  // Worker bundle
  const [workerBundle, setWorkerBundle] = useState<WorkerBundle | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const cloudUid = isCloudUser(user) ? user?.uid ?? null : null;

  const notify = useCallback(
    (msg: string) => {
      if (onNotify) onNotify(msg);
    },
    [onNotify]
  );

  // Persist non-secret preferences to localStorage (and Firestore for signed-in users)
  const persistConfig = useCallback(
    async (next: {
      watchedLogins: string[];
      discordRoleId: string;
      chronicleDriveFolderId: string;
      vesselsCount: number;
    }) => {
      try {
        localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      if (!cloudUid) return;
      try {
        await setDoc(
          doc(db, 'twitchConfigs', cloudUid),
          {
            userId: cloudUid,
            watchedLogins: next.watchedLogins.slice(0, 10),
            discordRoleId: next.discordRoleId.slice(0, 22),
            chronicleDriveFolderId: next.chronicleDriveFolderId.slice(0, 128),
            vesselsCount: Math.min(1000000, Math.max(0, Math.round(next.vesselsCount))),
            updatedAt: serverTimestamp(),
          },
          { merge: false }
        );
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `twitchConfigs/${cloudUid}`);
        } catch (logged) {
          console.warn('Twitch config cloud sync skipped:', logged);
        }
      }
    },
    [cloudUid]
  );

  // Save records to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_RECORDS_KEY, JSON.stringify(records));
    } catch {
      // Ignore storage error
    }
  }, [records]);

  // Fetch server status flags on mount
  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch('/api/twitch/status');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as TwitchIntegrationStatus;
      setStatus(data);
      setAlertHistory(data.alertHistory || []);
      if (data.lastPollAt) setLastCheckedAt(data.lastPollAt);
    } catch (err) {
      console.warn('Could not load Twitch status:', err);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/twitch/status')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: TwitchIntegrationStatus) => {
        if (!active) return;
        setStatus(data);
        setAlertHistory(data.alertHistory || []);
        if (data.lastPollAt) setLastCheckedAt(data.lastPollAt);
      })
      .catch((err) => {
        if (active) console.warn('Could not load Twitch status:', err);
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Hydrate Firestore clipTelemetry & twitchConfigs when signed in
  useEffect(() => {
    if (!cloudUid) return;
    let active = true;

    const loadCloudData = async () => {
      try {
        const cfgSnap = await getDoc(doc(db, 'twitchConfigs', cloudUid));
        if (cfgSnap.exists() && active) {
          const data = cfgSnap.data();
          if (Array.isArray(data.watchedLogins) && data.watchedLogins.length > 0) {
            setWatchedLogins(data.watchedLogins);
            setEmbedChannel(data.watchedLogins[0]);
          }
          if (typeof data.discordRoleId === 'string') setDiscordRoleId(data.discordRoleId);
          if (typeof data.chronicleDriveFolderId === 'string') {
            setChronicleDriveFolderId(data.chronicleDriveFolderId);
          }
          if (typeof data.vesselsCount === 'number') setVesselsCount(data.vesselsCount);
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, `twitchConfigs/${cloudUid}`);
        } catch (logged) {
          console.warn('Could not load Twitch config from Firestore:', logged);
        }
      }

      try {
        const q = query(
          collection(db, 'clipTelemetry'),
          where('userId', '==', cloudUid),
          orderBy('timestamp_utc', 'desc'),
          orderBy(documentId(), 'desc'),
          limit(CLIPS_PAGE_SIZE)
        );
        const snap = await getDocs(q);
        if (!active) return;
        setLastClipDoc(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
        setHasMoreClips(snap.docs.length === CLIPS_PAGE_SIZE);
        if (snap.empty) return;
        const cloudRecords: ClipTelemetryRecord[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            timestamp_utc: String(x.timestamp_utc || ''),
            event: x.event === 'short_promoted_public' ? 'short_promoted_public' : 'short_uploaded',
            pipeline: String(x.pipeline || 'XCG-Clip-Pipeline'),
            handle: String(x.handle || 'XCentricG'),
            game: String(x.game || 'Gaming'),
            youtube_video_id: String(x.youtube_video_id || ''),
            youtube_url: String(x.youtube_url || ''),
            privacy_status:
              x.privacy_status === 'public' || x.privacy_status === 'private'
                ? x.privacy_status
                : 'unlisted',
            source_file: typeof x.source_file === 'string' ? x.source_file : undefined,
            source_sha256: typeof x.source_sha256 === 'string' ? x.source_sha256 : undefined,
            source_resolution: typeof x.source_resolution === 'string' ? x.source_resolution : undefined,
            ffmpeg_9x16_converted: Boolean(x.ffmpeg_9x16_converted),
            gemini_model: typeof x.gemini_model === 'string' ? x.gemini_model : undefined,
            title: String(x.title || 'Untitled Highlight'),
            description: typeof x.description === 'string' ? x.description : undefined,
            tags: Array.isArray(x.tags) ? x.tags.map(String) : undefined,
          };
        });
        snap.docs.forEach((d) => cloudClipIdsRef.current.add(d.id));
        setRecords(cloudRecords);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.LIST, 'clipTelemetry');
        } catch (logged) {
          console.warn('Could not load clip telemetry from Firestore:', logged);
        }
      }
    };

    loadCloudData();
    return () => {
      active = false;
    };
  }, [cloudUid]);

  // Fetch parameterized worker bundle when entering Worker tab or changing settings
  useEffect(() => {
    if (subView !== 'worker') return;
    let active = true;
    const params = new URLSearchParams({
      logins: watchedLogins.join(','),
      ...(discordRoleId.trim() ? { roleId: discordRoleId.trim() } : {}),
      ...(chronicleDriveFolderId.trim() ? { driveFolderId: chronicleDriveFolderId.trim() } : {}),
    });
    fetch(`/api/twitch/worker-bundle?${params.toString()}`)
      .then((res) => res.json())
      .then((data: WorkerBundle) => {
        if (active) setWorkerBundle(data);
      })
      .catch((err) => console.warn('Could not load worker bundle:', err));
    return () => {
      active = false;
    };
  }, [subView, watchedLogins, discordRoleId, chronicleDriveFolderId]);

  // Live Helix check
  const handleCheckLive = useCallback(
    async (forceAlert = false) => {
      setCheckingLive(true);
      setLastCheckError(null);
      setLastCheckMessage(null);
      try {
        const res = await fetch('/api/twitch/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            logins: watchedLogins,
            dispatchAlert: dispatchAlertsOnPoll || forceAlert,
            forceAlert,
            ...(testWebhookUrl.trim() ? { webhookUrl: testWebhookUrl.trim() } : {}),
          }),
        });
        const data = await res.json();
        setLastCheckedAt(data.checkedAt || new Date().toISOString());
        if (!res.ok) {
          setLastCheckError(data.error || `HTTP ${res.status}`);
          return;
        }
        if (!data.configured) {
          setLastCheckMessage(data.message || 'Twitch API credentials are not configured yet.');
          setLiveStreams([]);
          setTwitchUsers([]);
          setTwitchClips([]);
          return;
        }
        setLiveStreams(data.streams || []);
        setTwitchUsers(data.users || []);
        setTwitchClips(data.clips || []);
        if (Array.isArray(data.alertHistory)) setAlertHistory(data.alertHistory);
        if (Array.isArray(data.alertsSent) && data.alertsSent.length > 0) {
          notify(`Go-Live Discord alert dispatched for ${data.alertsSent.join(', ')}.`);
        } else {
          notify(
            (data.streams || []).length > 0
              ? `Found ${data.streams.length} live Twitch stream(s).`
              : `Checked ${watchedLogins.join(', ')} — currently offline.`
          );
        }
      } catch (err) {
        setLastCheckError(err instanceof Error ? err.message : 'Unable to reach Twitch API proxy.');
      } finally {
        setCheckingLive(false);
      }
    },
    [watchedLogins, dispatchAlertsOnPoll, testWebhookUrl, notify]
  );

  // Optional 2-minute polling timer (mirrors Cloudflare Worker cron */2 * * * *)
  useEffect(() => {
    if (!autoPollEnabled || !status?.twitchConfigured) return;
    const timer = window.setInterval(() => {
      handleCheckLive(false);
    }, 120_000);
    return () => window.clearInterval(timer);
  }, [autoPollEnabled, status?.twitchConfigured, handleCheckLive]);

  const handleAddLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newLoginInput.trim().toLowerCase().replace(/^@/, '');
    if (!TWITCH_LOGIN_RE.test(cleaned)) {
      setLastCheckError('Enter a valid Twitch login (3-25 letters, numbers, or underscores).');
      return;
    }
    if (watchedLogins.includes(cleaned) || watchedLogins.length >= 10) {
      setNewLoginInput('');
      return;
    }
    const next = [...watchedLogins, cleaned];
    setWatchedLogins(next);
    setNewLoginInput('');
    setLastCheckError(null);
    persistConfig({
      watchedLogins: next,
      discordRoleId,
      chronicleDriveFolderId,
      vesselsCount,
    });
  };

  const handleRemoveLogin = (login: string) => {
    if (watchedLogins.length <= 1) return;
    const next = watchedLogins.filter((l) => l !== login);
    setWatchedLogins(next);
    if (embedChannel === login) setEmbedChannel(next[0]);
    persistConfig({
      watchedLogins: next,
      discordRoleId,
      chronicleDriveFolderId,
      vesselsCount,
    });
  };

    const buildTelemetryPayload = (rec: ClipTelemetryRecord, uid: string) => {
      const docId = sanitizeRecordId(rec.id);
      const safeUrl = rec.youtube_url.startsWith('https://')
        ? rec.youtube_url.slice(0, 240)
        : `https://www.youtube.com/shorts/${encodeURIComponent(rec.youtube_video_id.slice(0, 32))}`;
      const payload: Record<string, unknown> = {
        id: docId,
        userId: uid,
        timestamp_utc: rec.timestamp_utc.slice(0, 64),
        event: rec.event === 'short_promoted_public' ? 'short_promoted_public' : 'short_uploaded',
        pipeline: rec.pipeline.slice(0, 64),
        handle: rec.handle.slice(0, 64),
        game: rec.game.slice(0, 100),
        youtube_video_id: rec.youtube_video_id.slice(0, 32),
        youtube_url: safeUrl,
        privacy_status: rec.privacy_status,
        title: rec.title.slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (rec.source_file) payload.source_file = rec.source_file.slice(0, 200);
      if (rec.source_sha256) payload.source_sha256 = rec.source_sha256.slice(0, 128);
      if (rec.source_resolution) payload.source_resolution = rec.source_resolution.slice(0, 32);
      if (typeof rec.ffmpeg_9x16_converted === 'boolean') {
        payload.ffmpeg_9x16_converted = rec.ffmpeg_9x16_converted;
      }
      if (rec.gemini_model) payload.gemini_model = rec.gemini_model.slice(0, 64);
      if (rec.description) payload.description = rec.description.slice(0, 1000);
      if (rec.tags && rec.tags.length > 0) {
        payload.tags = rec.tags.slice(0, 15).map((t) => String(t).slice(0, 40));
      }
      return { docId, payload };
    };

  // Persist a single telemetry record to Firestore (if authenticated)
  const saveRecordToCloud = async (rec: ClipTelemetryRecord) => {
    if (!cloudUid) return;
    const { docId, payload } = buildTelemetryPayload(rec, cloudUid);

    try {
      await setDoc(doc(db, 'clipTelemetry', docId), payload);
      cloudClipIdsRef.current.add(docId);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `clipTelemetry/${docId}`);
      } catch (logged) {
        console.warn('Telemetry record stored locally (cloud sync skipped):', logged);
      }
    }
  };

  // Load the next page of telemetry records using deterministic cursor pagination
  const handleLoadMoreClips = async () => {
    if (!cloudUid || !lastClipDoc || loadingMoreClips) return;
    setLoadingMoreClips(true);
    try {
      const nextQuery = query(
        collection(db, 'clipTelemetry'),
        where('userId', '==', cloudUid),
        orderBy('timestamp_utc', 'desc'),
        orderBy(documentId(), 'desc'),
        startAfter(lastClipDoc),
        limit(CLIPS_PAGE_SIZE)
      );
      const snap = await getDocs(nextQuery);
      setLastClipDoc(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
      setHasMoreClips(snap.docs.length === CLIPS_PAGE_SIZE);
      if (!snap.empty) {
        const nextRecords: ClipTelemetryRecord[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            timestamp_utc: String(x.timestamp_utc || ''),
            event: x.event === 'short_promoted_public' ? 'short_promoted_public' : 'short_uploaded',
            pipeline: String(x.pipeline || 'XCG-Clip-Pipeline'),
            handle: String(x.handle || 'XCentricG'),
            game: String(x.game || 'Gaming'),
            youtube_video_id: String(x.youtube_video_id || ''),
            youtube_url: String(x.youtube_url || ''),
            privacy_status:
              x.privacy_status === 'public' || x.privacy_status === 'private'
                ? x.privacy_status
                : 'unlisted',
            source_file: typeof x.source_file === 'string' ? x.source_file : undefined,
            source_sha256: typeof x.source_sha256 === 'string' ? x.source_sha256 : undefined,
            source_resolution: typeof x.source_resolution === 'string' ? x.source_resolution : undefined,
            ffmpeg_9x16_converted: Boolean(x.ffmpeg_9x16_converted),
            gemini_model: typeof x.gemini_model === 'string' ? x.gemini_model : undefined,
            title: String(x.title || 'Untitled Highlight'),
            description: typeof x.description === 'string' ? x.description : undefined,
            tags: Array.isArray(x.tags) ? x.tags.map(String) : undefined,
          };
        });
        snap.docs.forEach((d) => cloudClipIdsRef.current.add(d.id));
        setRecords((prev) => {
          const map = new Map<string, ClipTelemetryRecord>();
          prev.forEach((r) => map.set(r.id, r));
          nextRecords.forEach((r) => map.set(r.id, r));
          return Array.from(map.values()).sort(
            (a, b) => Date.parse(b.timestamp_utc) - Date.parse(a.timestamp_utc)
          );
        });
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, 'clipTelemetry');
      } catch (logged) {
        console.warn('Could not load additional clip telemetry page:', logged);
      }
    } finally {
      setLoadingMoreClips(false);
    }
  };

  // Handle local .mp4 inspection (real Web Crypto SHA-256 + video metadata dimensions)
  const handleInspectMp4File = async (file: File) => {
    setInspectingFile(true);
    setPipelineFeedback(null);
    try {
      setClipSourceFile(file.name);
      const [hash, dims] = await Promise.all([
        computeFileSha256(file),
        inspectVideoFileDimensions(file),
      ]);
      setClipSha256(hash);
      if (dims) {
        setClipResolution(`${dims.width}x${dims.height}`);
        setClipConverted9x16(dims.width > dims.height);
        setPipelineFeedback({
          kind: 'ok',
          text: `Hashed ${file.name} (${dims.width}x${dims.height}) — ${dims.width > dims.height ? '16:9→9:16 FFmpeg blur transcode recommended.' : 'native vertical aspect passthrough.'}`,
        });
      } else {
        setPipelineFeedback({
          kind: 'ok',
          text: `Computed SHA-256 for ${file.name}. Resolution metadata could not be read in this browser.`,
        });
      }
    } catch (err) {
      setPipelineFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to inspect video file.',
      });
    } finally {
      setInspectingFile(false);
    }
  };

  // Generate Shorts metadata via server Gemini route
  const handleGenerateMetadata = async () => {
    setGeneratingMeta(true);
    setPipelineFeedback(null);
    try {
      const res = await fetch('/api/twitch/generate-short-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          game: clipGame,
          sourceFile: clipSourceFile || 'medal_clip.mp4',
          notes: clipNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPipelineFeedback({ kind: 'err', text: data.error || `HTTP ${res.status}` });
        return;
      }
      if (data.metadata) {
        setClipTitle(data.metadata.title || '');
        setClipDescription(data.metadata.description || '');
        setClipTagsInput(Array.isArray(data.metadata.tags) ? data.metadata.tags.join(', ') : '');
        setPipelineFeedback({
          kind: 'ok',
          text: `Generated Shorts metadata using ${data.model || 'Gemini'}.`,
        });
      }
    } catch (err) {
      setPipelineFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to generate metadata.',
      });
    } finally {
      setGeneratingMeta(false);
    }
  };

  // Stage a clip record
  const handleStageClip = async (e: React.FormEvent) => {
    e.preventDefault();
    setPipelineFeedback(null);

    const parsedVideoId = clipVideoInput.trim() ? extractYouTubeVideoId(clipVideoInput) : null;
    if (clipVideoInput.trim() && !parsedVideoId) {
      setPipelineFeedback({
        kind: 'err',
        text: 'Enter a valid 11-character YouTube Video ID or full Shorts URL.',
      });
      return;
    }

    const vid = parsedVideoId || `stg_${Date.now().toString(36).slice(-7)}`;
    const nowIso = new Date().toISOString();
    const tags = clipTagsInput
      .split(',')
      .map((t) => t.replace(/^#/, '').trim())
      .filter(Boolean)
      .slice(0, 12);

    const rec: ClipTelemetryRecord = {
      id: sanitizeRecordId(`${vid}_${Date.now().toString(36)}`),
      timestamp_utc: nowIso,
      event: 'short_uploaded',
      pipeline: 'XCG-Clip-Pipeline',
      handle: 'XCentricG',
      game: clipGame.trim() || 'Gaming',
      youtube_video_id: vid,
      youtube_url: parsedVideoId ? `https://youtube.com/shorts/${parsedVideoId}` : '',
      privacy_status: clipPrivacy,
      source_file: clipSourceFile.trim() || undefined,
      source_sha256: clipSha256.trim() || undefined,
      source_resolution: clipResolution.trim() || undefined,
      ffmpeg_9x16_converted: clipConverted9x16,
      gemini_model: status?.geminiConfigured ? 'gemini-3.5-flash-lite' : undefined,
      title: clipTitle.trim() || `${clipGame.trim() || 'Gaming'} Highlight #Shorts`,
      description: clipDescription.trim() || undefined,
      tags: tags.length > 0 ? tags : undefined,
    };

    setRecords((prev) => [rec, ...prev]);
    await saveRecordToCloud(rec);

    setPipelineFeedback({
      kind: 'ok',
      text: `Logged "${rec.title}" (${rec.privacy_status}) to telemetry.`,
    });
    notify(`Clip staged (${rec.privacy_status}): ${rec.title}`);
    setClipVideoInput('');
    setClipTitle('');
    setClipDescription('');
    setClipNotes('');
    setClipSourceFile('');
    setClipSha256('');
    setClipTagsInput('');
  };

  // Import JSONL telemetry
  const handleImportJsonl = async (text: string) => {
    const { records: imported, warnings } = parseJsonlTelemetry(text);
    setImportWarnings(warnings);
    if (imported.length === 0) {
      setPipelineFeedback({
        kind: 'err',
        text: warnings.length > 0 ? 'No valid JSONL telemetry rows found.' : 'Input was empty.',
      });
      return;
    }

    const existingKeys = new Set(records.map((r) => `${r.youtube_video_id}_${r.timestamp_utc}_${r.event || ''}`));
    const fresh = imported.filter(
      (r) => !existingKeys.has(`${r.youtube_video_id}_${r.timestamp_utc}_${r.event || ''}`)
    );
    const merged = [...fresh, ...records].sort(
      (a, b) => Date.parse(b.timestamp_utc) - Date.parse(a.timestamp_utc)
    );
    setRecords(merged);
    if (cloudUid && fresh.length > 0) {
      const toCommit = fresh.slice(0, 50);
      try {
        const batch = writeBatch(db);
        toCommit.forEach((r) => {
          const { docId, payload } = buildTelemetryPayload(r, cloudUid);
          batch.set(doc(db, 'clipTelemetry', docId), payload);
        });
        await batch.commit();
        toCommit.forEach((r) => cloudClipIdsRef.current.add(sanitizeRecordId(r.id)));
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, 'clipTelemetry');
        } catch (logged) {
          console.warn('Batch JSONL telemetry import skipped:', logged);
        }
      }
    }
    setPipelineFeedback({
      kind: 'ok',
      text: `Imported ${fresh.length} new telemetry record(s)${warnings.length ? ` (${warnings.length} skipped)` : ''}.`,
    });
    setJsonlPasteText('');
    setShowJsonlImport(false);
  };

  // Promote an unlisted/private Short to public (mirrors promote_short.py + live YouTube API when connected)
  const executePromoteClip = async (rec: ClipTelemetryRecord, syncLiveYouTube: boolean) => {
    setPromotingLive(true);
    let liveSyncNote = '';
    const ytToken = getCachedYouTubeToken();
    if (syncLiveYouTube && ytToken && /^[A-Za-z0-9_-]{11}$/.test(rec.youtube_video_id)) {
      try {
        const existing = await fetchYouTubeVideoById(ytToken, rec.youtube_video_id);
        if (!existing) {
          throw new Error(`Video ${rec.youtube_video_id} was not found on your YouTube channel.`);
        }
        await updateYouTubeVideo(ytToken, {
          videoId: existing.id,
          title: existing.title,
          description: existing.description,
          tags: existing.tags,
          categoryId: existing.categoryId,
          privacyStatus: 'public',
        });
        liveSyncNote = ' (published live on YouTube)';
      } catch (err) {
        setPromotingLive(false);
        setPromoCandidate(null);
        setPipelineFeedback({
          kind: 'err',
          text: `YouTube live publish failed: ${err instanceof Error ? err.message : 'Check YouTube connection.'}`,
        });
        notify(`YouTube publish failed for ${rec.youtube_video_id}.`);
        return;
      }
    }

    const suffix =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 8)
        : typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
          ? Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('')
          : `r${records.length + 1}`;
    const promoEvent: ClipTelemetryRecord = {
      id: sanitizeRecordId(`promo_${rec.youtube_video_id}_${suffix}`),
      timestamp_utc: new Date().toISOString(),
      event: 'short_promoted_public',
      pipeline: 'XCG-Clip-Pipeline',
      handle: rec.handle || 'XCentricG',
      game: rec.game,
      youtube_video_id: rec.youtube_video_id,
      youtube_url: rec.youtube_url,
      privacy_status: 'public',
      title: rec.title,
      description: rec.description,
      tags: rec.tags,
    };

    setRecords((prev) => [
      promoEvent,
      ...prev.map((item) =>
        item.id === rec.id ? { ...item, privacy_status: 'public' as const } : item
      ),
    ]);
    if (cloudUid) {
      try {
        const batch = writeBatch(db);
        const { docId: promoDocId, payload: promoPayload } = buildTelemetryPayload(promoEvent, cloudUid);
        batch.set(doc(db, 'clipTelemetry', promoDocId), promoPayload);
        const sourceDocId = sanitizeRecordId(rec.id);
        if (sourceDocId && sourceDocId !== promoDocId && cloudClipIdsRef.current.has(sourceDocId)) {
          batch.update(doc(db, 'clipTelemetry', sourceDocId), {
            privacy_status: 'public',
            event: 'short_promoted_public',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        cloudClipIdsRef.current.add(promoDocId);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `clipTelemetry/${rec.id}`);
        } catch (logged) {
          console.warn('Clip promotion batch sync notice:', logged);
        }
      }
    }
    setPromotingLive(false);
    setPromoCandidate(null);
    setPipelineFeedback({
      kind: 'ok',
      text: `Promoted "${rec.title}" to public${liveSyncNote} and logged promotion telemetry.`,
    });
    notify(`Promoted ${rec.youtube_video_id} to public${liveSyncNote}.`);
  };

  const handlePromoteClip = (rec: ClipTelemetryRecord) => {
    const hasLiveYouTube = Boolean(getCachedYouTubeToken()) && /^[A-Za-z0-9_-]{11}$/.test(rec.youtube_video_id);
    if (hasLiveYouTube) {
      setPromoCandidate(rec);
      return;
    }
    void executePromoteClip(rec, false);
  };

  const handleDeleteRecord = async (rec: ClipTelemetryRecord) => {
    setRecords((prev) => prev.filter((item) => item.id !== rec.id));
    if (!cloudUid) return;
    try {
      await deleteDoc(doc(db, 'clipTelemetry', sanitizeRecordId(rec.id)));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `clipTelemetry/${rec.id}`);
      } catch (logged) {
        console.warn('Delete record cloud sync skipped:', logged);
      }
    }
  };

  // Dispatch Discord webhook embed
  const handleSendDiscordEmbed = async (opts: {
    channel: 'live_now' | 'public_shorts' | 'pipeline_logs';
    title: string;
    description: string;
    url?: string;
    game?: string;
    sourceFile?: string;
    shaPrefix?: string;
    privacy?: string;
    tags?: string[];
    videoId?: string;
    thumbnailUrl?: string;
  }) => {
    setSendingWebhook(true);
    setWebhookFeedback(null);
    try {
      const res = await fetch('/api/twitch/discord/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...opts,
          roleId: discordRoleId.trim(),
          ...(testWebhookUrl.trim() ? { webhookUrl: testWebhookUrl.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWebhookFeedback({ kind: 'err', text: data.error || `HTTP ${res.status}` });
        setPipelineFeedback({ kind: 'err', text: data.error || `HTTP ${res.status}` });
        return;
      }
      if (Array.isArray(data.alertHistory)) setAlertHistory(data.alertHistory);
      const msg = `Embed posted to ${opts.channel === 'live_now' ? '#live-now' : opts.channel === 'public_shorts' ? '#xcg-shorts' : '#pipeline-logs'}.`;
      setWebhookFeedback({ kind: 'ok', text: msg });
      setPipelineFeedback({ kind: 'ok', text: msg });
      notify(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to dispatch Discord webhook.';
      setWebhookFeedback({ kind: 'err', text: msg });
    } finally {
      setSendingWebhook(false);
    }
  };

  // Computed Chronicle Markdown
  const chronicleMarkdown = useMemo(
    () =>
      buildChronicleMarkdown(records, {
        vesselsCount,
        perClipRows,
        sinceIso: sinceDate ? `${sinceDate}T00:00:00Z` : undefined,
      }),
    [records, vesselsCount, perClipRows, sinceDate]
  );

  // Google Drive sync for Chronicle Markdown
  const handleSyncChronicleToDrive = async () => {
    setSyncingDrive(true);
    setDriveSyncError(null);
    setDriveSyncResult(null);
    try {
      let token = getCachedDriveToken();
      if (!token) {
        const authRes = await googleSignInWithDrive();
        token = authRes.accessToken;
      }
      const targetFolderId = chronicleDriveFolderId.trim()
        ? chronicleDriveFolderId.trim()
        : await ensureDriveFolderPath(token, 'Project_Emergence_XCG');
      const created = await createDriveFile(
        token,
        'Project_Emergence_XCG_Chronicle_Entry.md',
        chronicleMarkdown,
        'text/markdown',
        targetFolderId
      );
      setDriveSyncResult({
        name: created.name || 'Project_Emergence_XCG_Chronicle_Entry.md',
        link: created.webViewLink,
      });
      notify(`Synced ${created.name} to Google Drive.`);
    } catch (err) {
      setDriveSyncError(
        err instanceof Error ? err.message : 'Could not sync Chronicle Markdown to Google Drive.'
      );
    } finally {
      setSyncingDrive(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify('Copied to clipboard.');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      notify('Clipboard access unavailable in this browser.');
    }
  };

  const filteredRecords = useMemo(() => {
    const q = recordsSearch.trim().toLowerCase();
    return records.filter((r) => {
      if (recordsFilter === 'staging' && r.privacy_status === 'public') return false;
      if (recordsFilter === 'public' && r.privacy_status !== 'public') return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.game.toLowerCase().includes(q) ||
        r.youtube_video_id.toLowerCase().includes(q) ||
        (r.source_file || '').toLowerCase().includes(q)
      );
    });
  }, [records, recordsFilter, recordsSearch]);

  const sampleRecord = records[0];
  const primaryStream = liveStreams[0];
  const parentHostname =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'localhost';

  const stagedCount = records.filter((r) => r.privacy_status !== 'public' && r.event !== 'short_promoted_public').length;
  const publicCount = records.filter((r) => r.privacy_status === 'public').length;

  const activeWorkerCode =
    workerTab === 'wrangler'
      ? workerBundle?.wranglerJsonc || ''
      : workerTab === 'worker'
        ? CLOUDFLARE_WORKER_SOURCE
        : workerTab === 'env'
          ? workerBundle?.envTemplate || ''
          : workerTab === 'powershell'
            ? workerBundle?.powershellTask || ''
            : workerBundle?.deployCommands || '';

  const activeWorkerFilename =
    workerTab === 'wrangler'
      ? 'wrangler.jsonc'
      : workerTab === 'worker'
        ? 'src/index.ts'
        : workerTab === 'env'
          ? '.env'
          : workerTab === 'powershell'
            ? 'register_xcg_task.ps1'
            : 'deploy_commands.sh';

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="text-2xl font-bold tracking-tight text-white">Twitch Integration</h2>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
            <span>{XCG_LINKS.handle}</span>
            <span aria-hidden="true">·</span>
            <a
              href={XCG_LINKS.twitch}
              target="_blank"
              rel="noreferrer"
              className="hover:text-cyan-400 transition-colors inline-flex items-center gap-1"
            >
              twitch.tv/xcentricg
              <ExternalLink size={11} aria-hidden="true" />
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={XCG_LINKS.medal}
              target="_blank"
              rel="noreferrer"
              className="hover:text-cyan-400 transition-colors inline-flex items-center gap-1"
            >
              medal.tv/u/XCentricG
              <ExternalLink size={11} aria-hidden="true" />
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={XCG_LINKS.discord}
              target="_blank"
              rel="noreferrer"
              className="hover:text-cyan-400 transition-colors inline-flex items-center gap-1"
            >
              Discord Server
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleCheckLive(false)}
            disabled={checkingLive}
            className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw size={14} className={checkingLive ? 'animate-spin' : ''} aria-hidden="true" />
            {checkingLive ? 'Checking Twitch...' : 'Check Live Status'}
          </button>
        </div>
      </div>

      {/* 4-Column Flat Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-800 rounded-xl bg-slate-950/70 divide-y lg:divide-y-0 lg:divide-x divide-slate-800 overflow-hidden">
        <div className="p-4">
          <div className="text-xs text-slate-400">Watched Channels</div>
          <div className="mt-1 text-xl font-semibold text-white tabular-nums font-mono">
            {watchedLogins.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 truncate">{watchedLogins.join(', ')}</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Live Streams</div>
          <div className="mt-1 text-xl font-semibold text-white tabular-nums font-mono">
            {liveStreams.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {statusLoading
              ? 'Loading status'
              : !status?.twitchConfigured
                ? 'API keys needed'
                : liveStreams.length > 0
                  ? 'Broadcasting now'
                  : 'Currently offline'}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Clip Telemetry</div>
          <div className="mt-1 text-xl font-semibold text-white tabular-nums font-mono">
            {records.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {stagedCount} staged · {publicCount} public
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-400">Chronicle Node</div>
          <div className="mt-1 text-xl font-semibold text-white font-mono">
            {COORDINATOR_NODE}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {CHANNEL_FREQUENCY} · {alertHistory.length} alerts logged
          </div>
        </div>
      </div>

      {/* Segmented Sub-Navigation */}
      <div
        role="tablist"
        aria-label="Twitch integration sections"
        className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/70 border border-slate-800 overflow-x-auto scrollbar-hide"
      >
        {(
          [
            { id: 'live', label: 'Live Broadcast' },
            { id: 'pipeline', label: 'Clip Pipeline' },
            { id: 'chronicle', label: 'Chronicle Sync' },
            { id: 'discord', label: 'Discord Routing' },
            { id: 'worker', label: 'Worker & Scripts' },
          ] as Array<{ id: SubView; label: string }>
        ).map((item) => {
          const active = subView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubView(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-950 text-white border border-slate-700'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* ================================================================= */}
      {/* VIEW 1: LIVE BROADCAST & TWITCH HELIX                             */}
      {/* ================================================================= */}
      {subView === 'live' && (
        <div className="space-y-6">
          {/* Watchlist & Polling Controls */}
          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Twitch Helix Watchlist</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Polls <span className="font-mono">helix/streams</span> and deduplicates Go-Live alerts per stream ID.
                  {lastCheckedAt ? ` Last checked ${formatShortTime(lastCheckedAt)}.` : ''}
                </p>
              </div>
              <form onSubmit={handleAddLogin} className="flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  value={newLoginInput}
                  onChange={(e) => setNewLoginInput(e.target.value)}
                  placeholder="Add Twitch login"
                  aria-label="Add Twitch channel login"
                  className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-white placeholder:text-slate-500 w-40"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-cyan-500/60 text-xs font-medium text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus size={13} aria-hidden="true" />
                  Add
                </button>
              </form>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-3">
                {watchedLogins.map((login) => {
                  const isLive = liveStreams.some((s) => s.user_login.toLowerCase() === login);
                  return (
                    <div
                      key={login}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900/50 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setEmbedChannel(login);
                          setShowLiveEmbed(true);
                        }}
                        className="font-mono text-white hover:text-cyan-400 transition-colors cursor-pointer"
                      >
                        {login}
                      </button>
                      <span className="text-slate-500" aria-hidden="true">·</span>
                      <span className={isLive ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                        {isLive ? 'Live' : 'Offline'}
                      </span>
                      {watchedLogins.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLogin(login)}
                          aria-label={`Remove ${login}`}
                          className="text-slate-500 hover:text-red-400 cursor-pointer"
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={dispatchAlertsOnPoll}
                    onChange={(e) => setDispatchAlertsOnPoll(e.target.checked)}
                    className="rounded border-slate-700 accent-cyan-500"
                  />
                  <span>Notify #live-now when live</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoPollEnabled}
                    disabled={!status?.twitchConfigured}
                    onChange={(e) => setAutoPollEnabled(e.target.checked)}
                    className="rounded border-slate-700 accent-cyan-500 disabled:opacity-40"
                  />
                  <span className={!status?.twitchConfigured ? 'text-slate-500' : ''}>
                    Poll every 2 min
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Setup Required Notice (honest state when server keys are missing) */}
          {!statusLoading && !status?.twitchConfigured && (
            <div className="p-5 rounded-xl border border-amber-500/30 bg-slate-950/70 flex flex-col sm:flex-row sm:items-start gap-4">
              <KeyRound size={18} className="text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-2 flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-white">Twitch API Credentials Required</h3>
                <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                  Live stream status, broadcaster profiles, and recent clips load securely through server-side Twitch Helix proxy routes.
                  Register an application in the Twitch Developer Console and add these secrets in your runtime environment:
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-amber-300">
                  <span>TWITCH_CLIENT_ID</span>
                  <span>TWITCH_CLIENT_SECRET</span>
                  <span>DISCORD_WEBHOOK_URL (optional)</span>
                </div>
                <div className="pt-1 flex flex-wrap items-center gap-4 text-xs">
                  <a
                    href="https://dev.twitch.tv/console"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-400 hover:underline inline-flex items-center gap-1"
                  >
                    Open Twitch Developer Console
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setSubView('worker')}
                    className="text-slate-300 hover:text-white underline underline-offset-4 cursor-pointer"
                  >
                    View Cloudflare Worker setup
                  </button>
                </div>
              </div>
            </div>
          )}

          {lastCheckError && (
            <div className="p-4 rounded-xl border border-red-500/30 bg-slate-950/70 text-xs text-red-300 flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
              <span>{lastCheckError}</span>
            </div>
          )}

          {lastCheckMessage && (
            <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/70 text-xs text-slate-300">
              {lastCheckMessage}
            </div>
          )}

          {/* Live Stream Cards (only real Helix responses) */}
          {liveStreams.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {liveStreams.map((stream) => {
                const thumb = stream.thumbnail_url
                  .replace('{width}', '640')
                  .replace('{height}', '360');
                return (
                  <div
                    key={stream.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/70 overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-video bg-slate-900 overflow-hidden">
                      <img
                        src={thumb}
                        alt={`${stream.user_name} live stream preview`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
                      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white">
                        <span className="font-medium truncate">{stream.game_name || 'Just Chatting'}</span>
                        <span className="font-mono tabular-nums shrink-0 ml-2">
                          {stream.viewer_count.toLocaleString()} viewers
                        </span>
                      </div>
                    </div>
                    <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-semibold text-white truncate">{stream.user_name}</h4>
                          <span className="text-xs text-emerald-400 font-medium shrink-0">Live</span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1 line-clamp-2">{stream.title}</p>
                        <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                          Started {formatShortTime(stream.started_at)} · Stream ID {stream.id}
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEmbedChannel(stream.user_login);
                            setShowLiveEmbed(true);
                          }}
                          className="text-xs font-medium text-cyan-400 hover:underline cursor-pointer"
                        >
                          Watch in panel
                        </button>
                        <a
                          href={`https://www.twitch.tv/${encodeURIComponent(stream.user_login)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1"
                        >
                          Open on Twitch
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Broadcaster Profiles & Recent Helix Clips */}
          {(twitchUsers.length > 0 || twitchClips.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {twitchUsers.length > 0 && (
                <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4">
                  <h3 className="text-sm font-semibold text-white">Broadcaster Profiles</h3>
                  <div className="space-y-4">
                    {twitchUsers.map((u) => (
                      <div key={u.id} className="flex items-start gap-3">
                        <img
                          src={u.profile_image_url}
                          alt={u.display_name}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-slate-800 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{u.display_name}</div>
                          <div className="text-xs text-slate-400 font-mono">
                            @{u.login}
                            {u.broadcaster_type ? ` · ${u.broadcaster_type}` : ''}
                          </div>
                          {u.description && (
                            <p className="text-xs text-slate-400 mt-1 line-clamp-2">{u.description}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {twitchClips.length > 0 && (
                <div className="lg:col-span-2 p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4">
                  <h3 className="text-sm font-semibold text-white">Recent Twitch Clips</h3>
                  <div className="divide-y divide-slate-800/80">
                    {twitchClips.map((clip) => (
                      <div key={clip.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={clip.thumbnail_url}
                            alt={clip.title}
                            referrerPolicy="no-referrer"
                            className="w-20 h-12 rounded-md object-cover bg-slate-900 shrink-0"
                          />
                          <div className="min-w-0">
                            <a
                              href={safeHref(clip.url)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-medium text-white hover:text-cyan-400 truncate block"
                            >
                              {clip.title}
                            </a>
                            <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                              {clip.creator_name} · {formatDuration(clip.duration)} · {clip.view_count.toLocaleString()} views
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setClipTitle(`${clip.title.slice(0, 58)} #Shorts`);
                            setClipSourceFile(`${clip.id}.mp4`);
                            setClipNotes(`Imported from Twitch clip by ${clip.creator_name} (${formatDuration(clip.duration)}).`);
                            setSubView('pipeline');
                          }}
                          className="text-xs text-cyan-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Stage clip
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Embedded Twitch Player & Chat Toggle */}
          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Tv size={15} className="text-slate-400" aria-hidden="true" />
                  Embedded Stream Monitor ({embedChannel})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Loads Twitch&apos;s official player and chat embed for <span className="font-mono">{parentHostname}</span>.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={embedChannel}
                  onChange={(e) => setEmbedChannel(e.target.value)}
                  aria-label="Select Twitch channel to embed"
                  className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 text-xs font-mono text-white"
                >
                  {watchedLogins.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowLiveEmbed((prev) => !prev)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-700 hover:border-cyan-500/60 text-xs font-medium text-white cursor-pointer whitespace-nowrap shrink-0"
                >
                  {showLiveEmbed ? 'Hide Embed' : 'Load Player'}
                </button>
              </div>
            </div>

            {showLiveEmbed && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2">
                <div className="lg:col-span-2 aspect-video rounded-lg overflow-hidden border border-slate-800 bg-slate-900">
                  <iframe
                    title={`Twitch player for ${embedChannel}`}
                    src={`https://player.twitch.tv/?channel=${encodeURIComponent(embedChannel)}&parent=${encodeURIComponent(parentHostname)}&muted=true`}
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
                <div className="h-[320px] lg:h-auto rounded-lg overflow-hidden border border-slate-800 bg-slate-900">
                  <iframe
                    title={`Twitch chat for ${embedChannel}`}
                    src={`https://www.twitch.tv/embed/${encodeURIComponent(embedChannel)}/chat?parent=${encodeURIComponent(parentHostname)}&darkpopout`}
                    className="w-full h-full border-0"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Deduplicated Alert Activity Table */}
          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Alert Dispatch Log</h3>
              <button
                type="button"
                onClick={fetchStatus}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Refresh
              </button>
            </div>

            {alertHistory.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">
                No Discord alerts dispatched in this server session yet. Use &ldquo;Check Live Status&rdquo; or send a test embed from Discord Routing.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-4 font-medium">Time</th>
                      <th className="py-2 pr-4 font-medium">Channel</th>
                      <th className="py-2 pr-4 font-medium">Title</th>
                      <th className="py-2 pr-4 font-medium">Outcome</th>
                      <th className="py-2 font-medium">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {alertHistory.map((entry) => (
                      <tr key={entry.id}>
                        <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                          {formatShortTime(entry.timestamp)}
                        </td>
                        <td className="py-2.5 pr-4 font-mono text-slate-300 whitespace-nowrap">
                          {entry.channel === 'live_now'
                            ? '#live-now'
                            : entry.channel === 'public_shorts'
                              ? '#xcg-shorts'
                              : '#pipeline-logs'}
                        </td>
                        <td className="py-2.5 pr-4 text-white truncate max-w-[220px]">
                          {entry.title}
                        </td>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          <span
                            className={
                              entry.status === 'sent'
                                ? 'text-emerald-400 font-medium'
                                : entry.status === 'failed'
                                  ? 'text-red-400 font-medium'
                                  : 'text-amber-400 font-medium'
                            }
                          >
                            {entry.status === 'sent'
                              ? 'Sent'
                              : entry.status === 'failed'
                                ? 'Failed'
                                : 'Skipped'}
                          </span>
                        </td>
                        <td className="py-2.5 text-slate-400">{entry.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 2: CLIP PIPELINE (xcg_clip_pipeline.py + promote_short.py)   */}
      {/* ================================================================= */}
      {subView === 'pipeline' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Stage Clip Form */}
            <form
              onSubmit={handleStageClip}
              className="lg:col-span-2 p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">Stage Medal.tv or Twitch Clip</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Computes real SHA-256 locally in your browser and records Chronicle telemetry.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={inspectingFile}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-cyan-500/60 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Film size={13} aria-hidden="true" />
                  {inspectingFile ? 'Hashing...' : 'Inspect Local .mp4'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleInspectMp4File(file);
                    e.target.value = '';
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Game Folder</label>
                  <input
                    type="text"
                    value={clipGame}
                    onChange={(e) => setClipGame(e.target.value)}
                    placeholder="Marvel Rivals"
                    required
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Source File</label>
                  <input
                    type="text"
                    value={clipSourceFile}
                    onChange={(e) => setClipSourceFile(e.target.value)}
                    placeholder="clip_highlight.mp4"
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Visibility</label>
                  <select
                    value={clipPrivacy}
                    onChange={(e) =>
                      setClipPrivacy(e.target.value as 'unlisted' | 'private' | 'public')
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-white"
                  >
                    <option value="unlisted">Unlisted (#pipeline-logs)</option>
                    <option value="private">Private (#pipeline-logs)</option>
                    <option value="public">Public (#xcg-shorts)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-400 mb-1">SHA-256 Checksum</label>
                  <input
                    type="text"
                    value={clipSha256}
                    onChange={(e) => setClipSha256(e.target.value)}
                    placeholder="Drop or inspect an .mp4 file to compute SHA-256"
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Source Resolution</label>
                  <input
                    type="text"
                    value={clipResolution}
                    onChange={(e) => setClipResolution(e.target.value)}
                    placeholder="1920x1080"
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">YouTube Video ID or Shorts URL</label>
                  <input
                    type="text"
                    value={clipVideoInput}
                    onChange={(e) => setClipVideoInput(e.target.value)}
                    placeholder="https://youtube.com/shorts/dQw4w9WgXcQ"
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Clip Notes (for metadata generation)</label>
                  <input
                    type="text"
                    value={clipNotes}
                    onChange={(e) => setClipNotes(e.target.value)}
                    placeholder="Midtown flank hexakill in overtime"
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-white"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-white">Shorts Metadata</label>
                  <button
                    type="button"
                    onClick={handleGenerateMetadata}
                    disabled={generatingMeta}
                    className="text-xs text-cyan-400 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles size={12} aria-hidden="true" />
                    {generatingMeta ? 'Generating...' : 'Generate with Gemini'}
                  </button>
                </div>

                <input
                  type="text"
                  value={clipTitle}
                  onChange={(e) => setClipTitle(e.target.value)}
                  placeholder="YouTube Shorts title under 70 chars including #Shorts"
                  className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-white"
                />
                <textarea
                  rows={2}
                  value={clipDescription}
                  onChange={(e) => setClipDescription(e.target.value)}
                  placeholder="2-line description with #XCentricG and #Shorts"
                  className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-white resize-none"
                />
                <input
                  type="text"
                  value={clipTagsInput}
                  onChange={(e) => setClipTagsInput(e.target.value)}
                  placeholder="Comma-separated tags (e.g. MarvelRivals, Psylocke, XCentricG, Shorts)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={clipConverted9x16}
                    onChange={(e) => setClipConverted9x16(e.target.checked)}
                    className="rounded border-slate-700 accent-cyan-500"
                  />
                  <span>FFmpeg 16:9 → 1080×1920 vertical blur transcode</span>
                </label>

                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Save Clip Record
                </button>
              </div>
            </form>

            {/* Telemetry Import / Export Panel */}
            <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4 flex flex-col">
              <div>
                <h3 className="text-sm font-semibold text-white">JSONL Telemetry I/O</h3>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Import your local <span className="font-mono">xcg_chronicle_telemetry.jsonl</span> log to review staging clips, promote them to public, or sync Chronicles.
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => jsonlInputRef.current?.click()}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-700 hover:border-cyan-500/60 text-xs font-medium text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload size={13} aria-hidden="true" />
                  Import .jsonl File
                </button>
                <input
                  ref={jsonlInputRef}
                  type="file"
                  accept=".jsonl,.txt,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const text = await file.text();
                      await handleImportJsonl(text);
                    }
                    e.target.value = '';
                  }}
                />

                <button
                  type="button"
                  onClick={() => setShowJsonlImport((prev) => !prev)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-800 hover:border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  {showJsonlImport ? 'Close Paste Editor' : 'Paste JSONL Lines'}
                </button>

                <button
                  type="button"
                  disabled={records.length === 0}
                  onClick={() =>
                    triggerBrowserDownload(
                      'xcg_chronicle_telemetry.jsonl',
                      serializeJsonlTelemetry(records),
                      'application/x-ndjson'
                    )
                  }
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-800 hover:border-slate-700 text-xs text-slate-300 hover:text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
                >
                  <Download size={13} aria-hidden="true" />
                  Export .jsonl ({records.length})
                </button>
              </div>

              {showJsonlImport && (
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <textarea
                    rows={5}
                    value={jsonlPasteText}
                    onChange={(e) => setJsonlPasteText(e.target.value)}
                    placeholder='{"timestamp_utc":"2026-12-20T12:00:00+00:00","game":"Marvel Rivals","youtube_video_id":"abc12345678","privacy_status":"unlisted","title":"Clutch Play #Shorts"}'
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-[11px] font-mono text-white resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleImportJsonl(jsonlPasteText)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white cursor-pointer"
                  >
                    Parse &amp; Import Lines
                  </button>
                </div>
              )}

              {importWarnings.length > 0 && (
                <div className="text-[11px] text-amber-300 space-y-1 pt-2 border-t border-slate-800">
                  {importWarnings.slice(0, 3).map((w, i) => (
                    <div key={i}>{w}</div>
                  ))}
                </div>
              )}

              <div className="mt-auto pt-3 border-t border-slate-800/80 text-xs text-slate-500">
                {cloudUid
                  ? 'Signed in — new records sync automatically to Firestore.'
                  : 'Open Preview — records persist in this browser. Sign in to sync across devices.'}
              </div>
            </div>
          </div>

          {pipelineFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs ${
                pipelineFeedback.kind === 'ok'
                  ? 'border-emerald-500/30 bg-slate-950/70 text-emerald-300'
                  : 'border-red-500/30 bg-slate-950/70 text-red-300'
              }`}
            >
              {pipelineFeedback.text}
            </div>
          )}

          {/* Staged & Published Telemetry Table */}
          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900/70 border border-slate-800 w-fit">
                {(
                  [
                    { id: 'all', label: `All (${records.length})` },
                    { id: 'staging', label: 'Staging' },
                    { id: 'public', label: 'Public' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRecordsFilter(f.id)}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                      recordsFilter === f.id
                        ? 'bg-slate-950 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={recordsSearch}
                onChange={(e) => setRecordsSearch(e.target.value)}
                placeholder="Search title, game, or video ID"
                aria-label="Filter telemetry records"
                className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-white placeholder:text-slate-500 sm:w-64"
              />
            </div>

            {filteredRecords.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <div className="text-sm font-medium text-white">No telemetry records yet</div>
                <p className="text-xs text-slate-400">
                  Stage a clip above or import your existing <span className="font-mono">xcg_chronicle_telemetry.jsonl</span> file.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-4 font-medium">Clip</th>
                      <th className="py-2 pr-4 font-medium">Game</th>
                      <th className="py-2 pr-4 font-medium">SHA-256</th>
                      <th className="py-2 pr-4 font-medium">State</th>
                      <th className="py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredRecords.map((rec) => {
                      const isPublic = rec.privacy_status === 'public';
                      const isPromo = rec.event === 'short_promoted_public';
                      return (
                        <tr key={rec.id} className="hover:bg-slate-900/30">
                          <td className="py-3 pr-4 max-w-[280px]">
                            <div className="font-medium text-white truncate">{rec.title}</div>
                            <div className="text-slate-400 mt-0.5 font-mono text-[11px] truncate">
                              {rec.youtube_video_id} · {formatShortTime(rec.timestamp_utc)}
                              {isPromo ? ' · Promoted' : rec.ffmpeg_9x16_converted ? ' · 9:16 Blur' : ''}
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-slate-300 whitespace-nowrap">{rec.game}</td>
                          <td className="py-3 pr-4 font-mono text-slate-400 whitespace-nowrap">
                            {rec.source_sha256 ? `${rec.source_sha256.slice(0, 12)}…` : '—'}
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap">
                            <span className={isPublic ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                              {isPublic ? 'Public' : rec.privacy_status === 'private' ? 'Private' : 'Unlisted'}
                            </span>
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-3">
                              {!isPublic && !isPromo && (
                                <button
                                  type="button"
                                  onClick={() => handlePromoteClip(rec)}
                                  className="text-cyan-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                                >
                                  Promote
                                  <ArrowUpRight size={12} aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={sendingWebhook}
                                onClick={() =>
                                  handleSendDiscordEmbed({
                                    channel: isPublic ? 'public_shorts' : 'pipeline_logs',
                                    title: rec.title,
                                    description: rec.description || `XCentricG highlight clip (${rec.game}).`,
                                    url: rec.youtube_url || undefined,
                                    game: rec.game,
                                    sourceFile: rec.source_file,
                                    shaPrefix: rec.source_sha256?.slice(0, 16),
                                    privacy: rec.privacy_status,
                                    tags: rec.tags,
                                    videoId: rec.youtube_video_id,
                                    thumbnailUrl:
                                      /^[A-Za-z0-9_-]{11}$/.test(rec.youtube_video_id)
                                        ? `https://i.ytimg.com/vi/${rec.youtube_video_id}/hqdefault.jpg`
                                        : undefined,
                                  })
                                }
                                className="text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
                              >
                                Notify Discord
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRecord(rec)}
                                aria-label={`Delete ${rec.title}`}
                                className="text-slate-500 hover:text-red-400 cursor-pointer"
                              >
                                <Trash2 size={13} aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {cloudUid && hasMoreClips && (
              <div className="pt-3 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMoreClips}
                  onClick={handleLoadMoreClips}
                  className="px-4 py-1.5 rounded-lg border border-slate-800 hover:border-slate-700 text-xs font-medium text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
                >
                  {loadingMoreClips ? 'Loading...' : 'Load more clips'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 3: CHRONICLE SYNC (format_chronicle_log.py)                  */}
      {/* ================================================================= */}
      {subView === 'chronicle' && (
        <div className="space-y-6">
          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Vessels Registered</label>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={vesselsCount}
                    onChange={(e) => {
                      const v = Math.max(0, Number(e.target.value) || 0);
                      setVesselsCount(v);
                    }}
                    onBlur={() =>
                      persistConfig({
                        watchedLogins,
                        discordRoleId,
                        chronicleDriveFolderId,
                        vesselsCount,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-mono tabular-nums text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Filter Since Date</label>
                  <input
                    type="date"
                    value={sinceDate}
                    onChange={(e) => setSinceDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Drive Folder ID (optional)</label>
                  <input
                    type="text"
                    value={chronicleDriveFolderId}
                    onChange={(e) => setChronicleDriveFolderId(e.target.value)}
                    onBlur={() =>
                      persistConfig({
                        watchedLogins,
                        discordRoleId,
                        chronicleDriveFolderId,
                        vesselsCount,
                      })
                    }
                    placeholder="Auto-creates Project_Emergence_XCG"
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-mono text-white"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={perClipRows}
                  onChange={(e) => setPerClipRows(e.target.checked)}
                  className="rounded border-slate-700 accent-cyan-500"
                />
                <span>Include per-clip rows (--detailed)</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy('chronicle', chronicleMarkdown)}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'chronicle' ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  {copiedKey === 'chronicle' ? 'Copied' : 'Copy Markdown'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerBrowserDownload(
                      'Project_Emergence_XCG_Chronicle_Entry.md',
                      chronicleMarkdown,
                      'text/markdown;charset=utf-8'
                    )
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download size={13} aria-hidden="true" />
                  Download .md
                </button>
                <button
                  type="button"
                  onClick={handleSyncChronicleToDrive}
                  disabled={syncingDrive}
                  className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <HardDrive size={13} aria-hidden="true" />
                  {syncingDrive ? 'Syncing Drive...' : 'Sync to Google Drive'}
                </button>
              </div>
            </div>

            {driveSyncResult && (
              <div className="p-3 rounded-lg border border-emerald-500/30 bg-slate-900/50 text-xs text-emerald-300 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <FolderSync size={14} aria-hidden="true" />
                  Synced <span className="font-mono">{driveSyncResult.name}</span> to Google Drive.
                </span>
                {driveSyncResult.link && (
                  <a
                    href={safeHref(driveSyncResult.link)}
                    target="_blank"
                    rel="noreferrer"
                    className="underline inline-flex items-center gap-1 shrink-0"
                  >
                    Open file
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                )}
              </div>
            )}
            {driveSyncError && (
              <div className="p-3 rounded-lg border border-red-500/30 bg-slate-900/50 text-xs text-red-300">
                {driveSyncError}
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-mono">Project_Emergence_XCG_Chronicle_Entry.md</span>
              <span className="tabular-nums">{records.length} telemetry record(s)</span>
            </div>
            <pre className="p-4 rounded-lg bg-slate-900/80 border border-slate-800/80 text-xs font-mono text-slate-200 whitespace-pre-wrap overflow-x-auto max-h-[460px] leading-relaxed">
              {chronicleMarkdown}
            </pre>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 4: DISCORD ROUTING & SERVER STRUCTURE                        */}
      {/* ================================================================= */}
      {subView === 'discord' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Routing Controls */}
            <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Dual-Channel Webhook Routing</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Routes <span className="font-mono">unlisted/private</span> clips to <span className="font-mono">#pipeline-logs</span>, public Shorts to <span className="font-mono">#xcg-shorts</span>, and live streams to <span className="font-mono">#live-now</span>.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Target Channel</label>
                  <select
                    value={previewChannel}
                    onChange={(e) =>
                      setPreviewChannel(
                        e.target.value as 'live_now' | 'public_shorts' | 'pipeline_logs'
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-white"
                  >
                    <option value="live_now">#live-now (Twitch Go-Live Alert)</option>
                    <option value="public_shorts">#xcg-shorts (Public Short + Role Ping)</option>
                    <option value="pipeline_logs">#pipeline-logs (Private Staging Review)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Discord Role ID (for @Clip Drops ping)</label>
                  <input
                    type="text"
                    value={discordRoleId}
                    onChange={(e) => setDiscordRoleId(e.target.value)}
                    onBlur={() =>
                      persistConfig({
                        watchedLogins,
                        discordRoleId,
                        chronicleDriveFolderId,
                        vesselsCount,
                      })
                    }
                    placeholder="123456789012345678"
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-mono text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    One-Time Test Webhook URL (optional, never saved)
                  </label>
                  <input
                    type="password"
                    value={testWebhookUrl}
                    onChange={(e) => setTestWebhookUrl(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/..."
                    autoComplete="off"
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/70 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80">
                <div className="text-xs text-slate-400">
                  Server env:{' '}
                  <span className="text-slate-200">
                    {status?.discordGoLiveConfigured ? 'Live OK' : 'Live unset'} ·{' '}
                    {status?.discordPublicConfigured ? 'Public OK' : 'Public unset'} ·{' '}
                    {status?.discordLogsConfigured ? 'Logs OK' : 'Logs unset'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={sendingWebhook}
                  onClick={() =>
                    handleSendDiscordEmbed({
                      channel: previewChannel,
                      title:
                        previewChannel === 'live_now'
                          ? `${primaryStream?.user_name || 'XCentricG'} is live on Twitch!`
                          : sampleRecord?.title || 'XCentricG Test Highlight #Shorts',
                      description:
                        previewChannel === 'live_now'
                          ? primaryStream?.title || 'Test Go-Live alert dispatched from Buddy Sensei.'
                          : sampleRecord?.description || 'Verified webhook routing from Buddy Sensei.',
                      url:
                        previewChannel === 'live_now'
                          ? XCG_LINKS.twitch
                          : sampleRecord?.youtube_url || 'https://youtube.com',
                      game:
                        previewChannel === 'live_now'
                          ? primaryStream?.game_name || 'Marvel Rivals'
                          : sampleRecord?.game || 'Marvel Rivals',
                      sourceFile: sampleRecord?.source_file || 'medal_test_clip.mp4',
                      shaPrefix: sampleRecord?.source_sha256?.slice(0, 16) || 'e3b0c44298fc1c14',
                      privacy: previewChannel === 'pipeline_logs' ? 'unlisted' : 'public',
                      tags: sampleRecord?.tags || ['XCentricG', 'Shorts', 'Gaming'],
                    })
                  }
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Send size={13} aria-hidden="true" />
                  {sendingWebhook ? 'Sending...' : 'Send Test Embed'}
                </button>
              </div>

              {webhookFeedback && (
                <div
                  className={`p-3 rounded-lg border text-xs ${
                    webhookFeedback.kind === 'ok'
                      ? 'border-emerald-500/30 bg-slate-900/50 text-emerald-300'
                      : 'border-red-500/30 bg-slate-900/50 text-red-300'
                  }`}
                >
                  {webhookFeedback.text}
                </div>
              )}
            </div>

            {/* Live Discord Embed Preview */}
            <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Embed Preview</span>
                <span className="font-mono text-slate-400">
                  {previewChannel === 'live_now'
                    ? '#live-now'
                    : previewChannel === 'public_shorts'
                      ? '#xcg-shorts'
                      : '#pipeline-logs'}
                </span>
              </div>

              <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-white">
                    {previewChannel === 'live_now' ? 'XCG Live Alert' : 'XCG Clip Pipeline'}
                  </span>
                  <span className="text-slate-500 font-mono">BOT</span>
                </div>

                <div className="text-xs text-slate-200">
                  {previewChannel === 'public_shorts' ? (
                    <>
                      {discordRoleId.trim() && (
                        <span className="text-violet-300 font-mono mr-1.5">
                          @&amp;{discordRoleId.trim()}
                        </span>
                      )}
                      New <strong>XCentricG</strong> Short live:{' '}
                      <span className="text-cyan-400">
                        {sampleRecord?.youtube_url || 'https://youtube.com/shorts/...'}
                      </span>
                    </>
                  ) : previewChannel === 'live_now' ? (
                    <>
                      <strong>XCentricG</strong> stream alert:{' '}
                      <span className="text-cyan-400">{XCG_LINKS.twitch}</span>
                    </>
                  ) : (
                    <>
                      <strong>[Staging · UNLISTED]</strong> Ready for review
                    </>
                  )}
                </div>

                <div
                  className={`rounded-md bg-slate-950/90 p-3.5 border space-y-2 ${
                    previewChannel === 'pipeline_logs'
                      ? 'border-amber-500/40'
                      : 'border-violet-500/40'
                  }`}
                >
                  <div className="text-sm font-semibold text-cyan-400">
                    {previewChannel === 'live_now'
                      ? `${primaryStream?.user_name || 'XCentricG'} is live on Twitch!`
                      : sampleRecord?.title || 'XCentricG Highlight Clip #Shorts'}
                  </div>
                  <p className="text-xs text-slate-300">
                    {previewChannel === 'live_now'
                      ? primaryStream?.title || 'Live broadcast on twitch.tv/xcentricg'
                      : sampleRecord?.description || 'Highlight captured from XCentricG stream.'}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                    <div>
                      <div className="text-slate-500 font-medium">
                        {previewChannel === 'live_now' ? 'Category' : 'Game'}
                      </div>
                      <div className="text-slate-200">
                        {previewChannel === 'live_now'
                          ? primaryStream?.game_name || 'Just Chatting'
                          : sampleRecord?.game || 'Marvel Rivals'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 font-medium">
                        {previewChannel === 'live_now' ? 'Viewers' : 'Visibility'}
                      </div>
                      <div className="text-slate-200 tabular-nums">
                        {previewChannel === 'live_now'
                          ? primaryStream?.viewer_count ?? 0
                          : previewChannel === 'pipeline_logs'
                            ? 'Unlisted'
                            : 'Public'}
                      </div>
                    </div>
                    {previewChannel === 'pipeline_logs' && (
                      <>
                        <div>
                          <div className="text-slate-500 font-medium">Source File</div>
                          <div className="font-mono text-slate-300 truncate">
                            {sampleRecord?.source_file || 'medal_clip.mp4'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500 font-medium">SHA-256 Prefix</div>
                          <div className="font-mono text-slate-300">
                            {(sampleRecord?.source_sha256 || 'e3b0c44298fc1c14').slice(0, 12)}…
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 pt-1.5 border-t border-slate-800/80">
                    XCentricG · Routed to{' '}
                    {previewChannel === 'live_now'
                      ? '#live-now'
                      : previewChannel === 'public_shorts'
                        ? '#xcg-shorts (public)'
                        : '#pipeline-logs (staging)'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Server Structure Table (Section 8) */}
          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Discord Server Structure</h3>
              <a
                href={XCG_LINKS.discord}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-cyan-400 hover:underline inline-flex items-center gap-1"
              >
                discord.gg/g8j3ynF6S
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-4 font-medium">Category</th>
                    <th className="py-2 pr-4 font-medium">Channel</th>
                    <th className="py-2 pr-4 font-medium">Access</th>
                    <th className="py-2 font-medium">Purpose</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {DISCORD_SERVER_CHANNELS.map((row) => (
                    <tr key={row.channel}>
                      <td className="py-2.5 pr-4 text-slate-400 whitespace-nowrap">{row.category}</td>
                      <td className="py-2.5 pr-4 font-mono text-white whitespace-nowrap">
                        {row.webhookTarget ? (
                          <button
                            type="button"
                            onClick={() => setPreviewChannel(row.webhookTarget!)}
                            className="hover:text-cyan-400 cursor-pointer"
                          >
                            {row.channel}
                          </button>
                        ) : (
                          row.channel
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-300 whitespace-nowrap">{row.access}</td>
                      <td className="py-2.5 text-slate-400">{row.purpose}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* VIEW 5: WORKER & AUTOMATION SCRIPTS                               */}
      {/* ================================================================= */}
      {subView === 'worker' && (
        <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <FileCode2 size={15} className="text-slate-400" aria-hidden="true" />
                Cloudflare Worker &amp; Local Pipeline Files
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Pre-filled with watched Twitch logins (<span className="font-mono">{watchedLogins.join(', ')}</span>), Role ID, and Drive Folder ID.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleCopy(workerTab, activeWorkerCode)}
                className="px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedKey === workerTab ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                {copiedKey === workerTab ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerBrowserDownload(activeWorkerFilename, activeWorkerCode, 'text/plain;charset=utf-8')
                }
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download size={13} aria-hidden="true" />
                Download {activeWorkerFilename.split('/').pop()}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900/70 border border-slate-800 overflow-x-auto scrollbar-hide">
            {(
              [
                { id: 'wrangler', label: 'wrangler.jsonc' },
                { id: 'worker', label: 'src/index.ts' },
                { id: 'env', label: '.env Template' },
                { id: 'powershell', label: 'Task Scheduler' },
                { id: 'deploy', label: 'Deploy Commands' },
              ] as Array<{ id: WorkerTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setWorkerTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  workerTab === t.id
                    ? 'bg-slate-950 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <pre className="p-4 rounded-lg bg-slate-900/80 border border-slate-800/80 text-xs font-mono text-slate-200 overflow-x-auto max-h-[460px] leading-relaxed">
            {activeWorkerCode || 'Loading template...'}
          </pre>
        </div>
      )}

      {/* Quiet Footer Link */}
      <div className="pt-2 border-t border-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Radio size={12} aria-hidden="true" />
          XCentricG Automation &amp; Streaming Suite
        </span>
        <span>
          Source reference:{' '}
          <a
            href="/assets/aistudio/XCentricG_Automation_Suite_Compilation_befce644.md"
            target="_blank"
            rel="noreferrer"
            className="hover:text-cyan-400 underline underline-offset-2"
          >
            Master Compilation
          </a>
        </span>
      </div>

      {/* Live YouTube Publish Confirmation Modal */}
      {promoCandidate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Live YouTube Publish"
          className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden">
            <div className="p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">Publish Short publicly on YouTube?</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Your YouTube account is connected. Would you like to switch{' '}
                <strong className="text-white">"{promoCandidate.title}"</strong> (
                <span className="font-mono">{promoCandidate.youtube_video_id}</span>) to{' '}
                <strong className="text-emerald-400">Public</strong> live on YouTube, or only log the promotion in your Chronicle?
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-800 bg-slate-900/40">
              <button
                type="button"
                disabled={promotingLive}
                onClick={() => setPromoCandidate(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={promotingLive}
                onClick={() => void executePromoteClip(promoCandidate, false)}
                className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-mono text-slate-200 cursor-pointer"
              >
                Log Only
              </button>
              <button
                type="button"
                disabled={promotingLive}
                onClick={() => void executePromoteClip(promoCandidate, true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {promotingLive && <RefreshCw size={12} className="animate-spin" />}
                <span>{promotingLive ? 'Publishing...' : 'Publish Live'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
