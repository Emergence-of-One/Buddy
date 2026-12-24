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
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { User } from 'firebase/auth';
import { AppUser } from '../types';
import {
  getCachedYouTubeToken,
  setCachedYouTubeToken,
  googleSignInWithYouTube,
  fetchMyYouTubeChannel,
  fetchMyYouTubeVideos,
  updateYouTubeVideo,
  uploadYouTubeVideo,
  deleteYouTubeVideo,
  isYouTubeAuthError,
  isYouTubePermissionError,
  isYouTubeApiDisabledError,
  formatDurationSeconds,
  formatCompactCount,
  formatFileSize,
  type YouTubeChannelInfo,
  type YouTubeVideoItem,
  type YouTubePrivacyStatus,
} from '../lib/youtube';

interface YouTubeTabProps {
  user: User | AppUser | null;
  onNotify?: (message: string) => void;
  onOpenCrossPost?: () => void;
}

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
  const [accessToken, setAccessToken] = useState<string | null>(() => getCachedYouTubeToken());
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [channel, setChannel] = useState<YouTubeChannelInfo | null>(null);
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<'auth' | 'scope' | 'api_disabled' | 'generic' | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 'shorts' | 'videos'>('all');
  const [privacyFilter, setPrivacyFilter] = useState<'all' | YouTubePrivacyStatus>('all');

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

  // Edit / Visibility modal & explicit confirmation step
  const [editingVideo, setEditingVideo] = useState<YouTubeVideoItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTagsInput, setEditTagsInput] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<YouTubePrivacyStatus>('unlisted');
  const [editConfirmStep, setEditConfirmStep] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete confirmation modal
  const [videoToDelete, setVideoToDelete] = useState<YouTubeVideoItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadYouTubeData = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    setErrorKind(null);
    try {
      const ch = await fetchMyYouTubeChannel(token);
      setChannel(ch);
      if (ch?.uploadsPlaylistId) {
        const list = await fetchMyYouTubeVideos(token, ch.uploadsPlaylistId, 25);
        setVideos(list);
      } else {
        setVideos([]);
      }
    } catch (err) {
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
        setError(err instanceof Error ? err.message : 'Unable to load YouTube channel data.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!accessToken || !user) return;
    let active = true;
    const syncChannel = async () => {
      try {
        const ch = await fetchMyYouTubeChannel(accessToken);
        if (!active) return;
        setChannel(ch);
        if (ch?.uploadsPlaylistId) {
          const list = await fetchMyYouTubeVideos(accessToken, ch.uploadsPlaylistId, 25);
          if (!active) return;
          setVideos(list);
        } else {
          setVideos([]);
        }
        setError(null);
        setErrorKind(null);
      } catch (err) {
        if (!active) return;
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
          setError(err instanceof Error ? err.message : 'Unable to load YouTube channel data.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void syncChannel();
    return () => {
      active = false;
    };
  }, [accessToken, user]);

  const effectiveToken = user ? accessToken : null;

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
    setError(null);
    setErrorKind(null);
    onNotify?.('Disconnected YouTube session.');
  };

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((v) => {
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
  }, [videos, searchQuery, formatFilter, privacyFilter]);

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

  const handleGenerateMetadata = async () => {
    if (!uploadGameHint.trim() && !uploadFile) {
      setUploadError('Pick a video file or enter a game name before generating metadata.');
      return;
    }
    setIsGeneratingMeta(true);
    setUploadError(null);
    try {
      const res = await fetch('/api/twitch/generate-short-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          game: uploadGameHint.trim() || 'Gaming',
          sourceFile: uploadFile?.name || 'highlight_clip.mp4',
          notes: uploadDescription.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.metadata) {
        throw new Error(data?.error || 'Could not generate metadata.');
      }
      if (data.metadata.title) setUploadTitle(String(data.metadata.title).slice(0, 100));
      if (data.metadata.description) setUploadDescription(String(data.metadata.description).slice(0, 5000));
      if (Array.isArray(data.metadata.tags)) {
        setUploadTagsInput(data.metadata.tags.join(', '));
      }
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

  const handleOpenEdit = (video: YouTubeVideoItem) => {
    setEditingVideo(video);
    setEditTitle(video.title);
    setEditDescription(video.description);
    setEditTagsInput(video.tags.join(', '));
    setEditPrivacy(video.privacyStatus);
    setEditConfirmStep(false);
    setEditError(null);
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
      onNotify?.(`Updated "${editTitle.trim()}" on YouTube (${editPrivacy}).`);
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

  // --- Signed-Out / Disconnected Gate (no mock data) ---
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
              Connect your real YouTube channel to manage videos, Shorts, visibility, and clip uploads.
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
              Sign in with Google to view your live channel stats and uploads, push new clips or Shorts directly from Buddy, and promote unlisted videos to public.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto text-left">
            {[
              {
                icon: Eye,
                title: 'Live Channel & Stats',
                desc: 'Real subscriber, view, like, and comment counts straight from YouTube.',
              },
              {
                icon: Upload,
                title: 'Direct Clip Upload',
                desc: 'Resumable MP4/MOV uploads with Shorts metadata generation and progress.',
              },
              {
                icon: Globe,
                title: 'Visibility Control',
                desc: 'Edit titles, tags, and switch unlisted Shorts to public with confirmation.',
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
              Access is kept in memory for this session only and preserves your Google Drive connection.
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
            Live YouTube Data API v3 connection · Manage videos, Shorts, visibility, and uploads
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

      {/* Filters & Search */}
      {channel && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-900/50 border border-slate-800">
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
              <option value="shorts">Shorts ({videos.filter((v) => v.isShort).length})</option>
              <option value="videos">Long-Form ({videos.filter((v) => !v.isShort).length})</option>
            </select>

            <select
              value={privacyFilter}
              onChange={(e) => setPrivacyFilter(e.target.value as 'all' | YouTubePrivacyStatus)}
              aria-label="Filter by visibility"
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60 cursor-pointer"
            >
              <option value="all">All Visibility</option>
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
            </select>
          </div>
        </div>
      )}

      {/* Video Grid */}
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
      ) : channel && filteredVideos.length === 0 ? (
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
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare size={12} /> {formatCompactCount(video.commentCount)}
                      </span>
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
                      className="inline-flex items-center gap-1.5 text-xs font-mono text-cyan-400 hover:text-cyan-300"
                    >
                      <span>Watch</span>
                      <ExternalLink size={12} />
                    </a>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(video)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer"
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
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload Video Modal (with explicit confirmation step) */}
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
                        onClick={handleGenerateMetadata}
                        disabled={isGeneratingMeta}
                        className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isGeneratingMeta ? (
                          <RefreshCw size={12} className="animate-spin" />
                        ) : (
                          <Sparkles size={12} />
                        )}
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
                        <label className="text-xs font-mono text-slate-300 uppercase">
                          Tags (comma-separated)
                        </label>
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
                          <div
                            className="h-full bg-rose-500 transition-all duration-200"
                            style={{ width: `${uploadProgress}%` }}
                          />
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
                    <button
                      type="button"
                      onClick={() => setIsUploadOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!uploadFile || !uploadTitle.trim()}
                      onClick={() => {
                        setUploadError(null);
                        setUploadConfirmStep(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-mono font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Review &amp; Upload
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => setUploadConfirmStep(false)}
                      className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer disabled:opacity-40"
                    >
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

      {/* Edit / Visibility Modal (with explicit confirmation step) */}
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
                  {editConfirmStep ? 'Confirm YouTube Changes' : 'Edit Video Details & Visibility'}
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

              <div className="p-5 space-y-4">
                {!editConfirmStep ? (
                  <>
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
                  </>
                ) : (
                  <div className="space-y-3 text-xs">
                    <p className="text-slate-300">
                      Update the following settings on YouTube for video <span className="font-mono text-white">{editingVideo.id}</span>?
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
                    <button
                      type="button"
                      onClick={() => setEditingVideo(null)}
                      className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer"
                    >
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
                    <button
                      type="button"
                      disabled={isSavingEdit}
                      onClick={() => setEditConfirmStep(false)}
                      className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer"
                    >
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

      {/* Delete Confirmation Modal */}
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
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setVideoToDelete(null)}
                  className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white cursor-pointer"
                >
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
    </div>
  );
};
