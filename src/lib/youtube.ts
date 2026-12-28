import {
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import { auth } from './firebase';
import {
  DRIVE_SCOPES,
  getCachedDriveToken,
  setCachedDriveToken,
} from './googleDrive';

export const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube',
];

export const COMBINED_GOOGLE_SCOPES = Array.from(
  new Set([...DRIVE_SCOPES, ...YOUTUBE_SCOPES])
);

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const YOUTUBE_UPLOAD_BASE = 'https://www.googleapis.com/upload/youtube/v3/videos';

let isSigningIn = false;

/**
 * In-memory token access (shared with Google Drive session, never stored in Web Storage).
 */
export const getCachedYouTubeToken = (): string | null => getCachedDriveToken();
export const setCachedYouTubeToken = (token: string | null): void => {
  setCachedDriveToken(token);
};

export const initYouTubeAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      const token = getCachedYouTubeToken();
      if (token) {
        if (onAuthSuccess) onAuthSuccess(user, token);
      } else if (!isSigningIn) {
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      setCachedYouTubeToken(null);
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignInWithYouTube = async (
  forceConsent: boolean = false
): Promise<{ user: User; accessToken: string }> => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: forceConsent ? 'consent select_account' : 'select_account',
  });
  COMBINED_GOOGLE_SCOPES.forEach((scope) => provider.addScope(scope));

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to retrieve OAuth access token from Google sign-in.');
    }
    setCachedYouTubeToken(credential.accessToken);
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
};

export type YouTubePrivacyStatus = 'public' | 'unlisted' | 'private';

export interface YouTubeChannelInfo {
  id: string;
  title: string;
  customUrl?: string;
  description: string;
  thumbnailUrl?: string;
  subscriberCount: number;
  hiddenSubscriberCount: boolean;
  viewCount: number;
  videoCount: number;
  uploadsPlaylistId?: string;
}

export interface YouTubeVideoItem {
  id: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnailUrl?: string;
  privacyStatus: YouTubePrivacyStatus;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  durationIso: string;
  durationSeconds: number;
  isShort: boolean;
  tags: string[];
  categoryId: string;
  watchUrl: string;
}

export class YouTubeApiError extends Error {
  status: number;
  reason?: string;

  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = 'YouTubeApiError';
    this.status = status;
    this.reason = reason;
  }
}

function parseYouTubeErrorResponse(
  status: number,
  body: unknown,
  fallback: string
): YouTubeApiError {
  const errObj = (body as { error?: { message?: string; errors?: Array<{ reason?: string }> } })?.error;
  const reason = errObj?.errors?.[0]?.reason;
  const message = errObj?.message || fallback;
  return new YouTubeApiError(message, status, reason);
}

export function isYouTubeAuthError(err: unknown): boolean {
  return err instanceof YouTubeApiError && err.status === 401;
}

export function isYouTubePermissionError(err: unknown): boolean {
  if (!(err instanceof YouTubeApiError)) return false;
  return (
    err.status === 403 &&
    (err.reason === 'insufficientPermissions' ||
      err.reason === 'forbidden' ||
      err.message.toLowerCase().includes('insufficient'))
  );
}

export function isYouTubeApiDisabledError(err: unknown): boolean {
  if (!(err instanceof YouTubeApiError)) return false;
  return (
    err.status === 403 &&
    (err.reason === 'accessNotConfigured' ||
      err.message.toLowerCase().includes('has not been used in project') ||
      err.message.toLowerCase().includes('is disabled'))
  );
}

export function parseIsoDurationSeconds(iso: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso || '');
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  return hours * 3600 + mins * 60 + secs;
}

