import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Youtube,
  RefreshCw,
  Upload,
  ExternalLink,
  Search,
  Globe,
  Link2,
  Lock,
  Eye,
  ThumbsUp,
  MessageSquare,
  Pencil,
  Trash2,
  Sparkles,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  Film,
  X,
  Share2,
  Clapperboard,
  BarChart3,
  ListVideo,
  Plus,
  Image as ImageIcon,
  Send,
  FolderPlus,
  Gamepad2,
  Check,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { User } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, isCloudUser, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeRecordId } from '../lib/xcgChronicle';
import { AppUser } from '../types';
import {
  getCachedYouTubeToken,
  setCachedYouTubeToken,
  googleSignInWithYouTube,
  fetchMyYouTubeChannel,
  fetchMyYouTubeVideosPage,
  fetchMyYouTubePlaylists,
  createYouTubePlaylist,
  addVideoToYouTubePlaylist,
  updateYouTubeVideo,
  uploadYouTubeVideo,
  uploadYouTubeThumbnail,
  deleteYouTubeVideo,
  fetchYouTubeComments,
  postYouTubeCommentReply,
  ingestGamerInterestsFromYouTube,
  isYouTubeAuthError,
  isYouTubePermissionError,
  isYouTubeApiDisabledError,
  formatDurationSeconds,
  formatCompactCount,
  formatFileSize,
  type YouTubeChannelInfo,
  type YouTubeVideoItem,
  type YouTubePlaylistItem,
  type YouTubeCommentItem,
  type YouTubePrivacyStatus,
  type IngestedGamerInterests,
} from '../lib/youtube';

interface YouTubeTabProps {
  user: User | AppUser | null;
  onNotify?: (message: string) => void;
  onOpenCrossPost?: () => void;
}

type StudioSubView = 'videos' | 'analytics' | 'playlists' | 'interests';
type SortOption = 'newest' | 'views' | 'likes';

const PRIVACY_META: Record<
  YouTubePrivacyStatus,
  { label: string; badgeClass: string; icon: React.ElementType }
> = {
  public: {
    label: 'Public',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    icon: Globe,
  },
  unlisted: {
    label: 'Unlisted',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: Link2,
  },
  private: {
    label: 'Private',
    badgeClass: 'bg-slate-800/80 text-slate-300 border-slate-700',
    icon: Lock,
  },
};

const GoogleSignInButton: React.FC<{
  onClick: () => void;
  loading: boolean;
  label?: string;
}> = ({ onClick, loading, label = 'Sign in with Google' }) => (
  <button
    id="btn-youtube-google-signin"
    type="button"
    onClick={onClick}
    disabled={loading}
    className="inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-md bg-white hover:bg-slate-50 active:bg-slate-100 text-[#1f1f1f] border border-[#747775] font-sans text-sm font-medium shadow-sm transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
  >
    {loading ? (
      <RefreshCw size={18} className="animate-spin text-slate-600" aria-hidden="true" />
    ) : (
      <svg
        version="1.1"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="w-[18px] h-[18px] shrink-0 block"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
        <path fill="none" d="M0 0h48v48H0z" />
      </svg>
    )}
    <span>{loading ? 'Connecting...' : label}</span>
  </button>
);

