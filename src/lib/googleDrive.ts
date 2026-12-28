import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  User 
} from 'firebase/auth';
import { auth } from './firebase';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.metadata.readonly'
];

// Keep OAuth access token strictly in JS memory (never persist bearer tokens in Web Storage)
const purgeLegacyStoredToken = () => {
  try {
    localStorage.removeItem('buddy_google_drive_token');
    sessionStorage.removeItem('buddy_google_drive_token');
  } catch {
    // Storage fallback
  }
};
purgeLegacyStoredToken();

let cachedAccessToken: string | null = null;
let isSigningIn = false;

// Initialize auth state listener to manage cached token
export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      const token = getCachedDriveToken();
      if (token) {
        if (onAuthSuccess) onAuthSuccess(user, token);
      } else if (!isSigningIn) {
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      setCachedDriveToken(null);
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignInWithDrive = async (): Promise<{ user: User; accessToken: string }> => {
  const provider = new GoogleAuthProvider();
  DRIVE_SCOPES.forEach(scope => provider.addScope(scope));

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to retrieve OAuth access token from Google sign-in.');
    }

    setCachedDriveToken(credential.accessToken);
    return { user: result.user, accessToken: credential.accessToken };
  } catch (error) {
    console.error('Google Drive Sign-in error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const getCachedDriveToken = (): string | null => {
  if (cachedAccessToken) return cachedAccessToken;
  try {
    const stored = sessionStorage.getItem('buddy_google_oauth_token') || localStorage.getItem('buddy_google_oauth_token');
    if (stored) {
      cachedAccessToken = stored;
      return stored;
    }
  } catch {
    // Storage fallback
  }
  return null;
};

export const setCachedDriveToken = (token: string | null) => {
  cachedAccessToken = token;
  try {
    if (token) {
      sessionStorage.setItem('buddy_google_oauth_token', token);
      localStorage.setItem('buddy_google_oauth_token', token);
    } else {
      sessionStorage.removeItem('buddy_google_oauth_token');
      localStorage.removeItem('buddy_google_oauth_token');
      localStorage.removeItem('buddy_google_drive_token');
      sessionStorage.removeItem('buddy_google_drive_token');
    }
  } catch {
    // Storage fallback
  }
};

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
  thumbnailLink?: string;
  parents?: string[];
}

export const fetchDriveFiles = async (accessToken: string, searchQuery: string = ''): Promise<DriveFileItem[]> => {
  let q = "trashed = false";
  if (searchQuery.trim()) {
    const sanitized = searchQuery.replace(/'/g, "\\'");
    q += ` and name contains '${sanitized}'`;
  }

  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,size,createdTime,modifiedTime,webViewLink,iconLink,thumbnailLink)&pageSize=50&orderBy=modifiedTime desc`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `Drive API request failed with status ${res.status}`);
  }

  const data = await res.json();
  return data.files || [];
};

export const ensureDriveFolderPath = async (
  accessToken: string,
  folderPath: string
): Promise<string | null> => {
  const segments = folderPath
    .split('/')
    .map(s => s.trim())
    .filter(Boolean);

  if (segments.length === 0) return null;

  let parentId: string | null = null;

  for (const segment of segments) {
    const escapedName = segment.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    let query = `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    if (parentId) {
      query += ` and '${parentId}' in parents`;
    } else {
      query += ` and 'root' in parents`;
    }

    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=1`;
    const searchRes = await fetch(searchUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!searchRes.ok) {
      const errData = await searchRes.json().catch(() => ({}));
      throw new Error(errData.error?.message || `Failed to search Google Drive folder "${segment}"`);
    }

    const searchData = await searchRes.json();
    if (Array.isArray(searchData.files) && searchData.files.length > 0) {
      parentId = searchData.files[0].id;
      continue;
    }

    const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: segment,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });

    if (!createRes.ok) {
      const errData = await createRes.json().catch(() => ({}));
      throw new Error(errData.error?.message || `Failed to create Google Drive folder "${segment}"`);
    }

    const createdFolder = await createRes.json();
    parentId = createdFolder.id;
  }

  return parentId;
};

export const createDriveFile = async (
  accessToken: string,
  fileName: string,
  content: string,
  mimeType: string = 'text/plain',
  parentFolderId?: string | null
): Promise<DriveFileItem> => {
  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: fileName,
    mimeType: mimeType,
  };
  if (parentFolderId) {
    metadata.parents = [parentFolderId];
  }

  const boundary = 'foo_bar_baz';
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const multipartRequestBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    `Content-Type: ${mimeType}\r\n\r\n` +
    content +
    closeDelimiter;

  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,createdTime,parents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartRequestBody,
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `Failed to create file in Google Drive`);
  }

  return await res.json();
};

export const deleteDriveFile = async (accessToken: string, fileId: string): Promise<void> => {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok && res.status !== 204) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `Failed to delete file from Google Drive`);
  }
};