export function formatDurationSeconds(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatCompactCount(num: number): string {
  if (!Number.isFinite(num)) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(num));
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export async function fetchMyYouTubeChannel(
  accessToken: string
): Promise<YouTubeChannelInfo | null> {
  const url = `${YOUTUBE_API_BASE}/channels?part=snippet,contentDetails,statistics&mine=true`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to fetch YouTube channel (${res.status}).`
    );
  }

  const data = await res.json();
  const item = data?.items?.[0];
  if (!item) return null;

  return {
    id: item.id,
    title: item.snippet?.title || 'Untitled Channel',
    customUrl: item.snippet?.customUrl,
    description: item.snippet?.description || '',
    thumbnailUrl:
      item.snippet?.thumbnails?.medium?.url ||
      item.snippet?.thumbnails?.default?.url,
    subscriberCount: Number(item.statistics?.subscriberCount || 0),
    hiddenSubscriberCount: Boolean(item.statistics?.hiddenSubscriberCount),
    viewCount: Number(item.statistics?.viewCount || 0),
    videoCount: Number(item.statistics?.videoCount || 0),
    uploadsPlaylistId: item.contentDetails?.relatedPlaylists?.uploads,
  };
}

interface RawYouTubeVideo {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    tags?: string[];
    categoryId?: string;
    thumbnails?: {
      maxres?: { url?: string };
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
  status?: { privacyStatus?: YouTubePrivacyStatus };
  statistics?: {
    viewCount?: string;
    likeCount?: string;
    commentCount?: string;
  };
  contentDetails?: { duration?: string };
}

function mapYouTubeVideoItem(v: RawYouTubeVideo): YouTubeVideoItem {
  const durationIso = v.contentDetails?.duration || 'PT0S';
  const durationSeconds = parseIsoDurationSeconds(durationIso);
  const isShort = durationSeconds > 0 && durationSeconds <= 61;
  return {
    id: v.id,
    title: v.snippet?.title || 'Untitled Video',
    description: v.snippet?.description || '',
    publishedAt: v.snippet?.publishedAt || '',
    thumbnailUrl:
      v.snippet?.thumbnails?.high?.url ||
      v.snippet?.thumbnails?.medium?.url ||
      v.snippet?.thumbnails?.default?.url,
    privacyStatus: v.status?.privacyStatus || 'private',
    viewCount: Number(v.statistics?.viewCount || 0),
    likeCount: Number(v.statistics?.likeCount || 0),
    commentCount: Number(v.statistics?.commentCount || 0),
    durationIso,
    durationSeconds,
    isShort,
    tags: Array.isArray(v.snippet?.tags) ? v.snippet.tags : [],
    categoryId: v.snippet?.categoryId || '20', // 20 = Gaming
    watchUrl: isShort
      ? `https://www.youtube.com/shorts/${encodeURIComponent(v.id)}`
      : `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`,
  };
}

export interface YouTubeVideosPage {
  items: YouTubeVideoItem[];
  nextPageToken?: string;
}

