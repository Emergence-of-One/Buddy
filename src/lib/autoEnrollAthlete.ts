import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, isCloudUser, handleFirestoreError, OperationType } from './firebase';
import { getCachedYouTubeToken, fetchMyYouTubeChannel } from './youtube';
import type { AppUser, UserSubscriptionTier } from '../types';

export interface AutoEnrollResult {
  status: 'enrolled' | 'already_exists' | 'skipped';
  clientId?: string;
  gamerTag?: string;
  enrichedFromYouTube?: boolean;
}

export function buildSelfAthleteId(uid: string): string {
  const safe = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return `self_${safe}`;
}

/**
 * Automatically enrolls the currently authorized cloud account as a real athlete
 * in `/clients/{self_<uid>}` if not already present. Never overwrites existing profiles
 * and never invents fake match metrics or activity history.
 */
export async function autoEnrollAuthorizedAccount(
  user: FirebaseUser | AppUser | null | undefined,
  options: { tier?: UserSubscriptionTier; defaultGame?: string } = {}
): Promise<AutoEnrollResult> {
  if (!user || !isCloudUser(user)) {
    return { status: 'skipped' };
  }

  const clientId = buildSelfAthleteId(user.uid);
  const clientRef = doc(db, 'clients', clientId);

  let currentOperation: OperationType = OperationType.GET;

  try {
    const existingSnap = await getDoc(clientRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      return {
        status: 'already_exists',
        clientId,
        gamerTag: typeof existingData?.gamerTag === 'string' ? existingData.gamerTag : undefined,
      };
    }

    let ytHandle: string | undefined;
    let ytTitle: string | undefined;
    let ytAvatar: string | undefined;
    let enrichedFromYouTube = false;

    const ytToken = getCachedYouTubeToken();
    if (ytToken) {
      try {
        const ch = await fetchMyYouTubeChannel(ytToken);
        if (ch) {
          ytHandle = ch.customUrl?.replace(/^@/, '').trim() || undefined;
          ytTitle = ch.title?.trim() || undefined;
          ytAvatar = ch.thumbnailUrl?.startsWith('https://') ? ch.thumbnailUrl : undefined;
          enrichedFromYouTube = true;
        }
      } catch {
        // Non-fatal: still enroll using Firebase Auth identity
      }
    }

    const email = (user.email || '').trim().slice(0, 200);
    const emailPrefix = email.includes('@') ? email.split('@')[0] : '';
    const displayName = (user.displayName || '').trim().slice(0, 100);
    const gamerTag = (ytHandle || displayName || ytTitle || emailPrefix || 'Pilot')
      .trim()
      .slice(0, 100);
    const name = (displayName || ytTitle || gamerTag).slice(0, 100);
    const photoUrl =
      ytAvatar ||
      (user.photoURL && user.photoURL.startsWith('https://') ? user.photoURL : undefined);
    const safeAvatarUrl = photoUrl && photoUrl.length <= 500 ? photoUrl : undefined;

    const game = (options.defaultGame || 'Marvel Rivals').trim().slice(0, 100);
    const tier: UserSubscriptionTier = options.tier || 'recruit';
    const joinedDate = new Date().toISOString().split('T')[0];

    const payload: Record<string, unknown> = {
      id: clientId,
      userId: user.uid,
      gamerTag,
      name,
      email,
      game,
      tier,
      status: 'on_track',
      syncEfficiency: 0,
      neuralCreditsUsed: 0,
      lastActive: 'Just now',
      churnRisk: 'low',
      coachAssessment: enrichedFromYouTube
        ? `Auto-enrolled from authorized Google & YouTube account (@${ytHandle || ytTitle}). Ready for real session and VOD tracking.`
        : 'Auto-enrolled from authorized account. Update your main game, metrics, or connect a VOD to begin tracking.',
      recommendedAction: 'Set your main game and upload or link your first VOD / YouTube highlight.',
      trainingTasksAssigned: 0,
      trainingTasksCompleted: 0,
      joinedDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (safeAvatarUrl) {
      payload.avatarUrl = safeAvatarUrl;
    }

    currentOperation = OperationType.CREATE;
    await setDoc(clientRef, payload);

    return {
      status: 'enrolled',
      clientId,
      gamerTag,
      enrichedFromYouTube,
    };
  } catch (err) {
    try {
      handleFirestoreError(err, currentOperation, `clients/${clientId}`);
    } catch (logged) {
      console.warn('Auto-enroll authorized athlete notice:', logged);
    }
    return { status: 'skipped' };
  }
}