export const YouTubeTab: React.FC<YouTubeTabProps> = ({
  user,
  onNotify,
  onOpenCrossPost,
}) => {
  const [subView, setSubView] = useState<StudioSubView>('videos');
  const [accessToken, setAccessToken] = useState<string | null>(() => getCachedYouTubeToken());
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [channel, setChannel] = useState<YouTubeChannelInfo | null>(null);
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [playlists, setPlaylists] = useState<YouTubePlaylistItem[]>([]);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<'auth' | 'scope' | 'api_disabled' | 'generic' | null>(null);

  // Gamer Interests auto-ingestion & Game Tracker sync
  const [interests, setInterests] = useState<IngestedGamerInterests | null>(null);
  const [interestsLoading, setInterestsLoading] = useState(false);
  const [interestsError, setInterestsError] = useState<string | null>(null);
  const [trackedGameTitles, setTrackedGameTitles] = useState<Set<string>>(new Set());
  const [syncingGameTitle, setSyncingGameTitle] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const isMountedRef = useRef(true);
  const latestVideosRef = useRef<YouTubeVideoItem[]>([]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 'shorts' | 'videos'>('all');
  const [privacyFilter, setPrivacyFilter] = useState<'all' | YouTubePrivacyStatus>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  // Upload modal & explicit confirmation step
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadTagsInput, setUploadTagsInput] = useState('');
  const [uploadGameHint, setUploadGameHint] = useState('');
  const [uploadPrivacy, setUploadPrivacy] = useState<YouTubePrivacyStatus>('unlisted');
  const [uploadConfirmStep, setUploadConfirmStep] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isGeneratingMeta, setIsGeneratingMeta] = useState(false);

  // Edit / Visibility / Thumbnail / AI Meta modal
  const thumbInputRef = useRef<HTMLInputElement | null>(null);
  const [editingVideo, setEditingVideo] = useState<YouTubeVideoItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTagsInput, setEditTagsInput] = useState('');
  const [editGameHint, setEditGameHint] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<YouTubePrivacyStatus>('unlisted');
  const [editThumbnailFile, setEditThumbnailFile] = useState<File | null>(null);
  const [editConfirmStep, setEditConfirmStep] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isGeneratingEditMeta, setIsGeneratingEditMeta] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete confirmation modal
  const [videoToDelete, setVideoToDelete] = useState<YouTubeVideoItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Playlist modals
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [newPlaylistDescription, setNewPlaylistDescription] = useState('');
  const [newPlaylistPrivacy, setNewPlaylistPrivacy] = useState<YouTubePrivacyStatus>('public');
  const [playlistConfirmStep, setPlaylistConfirmStep] = useState(false);
  const [isCreatingPlaylist, setIsCreatingPlaylist] = useState(false);
  const [playlistError, setPlaylistError] = useState<string | null>(null);

  const [videoForPlaylist, setVideoForPlaylist] = useState<YouTubeVideoItem | null>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('');
  const [isAddingToPlaylist, setIsAddingToPlaylist] = useState(false);

  // Comments modal
  const [commentsVideo, setCommentsVideo] = useState<YouTubeVideoItem | null>(null);
  const [comments, setComments] = useState<YouTubeCommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<YouTubeCommentItem | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyConfirmStep, setReplyConfirmStep] = useState(false);
  const [isPostingReply, setIsPostingReply] = useState(false);

  const applyApiError = useCallback((err: unknown, fallbackMsg: string) => {
    if (isYouTubeAuthError(err)) {
      setCachedYouTubeToken(null);
      setAccessToken(null);
      setErrorKind('auth');
      setError('Your Google session expired. Please sign in again to refresh YouTube access.');
    } else if (isYouTubePermissionError(err)) {
      setErrorKind('scope');
      setError('Your current Google sign-in does not include YouTube permissions yet. Reconnect below to grant YouTube access.');
    } else if (isYouTubeApiDisabledError(err)) {
      setErrorKind('api_disabled');
      setError('YouTube Data API v3 is not enabled yet for your Google Cloud project. Enable it in Google Cloud Console, then retry.');
    } else {
      setErrorKind('generic');
      setError(err instanceof Error ? err.message : fallbackMsg);
    }
  }, []);

  const fetchTrackedGames = useCallback(async () => {
    try {
      const res = await fetch('/api/games/library');
      if (!res.ok) return;
      const data = await res.json();
      if (!isMountedRef.current) return;
      if (Array.isArray(data)) {
        setTrackedGameTitles(
          new Set(
            data
              .map((g: { title?: unknown }) => (typeof g?.title === 'string' ? g.title.trim().toLowerCase() : ''))
              .filter(Boolean)
          )
        );
      }
    } catch {
      // Non-fatal: sync buttons will still validate against server
    }
  }, []);

  const runInterestIngestion = useCallback(
    async (channelTitle: string, videoList: YouTubeVideoItem[], announce = false) => {
      setInterestsLoading(true);
      setInterestsError(null);
      try {
        const profile = await ingestGamerInterestsFromYouTube(channelTitle, videoList);
        if (!isMountedRef.current) return;
        setInterests(profile);
        if (announce) {
          onNotify?.(
            profile.games.length > 0
              ? `Detected ${profile.games.length} game interest${profile.games.length === 1 ? '' : 's'} from ${profile.analyzedVideosCount} uploads.`
              : `Analyzed ${profile.analyzedVideosCount} uploads.`
          );
        }
      } catch (err) {
        if (!isMountedRef.current) return;
        setInterestsError(err instanceof Error ? err.message : 'Could not analyze gamer interests.');
      } finally {
        if (isMountedRef.current) setInterestsLoading(false);
      }
    },
    [onNotify]
  );

  const loadYouTubeData = useCallback(
    async (token: string) => {
      setLoading(true);
      setError(null);
      setErrorKind(null);
      try {
        const ch = await fetchMyYouTubeChannel(token);
        setChannel(ch);
        let loadedVideos: YouTubeVideoItem[] = [];
        if (ch?.uploadsPlaylistId) {
          const page = await fetchMyYouTubeVideosPage(token, ch.uploadsPlaylistId, { maxResults: 25 });
          loadedVideos = page.items;
          setVideos(page.items);
          latestVideosRef.current = page.items;
          setNextPageToken(page.nextPageToken);
        } else {
          setVideos([]);
          latestVideosRef.current = [];
          setNextPageToken(undefined);
        }
        if (ch) {
          void fetchTrackedGames();
          void runInterestIngestion(ch.title, loadedVideos, false);
        }
        try {
          const pls = await fetchMyYouTubePlaylists(token, 25);
          setPlaylists(pls);
        } catch {
          // Non-fatal: keep videos loaded even if playlists fail
        }
      } catch (err) {
        applyApiError(err, 'Unable to load YouTube channel data.');
      } finally {
        setLoading(false);
      }
    },
    [applyApiError, fetchTrackedGames, runInterestIngestion]
  );

  useEffect(() => {
    if (!accessToken || !user) return;
    let active = true;
    const syncChannel = async () => {
      try {
        const ch = await fetchMyYouTubeChannel(accessToken);
        if (!active) return;
        setChannel(ch);
        let loadedVideos: YouTubeVideoItem[] = [];
        if (ch?.uploadsPlaylistId) {
          const page = await fetchMyYouTubeVideosPage(accessToken, ch.uploadsPlaylistId, { maxResults: 25 });
          if (!active) return;
          loadedVideos = page.items;
          setVideos(page.items);
          latestVideosRef.current = page.items;
          setNextPageToken(page.nextPageToken);
        } else {
          setVideos([]);
          latestVideosRef.current = [];
          setNextPageToken(undefined);
        }
        setError(null);
        setErrorKind(null);
        if (ch && active) {
          void fetchTrackedGames();
          void runInterestIngestion(ch.title, loadedVideos, false);
        }
        try {
          const pls = await fetchMyYouTubePlaylists(accessToken, 25);
          if (active) setPlaylists(pls);
        } catch {
          // Non-fatal
        }
      } catch (err) {
        if (!active) return;
        applyApiError(err, 'Unable to load YouTube channel data.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void syncChannel();
    return () => {
      active = false;
    };
  }, [accessToken, user, applyApiError, fetchTrackedGames, runInterestIngestion]);

  const effectiveToken = user ? accessToken : null;

  const handleLoadMoreVideos = async () => {
    if (!accessToken || !channel?.uploadsPlaylistId || !nextPageToken) return;
    setLoadingMore(true);
    try {
      const page = await fetchMyYouTubeVideosPage(accessToken, channel.uploadsPlaylistId, {
        maxResults: 25,
        pageToken: nextPageToken,
      });
      const prev = latestVideosRef.current;
      const seen = new Set(prev.map((v) => v.id));
      const extras = page.items.filter((v) => !seen.has(v.id));
      const merged = [...prev, ...extras];
      latestVideosRef.current = merged;
      setVideos(merged);
      setNextPageToken(page.nextPageToken);
      if (extras.length > 0) {
        void runInterestIngestion(channel.title, merged, false);
      }
    } catch (err) {
      applyApiError(err, 'Failed to load more videos.');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRefreshPlaylists = async () => {
    if (!accessToken) return;
    setPlaylistsLoading(true);
    try {
      const pls = await fetchMyYouTubePlaylists(accessToken, 25);
      setPlaylists(pls);
    } catch (err) {
      applyApiError(err, 'Failed to refresh playlists.');
    } finally {
      setPlaylistsLoading(false);
    }
  };

  const handleConnectYouTube = async (forceConsent: boolean = false) => {
    setIsAuthenticating(true);
    setAuthNotice(null);
    setError(null);
    setErrorKind(null);
    try {
      const { accessToken: token } = await googleSignInWithYouTube(forceConsent);
      setLoading(true);
      setAccessToken(token);
      onNotify?.('Connected YouTube account.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setAuthNotice('Sign-in was cancelled before finishing. Try again when ready.');
      } else if (msg.includes('popup-blocked')) {
        setAuthNotice('Your browser blocked the sign-in popup. Please allow pop-ups and try again.');
      } else {
        setAuthNotice(msg || 'Could not connect YouTube. Please try again.');
      }
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleDisconnect = () => {
    setCachedYouTubeToken(null);
    setAccessToken(null);
    setChannel(null);
    setVideos([]);
    latestVideosRef.current = [];
    setPlaylists([]);
    setInterests(null);
    setInterestsError(null);
    setNextPageToken(undefined);
    setError(null);
    setErrorKind(null);
    onNotify?.('Disconnected YouTube session.');
  };

  const handleAddInterestToTracker = async (gameTitle: string, genre: string, topics: string[]) => {
    const key = gameTitle.trim().toLowerCase();
    if (!key || trackedGameTitles.has(key)) return;
    setSyncingGameTitle(gameTitle);
    try {
      const res = await fetch('/api/games/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: gameTitle,
          platform: 'PC / Console',
          status: 'Active Mastery',
          activeBuild: topics[0] ? `${genre} · ${topics[0]}` : `${genre} (YouTube Auto-Ingest)`,
          hoursLogged: 0,
          quickResumeStatus: 'Enabled',
        }),
      });
      if (res.ok || res.status === 409) {
        setTrackedGameTitles((prev) => new Set(prev).add(key));
        onNotify?.(
          res.status === 409
            ? `"${gameTitle}" is already in Game Tracker.`
            : `Added "${gameTitle}" to Game Tracker.`
        );
      } else {
        const data = await res.json().catch(() => ({}));
        onNotify?.(data?.error || `Could not add "${gameTitle}" to Game Tracker.`);
      }
    } catch {
      onNotify?.(`Network error adding "${gameTitle}" to Game Tracker.`);
    } finally {
      setSyncingGameTitle(null);
    }
  };

  const handleAddAllInterestsToTracker = async () => {
    if (!interests) return;
    const untracked = interests.games.filter((g) => !trackedGameTitles.has(g.title.trim().toLowerCase()));
    if (untracked.length === 0) return;
    setSyncingAll(true);
    let addedCount = 0;
    const nextTracked = new Set(trackedGameTitles);
    try {
      for (const game of untracked) {
        const res = await fetch('/api/games/library', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: game.title,
            platform: 'PC / Console',
            status: 'Active Mastery',
            activeBuild: game.topics[0] ? `${game.genre} · ${game.topics[0]}` : `${game.genre} (YouTube Auto-Ingest)`,
            hoursLogged: 0,
            quickResumeStatus: 'Enabled',
          }),
        });
        if (res.ok) {
          addedCount += 1;
          nextTracked.add(game.title.trim().toLowerCase());
        } else if (res.status === 409) {
          nextTracked.add(game.title.trim().toLowerCase());
        }
      }
      if (isMountedRef.current) {
        setTrackedGameTitles(nextTracked);
      }
      onNotify?.(
        addedCount > 0
          ? `Synced ${addedCount} new game${addedCount === 1 ? '' : 's'} to Game Tracker.`
          : 'All detected games are already in Game Tracker.'
      );
    } catch {
      onNotify?.('Failed to sync all games to Game Tracker.');
    } finally {
      if (isMountedRef.current) setSyncingAll(false);
    }
  };

  const handleSyncVideoToChronicle = async (video: YouTubeVideoItem) => {
    const docId = sanitizeRecordId(`yt_${video.id}`);
    const payload = {
      id: docId,
      timestamp_utc: video.publishedAt || new Date().toISOString(),
      event: video.privacyStatus === 'public' ? 'short_promoted_public' : 'short_uploaded',
      pipeline: 'YouTube-Studio-Sync',
      handle: channel?.customUrl?.replace(/^@/, '') || channel?.title || 'YouTube',
      game: 'General',
      youtube_video_id: video.id.slice(0, 32),
      youtube_url: video.watchUrl.slice(0, 240),
      privacy_status: video.privacyStatus,
      title: video.title.slice(0, 200),
      description: video.description.slice(0, 1000),
      tags: video.tags.slice(0, 15),
    };

    if (user && isCloudUser(user)) {
      try {
        await setDoc(doc(db, 'clipTelemetry', docId), {
          ...payload,
          userId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onNotify?.(`Synced "${video.title}" to Twitch Chronicle.`);
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, `clipTelemetry/${docId}`);
        } catch (logged) {
          console.warn('Chronicle sync warning:', logged);
        }
        onNotify?.(`Could not sync "${video.title}" to cloud Chronicle.`);
      }
    } else {
      try {
        const key = 'xcg_clip_telemetry_records_v1';
        const raw = localStorage.getItem(key);
        const existing = raw ? JSON.parse(raw) : [];
        const list = Array.isArray(existing) ? existing : [];
        const deduped = [payload, ...list.filter((r: { id?: string }) => r?.id !== docId)];
        localStorage.setItem(key, JSON.stringify(deduped));
        onNotify?.(`Saved "${video.title}" to local Chronicle.`);
      } catch {
        onNotify?.('Could not save video to local Chronicle.');
      }
    }
  };

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = videos.filter((v) => {
      if (formatFilter === 'shorts' && !v.isShort) return false;
      if (formatFilter === 'videos' && v.isShort) return false;
      if (privacyFilter !== 'all' && v.privacyStatus !== privacyFilter) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    if (sortBy === 'views') {
      return [...list].sort((a, b) => b.viewCount - a.viewCount);
    }
    if (sortBy === 'likes') {
      return [...list].sort((a, b) => b.likeCount - a.likeCount);
    }
    return [...list].sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  }, [videos, searchQuery, formatFilter, privacyFilter, sortBy]);

  const analytics = useMemo(() => {
    const totalLoaded = videos.length;
    const totalViews = videos.reduce((acc, v) => acc + v.viewCount, 0);
    const totalLikes = videos.reduce((acc, v) => acc + v.likeCount, 0);
    const totalComments = videos.reduce((acc, v) => acc + v.commentCount, 0);
    const avgViews = totalLoaded > 0 ? Math.round(totalViews / totalLoaded) : 0;
    const engagementRate =
      totalViews > 0 ? (((totalLikes + totalComments) / totalViews) * 100).toFixed(2) : '0.00';

    const shorts = videos.filter((v) => v.isShort);
    const longForm = videos.filter((v) => !v.isShort);
    const shortsAvgViews =
      shorts.length > 0 ? Math.round(shorts.reduce((s, v) => s + v.viewCount, 0) / shorts.length) : 0;
    const longAvgViews =
      longForm.length > 0
        ? Math.round(longForm.reduce((s, v) => s + v.viewCount, 0) / longForm.length)
        : 0;

    const topVideosChart = [...videos]
      .sort((a, b) => b.viewCount - a.viewCount)
      .slice(0, 6)
      .map((v) => ({
        name: v.title.length > 20 ? `${v.title.slice(0, 18)}…` : v.title,
        views: v.viewCount,
        likes: v.likeCount,
      }));

    const formatChart = [
      { format: 'Shorts (≤60s)', count: shorts.length, avgViews: shortsAvgViews },
      { format: 'Long-Form', count: longForm.length, avgViews: longAvgViews },
    ];

    const privacyCounts = {
      public: videos.filter((v) => v.privacyStatus === 'public').length,
      unlisted: videos.filter((v) => v.privacyStatus === 'unlisted').length,
      private: videos.filter((v) => v.privacyStatus === 'private').length,
    };

    return {
      totalLoaded,
      avgViews,
      engagementRate,
      shortsCount: shorts.length,
      longCount: longForm.length,
      topVideosChart,
      formatChart,
      privacyCounts,
    };
  }, [videos]);

  // --- AI Metadata Helper (shared by Upload & Edit) ---
  const generateAiMeta = async (game: string, sourceFile: string, notes: string) => {
    const res = await fetch('/api/twitch/generate-short-metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ game: game || 'Gaming', sourceFile, notes }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.metadata) {
      throw new Error(data?.error || 'Could not generate metadata.');
    }
    return data.metadata as { title?: string; description?: string; tags?: string[] };
  };

  // --- Upload Handlers ---
  const handleOpenUpload = () => {
    setUploadFile(null);
    setUploadTitle('');
    setUploadDescription('');
    setUploadTagsInput('');
    setUploadGameHint('');
    setUploadPrivacy('unlisted');
    setUploadConfirmStep(false);
    setUploadProgress(0);
    setUploadError(null);
    setIsUploadOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] || null;
    setUploadFile(picked);
    if (picked && !uploadTitle.trim()) {
      const cleanedName = picked.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setUploadTitle(cleanedName.slice(0, 100));
    }
    setUploadError(null);
  };

  const handleGenerateUploadMetadata = async () => {
    if (!uploadGameHint.trim() && !uploadFile) {
      setUploadError('Pick a video file or enter a game name before generating metadata.');
      return;
    }
    setIsGeneratingMeta(true);
    setUploadError(null);
    try {
      const meta = await generateAiMeta(
        uploadGameHint.trim(),
        uploadFile?.name || 'highlight_clip.mp4',
        uploadDescription.trim()
      );
      if (meta.title) setUploadTitle(String(meta.title).slice(0, 100));
      if (meta.description) setUploadDescription(String(meta.description).slice(0, 5000));
      if (Array.isArray(meta.tags)) setUploadTagsInput(meta.tags.join(', '));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Metadata generation failed.');
    } finally {
      setIsGeneratingMeta(false);
    }
  };

  const handleConfirmUpload = async () => {
    if (!accessToken || !uploadFile || !uploadTitle.trim()) return;
    setIsUploading(true);
    setUploadError(null);
    setUploadProgress(0);
    const parsedTags = uploadTagsInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean)
      .slice(0, 30);

    try {
      const result = await uploadYouTubeVideo(accessToken, {
        file: uploadFile,
        title: uploadTitle.trim(),
        description: uploadDescription,
        tags: parsedTags,
        privacyStatus: uploadPrivacy,
        onProgress: setUploadProgress,
      });
      setIsUploadOpen(false);
      setUploadConfirmStep(false);
      onNotify?.(`Uploaded "${uploadTitle.trim()}" to YouTube (${result.id}).`);
      await loadYouTubeData(accessToken);
    } catch (err) {
      if (isYouTubeAuthError(err)) {
        setCachedYouTubeToken(null);
        setAccessToken(null);
      }
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setIsUploading(false);
    }
  };

  // --- Edit / AI Meta / Thumbnail Handlers ---
  const handleOpenEdit = (video: YouTubeVideoItem) => {
    setEditingVideo(video);
    setEditTitle(video.title);
    setEditDescription(video.description);
    setEditTagsInput(video.tags.join(', '));
    setEditGameHint('');
    setEditPrivacy(video.privacyStatus);
    setEditThumbnailFile(null);
    setEditConfirmStep(false);
    setEditError(null);
  };

  const handleGenerateEditMetadata = async () => {
    if (!editingVideo) return;
    setIsGeneratingEditMeta(true);
    setEditError(null);
    try {
      const meta = await generateAiMeta(
        editGameHint.trim() || 'Gaming',
        editingVideo.title,
        editDescription.trim()
      );
      if (meta.title) setEditTitle(String(meta.title).slice(0, 100));
      if (meta.description) setEditDescription(String(meta.description).slice(0, 5000));
      if (Array.isArray(meta.tags)) setEditTagsInput(meta.tags.join(', '));
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Metadata generation failed.');
    } finally {
      setIsGeneratingEditMeta(false);
    }
  };

  const handleConfirmEdit = async () => {
    if (!accessToken || !editingVideo || !editTitle.trim()) return;
    setIsSavingEdit(true);
    setEditError(null);
    const parsedTags = editTagsInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean)
      .slice(0, 30);

    try {
      await updateYouTubeVideo(accessToken, {
        videoId: editingVideo.id,
        title: editTitle.trim(),
        description: editDescription,
        tags: parsedTags,
        categoryId: editingVideo.categoryId,
        privacyStatus: editPrivacy,
      });

      let newThumbUrl = editingVideo.thumbnailUrl;
      if (editThumbnailFile) {
        try {
          const uploadedThumb = await uploadYouTubeThumbnail(
            accessToken,
            editingVideo.id,
            editThumbnailFile
          );
          if (uploadedThumb) newThumbUrl = uploadedThumb;
        } catch (thumbErr) {
          setEditError(
            `Details saved, but thumbnail upload failed: ${
              thumbErr instanceof Error ? thumbErr.message : 'Check image size (<= 2 MB JPEG/PNG).'
            }`
          );
          setVideos((prev) =>
            prev.map((v) =>
              v.id === editingVideo.id
                ? {
                    ...v,
                    title: editTitle.trim(),
                    description: editDescription,
                    tags: parsedTags,
                    privacyStatus: editPrivacy,
                  }
                : v
            )
          );
          setIsSavingEdit(false);
          return;
        }
      }

      setVideos((prev) =>
        prev.map((v) =>
          v.id === editingVideo.id
            ? {
                ...v,
                title: editTitle.trim(),
                description: editDescription,
                tags: parsedTags,
                privacyStatus: editPrivacy,
                thumbnailUrl: newThumbUrl,
              }
            : v
        )
      );
      onNotify?.(
        `Updated "${editTitle.trim()}" on YouTube (${editPrivacy}${
          editThumbnailFile ? ' + new thumbnail' : ''
        }).`
      );
      setEditingVideo(null);
      setEditConfirmStep(false);
    } catch (err) {
      if (isYouTubeAuthError(err)) {
        setCachedYouTubeToken(null);
        setAccessToken(null);
      }
      setEditError(err instanceof Error ? err.message : 'Failed to update video.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // --- Delete Handler ---
  const handleConfirmDelete = async () => {
    if (!accessToken || !videoToDelete) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteYouTubeVideo(accessToken, videoToDelete.id);
      setVideos((prev) => prev.filter((v) => v.id !== videoToDelete.id));
      onNotify?.(`Deleted "${videoToDelete.title}" from YouTube.`);
      setVideoToDelete(null);
    } catch (err) {
      if (isYouTubeAuthError(err)) {
        setCachedYouTubeToken(null);
        setAccessToken(null);
      }
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete video.');
    } finally {
      setIsDeleting(false);
    }
  };

  // --- Playlist Handlers ---
  const handleConfirmCreatePlaylist = async () => {
    if (!accessToken || !newPlaylistTitle.trim()) return;
    setIsCreatingPlaylist(true);
    setPlaylistError(null);
    try {
      const created = await createYouTubePlaylist(accessToken, {
        title: newPlaylistTitle.trim(),
        description: newPlaylistDescription.trim(),
        privacyStatus: newPlaylistPrivacy,
      });
      setPlaylists((prev) => [created, ...prev]);
      setIsCreatePlaylistOpen(false);
      setPlaylistConfirmStep(false);
      setNewPlaylistTitle('');
      setNewPlaylistDescription('');
      onNotify?.(`Created playlist "${created.title}".`);
    } catch (err) {
      setPlaylistError(err instanceof Error ? err.message : 'Failed to create playlist.');
    } finally {
      setIsCreatingPlaylist(false);
    }
  };

  const handleConfirmAddToPlaylist = async () => {
    if (!accessToken || !videoForPlaylist || !selectedPlaylistId) return;
    setIsAddingToPlaylist(true);
    try {
      await addVideoToYouTubePlaylist(accessToken, selectedPlaylistId, videoForPlaylist.id);
      const pl = playlists.find((p) => p.id === selectedPlaylistId);
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === selectedPlaylistId ? { ...p, itemCount: p.itemCount + 1 } : p
        )
      );
      onNotify?.(`Added "${videoForPlaylist.title}" to "${pl?.title || 'playlist'}".`);
      setVideoForPlaylist(null);
      setSelectedPlaylistId('');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not add video to playlist.');
    } finally {
      setIsAddingToPlaylist(false);
    }
  };

  // --- Comments Handlers ---
  const handleOpenComments = async (video: YouTubeVideoItem) => {
    if (!accessToken) return;
    setCommentsVideo(video);
    setComments([]);
    setCommentsError(null);
    setReplyTarget(null);
    setReplyText('');
    setReplyConfirmStep(false);
    setCommentsLoading(true);
    try {
      const items = await fetchYouTubeComments(accessToken, video.id, 20);
      setComments(items);
    } catch (err) {
      setCommentsError(err instanceof Error ? err.message : 'Unable to load comments for this video.');
    } finally {
      setCommentsLoading(false);
    }
  };

  const handleConfirmReply = async () => {
    if (!accessToken || !replyTarget || !replyText.trim()) return;
    setIsPostingReply(true);
    setCommentsError(null);
    try {
      await postYouTubeCommentReply(accessToken, replyTarget.id, replyText.trim());
      setComments((prev) =>
        prev.map((c) =>
          c.id === replyTarget.id ? { ...c, totalReplyCount: c.totalReplyCount + 1 } : c
        )
      );
      onNotify?.(`Posted reply to ${replyTarget.authorDisplayName}.`);
      setReplyTarget(null);
      setReplyText('');
      setReplyConfirmStep(false);
    } catch (err) {
      setCommentsError(err instanceof Error ? err.message : 'Failed to post reply.');
    } finally {
      setIsPostingReply(false);
    }
  };

  // --- Signed-Out / Disconnected Gate ---
  if (!effectiveToken) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-white flex items-center gap-2.5">
              <Youtube className="w-6 h-6 text-rose-500" />
              YouTube Studio &amp; Sync
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Connect your real YouTube channel to manage videos, Shorts, playlists, analytics, and comments.
            </p>
          </div>
          {onOpenCrossPost && (
            <button
              type="button"
              onClick={onOpenCrossPost}
              className="px-3.5 py-2 rounded-xl border border-slate-700 hover:border-cyan-500/50 text-slate-200 hover:text-white text-xs font-mono uppercase tracking-wider flex items-center gap-2 cursor-pointer w-fit"
            >
              <Share2 size={14} className="text-pink-400" />
              <span>Cross-Post Queue</span>
            </button>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-950/80 backdrop-blur-xl p-8 sm:p-10 text-center space-y-6 shadow-xl">
          <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
            <Youtube size={32} />
          </div>

          <div className="space-y-2 max-w-xl mx-auto">
            <h3 className="text-xl font-bold text-white">Connect your YouTube Channel</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Sign in with Google to view live channel analytics and uploads, organize playlists, reply to comments, upload clips/Shorts with custom thumbnails, and switch video visibility.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto text-left">
            {[
              {
                icon: BarChart3,
                title: 'Live Analytics',
                desc: 'Views, engagement rate, and Shorts vs long-form performance charts.',
              },
              {
                icon: Upload,
                title: 'Uploads & Thumbnails',
                desc: 'Resumable uploads, AI metadata optimization, and custom thumbnails.',
              },
              {
                icon: ListVideo,
                title: 'Playlists & Comments',
                desc: 'Create playlists, organize uploads, and reply to viewer comments.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5"
              >
                <item.icon size={16} className="text-cyan-400" />
                <div className="text-xs font-bold text-white">{item.title}</div>
                <p className="text-[11px] text-slate-400 leading-snug">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col items-center gap-3 pt-2">
            <GoogleSignInButton onClick={() => handleConnectYouTube(false)} loading={isAuthenticating} />
            <p className="text-[11px] font-mono text-slate-500">
              Access stays in memory for this session only and preserves your Google Drive connection.
            </p>
          </div>

          {(authNotice || error) && (
            <div className="max-w-lg mx-auto p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5 text-left">
              <AlertTriangle size={15} className="text-amber-400 shrink-0 mt-0.5" />
              <span>{authNotice || error}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Youtube className="w-6 h-6 text-rose-500" />
            YouTube Studio &amp; Sync
          </h2>
          <p className="text-xs font-mono text-slate-400 mt-1">
            Live YouTube Data API v3 · Videos, Analytics, Playlists, Comments &amp; Chronicle Sync
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenCrossPost && (
            <button
              type="button"
              onClick={onOpenCrossPost}
              className="px-3 py-2 rounded-xl border border-slate-700 hover:border-cyan-500/50 text-slate-200 hover:text-white text-xs font-mono uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 size={14} className="text-pink-400" />
              <span>Cross-Post</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => loadYouTubeData(accessToken)}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-mono uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin text-cyan-400' : ''} />
            <span>Refresh</span>
          </button>
          <button
            id="btn-youtube-open-upload"
            type="button"
            onClick={handleOpenUpload}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-rose-900/30 cursor-pointer"
          >
            <Upload size={14} />
            <span>Upload Video</span>
          </button>
          <button
            type="button"
            onClick={handleDisconnect}
            className="p-2 rounded-xl border border-slate-800 hover:border-red-500/40 text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
            title="Disconnect YouTube session"
            aria-label="Disconnect YouTube session"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>

      {/* Inline Error Banner */}
      {error && (
        <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-xs font-bold text-red-200">
                {errorKind === 'scope'
                  ? 'YouTube Permission Required'
                  : errorKind === 'api_disabled'
                    ? 'YouTube Data API v3 Disabled'
                    : 'YouTube Sync Issue'}
              </div>
              <p className="text-xs text-red-200/80">{error}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {errorKind === 'scope' || errorKind === 'auth' ? (
              <button
                type="button"
                onClick={() => handleConnectYouTube(true)}
                className="px-3.5 py-2 rounded-xl bg-white text-slate-950 text-xs font-bold cursor-pointer hover:bg-slate-200"
              >
                Reconnect &amp; Grant Access
              </button>
            ) : (
              <button
                type="button"
                onClick={() => loadYouTubeData(accessToken)}
                className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-mono cursor-pointer hover:bg-slate-800"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {/* Channel Summary Card */}
      {loading && !channel ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-6 animate-pulse flex flex-col sm:flex-row items-center gap-5">
          <div className="w-16 h-16 rounded-full bg-slate-800 shrink-0" />
          <div className="space-y-2 flex-1 w-full">
            <div className="h-5 w-48 bg-slate-800 rounded" />
            <div className="h-3 w-72 bg-slate-800/70 rounded" />
          </div>
        </div>
      ) : channel ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            {channel.thumbnailUrl ? (
              <img
                src={channel.thumbnailUrl}
                alt={channel.title}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full border-2 border-rose-500/40 object-cover shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                <Youtube size={28} />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold text-white truncate">{channel.title}</h3>
                {channel.customUrl && (
                  <span className="text-xs font-mono text-rose-400">{channel.customUrl}</span>
                )}
                <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  <CheckCircle2 size={10} /> LIVE
                </span>
              </div>
              {channel.description && (
                <p className="text-xs text-slate-400 line-clamp-1 mt-1 max-w-2xl">
                  {channel.description}
                </p>
              )}
              <a
                href={`https://www.youtube.com/channel/${encodeURIComponent(channel.id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-400 hover:text-cyan-300 mt-1.5"
              >
                Open Channel <ExternalLink size={11} />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 shrink-0 border-t md:border-t-0 md:border-l border-slate-800/80 pt-4 md:pt-0 md:pl-6">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
                Subscribers
              </div>
              <div className="text-xl font-black text-white mt-0.5">
                {channel.hiddenSubscriberCount
                  ? 'Hidden'
                  : formatCompactCount(channel.subscriberCount)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
                Total Views
              </div>
              <div className="text-xl font-black text-white mt-0.5">
                {formatCompactCount(channel.viewCount)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
                Videos
              </div>
              <div className="text-xl font-black text-white mt-0.5">
                {formatCompactCount(channel.videoCount)}
              </div>
            </div>
          </div>
        </div>
      ) : !error ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-6 text-center space-y-2">
          <div className="text-sm font-bold text-white">No YouTube channel found for this Google account</div>
          <p className="text-xs text-slate-400">
            Create a YouTube channel on this account or reconnect with a different Google account that owns your channel.
          </p>
          <button
            type="button"
            onClick={() => handleConnectYouTube(true)}
            className="mt-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-mono cursor-pointer"
          >
            Switch Google Account
          </button>
        </div>
      ) : null}

      {/* Auto-Ingested Gamer Interests Summary Strip */}
      {channel && (interestsLoading || interests) && subView !== 'interests' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-slate-900/50 border border-slate-800/90">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center text-cyan-400 shrink-0">
              <Gamepad2 size={16} />
            </div>
            <div className="min-w-0">
              {interestsLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <RefreshCw size={12} className="animate-spin text-cyan-400" />
                  <span>Ingesting gamer interests from your uploads...</span>
                </div>
              ) : interests && interests.games.length > 0 ? (
                <div className="text-xs text-slate-200 truncate">
                  <span className="font-mono uppercase tracking-wider text-slate-400 mr-2">
                    Detected Interests:
                  </span>
                  <span className="font-semibold text-white">
                    {interests.games
                      .slice(0, 4)
                      .map((g) => g.title)
                      .join(', ')}
                  </span>
                  {interests.games.length > 4 && (
                    <span className="text-slate-400 ml-1">+{interests.games.length - 4} more</span>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-400 truncate">
                  {interests?.summary || 'No gamer interests detected from current uploads.'}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubView('interests')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-mono uppercase tracking-wider cursor-pointer shrink-0 w-fit transition-colors"
          >
            View Interests
          </button>
        </div>
      )}

      {/* Sub-view Switcher */}
      {channel && (
        <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3 overflow-x-auto">
          {[
            { id: 'videos' as const, label: `Videos & Shorts (${videos.length})`, icon: Film },
            {
              id: 'interests' as const,
              label: `Gamer Interests${interests ? ` (${interests.games.length})` : ''}`,
              icon: Gamepad2,
            },
            { id: 'analytics' as const, label: 'Analytics', icon: BarChart3 },
            { id: 'playlists' as const, label: `Playlists (${playlists.length})`, icon: ListVideo },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`px-4 py-2 rounded-xl text-xs font-mono uppercase tracking-wider inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
                    : 'text-slate-400 hover:text-white border border-transparent hover:bg-slate-900/60'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* --- SUB-VIEW: VIDEOS & SHORTS --- */}
      {channel && subView === 'videos' && (
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
            <div className="relative flex-1 max-w-md">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search titles, descriptions, or tags..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 pl-9 pr-3 text-xs text-white focus:outline-none focus:border-cyan-500/60"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={formatFilter}
                onChange={(e) => setFormatFilter(e.target.value as 'all' | 'shorts' | 'videos')}
                aria-label="Filter by video format"
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60 cursor-pointer"
              >
                <option value="all">All Formats ({videos.length})</option>
                <option value="shorts">Shorts ({analytics.shortsCount})</option>
                <option value="videos">Long-Form ({analytics.longCount})</option>
              </select>

              <select
                value={privacyFilter}
                onChange={(e) => setPrivacyFilter(e.target.value as 'all' | YouTubePrivacyStatus)}
                aria-label="Filter by visibility"
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60 cursor-pointer"
              >
                <option value="all">All Visibility</option>
                <option value="public">Public ({analytics.privacyCounts.public})</option>
                <option value="unlisted">Unlisted ({analytics.privacyCounts.unlisted})</option>
                <option value="private">Private ({analytics.privacyCounts.private})</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort videos"
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60 cursor-pointer"
              >
                <option value="newest">Newest</option>
                <option value="views">Most Views</option>
                <option value="likes">Most Likes</option>
              </select>
            </div>
          </div>

          {loading && videos.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl border border-slate-800 bg-slate-950/60 overflow-hidden animate-pulse"
                >
                  <div className="aspect-video bg-slate-800/80" />
                  <div className="p-4 space-y-2">
                    <div className="h-4 w-3/4 bg-slate-800 rounded" />
                    <div className="h-3 w-1/2 bg-slate-800/60 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredVideos.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-10 text-center space-y-3">
              <Film size={28} className="text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-white">
                {videos.length === 0
                  ? 'No videos uploaded to this channel yet'
                  : 'No videos match your current filters'}
              </div>
              <p className="text-xs text-slate-400">
                {videos.length === 0
                  ? 'Upload your first clip or Short directly from Buddy using the Upload Video button.'
                  : 'Try clearing the search box or switching format/visibility filters.'}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredVideos.map((video) => {
                  const pMeta = PRIVACY_META[video.privacyStatus] || PRIVACY_META.private;
                  const PrivacyIcon = pMeta.icon;
                  return (
                    <div
                      key={video.id}
                      className="rounded-2xl border border-slate-800 bg-slate-950/80 hover:border-slate-700 overflow-hidden flex flex-col transition-colors"
                    >
                      <div className="relative aspect-video bg-slate-900 overflow-hidden">
                        {video.thumbnailUrl ? (
                          <img
                            src={video.thumbnailUrl}
                            alt={video.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-600">
                            <Clapperboard size={32} />
                          </div>
                        )}

                        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                          {video.isShort && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-600/95 text-white text-[10px] font-mono font-bold uppercase">
                              Short
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold backdrop-blur-sm ${pMeta.badgeClass}`}
                          >
                            <PrivacyIcon size={10} />
                            {pMeta.label}
                          </span>
                        </div>

                        {video.durationSeconds > 0 && (
                          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono">
                            {formatDurationSeconds(video.durationSeconds)}
                          </span>
                        )}
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2">
                          <h4 className="text-sm font-bold text-white line-clamp-2 leading-snug">
                            {video.title}
                          </h4>
                          <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Eye size={12} /> {formatCompactCount(video.viewCount)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <ThumbsUp size={12} /> {formatCompactCount(video.likeCount)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleOpenComments(video)}
                              className="inline-flex items-center gap-1 hover:text-cyan-400 cursor-pointer"
                              title="View & reply to comments"
                            >
                              <MessageSquare size={12} /> {formatCompactCount(video.commentCount)}
                            </button>
                          </div>
                          {video.publishedAt && (
                            <div className="text-[10px] font-mono text-slate-500">
                              {new Date(video.publishedAt).toLocaleDateString()}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-800/80">
                          <a
                            href={video.watchUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-mono text-cyan-400 hover:text-cyan-300"
                          >
                            <span>Watch</span>
                            <ExternalLink size={12} />
                          </a>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleSyncVideoToChronicle(video)}
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-cyan-300 cursor-pointer"
                              title="Sync to Twitch Chronicle"
                              aria-label={`Sync ${video.title} to Chronicle`}
                            >
                              <Share2 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setVideoForPlaylist(video);
                                setSelectedPlaylistId(playlists[0]?.id || '');
                              }}
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-emerald-300 cursor-pointer"
                              title="Add to playlist"
                              aria-label={`Add ${video.title} to playlist`}
                            >
                              <FolderPlus size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(video)}
                              className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil size={11} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setVideoToDelete(video);
                                setDeleteError(null);
                              }}
                              className="p-1.5 rounded-lg bg-slate-900 hover:bg-red-500/15 border border-slate-700 hover:border-red-500/40 text-slate-400 hover:text-red-400 cursor-pointer"
                              aria-label={`Delete ${video.title}`}
                              title="Delete video from YouTube"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {nextPageToken && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={handleLoadMoreVideos}
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {loadingMore && <RefreshCw size={13} className="animate-spin text-cyan-400" />}
                    <span>{loadingMore ? 'Loading more...' : 'Load More Videos'}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* --- SUB-VIEW: ANALYTICS --- */}
      {channel && subView === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Avg Views / Upload', value: formatCompactCount(analytics.avgViews), sub: `Across ${analytics.totalLoaded} loaded` },
              { label: 'Engagement Rate', value: `${analytics.engagementRate}%`, sub: '(Likes + Comments) / Views' },
              { label: 'Shorts vs Long-Form', value: `${analytics.shortsCount} / ${analytics.longCount}`, sub: 'Format split' },
              { label: 'Public / Unlisted / Priv', value: `${analytics.privacyCounts.public} / ${analytics.privacyCounts.unlisted} / ${analytics.privacyCounts.private}`, sub: 'Visibility split' },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="p-4 rounded-2xl border border-slate-800 bg-slate-950/80 space-y-1"
              >
                <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
                  {kpi.label}
                </div>
                <div className="text-2xl font-black text-white">{kpi.value}</div>
                <div className="text-[11px] font-mono text-slate-400">{kpi.sub}</div>
              </div>
            ))}
          </div>

          {videos.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-10 text-center text-sm text-slate-400">
              Upload videos to unlock live performance charts.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 p-5 rounded-2xl border border-slate-800 bg-slate-950/80 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-white">Top Performing Uploads</h4>
                  <p className="text-[11px] font-mono text-slate-400">Views and likes across your top 6 loaded videos</p>
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.topVideosChart} margin={{ top: 8, right: 12, left: 0, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} angle={-15} textAnchor="end" interval={0} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#020617', borderColor: '#334155', borderRadius: 12, fontSize: 12 }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="views" name="Views" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="likes" name="Likes" fill="#22d3ee" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="p-5 rounded-2xl border border-slate-800 bg-slate-950/80 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-white">Shorts vs Long-Form</h4>
                  <p className="text-[11px] font-mono text-slate-400">Average views by video format</p>
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.formatChart} margin={{ top: 8, right: 12, left: 0, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="format" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                      <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#020617', borderColor: '#334155', borderRadius: 12, fontSize: 12 }}
                      />
                      <Bar dataKey="avgViews" name="Avg Views" fill="#a855f7" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- SUB-VIEW: PLAYLISTS --- */}
      {channel && subView === 'playlists' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">Your YouTube Playlists</h3>
              <p className="text-[11px] font-mono text-slate-400">
                Group Shorts and highlights by game or series
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshPlaylists}
                disabled={playlistsLoading}
                className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={playlistsLoading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaylistConfirmStep(false);
                  setPlaylistError(null);
                  setIsCreatePlaylistOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-mono font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} />
                <span>New Playlist</span>
              </button>
            </div>
          </div>

          {playlists.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-10 text-center space-y-2">
              <ListVideo size={28} className="text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-white">No playlists found yet</div>
              <p className="text-xs text-slate-400">Create a playlist to organize your Shorts and clips by game.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {playlists.map((pl) => {
                const pMeta = PRIVACY_META[pl.privacyStatus] || PRIVACY_META.private;
                return (
                  <div
                    key={pl.id}
                    className="rounded-2xl border border-slate-800 bg-slate-950/80 overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-video bg-slate-900">
                      {pl.thumbnailUrl ? (
                        <img src={pl.thumbnailUrl} alt={pl.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-600">
                          <ListVideo size={32} />
                        </div>
                      )}
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono">
                        {pl.itemCount} video{pl.itemCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-white truncate">{pl.title}</h4>
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-mono ${pMeta.badgeClass}`}>
                            {pMeta.label}
                          </span>
                        </div>
                        {pl.description && (
                          <p className="text-xs text-slate-400 line-clamp-2">{pl.description}</p>
                        )}
                      </div>
                      <a
                        href={pl.watchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-mono text-cyan-400 hover:text-cyan-300"
                      >
                        <span>Open Playlist</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* --- SUB-VIEW: GAMER INTERESTS --- */}
      {channel && subView === 'interests' && (
        <div className="space-y-6">
          {/* Header & Actions */}
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-slate-800/80">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Gamepad2 size={18} className="text-cyan-400" />
                  Gamer Interests Profile
                </h3>
                {interests && interests.source !== 'none' && (
                  <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    {interests.source === 'gemini' ? 'AI-Analyzed' : 'Upload Metadata'}
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                {interestsLoading && !interests
                  ? 'Analyzing your uploaded videos, tags, and descriptions...'
                  : interests?.summary || 'Connect uploads to automatically build your gamer interest profile.'}
              </p>
              {interests && (
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-mono text-slate-400 tabular-nums">
                  <span>{interests.analyzedVideosCount} uploads analyzed</span>
                  <span>{interests.shortsRatio}% Shorts</span>
                  <span>Updated {new Date(interests.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void runInterestIngestion(channel.title, videos, true)}
                disabled={interestsLoading || videos.length === 0}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-mono uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={interestsLoading ? 'animate-spin text-cyan-400' : ''} />
                <span>{interestsLoading ? 'Analyzing...' : 'Re-analyze Interests'}</span>
              </button>

              {interests &&
                interests.games.some((g) => !trackedGameTitles.has(g.title.trim().toLowerCase())) && (
                  <button
                    type="button"
                    onClick={() => void handleAddAllInterestsToTracker()}
                    disabled={syncingAll}
                    className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono font-bold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Plus size={14} />
                    <span>{syncingAll ? 'Syncing...' : 'Add All New Games'}</span>
                  </button>
                )}
            </div>
          </div>

          {interestsError && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center gap-2.5">
              <AlertTriangle size={15} className="text-red-400 shrink-0" />
              <span>{interestsError}</span>
            </div>
          )}

          {interestsLoading && !interests ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-pulse">
              <div className="lg:col-span-2 h-56 rounded-2xl bg-slate-900/60" />
              <div className="h-56 rounded-2xl bg-slate-900/60" />
            </div>
          ) : videos.length === 0 ? (
            <div className="py-14 px-6 rounded-2xl border border-dashed border-slate-800 bg-slate-950/50 text-center space-y-2">
              <Gamepad2 size={28} className="text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-white">No uploads found yet</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Upload gameplay clips or Shorts to your YouTube channel and your gamer interests will populate automatically here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Detected Games List */}
              <div className="lg:col-span-2 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-mono uppercase tracking-widest text-slate-400">
                    Detected Games ({interests?.games.length || 0})
                  </h4>
                  {nextPageToken && (
                    <button
                      type="button"
                      onClick={() => void handleLoadMoreVideos()}
                      disabled={loadingMore}
                      className="text-xs font-mono text-cyan-400 hover:text-cyan-300 cursor-pointer disabled:opacity-50"
                    >
                      {loadingMore ? 'Loading more...' : 'Scan more uploads'}
                    </button>
                  )}
                </div>

                {!interests || interests.games.length === 0 ? (
                  <div className="py-10 px-5 rounded-xl bg-slate-900/40 border border-slate-800/80 text-center space-y-1.5">
                    <div className="text-sm font-semibold text-white">No specific game titles detected</div>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      Include game names in your video titles, descriptions, or tags and click Re-analyze Interests to sync them with Game Tracker.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80 border-t border-b border-slate-800/80">
                    {interests.games.map((game) => {
                      const isTracked = trackedGameTitles.has(game.title.trim().toLowerCase());
                      const isSyncing = syncingGameTitle === game.title;
                      return (
                        <div
                          key={game.title}
                          className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                              <span className="text-base font-bold text-white">{game.title}</span>
                              <span className="text-xs font-mono text-slate-400">{game.genre}</span>
                              <span className="text-[11px] font-mono text-slate-500">
                                · {game.confidence} confidence
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-slate-400 tabular-nums">
                              <span>
                                {game.videoCount} upload{game.videoCount === 1 ? '' : 's'}
                              </span>
                              <span>{formatCompactCount(game.totalViews)} views</span>
                              {game.topics.length > 0 && (
                                <span className="text-slate-500 truncate max-w-xs">
                                  {game.topics.slice(0, 3).join(' · ')}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isTracked ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-400">
                                <Check size={14} />
                                <span>Tracked</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleAddInterestToTracker(game.title, game.genre, game.topics)}
                                disabled={isSyncing || syncingAll}
                                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 text-cyan-300 text-xs font-mono font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                <Plus size={13} />
                                <span>{isSyncing ? 'Adding...' : 'Add to Game Tracker'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Genres & Topics Column */}
              <div className="space-y-8">
                <div className="space-y-3.5">
                  <h4 className="text-xs font-mono uppercase tracking-widest text-slate-400">
                    Genre Breakdown
                  </h4>
                  {interests && interests.genres.length > 0 ? (
                    <div className="space-y-3">
                      {interests.genres.map((genre) => (
                        <div key={genre.name} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-200 font-medium">{genre.name}</span>
                            <span className="font-mono text-slate-400 tabular-nums">
                              {genre.sharePercent}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-cyan-500 transition-all duration-300"
                              style={{ width: `${Math.max(4, Math.min(100, genre.sharePercent))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Genre shares appear once games are recognized in your uploads.
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-mono uppercase tracking-widest text-slate-400">
                    Recurring Topics &amp; Tags
                  </h4>
                  {interests && interests.topics.length > 0 ? (
                    <div className="divide-y divide-slate-800/60 border-t border-b border-slate-800/60">
                      {interests.topics.slice(0, 10).map((topic) => (
                        <div
                          key={topic.label}
                          className="py-2 flex items-center justify-between text-xs"
                        >
                          <span className="text-slate-300 truncate pr-3">{topic.label}</span>
                          <span className="font-mono text-slate-500 tabular-nums shrink-0">
                            {topic.count}x
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      No recurring tags or hashtags found across your uploaded videos yet.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* --- Upload Video Modal --- */}
      <AnimatePresence>
        {isUploadOpen && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isUploading && setIsUploadOpen(false)}
              className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Upload Video to YouTube"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden z-10"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Upload size={16} className="text-rose-400" />
                  {uploadConfirmStep ? 'Confirm YouTube Upload' : 'Upload Clip or Short to YouTube'}
                </h3>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => setIsUploadOpen(false)}
                  className="p-1 text-slate-400 hover:text-white cursor-pointer disabled:opacity-40"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                {!uploadConfirmStep ? (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-xs font-mono text-slate-300 uppercase">Video File</label>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="video/mp4,video/quicktime,video/webm,video/*"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full p-4 rounded-xl border border-dashed border-slate-700 hover:border-rose-500/60 bg-slate-900/50 text-center cursor-pointer transition-colors"
                      >
                        {uploadFile ? (
                          <div className="space-y-0.5">
                            <div className="text-xs font-bold text-white truncate">{uploadFile.name}</div>
                            <div className="text-[11px] font-mono text-slate-400">
                              {formatFileSize(uploadFile.size)} · Click to change file
                            </div>
                          </div>
                        ) : (
                          <div className="text-xs text-slate-400">
                            Click to choose an MP4, MOV, or WebM video file
                          </div>
                        )}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={uploadGameHint}
                        onChange={(e) => setUploadGameHint(e.target.value)}
                        placeholder="Game (e.g. Marvel Rivals)"
                        className="sm:col-span-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60"
                      />
                      <button
                        type="button"
                        onClick={handleGenerateUploadMetadata}
                        disabled={isGeneratingMeta}
                        className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isGeneratingMeta ? <RefreshCw size={12} className="animate-spin" /> : <Sparkles size={12} />}
                        <span>AI Meta</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-mono text-slate-300 uppercase">Title</label>
                      <input
                        type="text"
                        maxLength={100}
                        value={uploadTitle}
                        onChange={(e) => setUploadTitle(e.target.value)}
                        placeholder="Catchy title (#Shorts for vertical clips)"
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-mono text-slate-300 uppercase">Description</label>
                      <textarea
                        rows={3}
                        maxLength={5000}
                        value={uploadDescription}
                        onChange={(e) => setUploadDescription(e.target.value)}
                        placeholder="Description and hashtags..."
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60 resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-mono text-slate-300 uppercase">Tags (comma-separated)</label>
                        <input
                          type="text"
                          value={uploadTagsInput}
                          onChange={(e) => setUploadTagsInput(e.target.value)}
                          placeholder="Gaming, Shorts, Highlights"
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-mono text-slate-300 uppercase">Visibility</label>
                        <select
                          value={uploadPrivacy}
                          onChange={(e) => setUploadPrivacy(e.target.value as YouTubePrivacyStatus)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60 cursor-pointer"
                        >
                          <option value="unlisted">Unlisted (recommended)</option>
                          <option value="private">Private</option>
                          <option value="public">Public</option>
                        </select>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Channel</span>
                        <span className="text-white font-semibold truncate">{channel?.title}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">File</span>
                        <span className="text-white font-mono truncate">
                          {uploadFile?.name} ({uploadFile ? formatFileSize(uploadFile.size) : ''})
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Title</span>
                        <span className="text-white font-semibold truncate">{uploadTitle}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Visibility</span>
                        <span className="text-amber-300 font-mono uppercase">{uploadPrivacy}</span>
                      </div>
                    </div>

                    {isUploading && (
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-[11px] font-mono text-slate-300">
                          <span>Uploading to YouTube...</span>
                          <span>{uploadProgress}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div className="h-full bg-rose-500 transition-all duration-200" style={{ width: `${uploadProgress}%` }} />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {uploadError && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs">
                    {uploadError}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-800 bg-slate-900/40">
                {!uploadConfirmStep ? (
                  <>
                    <button type="button" onClick={() => setIsUploadOpen(false)} className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer">
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!uploadFile || !uploadTitle.trim()}
                      onClick={() => {
                        setUploadError(null);
                        setUploadConfirmStep(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-mono font-bold cursor-pointer disabled:opacity-40"
                    >
                      Review &amp; Upload
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={isUploading} onClick={() => setUploadConfirmStep(false)} className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer">
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={handleConfirmUpload}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-mono font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      {isUploading && <RefreshCw size={12} className="animate-spin" />}
                      <span>{isUploading ? 'Uploading...' : 'Confirm Upload'}</span>
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- Edit / AI Meta / Custom Thumbnail Modal --- */}
      <AnimatePresence>
        {editingVideo && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isSavingEdit && setEditingVideo(null)}
              className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Edit YouTube Video"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden z-10"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Pencil size={15} className="text-cyan-400" />
                  {editConfirmStep ? 'Confirm YouTube Changes' : 'Edit Video Details & Thumbnail'}
                </h3>
                <button
                  type="button"
                  disabled={isSavingEdit}
                  onClick={() => setEditingVideo(null)}
                  className="p-1 text-slate-400 hover:text-white cursor-pointer disabled:opacity-40"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                {!editConfirmStep ? (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={editGameHint}
                        onChange={(e) => setEditGameHint(e.target.value)}
                        placeholder="Game hint for AI rewrite"
                        className="sm:col-span-2 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60"
                      />
                      <button
                        type="button"
                        onClick={handleGenerateEditMetadata}
                        disabled={isGeneratingEditMeta}
                        className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isGeneratingEditMeta ? <RefreshCw size={12} className="animate-spin" /> : <Sparkles size={12} />}
                        <span>AI Rewrite</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-mono text-slate-300 uppercase">Title</label>
                      <input
                        type="text"
                        maxLength={100}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-mono text-slate-300 uppercase">Description</label>
                      <textarea
                        rows={4}
                        maxLength={5000}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60 resize-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-mono text-slate-300 uppercase">Tags</label>
                        <input
                          type="text"
                          value={editTagsInput}
                          onChange={(e) => setEditTagsInput(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-mono text-slate-300 uppercase">Visibility</label>
                        <select
                          value={editPrivacy}
                          onChange={(e) => setEditPrivacy(e.target.value as YouTubePrivacyStatus)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60 cursor-pointer"
                        >
                          <option value="public">Public</option>
                          <option value="unlisted">Unlisted</option>
                          <option value="private">Private</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-mono text-slate-300 uppercase">Custom Thumbnail (Optional, JPEG/PNG ≤ 2 MB)</label>
                      <input
                        ref={thumbInputRef}
                        type="file"
                        accept="image/jpeg,image/png"
                        onChange={(e) => setEditThumbnailFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => thumbInputRef.current?.click()}
                        className="w-full px-3 py-2.5 rounded-xl border border-dashed border-slate-700 hover:border-cyan-500/60 bg-slate-900/50 text-xs text-slate-300 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <ImageIcon size={14} className="text-cyan-400" />
                        <span className="truncate">
                          {editThumbnailFile
                            ? `${editThumbnailFile.name} (${formatFileSize(editThumbnailFile.size)})`
                            : 'Choose custom thumbnail image'}
                        </span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3 text-xs">
                    <p className="text-slate-300">
                      Apply these updates on YouTube for <span className="font-mono text-white">{editingVideo.id}</span>?
                    </p>
                    <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Title</span>
                        <span className="text-white font-semibold truncate">{editTitle}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Visibility</span>
                        <span className="font-mono text-amber-300 uppercase">
                          {editingVideo.privacyStatus} &rarr; {editPrivacy}
                        </span>
                      </div>
                      {editThumbnailFile && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Thumbnail</span>
                          <span className="text-cyan-300 font-mono truncate">{editThumbnailFile.name}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {editError && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs">
                    {editError}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-800 bg-slate-900/40">
                {!editConfirmStep ? (
                  <>
                    <button type="button" onClick={() => setEditingVideo(null)} className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer">
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!editTitle.trim()}
                      onClick={() => setEditConfirmStep(true)}
                      className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono font-bold cursor-pointer disabled:opacity-40"
                    >
                      Review Changes
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={isSavingEdit} onClick={() => setEditConfirmStep(false)} className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer">
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={isSavingEdit}
                      onClick={handleConfirmEdit}
                      className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      {isSavingEdit && <RefreshCw size={12} className="animate-spin" />}
                      <span>{isSavingEdit ? 'Saving...' : 'Confirm Update'}</span>
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- Delete Confirmation Modal --- */}
      <AnimatePresence>
        {videoToDelete && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isDeleting && setVideoToDelete(null)}
              className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Delete YouTube Video"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative w-full max-w-md rounded-2xl border border-red-500/40 bg-slate-950 shadow-2xl overflow-hidden z-10"
            >
              <div className="p-5 space-y-3">
                <div className="flex items-center gap-2.5 text-red-400 font-bold text-sm">
                  <AlertTriangle size={18} />
                  <span>Permanently delete video from YouTube?</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  You are about to permanently delete{' '}
                  <strong className="text-white">"{videoToDelete.title}"</strong> (
                  <span className="font-mono">{videoToDelete.id}</span>) from your YouTube channel. This cannot be undone.
                </p>
                {deleteError && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs">
                    {deleteError}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-800 bg-slate-900/40">
                <button type="button" disabled={isDeleting} onClick={() => setVideoToDelete(null)} className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-mono font-bold cursor-pointer inline-flex items-center gap-1.5"
                >
                  {isDeleting && <RefreshCw size={12} className="animate-spin" />}
                  <span>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- Create Playlist Modal --- */}
      <AnimatePresence>
        {isCreatePlaylistOpen && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isCreatingPlaylist && setIsCreatePlaylistOpen(false)}
              className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Create YouTube Playlist"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden z-10"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ListVideo size={16} className="text-rose-400" />
                  {playlistConfirmStep ? 'Confirm Playlist Creation' : 'New YouTube Playlist'}
                </h3>
                <button type="button" onClick={() => setIsCreatePlaylistOpen(false)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                  <X size={18} />
                </button>
              </div>
              <div className="p-5 space-y-4">
                {!playlistConfirmStep ? (
                  <>
                    <input
                      type="text"
                      maxLength={150}
                      value={newPlaylistTitle}
                      onChange={(e) => setNewPlaylistTitle(e.target.value)}
                      placeholder="Playlist title (e.g. Marvel Rivals Shorts)"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60"
                    />
                    <textarea
                      rows={3}
                      value={newPlaylistDescription}
                      onChange={(e) => setNewPlaylistDescription(e.target.value)}
                      placeholder="Optional description..."
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60 resize-none"
                    />
                    <select
                      value={newPlaylistPrivacy}
                      onChange={(e) => setNewPlaylistPrivacy(e.target.value as YouTubePrivacyStatus)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white cursor-pointer"
                    >
                      <option value="public">Public</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="private">Private</option>
                    </select>
                  </>
                ) : (
                  <p className="text-xs text-slate-300">
                    Create <strong className="text-white">{newPlaylistPrivacy}</strong> playlist{' '}
                    <strong className="text-white">"{newPlaylistTitle}"</strong> on your YouTube channel?
                  </p>
                )}
                {playlistError && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs">{playlistError}</div>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-800 bg-slate-900/40">
                {!playlistConfirmStep ? (
                  <>
                    <button type="button" onClick={() => setIsCreatePlaylistOpen(false)} className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer">
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!newPlaylistTitle.trim()}
                      onClick={() => setPlaylistConfirmStep(true)}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-mono font-bold cursor-pointer disabled:opacity-40"
                    >
                      Review
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" disabled={isCreatingPlaylist} onClick={() => setPlaylistConfirmStep(false)} className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer">
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={isCreatingPlaylist}
                      onClick={handleConfirmCreatePlaylist}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-mono font-bold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      {isCreatingPlaylist && <RefreshCw size={12} className="animate-spin" />}
                      <span>{isCreatingPlaylist ? 'Creating...' : 'Confirm Create'}</span>
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- Add Video to Playlist Modal --- */}
      <AnimatePresence>
        {videoForPlaylist && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isAddingToPlaylist && setVideoForPlaylist(null)}
              className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Add Video to Playlist"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden z-10"
            >
              <div className="p-5 space-y-4">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FolderPlus size={16} className="text-emerald-400" />
                  Add to YouTube Playlist
                </h3>
                <p className="text-xs text-slate-300">
                  Add <strong className="text-white">"{videoForPlaylist.title}"</strong> to:
                </p>
                {playlists.length === 0 ? (
                  <p className="text-xs text-amber-300">No playlists yet. Create one in the Playlists tab first.</p>
                ) : (
                  <select
                    value={selectedPlaylistId}
                    onChange={(e) => setSelectedPlaylistId(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white cursor-pointer"
                  >
                    {playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.title} ({pl.itemCount})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-slate-800 bg-slate-900/40">
                <button type="button" onClick={() => setVideoForPlaylist(null)} className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selectedPlaylistId || isAddingToPlaylist}
                  onClick={handleConfirmAddToPlaylist}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold cursor-pointer disabled:opacity-40"
                >
                  {isAddingToPlaylist ? 'Adding...' : 'Confirm Add'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- Comments & Reply Modal --- */}
      <AnimatePresence>
        {commentsVideo && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isPostingReply && setCommentsVideo(null)}
              className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="YouTube Video Comments"
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden z-10"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <MessageSquare size={15} className="text-cyan-400" />
                    Comments
                  </h3>
                  <p className="text-[11px] font-mono text-slate-400 truncate">{commentsVideo.title}</p>
                </div>
                <button type="button" onClick={() => setCommentsVideo(null)} className="p-1 text-slate-400 hover:text-white cursor-pointer">
                  <X size={18} />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
                {commentsError && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
                    {commentsError}
                  </div>
                )}

                {commentsLoading ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs font-mono text-slate-400">
                    <RefreshCw size={14} className="animate-spin text-cyan-400" />
                    <span>Loading comments...</span>
                  </div>
                ) : comments.length === 0 && !commentsError ? (
                  <div className="py-8 text-center text-xs text-slate-400">No comments on this video yet.</div>
                ) : (
                  <div className="space-y-3">
                    {comments.map((c) => (
                      <div key={c.id} className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {c.authorProfileImageUrl ? (
                              <img src={c.authorProfileImageUrl} alt={c.authorDisplayName} referrerPolicy="no-referrer" className="w-6 h-6 rounded-full shrink-0" />
                            ) : (
                              <div className="w-6 h-6 rounded-full bg-slate-800 shrink-0" />
                            )}
                            <span className="text-xs font-bold text-white truncate">{c.authorDisplayName}</span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {c.publishedAt ? new Date(c.publishedAt).toLocaleDateString() : ''}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">{c.textDisplay}</p>
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                          <span className="inline-flex items-center gap-3">
                            <span className="inline-flex items-center gap-1"><ThumbsUp size={10} /> {c.likeCount}</span>
                            <span>{c.totalReplyCount} repl{c.totalReplyCount === 1 ? 'y' : 'ies'}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTarget(c);
                              setReplyText('');
                              setReplyConfirmStep(false);
                            }}
                            className="text-cyan-400 hover:underline cursor-pointer"
                          >
                            Reply
                          </button>
                        </div>

                        {replyTarget?.id === c.id && (
                          <div className="pt-2 border-t border-slate-800 space-y-2">
                            {!replyConfirmStep ? (
                              <>
                                <textarea
                                  rows={2}
                                  value={replyText}
                                  onChange={(e) => setReplyText(e.target.value)}
                                  placeholder={`Reply to ${c.authorDisplayName}...`}
                                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60 resize-none"
                                />
                                <div className="flex justify-end gap-2">
                                  <button type="button" onClick={() => setReplyTarget(null)} className="px-3 py-1 text-[11px] font-mono text-slate-400 cursor-pointer">
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!replyText.trim()}
                                    onClick={() => setReplyConfirmStep(true)}
                                    className="px-3 py-1 rounded-lg bg-cyan-500 text-slate-950 text-[11px] font-mono font-bold cursor-pointer disabled:opacity-40"
                                  >
                                    Review Reply
                                  </button>
                                </div>
                              </>
                            ) : (
                              <div className="p-3 rounded-xl bg-slate-950 border border-cyan-500/30 space-y-2 text-xs">
                                <p className="text-slate-300">
                                  Post this public reply to <strong className="text-white">{c.authorDisplayName}</strong>?
                                </p>
                                <p className="text-white italic">"{replyText}"</p>
                                <div className="flex justify-end gap-2">
                                  <button type="button" disabled={isPostingReply} onClick={() => setReplyConfirmStep(false)} className="px-3 py-1 text-[11px] font-mono text-slate-400 cursor-pointer">
                                    Back
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isPostingReply}
                                    onClick={handleConfirmReply}
                                    className="px-3 py-1 rounded-lg bg-cyan-500 text-slate-950 text-[11px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Send size={10} />
                                    <span>{isPostingReply ? 'Posting...' : 'Confirm Post'}</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
