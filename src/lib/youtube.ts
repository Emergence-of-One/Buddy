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

export async function fetchMyYouTubeVideos(
  accessToken: string,
  uploadsPlaylistId: string,
  maxResults: number = 25
): Promise<YouTubeVideoItem[]> {
  if (!uploadsPlaylistId) return [];

  const playlistUrl = `${YOUTUBE_API_BASE}/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(
    uploadsPlaylistId
  )}&maxResults=${Math.min(50, Math.max(1, maxResults))}`;

  const playlistRes = await fetch(playlistUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!playlistRes.ok) {
    const body = await playlistRes.json().catch(() => ({}));
    // An empty new channel can return 404 playlistNotFound
    const reason = (body as { error?: { errors?: Array<{ reason?: string }> } })?.error?.errors?.[0]?.reason;
    if (playlistRes.status === 404 && reason === 'playlistNotFound') {
      return [];
    }
    throw parseYouTubeErrorResponse(
      playlistRes.status,
      body,
      `Failed to list channel uploads (${playlistRes.status}).`
    );
  }

  const playlistData = await playlistRes.json();
  const videoIds: string[] = (playlistData?.items || [])
    .map((entry: { contentDetails?: { videoId?: string } }) => entry?.contentDetails?.videoId)
    .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);

  if (videoIds.length === 0) return [];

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
  return (videosData?.items || []).map(
    (v: {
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
    }) => {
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
      } as YouTubeVideoItem;
    }
  );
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
