import React, { useState, useEffect, useMemo } from 'react';
import { 
  auth, 
  db,
  configureAuthPersistence, 
  saveRememberedEmail, 
  getRememberedEmail, 
  isAuthPersistenceEnabled,
  handleFirestoreError,
  OperationType
} from '../lib/firebase';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  sendPasswordResetEmail,
  signInWithPopup, 
  GoogleAuthProvider,
  GithubAuthProvider,
  updateProfile,
  signInAnonymously
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  writeBatch,
  serverTimestamp
} from 'firebase/firestore';
import { setCachedDriveToken, DRIVE_SCOPES } from '../lib/googleDrive';
import { YOUTUBE_SCOPES } from '../lib/youtube';
import { AppUser } from '../types';
import { 
  BrainCircuit, 
  Lock, 
  Mail, 
  User, 
  ShieldAlert, 
  ShieldCheck,
  ChevronRight, 
  RefreshCw,
  Sparkles,
  Zap,
  PlayCircle,
  HelpCircle,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  ArrowLeft,
  CheckCircle2,
  Info,
  Shield,
  X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Official Multi-color Google "G" Icon Component
const GoogleIcon: React.FC<{ size?: number; className?: string }> = ({ size = 18, className = '' }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 24 24" 
    className={`shrink-0 ${className}`}
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      fill="#EA4335"
    />
  </svg>
);

// Official GitHub Octocat Icon Component
const GitHubIcon: React.FC<{ size?: number; className?: string }> = ({ size = 18, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={`shrink-0 ${className}`}
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
);

interface AuthScreenProps {
  onAuthSuccess: () => void;
  onLocalAuthSuccess?: (user: AppUser) => void;
  onClose?: () => void;
}

type AuthMode = 'login' | 'register' | 'forgot_password';

const BOOTSTRAPPED_UIDS = new Set<string>();

export const AuthScreen = ({ onAuthSuccess, onLocalAuthSuccess, onClose }: AuthScreenProps) => {
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [rememberMe, setRememberMe] = useState<boolean>(() => isAuthPersistenceEnabled());
  const [email, setEmail] = useState(() => getRememberedEmail());
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  
  // Status states
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [isOperationNotAllowed, setIsOperationNotAllowed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [githubLoading, setGithubLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [showSecurityInfo, setShowSecurityInfo] = useState(false);

  // Password reset cooldown
  const [resetSentEmail, setResetSentEmail] = useState<string | null>(null);
  const [resetCooldown, setResetCooldown] = useState(0);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (resetCooldown > 0) {
      timer = setTimeout(() => setResetCooldown(prev => prev - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [resetCooldown]);

  useEffect(() => {
    if (!onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Password strength analysis
  const passwordStrength = useMemo(() => {
    if (!password) return { score: 0, label: 'Empty', color: 'bg-slate-700', text: 'text-slate-500' };
    let score = 0;
    const hasMinLen = password.length >= 8;
    const hasUpper = /[A-Z]/.test(password);
    const hasLower = /[a-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[^A-Za-z0-9]/.test(password);

    if (password.length >= 6) score += 1;
    if (hasMinLen) score += 1;
    if (hasUpper && hasLower) score += 1;
    if (hasNumber) score += 0.5;
    if (hasSpecial) score += 0.5;

    if (score < 2) return { score: 1, label: 'Weak', color: 'bg-red-500', text: 'text-red-400' };
    if (score < 3) return { score: 2, label: 'Fair', color: 'bg-amber-500', text: 'text-amber-400' };
    if (score < 4) return { score: 3, label: 'Strong', color: 'bg-cyan-400', text: 'text-cyan-400' };
    return { score: 4, label: 'Cyber-Grade', color: 'bg-emerald-400', text: 'text-emerald-400' };
  }, [password]);

  const passwordsMatch = password.length > 0 && confirmPassword.length > 0 && password === confirmPassword;

  const handleEnterSandboxMode = async (displayName = 'Cyber Pilot (Sandbox)', userEmail = 'pilot@aetherium.io') => {
    await configureAuthPersistence(rememberMe);
    const sandboxUser: AppUser = {
      uid: 'sandbox_' + Math.random().toString(36).substring(2, 10),
      displayName,
      email: userEmail,
      isAnonymous: true,
      providerData: [{ providerId: 'sandbox.local' }]
    };
    try {
      if (rememberMe) {
        localStorage.setItem('buddy_local_pilot_session', JSON.stringify(sandboxUser));
        sessionStorage.removeItem('buddy_local_pilot_session');
      } else {
        sessionStorage.setItem('buddy_local_pilot_session', JSON.stringify(sandboxUser));
        localStorage.removeItem('buddy_local_pilot_session');
      }
    } catch {
      // Ignore storage error
    }
    if (onLocalAuthSuccess) {
      onLocalAuthSuccess(sandboxUser);
    } else {
      onAuthSuccess();
    }
  };

  const handleBootstrapUserData = async (uid: string, userEmail: string, displayName?: string | null) => {
    if (!uid || auth.currentUser?.isAnonymous || uid.startsWith('sandbox_') || uid.startsWith('local_')) return;
    if (BOOTSTRAPPED_UIDS.has(uid)) return;
    BOOTSTRAPPED_UIDS.add(uid);

    // 1. Create User Document Profile in Firestore matching hardened rules
    const userDocRef = doc(db, 'users', uid);
    try {
      const userDoc = await getDoc(userDocRef);
      if (!userDoc.exists()) {
        const batch = writeBatch(db);
        const uidSuffix = uid.substring(0, 5);
        const goalId = `g1_${uidSuffix}`;
        const task1Id = `t1_${uidSuffix}`;
        const task2Id = `t2_${uidSuffix}`;
        const task3Id = `t3_${uidSuffix}`;
        
        // Write profile doc with complete schema fields & server timestamps
        batch.set(userDocRef, {
          uid,
          email: userEmail || 'user@aetherium.io',
          displayName: (displayName || 'Pilot').slice(0, 100),
          tier: 'recruit',
          subscriptionStatus: 'free',
          neuralCredits: 5,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });

        // Seed initial strategic goal
        batch.set(doc(db, 'goals', goalId), {
          id: goalId,
          userId: uid,
          title: "Master Baseline Telemetry & Precision Drills",
          description: "Establish calibrated mechanics and economic consistency across core competitive titles.",
          targetDate: "2026-12-31",
          category: "Mechanics",
          progress: 60,
          linkedTaskIds: [task1Id, task2Id],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });

        // Seed initial tasks
        const initialTasks = [
          { id: task1Id, title: "RPM Management", priority: "High", game: "Forza Horizon 4", progress: 65, userId: uid, timeSpent: 0, goalId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
          { id: task2Id, title: "Stealth Architecture", priority: "Medium", game: "Dishonored", progress: 40, userId: uid, timeSpent: 0, goalId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
          { id: task3Id, title: "Economic Optimization", priority: "Low", game: "KCD", progress: 95, userId: uid, timeSpent: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
        ];
        initialTasks.forEach(task => {
          batch.set(doc(db, 'tasks', task.id), task);
        });

        // Seed initial clinic markers aligned with Clinic baseline defaults
        const initialMarkers = [
          { id: `m1_${uidSuffix}`, type: "Midtown Hexakill", timestamp: "04:22", confidence: 0.98, description: "Midtown right-side high-ground 45° flank by Psylocke/Thor. Gamma Overdrive timing synchronization.", category: "crosshair", userId: uid, createdAt: serverTimestamp() },
          { id: `m2_${uidSuffix}`, type: "Gap Jump", timestamp: "12:15", confidence: 0.85, description: "Midtown central choke bypass executed successfully.", category: "positioning", userId: uid, createdAt: serverTimestamp() },
          { id: `m3_${uidSuffix}`, type: "Lore Extraction", timestamp: "01:05", confidence: 1.0, description: "Hidden text fragment decoded successfully.", category: "comms", userId: uid, createdAt: serverTimestamp() }
        ];
        initialMarkers.forEach(marker => {
          batch.set(doc(db, 'clinicMarkers', marker.id), marker);
        });

        // Seed initial meta entities
        const initialEntities = [
          { id: `e1_${uidSuffix}`, title: "Psylocke", type: "Hero", description: "High-mobility assassin. Hexakill threshold: 92%.", status: "Synced", meta: "Marvel Rivals", userId: uid, createdAt: serverTimestamp() },
          { id: `e2_${uidSuffix}`, title: "The Void Engine", type: "Technology", description: "A core drive using negative-mass fluctuations for FTL.", status: "Synced", meta: "Aetherium", userId: uid, createdAt: serverTimestamp() },
          { id: `e3_${uidSuffix}`, title: "Bari Barrier", type: "Tactic", description: "Defensive perimeter setup with 99.8% energy integrity.", status: "Pending", meta: "Aetherium", userId: uid, createdAt: serverTimestamp() }
        ];
        initialEntities.forEach(entity => {
          batch.set(doc(db, 'metaEntities', entity.id), entity);
        });

        await batch.commit();
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
      } catch (structuredErr) {
        console.warn("Bootstrap user profile notice:", structuredErr);
      }
    }
  };

  const handleGoogleAuth = async () => {
    setError(null);
    setSuccessNotice(null);
    setIsOperationNotAllowed(false);
    setGoogleLoading(true);

    try {
      await configureAuthPersistence(rememberMe);
    } catch (e) {
      console.warn("Persistence setup notice:", e);
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({
      prompt: 'select_account'
    });
    Array.from(new Set([...DRIVE_SCOPES, ...YOUTUBE_SCOPES])).forEach(scope => provider.addScope(scope));

    try {
      const userCredential = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(userCredential);
      if (credential?.accessToken) {
        setCachedDriveToken(credential.accessToken);
      }
      await handleBootstrapUserData(
        userCredential.user.uid, 
        userCredential.user.email || '', 
        userCredential.user.displayName
      );
      onAuthSuccess();
    } catch (err: unknown) {
      console.error("Google Auth error:", err);
      const firebaseError = err as { code?: string; message?: string };
      if (firebaseError.code === 'auth/operation-not-allowed') {
        setIsOperationNotAllowed(true);
        setError('Google Sign-In provider is not enabled yet in your Firebase Project under Authentication > Sign-in method.');
      } else if (firebaseError.code === 'auth/popup-closed-by-user') {
        setError('Google authentication popup was closed before completing verification.');
      } else if (firebaseError.code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups for Google Authentication.');
      } else if (firebaseError.code === 'auth/cancelled-popup-request') {
        setError('Previous sign-in request cancelled. Please try again.');
      } else {
        setError(firebaseError.message || 'Google Auth verification failed. Check your network connection.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGitHubAuth = async () => {
    setError(null);
    setSuccessNotice(null);
    setIsOperationNotAllowed(false);
    setGithubLoading(true);

    try {
      await configureAuthPersistence(rememberMe);
    } catch (e) {
      console.warn("Persistence setup notice:", e);
    }

    const provider = new GithubAuthProvider();
    provider.addScope('read:user');
    provider.addScope('user:email');

    try {
      const userCredential = await signInWithPopup(auth, provider);
      await handleBootstrapUserData(
        userCredential.user.uid,
        userCredential.user.email || '',
        userCredential.user.displayName
      );
      onAuthSuccess();
    } catch (err: unknown) {
      console.error("GitHub Auth error:", err);
      const firebaseError = err as { code?: string; message?: string };
      if (firebaseError.code === 'auth/operation-not-allowed') {
        setIsOperationNotAllowed(true);
        setError('GitHub Sign-In provider is not enabled yet in your Firebase Project under Authentication > Sign-in method.');
      } else if (firebaseError.code === 'auth/account-exists-with-different-credential') {
        setError('An account already exists with this email using a different sign-in provider (such as Google or Email/Password). Please sign in with that method first.');
      } else if (firebaseError.code === 'auth/popup-closed-by-user') {
        setError('GitHub authentication popup was closed before completing verification.');
      } else if (firebaseError.code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups for GitHub Authentication.');
      } else if (firebaseError.code === 'auth/cancelled-popup-request') {
        setError('Previous sign-in request cancelled. Please try again.');
      } else if (firebaseError.code === 'auth/unauthorized-domain') {
        setError('This domain is not authorized for GitHub Sign-In yet. Add it under Firebase Console > Authentication > Settings > Authorized domains.');
      } else {
        setError(firebaseError.message || 'GitHub Auth verification failed. Check your network connection.');
      }
    } finally {
      setGithubLoading(false);
    }
  };

  const handleGuestDemoAuth = async () => {
    setError(null);
    setSuccessNotice(null);
    setIsOperationNotAllowed(false);
    setGuestLoading(true);

    try {
      await configureAuthPersistence(rememberMe);
    } catch (e) {
      console.warn("Persistence setup notice:", e);
    }

    try {
      const userCredential = await signInAnonymously(auth);
      await updateProfile(userCredential.user, { displayName: 'Cyber Pilot (Guest)' });
      onAuthSuccess();
    } catch (err: unknown) {
      console.warn("Guest auth server notice, defaulting to instant Sandbox mode:", err);
      handleEnterSandboxMode('Cyber Pilot (Guest)', 'guest@aetherium.io');
    } finally {
      setGuestLoading(false);
    }
  };

  // Submit Handler for Email/Password Sign-In or Registration
  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    setIsOperationNotAllowed(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please provide an email terminal coordinate.');
      return;
    }

    if (!password) {
      setError('Please provide your decryption passcode.');
      return;
    }

    if (authMode === 'register') {
      if (!name.trim()) {
        setError('Please enter a pilot call sign / display name.');
        return;
      }
      if (password.length < 6) {
        setError('Passcode must contain at least 6 characters (8+ recommended).');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passcode confirmation does not match.');
        return;
      }
    }

    setLoading(true);

    try {
      await configureAuthPersistence(rememberMe);
    } catch (e) {
      console.warn("Persistence setup notice:", e);
    }

    try {
      if (authMode === 'register') {
        const userCredential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(userCredential.user, { displayName: name.trim() });
        // Setup initial user document in Firestore
        await handleBootstrapUserData(userCredential.user.uid, trimmedEmail, name.trim());
      } else {
        try {
          await signInWithEmailAndPassword(auth, trimmedEmail, password);
        } catch (signInErr: unknown) {
          const signInCode = (signInErr as { code?: string })?.code || '';

          // Default to registration if no account exists.
          // Handles both auth/user-not-found and auth/invalid-credential (Email Enumeration Protection).
          if (signInCode === 'auth/user-not-found' || signInCode === 'auth/invalid-credential') {
            const defaultCallSign = (name.trim() || trimmedEmail.split('@')[0] || 'Pilot').slice(0, 100);

            if (password.length < 6) {
              if (signInCode === 'auth/user-not-found') {
                setAuthMode('register');
                if (!name.trim()) setName(defaultCallSign);
                setError('No account found for this email. Switched to Registration — please enter a passcode with at least 6 characters.');
                return;
              }
              throw signInErr;
            }

            try {
              const userCredential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
              await updateProfile(userCredential.user, { displayName: defaultCallSign });
              await handleBootstrapUserData(userCredential.user.uid, trimmedEmail, defaultCallSign);
            } catch (registerErr: unknown) {
              const registerCode = (registerErr as { code?: string })?.code || '';
              if (registerCode === 'auth/email-already-in-use') {
                // Account does exist — the password provided during sign-in was incorrect.
                setError('Incorrect passcode or email terminal credentials. If forgotten, use "Forgot Passcode?" below.');
                return;
              }
              if (registerCode === 'auth/weak-password') {
                setAuthMode('register');
                if (!name.trim()) setName(defaultCallSign);
                setError('No account found for this email. Switched to Registration — please enter a stronger passcode (6+ characters).');
                return;
              }
              throw registerErr;
            }
          } else {
            throw signInErr;
          }
        }
      }

      // Secure storage handling: Store email address if rememberMe is enabled, but NEVER store the password!
      if (rememberMe) {
        saveRememberedEmail(trimmedEmail);
      } else {
        localStorage.removeItem('buddy_saved_email');
      }

      onAuthSuccess();
    } catch (err: unknown) {
      console.error("Auth error:", err);
      const firebaseError = err as { code?: string; message?: string };
      const code = firebaseError.code || '';

      if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
        setIsOperationNotAllowed(true);
        setError('Email/Password provider is not yet enabled in Firebase console under Build > Authentication > Sign-in method.');
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setError('Incorrect passcode or email terminal credentials. If forgotten, use "Forgot Passcode?" below.');
      } else if (code === 'auth/user-not-found') {
        setError('No pilot registered under this email. Switch to "Register" to create your account.');
      } else if (code === 'auth/email-already-in-use') {
        setError('An uplink node is already registered to this email terminal. Please sign in or reset your passcode.');
      } else if (code === 'auth/weak-password') {
        setError('Passcode is too weak. Please use at least 6 characters including numbers or symbols.');
      } else if (code === 'auth/invalid-email') {
        setError('The email format is invalid. Please verify your address format.');
      } else if (code === 'auth/too-many-requests') {
        setError('Uplink access temporarily throttled due to multiple failed attempts. Try resetting your passcode or wait a few moments.');
      } else if (code === 'auth/user-disabled') {
        setError('This pilot account has been suspended. Please contact flight operations.');
      } else {
        setError(firebaseError.message || 'Authentication protocol failed. Please check network connectivity.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Password Reset Flow Handler
  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);
    setIsOperationNotAllowed(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please specify your registered email terminal to receive the recovery uplink.');
      return;
    }

    if (!trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
      setError('Please provide a valid email address format.');
      return;
    }

    setLoading(true);

    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setResetSentEmail(trimmedEmail);
      setResetCooldown(60); // 60 seconds cooldown to prevent spam
      setSuccessNotice(`Recovery transmission dispatched! A password reset link has been transmitted to ${trimmedEmail}.`);
    } catch (err: unknown) {
      console.error("Password reset error:", err);
      const firebaseError = err as { code?: string; message?: string };
      const code = firebaseError.code || '';

      if (code === 'auth/operation-not-allowed') {
        setIsOperationNotAllowed(true);
        setError('Email/Password provider is not yet enabled in your Firebase Project under Authentication > Sign-in method.');
      } else if (code === 'auth/user-not-found') {
        setError('No registered pilot node found for this email address. Please verify your address or create a new account.');
      } else if (code === 'auth/invalid-email') {
        setError('Invalid email terminal syntax.');
      } else if (code === 'auth/too-many-requests') {
        setError('Multiple recovery requests detected. Please wait a few minutes before retrying.');
      } else {
        setError(firebaseError.message || 'Failed to dispatch recovery transmission. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role={onClose ? 'dialog' : undefined}
      aria-modal={onClose ? 'true' : undefined}
      aria-label={onClose ? 'Sign in to Buddy Sensei' : undefined}
      onClick={(e) => {
        if (onClose && e.target === e.currentTarget) {
          onClose();
        }
      }}
      className={
        onClose
          ? 'fixed inset-0 z-[120] w-full bg-slate-950/85 backdrop-blur-md text-slate-200 selection:bg-cyan-500/30 font-sans overflow-y-auto flex items-center justify-center px-4 py-8'
          : 'min-h-screen w-full bg-slate-950 text-slate-200 selection:bg-cyan-500/30 font-sans overflow-hidden flex items-center justify-center relative px-4 py-8'
      }
    >
      {/* Ambient Cyber Grid & Glow */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-0 left-0 w-full h-[550px] bg-gradient-to-b from-cyan-900/15 via-violet-950/10 to-transparent" />
        <div className="absolute inset-0 theme-grid-backdrop" />
      </div>

      <motion.div 
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-md relative z-10 my-auto"
      >
        <div className="relative bg-slate-950/90 backdrop-blur-xl border border-slate-800/90 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-5">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-900 transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          )}
          {/* Header Branding */}
          <div className="flex flex-col items-center text-center gap-2.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500 via-violet-600 to-emerald-500 flex items-center justify-center p-0.5 shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
                <BrainCircuit size={24} className="text-cyan-400" />
              </div>
            </div>
            <div>
              <h1 className="text-xl font-black italic tracking-tighter uppercase text-white leading-none">Buddy_Sensei</h1>
              <div className="flex items-center justify-center gap-1.5 mt-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" aria-hidden="true" />
                <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-widest font-semibold">Aetherium Core Uplink</span>
              </div>
            </div>
          </div>

          {/* Mode Navigation Tabs (Login / Register / Password Reset) */}
          <div className="flex p-1 bg-slate-900/80 border border-slate-800/80 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setError(null);
                setSuccessNotice(null);
              }}
              className={`flex-1 py-2 text-xs font-mono uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                authMode === 'login'
                  ? 'bg-cyan-500 text-slate-950 font-bold shadow-sm shadow-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Lock size={12} /> Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setError(null);
                setSuccessNotice(null);
              }}
              className={`flex-1 py-2 text-xs font-mono uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                authMode === 'register'
                  ? 'bg-cyan-500 text-slate-950 font-bold shadow-sm shadow-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <User size={12} /> Register
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('forgot_password');
                setError(null);
                setSuccessNotice(null);
              }}
              className={`flex-1 py-2 text-xs font-mono uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                authMode === 'forgot_password'
                  ? 'bg-cyan-500 text-slate-950 font-bold shadow-sm shadow-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <KeyRound size={12} /> Reset
            </button>
          </div>

          {/* One-Click Google & GitHub Authentication + Instant Sandbox (Hidden in Reset view to focus user) */}
          {authMode !== 'forgot_password' && (
            <div className="space-y-2.5 pt-0.5">
              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={googleLoading || githubLoading || loading || guestLoading}
                className="w-full bg-white hover:bg-slate-100 text-slate-900 font-sans font-semibold text-xs py-3 px-4 rounded-xl transition-all shadow-md flex items-center justify-center gap-2.5 cursor-pointer border border-slate-200 disabled:opacity-50 active:scale-[0.99]"
              >
                {googleLoading ? (
                  <>
                    <RefreshCw size={16} className="animate-spin text-slate-700" />
                    <span className="font-mono text-xs uppercase tracking-wider text-slate-800">Verifying Google Account...</span>
                  </>
                ) : (
                  <>
                    <GoogleIcon size={18} />
                    <span className="text-slate-800 font-medium">Continue with Google (Unified)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleGitHubAuth}
                disabled={googleLoading || githubLoading || loading || guestLoading}
                className="w-full bg-[#24292f] hover:bg-[#2f363d] text-white font-sans font-semibold text-xs py-3 px-4 rounded-xl transition-all shadow-md flex items-center justify-center gap-2.5 cursor-pointer border border-slate-700/80 hover:border-slate-500/80 disabled:opacity-50 active:scale-[0.99]"
              >
                {githubLoading ? (
                  <>
                    <RefreshCw size={16} className="animate-spin text-slate-200" />
                    <span className="font-mono text-xs uppercase tracking-wider text-slate-200">Verifying GitHub Account...</span>
                  </>
                ) : (
                  <>
                    <GitHubIcon size={18} className="text-white" />
                    <span className="font-medium">Continue with GitHub</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleGuestDemoAuth}
                disabled={googleLoading || githubLoading || loading || guestLoading}
                className="w-full bg-slate-900/60 hover:bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800/80 hover:border-slate-700 font-mono text-[11px] uppercase tracking-wider py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {guestLoading ? (
                  <RefreshCw size={13} className="animate-spin text-cyan-400" />
                ) : (
                  <Zap size={13} className="text-amber-400" />
                )}
                Instant Guest Sandbox Uplink
              </button>

              {/* Divider */}
              <div className="relative flex items-center justify-center pt-2 pb-1">
                <div className="border-t border-slate-800/80 w-full" />
                <span className="bg-slate-950 px-2.5 text-[9px] font-mono text-slate-500 uppercase tracking-widest absolute">
                  OR EMAIL CIPHER
                </span>
              </div>
            </div>
          )}

          {/* FORM: SIGN IN (LOGIN) */}
          {authMode === 'login' && (
            <form onSubmit={handleEmailAuth} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-slate-400 uppercase tracking-widest pl-1 flex items-center justify-between">
                  <span>Email Terminal</span>
                  {email && rememberMe && (
                    <span className="text-cyan-400 text-[9px] font-mono lowercase">remembered on device</span>
                  )}
                </label>
                <div className="relative">
                  <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input 
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="pilot@aetherium.io"
                    className="w-full bg-slate-900/70 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-xs font-mono focus:outline-none focus:border-cyan-500/70 transition-all text-white placeholder-slate-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between pl-1">
                  <label className="text-[10px] font-mono text-slate-400 uppercase tracking-widest">
                    Decryption Passcode
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('forgot_password');
                      setError(null);
                      setSuccessNotice(null);
                    }}
                    className="text-[10px] font-mono text-cyan-400 hover:text-cyan-300 uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Forgot Passcode?
                  </button>
                </div>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input 
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-slate-900/70 border border-slate-800 rounded-xl py-2.5 pl-10 pr-10 text-xs font-mono focus:outline-none focus:border-cyan-500/70 transition-all text-white placeholder-slate-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                    aria-label={showPassword ? "Hide passcode" : "Reveal passcode"}
                    title={showPassword ? "Hide passcode" : "Reveal passcode"}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading || googleLoading || githubLoading || guestLoading}
                className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold text-xs uppercase tracking-widest py-3 px-4 rounded-xl transition-all shadow-md shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-1 active:scale-[0.99]"
              >
                {loading ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Verifying Node Credentials...</span>
                  </>
                ) : (
                  <>
                    <span>Initiate Terminal Sync</span>
                    <ChevronRight size={14} />
                  </>
                )}
              </button>

              <div className="text-center pt-1 space-y-1">
                <p className="text-[10px] font-mono text-slate-500">
                  No account yet? Sign In will automatically register your email.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setError(null);
                    setSuccessNotice(null);
                  }}
                  className="text-[10px] font-mono text-slate-400 hover:text-cyan-400 transition-colors uppercase tracking-widest cursor-pointer"
                >
                  Want to set a call sign first? Register →
                </button>
              </div>
            </form>
          )}

          {/* FORM: REGISTER (SIGN UP) */}
          {authMode === 'register' && (
            <form onSubmit={handleEmailAuth} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-slate-400 uppercase tracking-widest pl-1">
                  Call Sign / Display Name
                </label>
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input 
                    type="text"
                    required
                    autoComplete="nickname"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. CYBER_COMMANDER"
                    className="w-full bg-slate-900/70 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-xs font-mono focus:outline-none focus:border-cyan-500/70 transition-all text-white placeholder-slate-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-mono text-slate-400 uppercase tracking-widest pl-1">
                  Email Terminal
                </label>
                <div className="relative">
                  <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input 
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="pilot@aetherium.io"
                    className="w-full bg-slate-900/70 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-xs font-mono focus:outline-none focus:border-cyan-500/70 transition-all text-white placeholder-slate-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between pl-1">
                  <label className="text-[10px] font-mono text-slate-400 uppercase tracking-widest">
                    Create Decryption Passcode
                  </label>
                  {password && (
                    <span className={`text-[10px] font-mono font-bold ${passwordStrength.text}`}>
                      {passwordStrength.label}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input 
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 chars (letters, nums, symbols)"
                    className="w-full bg-slate-900/70 border border-slate-800 rounded-xl py-2.5 pl-10 pr-10 text-xs font-mono focus:outline-none focus:border-cyan-500/70 transition-all text-white placeholder-slate-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide passcode" : "Reveal passcode"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                {/* Password Strength Meter */}
                {password && (
                  <div className="pt-1 space-y-1.5">
                    <div className="grid grid-cols-4 gap-1 h-1 rounded-full overflow-hidden bg-slate-900">
                      <div className={`h-full ${passwordStrength.score >= 1 ? passwordStrength.color : 'bg-slate-800'}`} />
                      <div className={`h-full ${passwordStrength.score >= 2 ? passwordStrength.color : 'bg-slate-800'}`} />
                      <div className={`h-full ${passwordStrength.score >= 3 ? passwordStrength.color : 'bg-slate-800'}`} />
                      <div className={`h-full ${passwordStrength.score >= 4 ? passwordStrength.color : 'bg-slate-800'}`} />
                    </div>
                    <div className="flex items-center justify-between text-[9px] font-mono text-slate-500 px-0.5">
                      <span className={password.length >= 8 ? "text-cyan-400" : ""}>• 8+ chars</span>
                      <span className={/[A-Z]/.test(password) && /[a-z]/.test(password) ? "text-cyan-400" : ""}>• A-Z & a-z</span>
                      <span className={/[0-9]/.test(password) ? "text-cyan-400" : ""}>• Numbers</span>
                      <span className={/[^A-Za-z0-9]/.test(password) ? "text-cyan-400" : ""}>• Symbol</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between pl-1">
                  <label className="text-[10px] font-mono text-slate-400 uppercase tracking-widest">
                    Confirm Decryption Passcode
                  </label>
                  {confirmPassword && (
                    <span className={`text-[10px] font-mono ${passwordsMatch ? 'text-emerald-400' : 'text-red-400'}`}>
                      {passwordsMatch ? '✓ Matches' : '✗ Passwords mismatch'}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input 
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your passcode"
                    className="w-full bg-slate-900/70 border border-slate-800 rounded-xl py-2.5 pl-10 pr-10 text-xs font-mono focus:outline-none focus:border-cyan-500/70 transition-all text-white placeholder-slate-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? "Hide confirmation passcode" : "Reveal confirmation passcode"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading || googleLoading || githubLoading || guestLoading}
                className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold text-xs uppercase tracking-widest py-3 px-4 rounded-xl transition-all shadow-md shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-2 active:scale-[0.99]"
              >
                {loading ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Establishing Neural Node...</span>
                  </>
                ) : (
                  <>
                    <span>Deploy Node & Synchronize</span>
                    <ChevronRight size={14} />
                  </>
                )}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setError(null);
                    setSuccessNotice(null);
                  }}
                  className="text-[10px] font-mono text-slate-400 hover:text-cyan-400 transition-colors uppercase tracking-widest cursor-pointer"
                >
                  Already registered? Return to Sign In →
                </button>
              </div>
            </form>
          )}

          {/* FORM: FORGOT PASSWORD / RESET FLOW */}
          {authMode === 'forgot_password' && (
            <div className="space-y-4 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setError(null);
                    setSuccessNotice(null);
                  }}
                  className="p-1 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-slate-900 transition-all cursor-pointer"
                  aria-label="Return to login"
                  title="Return to login"
                >
                  <ArrowLeft size={16} />
                </button>
                <div>
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
                    Passcode Recovery Protocol
                  </h3>
                  <p className="text-[10px] font-mono text-slate-400">
                    Transmits a secure one-time password reset link to your email terminal.
                  </p>
                </div>
              </div>

              {/* Success Notification */}
              {resetSentEmail ? (
                <div className="p-4 bg-emerald-950/40 border border-emerald-500/40 rounded-2xl space-y-3">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="text-xs font-mono font-bold text-emerald-300 uppercase">
                        Transmission Dispatched!
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed font-sans">
                        A secure password reset email has been sent to <strong className="font-mono text-white underline">{resetSentEmail}</strong>. Follow the link in the message to establish a new passcode.
                      </p>
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl text-[10px] font-mono text-slate-400 space-y-1">
                    <div className="flex items-center gap-1.5 text-cyan-400">
                      <Info size={12} />
                      <span>Delivery Information:</span>
                    </div>
                    <div>• If not received within 2 minutes, check your Junk or Spam filters.</div>
                    <div>• Reset links expire automatically for security.</div>
                  </div>

                  <div className="pt-2 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={loading || resetCooldown > 0}
                      onClick={handlePasswordReset}
                      className="w-full py-2.5 px-3 bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 text-slate-300 hover:text-white font-mono text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {loading ? (
                        <RefreshCw size={13} className="animate-spin text-cyan-400" />
                      ) : (
                        <RefreshCw size={13} className="text-emerald-400" />
                      )}
                      <span>
                        {resetCooldown > 0 ? `Resend Available in (${resetCooldown}s)` : 'Resend Recovery Transmission'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setError(null);
                        setSuccessNotice(null);
                      }}
                      className="w-full py-2.5 px-3 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      <span>Return to Sign In Terminal</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handlePasswordReset} className="space-y-3.5">
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-slate-400 uppercase tracking-widest pl-1">
                      Target Email Terminal
                    </label>
                    <div className="relative">
                      <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input 
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="pilot@aetherium.io"
                        className="w-full bg-slate-900/70 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-xs font-mono focus:outline-none focus:border-cyan-500/70 transition-all text-white placeholder-slate-600"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold text-xs uppercase tracking-widest py-3 px-4 rounded-xl transition-all shadow-md shadow-cyan-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.99]"
                  >
                    {loading ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Transmitting Reset Coordinates...</span>
                      </>
                    ) : (
                      <>
                        <span>Dispatch Reset Transmission</span>
                        <ChevronRight size={14} />
                      </>
                    )}
                  </button>

                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setError(null);
                        setSuccessNotice(null);
                      }}
                      className="text-[10px] font-mono text-slate-400 hover:text-cyan-400 transition-colors uppercase tracking-widest cursor-pointer"
                    >
                      Remembered your passcode? Sign In →
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Persistent Auth & Remember Me Toggle Switch */}
          <div className="p-3 bg-slate-900/50 border border-slate-800/80 rounded-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`p-1.5 rounded-lg shrink-0 ${rememberMe ? 'bg-cyan-500/15 text-cyan-400' : 'bg-slate-800 text-slate-500'}`}>
                <ShieldCheck size={16} />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-mono font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  Remember Session
                  {rememberMe && (
                    <span className="px-1.5 py-0.2 bg-emerald-500/20 text-emerald-400 text-[9px] rounded font-mono border border-emerald-500/30">
                      ARMED
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {rememberMe ? 'Persists auth token across browser restarts' : 'Volatile single-session authorization'}
                </div>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={rememberMe}
              aria-label="Remember authentication session"
              onClick={() => {
                const nextVal = !rememberMe;
                setRememberMe(nextVal);
                configureAuthPersistence(nextVal);
              }}
              className={`w-11 h-6 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                rememberMe ? 'bg-cyan-500 shadow-sm shadow-cyan-500/50' : 'bg-slate-800'
              }`}
              title="Toggle persistent session authentication"
            >
              <div
                className={`w-5 h-5 rounded-full bg-white flex items-center justify-center transition-transform ${
                  rememberMe ? 'translate-x-5' : 'translate-x-0'
                }`}
              >
                {rememberMe && <Check size={10} className="text-cyan-600 stroke-[3]" />}
              </div>
            </button>
          </div>

          {/* Success Message Banner */}
          {successNotice && (
            <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl text-[11px] text-emerald-400 space-y-1.5">
              <div className="flex gap-2.5 items-start">
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-400" />
                <div className="font-mono leading-relaxed">{successNotice}</div>
              </div>
            </div>
          )}

          {/* Error Message banner with instant Sandbox fallback */}
          {error && (
            <div className="p-3.5 bg-red-500/10 border border-red-500/25 rounded-2xl text-[11px] text-red-400 space-y-2.5">
              <div className="flex gap-2.5 items-start">
                <ShieldAlert size={16} className="shrink-0 mt-0.5 text-red-400" />
                <div className="font-mono leading-relaxed">{error}</div>
              </div>
              
              {isOperationNotAllowed && (
                <div className="pt-2 border-t border-red-500/20 flex flex-col gap-2">
                  <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                    <HelpCircle size={12} className="text-amber-400 shrink-0" />
                    Tip: Enable sign-in providers in Firebase Console, or continue immediately in Sandbox Mode:
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEnterSandboxMode('Sandbox Commander', 'commander@aetherium.io')}
                    className="w-full py-2 px-3 bg-red-500/20 hover:bg-red-500/30 text-white font-mono text-[10px] uppercase tracking-wider rounded-xl border border-red-500/40 flex items-center justify-center gap-2 cursor-pointer transition-all font-bold"
                  >
                    <PlayCircle size={14} className="text-cyan-400" />
                    Enter Sandbox Pilot Mode (Instant Offline / Local)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Secure Credentials Disclosure Accordion */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowSecurityInfo(!showSecurityInfo)}
              className="w-full flex items-center justify-between px-3 py-2 bg-slate-900/40 hover:bg-slate-900/70 border border-slate-800/80 rounded-xl text-[10px] font-mono text-slate-400 hover:text-slate-300 transition-all cursor-pointer"
            >
              <span className="flex items-center gap-1.5 text-cyan-400">
                <Shield size={12} />
                <span>Zero-Knowledge Credential Storage Policy</span>
              </span>
              <span className="text-[9px] uppercase tracking-wider text-slate-500">
                {showSecurityInfo ? 'Hide Details' : 'View Standards'}
              </span>
            </button>

            <AnimatePresence>
              {showSecurityInfo && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-2 p-3 bg-slate-950/80 border border-slate-800 rounded-xl space-y-2 text-[10px] font-mono text-slate-400"
                >
                  <div className="flex items-center gap-1.5 text-emerald-400 font-bold uppercase">
                    <CheckCircle2 size={12} />
                    <span>Hardware & Cloud Hardened Architecture</span>
                  </div>
                  <ul className="space-y-1.5 list-disc pl-4 text-slate-300">
                    <li><strong className="text-white">Zero Plaintext Passwords:</strong> Passwords are never saved to localStorage, sessionStorage, or unencrypted cookies.</li>
                    <li><strong className="text-white">TLS 1.3 Transport Encryption:</strong> Credentials transmit directly over secure HTTPS to Google Identity verification nodes.</li>
                    <li><strong className="text-white">Cryptographic Hashing:</strong> Passwords are salted and hashed on Google Cloud using modern PBKDF2/scrypt key derivation.</li>
                    <li><strong className="text-white">Short-Lived Signed JWTs:</strong> Sessions utilize rotatable, cryptographically signed bearer tokens.</li>
                  </ul>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Direct Sandbox Simulator Option */}
          <div>
            <button
              type="button"
              onClick={() => handleEnterSandboxMode('Pilot Commander', 'commander@aetherium.io')}
              className="w-full py-2 px-3 bg-slate-900/30 hover:bg-slate-900 border border-slate-800/60 hover:border-cyan-500/30 rounded-xl text-[10px] font-mono text-slate-400 hover:text-cyan-400 uppercase tracking-widest flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <PlayCircle size={13} className="text-emerald-400" />
              Launch Direct Sandbox Simulator
            </button>
          </div>

          {/* Footer Security Badges */}
          <div className="pt-2 border-t border-slate-900 flex items-center justify-between text-[10px] font-mono text-slate-600">
            <span className="flex items-center gap-1">
              <Sparkles size={11} className="text-cyan-500" /> Firebase Auth Core
            </span>
            <span className="flex items-center gap-1">
              <ShieldCheck size={11} className={rememberMe ? "text-cyan-400" : "text-slate-600"} />
              {rememberMe ? "Persistent Mode" : "Session Mode"}
            </span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
