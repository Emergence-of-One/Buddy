import React, { useState, useEffect } from 'react';
import { 
  Crown, Check, Zap, Sparkles, X, CreditCard, 
  Flame, ArrowRight, RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AppUser, UserSubscriptionTier, BillingCycle } from '../types';

interface SenseiPassModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AppUser | null;
  onPlanChanged?: (tier: UserSubscriptionTier, credits: number) => void;
  initialSelectedTier?: UserSubscriptionTier;
  onRequireAuth?: () => void;
}

type CreditPackId = 'pack-10' | 'pack-25' | 'pack-60';

export const SenseiPassModal: React.FC<SenseiPassModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onPlanChanged,
  onRequireAuth
}) => {
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('annual');
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<'plans' | 'credits'>('plans');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Credit pack selection
  const [selectedCreditPack, setSelectedCreditPack] = useState<CreditPackId>('pack-25');

  // Checkout card demonstration labels
  const cardNumber = '4242 •••• •••• 4242';
  const cardExpiry = '12/28';

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentTier = currentUser?.tier || 'recruit';
  const currentCredits = currentUser?.neuralCredits ?? 5;

  const handleSubscribe = async (tier: UserSubscriptionTier) => {
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    setIsProcessing(true);
    setSuccessMessage(null);

    try {
      // 1. Invoke server-side checkout session creation
      const res = await fetch('/api/monetization/checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: tier,
          billingCycle,
          userId: currentUser.uid,
          email: currentUser.email || 'pilot@buddysensei.net'
        })
      });

      const data = await res.json();
      console.log("Checkout session initiated successfully:", data.sessionId);
      const creditsGranted = tier === 'syndicate' ? 1000 : tier === 'pro' ? 100 : 5;

      // 2. Persist tier and credits in Firestore (or local state if sandbox)
      if (!currentUser.uid.startsWith('sandbox_') && !currentUser.uid.startsWith('local_')) {
        try {
          const userRef = doc(db, 'users', currentUser.uid);
          await updateDoc(userRef, {
            tier,
            subscriptionStatus: 'active',
            neuralCredits: creditsGranted,
            billingCycle,
            updatedAt: serverTimestamp()
          });
        } catch (dbErr) {
          console.warn("Could not sync subscription to Firestore, applying locally:", dbErr);
        }
      }

      // Also persist to localStorage for offline / session consistency
      const stored = localStorage.getItem('buddy_local_pilot_session');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          parsed.tier = tier;
          parsed.neuralCredits = creditsGranted;
          parsed.subscriptionStatus = 'active';
          localStorage.setItem('buddy_local_pilot_session', JSON.stringify(parsed));
        } catch {
          // ignore
        }
      }

      onPlanChanged?.(tier, creditsGranted);
      setSuccessMessage(`Subscription upgraded to ${tier === 'syndicate' ? 'Esports Syndicate' : 'Sensei Pro'}!`);
      setTimeout(() => {
        setIsProcessing(false);
      }, 700);
    } catch (err) {
      console.error("Subscription flow error:", err);
      setIsProcessing(false);
    }
  };

  const handleBuyCredits = async (packId: 'pack-10' | 'pack-25' | 'pack-60') => {
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    setIsProcessing(true);

    try {
      const res = await fetch('/api/monetization/credits/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packId,
          userId: currentUser.uid
        })
      });

      const data = await res.json();
      const added = data.creditsAdded || (packId === 'pack-60' ? 60 : packId === 'pack-25' ? 25 : 10);
      const newTotal = (currentUser.neuralCredits || 5) + added;

      if (!currentUser.uid.startsWith('sandbox_') && !currentUser.uid.startsWith('local_')) {
        try {
          const userRef = doc(db, 'users', currentUser.uid);
          await updateDoc(userRef, {
            neuralCredits: newTotal,
            updatedAt: serverTimestamp()
          });
        } catch (dbErr) {
          console.warn("Could not sync credits to Firestore:", dbErr);
        }
      }

      onPlanChanged?.(currentTier, newTotal);
      setSuccessMessage(`Successfully acquired +${added} Neural Compute Credits!`);
      setTimeout(() => {
        setIsProcessing(false);
      }, 700);
    } catch (err) {
      console.error("Credit checkout error:", err);
      setIsProcessing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sensei-pass-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-4xl bg-slate-950 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-8"
      >
        {/* Glow ambient header */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-32 bg-gradient-to-b from-cyan-500/20 via-violet-500/10 to-transparent blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div className="relative px-6 pt-6 pb-4 border-b border-slate-900 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-500 to-violet-600 p-0.5 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
                <Crown size={20} className="text-cyan-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 id="sensei-pass-modal-title" className="text-xl font-black italic uppercase tracking-tight text-white">Sensei Pass</h3>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
                  MONETIZATION PROTOCOL
                </span>
              </div>
              <p className="text-xs font-mono text-slate-400 uppercase tracking-wider">
                Current Tier: <span className="text-white font-bold">{currentTier.toUpperCase()}</span> • Compute Credits: <span className="text-cyan-400 font-bold">{currentCredits}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Tab switch */}
            <div className="flex bg-slate-900/80 p-1 rounded-xl border border-slate-800 text-xs font-mono">
              <button
                onClick={() => setActiveTab('plans')}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                  activeTab === 'plans' ? 'bg-cyan-500 text-slate-950 font-bold shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                Subscriptions
              </button>
              <button
                onClick={() => setActiveTab('credits')}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                  activeTab === 'credits' ? 'bg-violet-500 text-white font-bold shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                Credit Packs
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Sensei Pass modal"
              className="p-2 text-slate-500 hover:text-white hover:bg-slate-900 rounded-xl transition-all cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {!currentUser && (
          <div className="bg-cyan-500/10 border-b border-cyan-500/25 px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-cyan-300">
            <span>Public Preview Mode — Sign in to link your account before upgrading or purchasing credits.</span>
            {onRequireAuth && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRequireAuth();
                }}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold uppercase tracking-wider cursor-pointer shrink-0"
              >
                Sign In to Upgrade
              </button>
            )}
          </div>
        )}

        {/* Success Alert */}
        <AnimatePresence>
          {successMessage && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="bg-emerald-500/15 border-b border-emerald-500/30 px-6 py-3 flex items-center justify-between text-emerald-400 font-mono text-xs"
            >
              <div className="flex items-center gap-2">
                <Check size={16} />
                <span>{successMessage}</span>
              </div>
              <button 
                type="button"
                onClick={() => setSuccessMessage(null)}
                aria-label="Dismiss status message"
                className="text-emerald-400/60 hover:text-emerald-300 cursor-pointer"
              >
                ✕
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="p-6 space-y-6">
          {activeTab === 'plans' ? (
            <>
              {/* Billing Cycle Switch */}
              <div className="flex items-center justify-center gap-3">
                <span className={`text-xs font-mono tracking-wider ${billingCycle === 'monthly' ? 'text-white font-bold' : 'text-slate-500'}`}>
                  MONTHLY
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={billingCycle === 'annual'}
                  aria-label="Toggle annual billing cycle"
                  onClick={() => setBillingCycle(b => b === 'monthly' ? 'annual' : 'monthly')}
                  className="w-12 h-6 bg-slate-900 border border-slate-800 rounded-full p-1 transition-colors relative cursor-pointer"
                >
                  <motion.div
                    className="w-4 h-4 rounded-full bg-cyan-400"
                    animate={{ x: billingCycle === 'annual' ? 24 : 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  />
                </button>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-mono tracking-wider ${billingCycle === 'annual' ? 'text-white font-bold' : 'text-slate-500'}`}>
                    ANNUAL
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 text-emerald-400 font-bold uppercase tracking-wider animate-pulse">
                    Save 25%
                  </span>
                </div>
              </div>

              {/* Plans Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* 1. Recruit (Free) */}
                <div className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                  currentTier === 'recruit' 
                    ? 'bg-slate-900/40 border-slate-700 ring-1 ring-slate-600' 
                    : 'bg-slate-950/60 border-slate-800/80 hover:border-slate-700'
                }`}>
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-mono uppercase tracking-widest text-slate-400">Recruit</span>
                      {currentTier === 'recruit' && (
                        <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                          CURRENT
                        </span>
                      )}
                    </div>
                    <div className="mb-4">
                      <div className="text-3xl font-black italic text-white">$0</div>
                      <div className="text-[10px] font-mono text-slate-500 uppercase">Free forever</div>
                    </div>
                    <p className="text-xs text-slate-400 mb-4">Essential telemetry tracking and basic training log for casual competitive players.</p>

                    <div className="space-y-2.5 pt-3 border-t border-slate-900 text-xs font-mono">
                      {[
                        "3 Active Anomaly Monitors",
                        "5 Neural AI VOD Clip Credits",
                        "Manual Google Drive Sync",
                        "Basic Rig Bottleneck Calculator",
                        "Community Locker Regimens"
                      ].map((feat, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-slate-400">
                          <Check size={13} className="text-slate-500 shrink-0" />
                          <span className="text-[11px]">{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    disabled={currentTier === 'recruit'}
                    onClick={() => handleSubscribe('recruit')}
                    className="w-full mt-6 py-2.5 rounded-xl border border-slate-800 text-xs font-mono uppercase tracking-wider text-slate-400 hover:text-white hover:bg-slate-900 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {currentTier === 'recruit' ? 'Active Plan' : 'Downgrade'}
                  </button>
                </div>

                {/* 2. Sensei Pro (Flagship) */}
                <div className={`p-5 rounded-2xl border transition-all flex flex-col justify-between relative ${
                  currentTier === 'pro'
                    ? 'bg-gradient-to-b from-cyan-950/30 to-slate-950 border-cyan-500/50 ring-2 ring-cyan-500/30 shadow-[0_0_25px_rgba(34,211,238,0.15)]'
                    : 'bg-gradient-to-b from-cyan-950/20 via-slate-950 to-slate-950 border-cyan-500/30 hover:border-cyan-400/60'
                }`}>
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="text-[9px] font-mono font-black uppercase tracking-widest px-3 py-1 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 shadow-md">
                      MOST POPULAR
                    </span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2 mt-1">
                      <span className="text-xs font-mono uppercase tracking-widest text-cyan-400 font-bold flex items-center gap-1.5">
                        <Sparkles size={13} /> Sensei Pro
                      </span>
                      {currentTier === 'pro' && (
                        <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="mb-4">
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-black italic text-white">
                          {billingCycle === 'annual' ? '$7.49' : '$9.99'}
                        </span>
                        <span className="text-xs font-mono text-slate-400">/ mo</span>
                      </div>
                      <div className="text-[10px] font-mono text-cyan-400/80 uppercase">
                        {billingCycle === 'annual' ? 'Billed $89.99 / yr' : 'Billed monthly'}
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 mb-4">Complete AI-powered esports coaching, frame-perfect clinic reviews, and live telemetry.</p>

                    <div className="space-y-2.5 pt-3 border-t border-slate-900 text-xs font-mono">
                      {[
                        "Unlimited Telemetry & Anomalies",
                        "100 Monthly AI VOD Analysis Credits",
                        "Auto Google Drive CSV & Replay Exports",
                        "AI Precision Input & Cooldown Analyzer",
                        "Auto-Remediation Script Engine",
                        "Rig Optimizer & Live Price Alerts"
                      ].map((feat, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-slate-200">
                          <Check size={13} className="text-cyan-400 shrink-0" />
                          <span className="text-[11px] font-medium">{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    disabled={currentTier === 'pro' || isProcessing}
                    onClick={() => handleSubscribe('pro')}
                    className="w-full mt-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 text-xs font-mono uppercase font-black tracking-wider transition-all shadow-lg shadow-cyan-500/25 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isProcessing ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Processing...</span>
                      </>
                    ) : currentTier === 'pro' ? (
                      'Current Active Tier'
                    ) : (
                      <>
                        <span>Upgrade to Sensei Pro</span>
                        <ArrowRight size={13} />
                      </>
                    )}
                  </button>
                </div>

                {/* 3. Esports Syndicate */}
                <div className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                  currentTier === 'syndicate'
                    ? 'bg-gradient-to-b from-violet-950/30 to-slate-950 border-violet-500/50 ring-2 ring-violet-500/30'
                    : 'bg-slate-950/60 border-slate-800/80 hover:border-violet-500/30'
                }`}>
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-mono uppercase tracking-widest text-violet-400 font-bold flex items-center gap-1.5">
                        <Flame size={13} /> Syndicate
                      </span>
                      {currentTier === 'syndicate' && (
                        <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/40">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="mb-4">
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-black italic text-white">
                          {billingCycle === 'annual' ? '$22.49' : '$29.99'}
                        </span>
                        <span className="text-xs font-mono text-slate-400">/ mo</span>
                      </div>
                      <div className="text-[10px] font-mono text-violet-400/80 uppercase">
                        {billingCycle === 'annual' ? 'Billed $269.99 / yr' : 'Billed monthly'}
                      </div>
                    </div>
                    <p className="text-xs text-slate-400 mb-4">Tailored for scrim squads, collegiate esports teams, and professional coaches.</p>

                    <div className="space-y-2.5 pt-3 border-t border-slate-900 text-xs font-mono">
                      {[
                        "Everything in Sensei Pro",
                        "Unlimited AI VOD Frame Analysis",
                        "Multi-Seat Scrim VOD Sharing (10 seats)",
                        "Shared Team Meta Playbooks",
                        "Dedicated Low-Latency Relay Node",
                        "1-on-1 Pro Coach Mentorship Link"
                      ].map((feat, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-slate-300">
                          <Check size={13} className="text-violet-400 shrink-0" />
                          <span className="text-[11px]">{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    disabled={currentTier === 'syndicate' || isProcessing}
                    onClick={() => handleSubscribe('syndicate')}
                    className="w-full mt-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-mono uppercase font-black tracking-wider transition-all shadow-lg shadow-violet-500/25 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {isProcessing ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" />
                        <span>Processing...</span>
                      </>
                    ) : currentTier === 'syndicate' ? (
                      'Current Active Tier'
                    ) : (
                      <>
                        <span>Get Syndicate</span>
                        <ArrowRight size={13} />
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Instant Checkout Simulation Details */}
              <div className="p-4 bg-slate-900/40 border border-slate-800 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-slate-800/80 rounded-xl text-cyan-400">
                    <CreditCard size={18} />
                  </div>
                  <div>
                    <div className="text-xs font-mono font-bold text-white flex items-center gap-2">
                      <span>Secure Instant Checkout</span>
                      <span className="text-[9px] px-1.5 py-0.2 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded">
                        256-BIT ENCRYPTED
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      Card: {cardNumber} • Exp: {cardExpiry} • 14-day money-back guarantee
                    </div>
                  </div>
                </div>

                <div className="text-[11px] font-mono text-slate-400 text-right">
                  <span>Cancel anytime from Settings. Instant activation.</span>
                </div>
              </div>
            </>
          ) : (
            /* Credits Purchase Tab */
            <div className="space-y-6">
              <div className="text-center max-w-lg mx-auto space-y-1">
                <h4 className="text-lg font-black italic uppercase text-white">Neural Compute Credits</h4>
                <p className="text-xs font-mono text-slate-400">
                  Pay-as-you-go credits for AI Clinic frame-by-frame analysis, audio desync audits, and automated telemetry remediation scripts without a subscription.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {([
                  { id: 'pack-10' as const, name: 'Standard Pack', credits: 10, price: '$4.99', per: '$0.50 per credit', badge: null },
                  { id: 'pack-25' as const, name: 'Sensei Pack', credits: 25, price: '$9.99', per: '$0.40 per credit', badge: 'BEST VALUE' },
                  { id: 'pack-60' as const, name: 'Esports Bundle', credits: 60, price: '$19.99', per: '$0.33 per credit', badge: 'MEGA PACK' }
                ]).map((pack) => (
                  <div
                    key={pack.id}
                    onClick={() => setSelectedCreditPack(pack.id)}
                    className={`p-5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                      selectedCreditPack === pack.id
                        ? 'bg-violet-950/20 border-violet-500/60 ring-2 ring-violet-500/30'
                        : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-mono uppercase tracking-wider text-slate-300 font-bold">{pack.name}</span>
                        {pack.badge && (
                          <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 font-bold">
                            {pack.badge}
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-2 mb-1">
                        <span className="text-3xl font-black italic text-white">{pack.price}</span>
                        <span className="text-xs font-mono text-slate-400">one-time</span>
                      </div>
                      <div className="text-[10px] font-mono text-violet-400 mb-4">{pack.per}</div>

                      <div className="flex items-center gap-2 text-xs font-mono text-slate-300 pt-3 border-t border-slate-800">
                        <Zap size={14} className="text-amber-400" />
                        <span><strong>{pack.credits}</strong> Neural Analysis Runs</span>
                      </div>
                    </div>

                    <button
                      disabled={isProcessing}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBuyCredits(pack.id);
                      }}
                      className="w-full mt-6 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-mono uppercase font-bold tracking-wider transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isProcessing ? 'Activating...' : `Buy for ${pack.price}`}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