export async function fetchMyYouTubeVideosPage(
  accessToken: string,
  uploadsPlaylistId: string,
  options: { maxResults?: number; pageToken?: string } = {}
): Promise<YouTubeVideosPage> {
  if (!uploadsPlaylistId) return { items: [] };

  const maxResults = Math.min(50, Math.max(1, options.maxResults ?? 25));
  const params = new URLSearchParams({
    part: 'contentDetails',
    playlistId: uploadsPlaylistId,
    maxResults: String(maxResults),
  });
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const playlistRes = await fetch(`${YOUTUBE_API_BASE}/playlistItems?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!playlistRes.ok) {
    const body = await playlistRes.json().catch(() => ({}));
    const reason = (body as { error?: { errors?: Array<{ reason?: string }> } })?.error?.errors?.[0]?.reason;
    if (playlistRes.status === 404 && reason === 'playlistNotFound') {
      return { items: [] };
    }
    throw parseYouTubeErrorResponse(
      playlistRes.status,
      body,
      `Failed to list channel uploads (${playlistRes.status}).`
    );
  }

  const playlistData = await playlistRes.json();
  const nextPageToken =
    typeof playlistData?.nextPageToken === 'string' && playlistData.nextPageToken.length > 0
      ? playlistData.nextPageToken
      : undefined;

  const videoIds: string[] = (playlistData?.items || [])
    .map((entry: { contentDetails?: { videoId?: string } }) => entry?.contentDetails?.videoId)
    .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

  if (videoIds.length === 0) return { items: [], nextPageToken };

  const videosUrl = `${YOUTUBE_API_BASE}/videos?part=snippet,status,statistics,contentDetails&id=${encodeURIComponent(
    videoIds.join(',')
  )}`;

  const videosRes = await fetch(videosUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!videosRes.ok) {
    const body = await videosRes.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      videosRes.status,
      body,
      `Failed to load video details (${videosRes.status}).`
    );
  }

  const videosData = await videosRes.json();
  return {
    items: (videosData?.items || []).map((v: RawYouTubeVideo) => mapYouTubeVideoItem(v)),
    nextPageToken,
  };
}

export async function fetchMyYouTubeVideos(
  accessToken: string,
  uploadsPlaylistId: string,
  maxResults: number = 25
): Promise<YouTubeVideoItem[]> {
  const page = await fetchMyYouTubeVideosPage(accessToken, uploadsPlaylistId, { maxResults });
  return page.items;
}

export async function fetchYouTubeVideoById(
  accessToken: string,
  videoId: string
): Promise<YouTubeVideoItem | null> {
  const url = `${YOUTUBE_API_BASE}/videos?part=snippet,status,statistics,contentDetails&id=${encodeURIComponent(
    videoId
  )}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to load video ${videoId} (${res.status}).`
    );
  }
  const data = await res.json();
  const raw = data?.items?.[0] as RawYouTubeVideo | undefined;
  return raw ? mapYouTubeVideoItem(raw) : null;
}

export interface UpdateYouTubeVideoInput {
  videoId: string;
  title: string;
  description: string;
  tags: string[];
  categoryId?: string;
  privacyStatus: YouTubePrivacyStatus;
}

export async function updateYouTubeVideo(
  accessToken: string,
  input: UpdateYouTubeVideoInput
): Promise<void> {
  const url = `${YOUTUBE_API_BASE}/videos?part=snippet,status`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: input.videoId,
      snippet: {
        title: input.title.trim().slice(0, 100),
        description: input.description.slice(0, 5000),
        tags: input.tags.slice(0, 30),
        categoryId: input.categoryId || '20',
      },
      status: {
        privacyStatus: input.privacyStatus,
      },
    }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to update YouTube video (${res.status}).`
    );
  }
}

export async function deleteYouTubeVideo(
  accessToken: string,
  videoId: string
): Promise<void> {
  const url = `${YOUTUBE_API_BASE}/videos?id=${encodeURIComponent(videoId)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to delete YouTube video (${res.status}).`
    );
  }
}

export interface UploadYouTubeVideoInput {
  file: File;
  title: string;
  description: string;
  tags: string[];
  privacyStatus: YouTubePrivacyStatus;
  categoryId?: string;
  onProgress?: (percent: number) => void;
}

