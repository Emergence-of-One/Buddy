import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  setPersistence, 
  browserLocalPersistence, 
  browserSessionPersistence 
} from 'firebase/auth';
import { initializeFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true
}, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration: the client is offline.");
    }
  }
}
testConnection();

/**
 * Returns true when the user has a non-anonymous Firebase account eligible for cloud sync.
 */
export function isCloudUser(user: { uid?: string | null; isAnonymous?: boolean | null } | null | undefined): boolean {
  if (!user || !user.uid) return false;
  if (user.isAnonymous) return false;
  return !user.uid.startsWith('sandbox_') && !user.uid.startsWith('local_');
}

/**
 * Configures Firebase Auth persistence mode based on "Remember Me / Persistent Auth" preference.
 * - `browserLocalPersistence`: Keeps the user signed in across browser tab closures and restarts.
 * - `browserSessionPersistence`: Keeps the user signed in only for the active browser session/tab.
 */
export async function configureAuthPersistence(remember: boolean = true): Promise<void> {
  try {
    const targetPersistence = remember ? browserLocalPersistence : browserSessionPersistence;
    await setPersistence(auth, targetPersistence);
    try {
      localStorage.setItem('buddy_remember_auth', remember ? 'true' : 'false');
    } catch {
      // Storage access check
    }
  } catch (err) {
    console.warn("Could not configure Firebase Auth persistence:", err);
  }
}

export function isAuthPersistenceEnabled(): boolean {
  try {
    const stored = localStorage.getItem('buddy_remember_auth');
    return stored !== 'false'; // Default to true if not explicitly disabled
  } catch {
    return true;
  }
}

export function saveRememberedEmail(email: string): void {
  try {
    if (email && isAuthPersistenceEnabled()) {
      localStorage.setItem('buddy_saved_email', email);
    }
  } catch {
    // Storage access fallback
  }
}

export function getRememberedEmail(): string {
  try {
    return localStorage.getItem('buddy_saved_email') || '';
  } catch {
    return '';
  }
}

export function clearRememberedCredentials(): void {
  try {
    localStorage.removeItem('buddy_saved_email');
    localStorage.removeItem('buddy_local_pilot_session');
    sessionStorage.removeItem('buddy_local_pilot_session');
  } catch {
    // Storage access fallback
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
