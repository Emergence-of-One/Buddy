import React, { useState, useEffect } from 'react';
import { 
  Users, Key, ShieldCheck, Plus, CheckCircle2, AlertCircle,
  Copy, Check
} from 'lucide-react';
import { PilotDossier, SkillIssueInvite, UserSubscriptionTier } from '../types';
import { collection, doc, query, where, orderBy, limit, onSnapshot, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, isCloudUser, handleFirestoreError, OperationType } from '../lib/firebase';

export const InvitesTab: React.FC = () => {
  const [dossiers, setDossiers] = useState<PilotDossier[]>([]);
  const [invites, setInvites] = useState<SkillIssueInvite[]>([]);
  const [claimCodeInput, setClaimCodeInput] = useState("");
  const [callsignInput, setCallsignInput] = useState("");
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // New Invite form
  const [isCreating, setIsCreating] = useState(false);
  const [newSeat, setNewSeat] = useState("Vanguard Flex");
  const [newTier, setNewTier] = useState<UserSubscriptionTier>("pro");
  const [newRecipient, setNewRecipient] = useState("");

  useEffect(() => {
    const currentUser = auth.currentUser;
    if (isCloudUser(currentUser) && currentUser) {
      const invQ = query(
        collection(db, 'skillInvites'),
        where('userId', '==', currentUser.uid),
        orderBy('updatedAt', 'desc'),
        limit(50)
      );
      const dosQ = query(
        collection(db, 'pilotDossiers'),
        where('userId', '==', currentUser.uid),
        orderBy('updatedAt', 'desc'),
        limit(50)
      );

      const unsubInv = onSnapshot(
        invQ,
        (snap) => {
          const rows: SkillIssueInvite[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              inviteCode: data.inviteCode || '',
              issuedBy: data.issuedBy || 'Pilot',
              intendedRecipient: data.intendedRecipient,
              assignedSeat: data.assignedSeat || 'Squad Seat',
              skillTierGranted: data.skillTierGranted || 'pro',
              claimed: Boolean(data.claimed),
              claimedByCallsign: data.claimedByCallsign,
              claimedAt: data.claimedAt,
              expiresInDays: typeof data.expiresInDays === 'number' ? data.expiresInDays : 14,
              claimUrl: `/invites?code=${encodeURIComponent(data.inviteCode || '')}`,
            };
          });
          setInvites(rows);
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'skillInvites');
          } catch (loggedErr) {
            console.warn('Invites listener warning:', loggedErr);
          }
        }
      );

      const unsubDos = onSnapshot(
        dosQ,
        (snap) => {
          const rows: PilotDossier[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              callsign: data.callsign || 'Pilot',
              realHandle: data.realHandle || '',
              rank: data.rank || 'Contender',
              primaryDiscipline: data.primaryDiscipline || 'Marvel Rivals',
              syncLatencyMs: typeof data.syncLatencyMs === 'number' ? data.syncLatencyMs : 12,
              neuralAccuracy: typeof data.neuralAccuracy === 'number' ? data.neuralAccuracy : 85,
              squadRole: data.squadRole || 'Initiator',
              clearanceLevel: data.clearanceLevel || 'Recruit',
              claimedAt: data.claimedAt || '',
              status: data.status || 'Standby',
            };
          });
          setDossiers(rows);
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'pilotDossiers');
          } catch (loggedErr) {
            console.warn('Dossiers listener warning:', loggedErr);
          }
        }
      );

      return () => {
        unsubInv();
        unsubDos();
      };
    }

    fetch('/api/pilot-dossiers')
      .then(res => res.json())
      .then(data => setDossiers(data))
      .catch(err => console.error("Failed to load dossiers", err));

    fetch('/api/invites')
      .then(res => res.json())
      .then(data => setInvites(data))
      .catch(err => console.error("Failed to load invites", err));
  }, []);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimMessage(null);
    setClaimError(null);

    const code = claimCodeInput.trim().toUpperCase();
    if (!code) return;

    const currentUser = auth.currentUser;
    if (isCloudUser(currentUser) && currentUser) {
      const target = invites.find(inv => inv.inviteCode.toUpperCase() === code);
      if (!target) {
        setClaimError(`No Skill Issue pass found matching ${code}.`);
        return;
      }
      if (target.claimed) {
        setClaimError(`Pass ${code} has already been claimed.`);
        return;
      }
      const callsign = (callsignInput.trim() || target.intendedRecipient || 'New_Pilot').slice(0, 100);
      const claimedDate = new Date().toISOString().split('T')[0];
      const clearance: PilotDossier['clearanceLevel'] =
        target.skillTierGranted === 'syndicate'
          ? 'Syndicate Pilot'
          : target.skillTierGranted === 'pro'
            ? 'Pro Athlete'
            : 'Recruit';

      try {
        await updateDoc(doc(db, 'skillInvites', target.id), {
          claimed: true,
          claimedByCallsign: callsign,
          claimedAt: claimedDate,
          updatedAt: serverTimestamp(),
        });

        const dossierId = 'pd_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
        await setDoc(doc(db, 'pilotDossiers', dossierId), {
          id: dossierId,
          userId: currentUser.uid,
          callsign,
          realHandle: `@${callsign.toLowerCase().replace(/[^a-z0-9_]/g, '')}`.slice(0, 100),
          rank: 'Active Seat',
          primaryDiscipline: 'Marvel Rivals',
          syncLatencyMs: 8,
          neuralAccuracy: 88,
          squadRole: 'Initiator',
          clearanceLevel: clearance,
          claimedAt: claimedDate,
          status: 'Active Mission',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        setClaimMessage(`Pass ${code} claimed and saved to Firestore! Assigned to ${target.assignedSeat}.`);
        setClaimCodeInput("");
        setCallsignInput("");
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, `skillInvites/${target.id}`);
        } catch (loggedErr) {
          console.error('Failed to claim invite in Firestore:', loggedErr);
        }
        setClaimError('Unable to claim pass in Firestore. Please try again.');
      }
      return;
    }

    try {
      const res = await fetch('/api/invites/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          callsign: callsignInput.trim() || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setClaimError(data.error || "Claim verification failed");
      } else {
        setClaimMessage(data.message);
        const invRes = await fetch('/api/invites');
        setInvites(await invRes.json());
        const dosRes = await fetch('/api/pilot-dossiers');
        setDossiers(await dosRes.json());
        setClaimCodeInput("");
        setCallsignInput("");
      }
    } catch {
      setClaimError("Network error attempting claim");
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const safeSeat = (newSeat.trim() || 'Squad Seat').slice(0, 120);
    const safeRecipient = newRecipient.trim().slice(0, 120);

    const currentUser = auth.currentUser;
    if (isCloudUser(currentUser) && currentUser) {
      const inviteId = 'inv_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
      const inviteCode = `SKILL-ISSUE-${Math.floor(100 + Math.random() * 900)}`;
      try {
        await setDoc(doc(db, 'skillInvites', inviteId), {
          id: inviteId,
          userId: currentUser.uid,
          inviteCode,
          issuedBy: (currentUser.displayName || 'Captain').slice(0, 100),
          ...(safeRecipient ? { intendedRecipient: safeRecipient } : {}),
          assignedSeat: safeSeat,
          skillTierGranted: newTier,
          claimed: false,
          expiresInDays: 14,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setIsCreating(false);
        setNewRecipient("");
        return;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, `skillInvites/${inviteId}`);
        } catch (loggedErr) {
          console.error('Failed to create invite in Firestore:', loggedErr);
        }
      }
    }

    try {
      const res = await fetch('/api/invites/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seat: safeSeat,
          tier: newTier,
          recipient: safeRecipient
        })
      });
      const created = await res.json();
      setInvites([created, ...invites]);
      setIsCreating(false);
      setNewRecipient("");
    } catch (err) {
      console.error("Failed to create invite", err);
    }
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-purple-400" />
            Skill Issue Claiming &amp; Pilot Dossiers
          </h2>
          <p className="text-slate-400 text-sm">
            Redeem competitive squad invites, manage clearance tiers, and audit active pilot neural accuracy.
          </p>
        </div>

        <button
          onClick={() => setIsCreating(!isCreating)}
          className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-purple-600/20 cursor-pointer w-fit"
        >
          <Plus className="w-4 h-4" />
          Issue 'Skill Issue' Pass
        </button>
      </div>

      {/* Claim Portal Card */}
      <div className="p-6 rounded-2xl border border-purple-500/30 bg-gradient-to-br from-slate-900 via-slate-950 to-purple-950/20 shadow-xl space-y-4">
        <div className="flex items-center gap-2 text-xs font-mono text-purple-400 uppercase tracking-wider font-semibold">
          <Key className="w-4 h-4" />
          Redeem Skill Issue Pass
        </div>
        <p className="text-xs text-slate-300 max-w-xl">
          Enter your single-use redemption token below to claim your pilot seat and unlock telemetry tier access.
        </p>

        <form onSubmit={handleClaim} className="flex flex-col sm:flex-row gap-3 max-w-2xl">
          <input
            type="text"
            required
            value={claimCodeInput}
            onChange={(e) => setClaimCodeInput(e.target.value.toUpperCase())}
            placeholder="e.g. SKILL-ISSUE-409"
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm font-mono text-purple-300 placeholder-slate-500 focus:outline-none focus:border-purple-500 uppercase"
          />
          <input
            type="text"
            value={callsignInput}
            onChange={(e) => setCallsignInput(e.target.value)}
            placeholder="Pilot Callsign (optional)"
            className="px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-purple-600/20 cursor-pointer"
          >
            Claim Seat
          </button>
        </form>

        {claimMessage && (
          <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            {claimMessage}
          </div>
        )}

        {claimError && (
          <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/40 text-red-300 text-xs font-mono flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            {claimError}
          </div>
        )}
      </div>

      {/* Create Pass Modal / Inline */}
      {isCreating && (
        <form onSubmit={handleCreateInvite} className="p-5 rounded-2xl border border-slate-800 bg-slate-900/60 space-y-4">
          <h3 className="text-sm font-bold text-white font-mono">Generate New Pass</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] font-mono text-slate-400 block mb-1">Squad Seat</label>
              <input
                type="text"
                value={newSeat}
                onChange={(e) => setNewSeat(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[10px] font-mono text-slate-400 block mb-1">Grant Tier</label>
              <select
                value={newTier}
                onChange={(e) => setNewTier(e.target.value as UserSubscriptionTier)}
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs font-mono text-white"
              >
                <option value="pro">Sensei Pro</option>
                <option value="syndicate">Esports Syndicate</option>
                <option value="recruit">Recruit</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] font-mono text-slate-400 block mb-1">Intended Candidate</label>
              <input
                type="text"
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                placeholder="Pilot name or Discord"
                className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs text-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-mono text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white"
            >
              Generate Code
            </button>
          </div>
        </form>
      )}

      {/* Invites Queue */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-white font-mono flex items-center justify-between">
          <span>Active Skill Issue Passes ({invites.length})</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {invites.map((inv) => (
            <div 
              key={inv.id}
              className={`p-4 rounded-xl border space-y-3 ${
                inv.claimed 
                  ? 'border-slate-800 bg-slate-950/40 opacity-70' 
                  : 'border-purple-500/40 bg-purple-950/10'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-sm text-purple-300">{inv.inviteCode}</span>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                  inv.claimed ? 'bg-slate-800 text-slate-400' : 'bg-emerald-950 text-emerald-400'
                }`}>
                  {inv.claimed ? 'Claimed' : 'Available'}
                </span>
              </div>

              <div className="text-xs text-slate-400 font-mono space-y-1">
                <div>Seat: <span className="text-slate-200">{inv.assignedSeat}</span></div>
                <div>Tier: <span className="text-cyan-400 capitalize">{inv.skillTierGranted}</span></div>
                {inv.claimedByCallsign && (
                  <div>Pilot: <span className="text-emerald-400">{inv.claimedByCallsign}</span> ({inv.claimedAt})</div>
                )}
              </div>

              {!inv.claimed && (
                <button
                  onClick={() => copyCode(inv.inviteCode)}
                  className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedCode === inv.inviteCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied Code
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy Code
                    </>
                  )}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Pilot Dossiers Registry */}
      <div className="space-y-4 pt-4 border-t border-slate-800">
        <h3 className="text-base font-bold text-white font-mono flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-cyan-400" />
          Active Pilot Dossiers ({dossiers.length})
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {dossiers.map((pilot) => (
            <div key={pilot.id} className="p-4 rounded-xl border border-slate-800 bg-slate-900/50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800/40">
                  {pilot.clearanceLevel}
                </span>
                <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  {pilot.status}
                </span>
              </div>

              <div>
                <h4 className="text-base font-bold text-white font-mono">{pilot.callsign}</h4>
                <div className="text-xs text-slate-400 font-mono">{pilot.rank}</div>
              </div>

              <div className="space-y-1.5 text-xs font-mono pt-2 border-t border-slate-800/60">
                <div className="flex justify-between">
                  <span className="text-slate-500">Discipline:</span>
                  <span className="text-slate-300 truncate max-w-[120px]">{pilot.primaryDiscipline}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Sync Latency:</span>
                  <span className="text-cyan-400 font-bold">{pilot.syncLatencyMs}ms</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Accuracy:</span>
                  <span className="text-emerald-400 font-bold">{pilot.neuralAccuracy}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Squad Role:</span>
                  <span className="text-purple-400 font-bold">{pilot.squadRole}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