export async function uploadYouTubeVideo(
  accessToken: string,
  input: UploadYouTubeVideoInput
): Promise<{ id: string; watchUrl: string }> {
  const mimeType = input.file.type || 'video/mp4';

  const initRes = await fetch(
    `${YOUTUBE_UPLOAD_BASE}?uploadType=resumable&part=snippet,status`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(input.file.size),
        'X-Upload-Content-Type': mimeType,
      },
      body: JSON.stringify({
        snippet: {
          title: input.title.trim().slice(0, 100),
          description: input.description.slice(0, 5000),
          tags: input.tags.slice(0, 30),
          categoryId: input.categoryId || '20', // Gaming
        },
        status: {
          privacyStatus: input.privacyStatus,
          selfDeclaredMadeForKids: false,
        },
      }),
    }
  );

  if (!initRes.ok) {
    const body = await initRes.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      initRes.status,
      body,
      `Failed to initialize YouTube upload (${initRes.status}).`
    );
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new YouTubeApiError(
      'YouTube did not return a resumable upload URL.',
      502
    );
  }

  return await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && input.onProgress) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        input.onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (!parsed?.id) {
            reject(new YouTubeApiError('Upload finished without returning a video ID.', 502));
            return;
          }
          if (input.onProgress) input.onProgress(100);
          resolve({
            id: parsed.id,
            watchUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(parsed.id)}`,
          });
        } catch {
          reject(new YouTubeApiError('Could not parse YouTube upload response.', 502));
        }
      } else {
        let body: unknown = {};
        try {
          body = JSON.parse(xhr.responseText || '{}');
        } catch {
          // ignore
        }
        reject(
          parseYouTubeErrorResponse(
            xhr.status,
            body,
            `YouTube video upload failed (${xhr.status}).`
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(new YouTubeApiError('Network error while uploading video to YouTube.', 0));
    };

    xhr.send(input.file);
  });
}

/**
 * Upload a custom thumbnail image (JPEG/PNG <= 2 MB) for a YouTube video.
 */
export async function uploadYouTubeThumbnail(
  accessToken: string,
  videoId: string,
  imageFile: File
): Promise<string | undefined> {
  const res = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(
      videoId
    )}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': imageFile.type || 'image/jpeg',
      },
      body: imageFile,
    }
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to upload custom thumbnail (${res.status}).`
    );
  }
  const data = await res.json();
  const item = data?.items?.[0];
  return item?.high?.url || item?.medium?.url || item?.default?.url;
}

export interface YouTubePlaylistItem {
  id: string;
  title: string;
  description: string;
  privacyStatus: YouTubePrivacyStatus;
  itemCount: number;
  thumbnailUrl?: string;
  publishedAt: string;
  watchUrl: string;
}

export async function fetchMyYouTubePlaylists(
  accessToken: string,
  maxResults: number = 25
): Promise<YouTubePlaylistItem[]> {
  const url = `${YOUTUBE_API_BASE}/playlists?part=snippet,contentDetails,status&mine=true&maxResults=${Math.min(
    50,
    Math.max(1, maxResults)
  )}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to load playlists (${res.status}).`
    );
  }
  const data = await res.json();
  return (data?.items || []).map(
    (p: {
      id: string;
      snippet?: {
        title?: string;
        description?: string;
        publishedAt?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
      status?: { privacyStatus?: YouTubePrivacyStatus };
      contentDetails?: { itemCount?: number };
    }) => ({
      id: p.id,
      title: p.snippet?.title || 'Untitled Playlist',
      description: p.snippet?.description || '',
      privacyStatus: p.status?.privacyStatus || 'private',
      itemCount: Number(p.contentDetails?.itemCount || 0),
      thumbnailUrl:
        p.snippet?.thumbnails?.high?.url ||
        p.snippet?.thumbnails?.medium?.url ||
        p.snippet?.thumbnails?.default?.url,
      publishedAt: p.snippet?.publishedAt || '',
      watchUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(p.id)}`,
    })
  );
}

export async function createYouTubePlaylist(
  accessToken: string,
  input: { title: string; description: string; privacyStatus: YouTubePrivacyStatus }
): Promise<YouTubePlaylistItem> {
  const res = await fetch(`${YOUTUBE_API_BASE}/playlists?part=snippet,status`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        title: input.title.trim().slice(0, 150),
        description: input.description.slice(0, 5000),
      },
      status: {
        privacyStatus: input.privacyStatus,
      },
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to create playlist (${res.status}).`
    );
  }
  const p = await res.json();
  return {
    id: p.id,
    title: p.snippet?.title || input.title,
    description: p.snippet?.description || input.description,
    privacyStatus: p.status?.privacyStatus || input.privacyStatus,
    itemCount: 0,
    publishedAt: p.snippet?.publishedAt || new Date().toISOString(),
    watchUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(p.id)}`,
  };
}

export async function addVideoToYouTubePlaylist(
  accessToken: string,
  playlistId: string,
  videoId: string
): Promise<void> {
  const res = await fetch(`${YOUTUBE_API_BASE}/playlistItems?part=snippet`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        playlistId,
        resourceId: {
          kind: 'youtube#video',
          videoId,
        },
      },
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to add video to playlist (${res.status}).`
    );
  }
}

export interface YouTubeCommentItem {
  id: string;
  authorDisplayName: string;
  authorProfileImageUrl?: string;
  textDisplay: string;
  likeCount: number;
  publishedAt: string;
  totalReplyCount: number;
}

export async function fetchYouTubeComments(
  accessToken: string,
  videoId: string,
  maxResults: number = 20
): Promise<YouTubeCommentItem[]> {
  const url = `${YOUTUBE_API_BASE}/commentThreads?part=snippet&videoId=${encodeURIComponent(
    videoId
  )}&maxResults=${Math.min(50, Math.max(1, maxResults))}&order=time`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to load video comments (${res.status}).`
    );
  }
  const data = await res.json();
  return (data?.items || []).map(
    (item: {
      id: string;
      snippet?: {
        totalReplyCount?: number;
        topLevelComment?: {
          id?: string;
          snippet?: {
            authorDisplayName?: string;
            authorProfileImageUrl?: string;
            textOriginal?: string;
            textDisplay?: string;
            likeCount?: number;
            publishedAt?: string;
          };
        };
      };
    }) => {
      const top = item.snippet?.topLevelComment;
      const snip = top?.snippet;
      return {
        id: top?.id || item.id,
        authorDisplayName: snip?.authorDisplayName || 'YouTube Viewer',
        authorProfileImageUrl: snip?.authorProfileImageUrl,
        textDisplay: snip?.textOriginal || snip?.textDisplay || '',
        likeCount: Number(snip?.likeCount || 0),
        publishedAt: snip?.publishedAt || '',
        totalReplyCount: Number(item.snippet?.totalReplyCount || 0),
      };
    }
  );
}

export async function postYouTubeCommentReply(
  accessToken: string,
  parentId: string,
  text: string
): Promise<void> {
  const res = await fetch(`${YOUTUBE_API_BASE}/comments?part=snippet`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        parentId,
        textOriginal: text.trim().slice(0, 1000),
      },
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw parseYouTubeErrorResponse(
      res.status,
      body,
      `Failed to post comment reply (${res.status}).`
    );
  }
}

export interface IngestedGameInterest {
  title: string;
  genre: string;
  videoCount: number;
  totalViews: number;
  confidence: 'High' | 'Medium' | 'Low';
  topics: string[];
  matchedVideoIds: string[];
}

export interface IngestedGenreShare {
  name: string;
  sharePercent: number;
  videoCount: number;
}

export interface IngestedTopicInterest {
  label: string;
  count: number;
}

export interface IngestedGamerInterests {
  channelTitle: string;
  summary: string;
  source: 'gemini' | 'metadata' | 'none';
  analyzedVideosCount: number;
  shortsRatio: number;
  games: IngestedGameInterest[];
  genres: IngestedGenreShare[];
  topics: IngestedTopicInterest[];
  updatedAt: string;
}

export async function ingestGamerInterestsFromYouTube(
  channelTitle: string,
  videos: YouTubeVideoItem[]
): Promise<IngestedGamerInterests> {
  const payload = {
    channelTitle,
    videos: videos.slice(0, 50).map((v) => ({
      id: v.id,
      title: v.title,
      description: v.description.slice(0, 300),
      tags: v.tags.slice(0, 15),
      categoryId: v.categoryId || '',
      viewCount: v.viewCount,
      isShort: v.isShort,
      publishedAt: v.publishedAt,
    })),
  };

  const res = await fetch('/api/youtube/ingest-interests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.interests) {
    throw new Error(data?.error || 'Failed to analyze YouTube gamer interests.');
  }
  return data.interests as IngestedGamerInterests;
}

