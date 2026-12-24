import React, { useState, useEffect } from 'react';
import { 
  BookOpen, ThumbsUp, CheckCircle, Plus, Search,
  Lightbulb, ChevronRight, X
} from 'lucide-react';
import { GuideItem, CoachTipItem } from '../types';
import { collection, doc, query, where, orderBy, limit, onSnapshot, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, isCloudUser, handleFirestoreError, OperationType } from '../lib/firebase';

export const GuidesTab: React.FC = () => {
  const [guides, setGuides] = useState<GuideItem[]>([]);
  const [tips, setTips] = useState<CoachTipItem[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedGame, setSelectedGame] = useState("all");
  const [selectedGuide, setSelectedGuide] = useState<GuideItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newGame, setNewGame] = useState("Marvel Rivals");
  const [newCategory, setNewCategory] = useState<string>("Macro Strategy");
  const [newContent, setNewContent] = useState("");
  const [newStep, setNewStep] = useState("");
  const [stepsList, setStepsList] = useState<string[]>([]);

  useEffect(() => {
    fetch('/api/tips')
      .then(res => res.json())
      .then(data => setTips(data))
      .catch(err => console.error("Failed to load tips", err));

    const currentUser = auth.currentUser;
    if (isCloudUser(currentUser) && currentUser) {
      const q = query(
        collection(db, 'guides'),
        where('userId', '==', currentUser.uid),
        orderBy('updatedAt', 'desc'),
        limit(50)
      );
      const unsub = onSnapshot(
        q,
        (snap) => {
          const docs: GuideItem[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              title: data.title || '',
              game: data.game || '',
              category: data.category || 'Macro Strategy',
              author: data.author || 'Pilot',
              verified: Boolean(data.verified),
              upvotes: typeof data.upvotes === 'number' ? data.upvotes : 0,
              content: data.content || '',
              keySteps: Array.isArray(data.keySteps) ? data.keySteps : [],
              tags: Array.isArray(data.tags) ? data.tags : [],
              recommendedTier: data.recommendedTier || 'recruit',
              updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString().split('T')[0] : String(data.updatedAt || ''),
            } as GuideItem;
          });
          if (docs.length > 0) {
            setGuides(docs);
          } else {
            fetch('/api/guides')
              .then(res => res.json())
              .then(data => setGuides(data))
              .catch(err => console.error("Failed to load guides", err));
          }
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'guides');
          } catch (loggedErr) {
            console.warn('Guides Firestore listener warning:', loggedErr);
          }
        }
      );
      return () => unsub();
    }

    fetch('/api/guides')
      .then(res => res.json())
      .then(data => setGuides(data))
      .catch(err => console.error("Failed to load guides", err));
  }, []);

  const filteredGuides = guides.filter(g => {
    const matchesSearch = g.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          g.content.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          g.tags.some(t => t.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesGame = selectedGame === "all" || g.game.toLowerCase().includes(selectedGame.toLowerCase());
    return matchesSearch && matchesGame;
  });

  const handleUpvote = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const target = guides.find(g => g.id === id);
    const nextUpvotes = Math.min(1000000, (target?.upvotes || 0) + 1);
    setGuides(prev => prev.map(g => g.id === id ? { ...g, upvotes: nextUpvotes } : g));

    const currentUser = auth.currentUser;
    if (isCloudUser(currentUser) && currentUser && id.startsWith('gd_')) {
      try {
        await updateDoc(doc(db, 'guides', id), {
          upvotes: nextUpvotes,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `guides/${id}`);
        } catch (loggedErr) {
          console.warn('Guide upvote sync warning:', loggedErr);
        }
      }
    }
  };

  const handleAddStep = () => {
    if (newStep.trim()) {
      setStepsList([...stepsList, newStep.trim()]);
      setNewStep("");
    }
  };

  const handleCreateGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    const safeTitle = newTitle.trim().slice(0, 200);
    const safeGame = newGame.trim().slice(0, 100) || 'Marvel Rivals';
    const validCategories = ['Macro Strategy', 'Mechanics & Aim', 'Economic Exploit', 'Team-Up Synergy'];
    const safeCategory = validCategories.includes(newCategory) ? newCategory : 'Macro Strategy';
    const safeContent = newContent.trim().slice(0, 4000);
    const safeSteps = (stepsList.length > 0 ? stepsList : ["Calibrate telemetry baseline"]).slice(0, 20).map(s => s.slice(0, 500));
    const safeTags = [safeGame.split(" ")[0] || "Meta", "Meta", "Buddy"].slice(0, 10).map(t => t.slice(0, 40));

    const currentUser = auth.currentUser;
    if (isCloudUser(currentUser) && currentUser) {
      const guideId = 'gd_' + Math.random().toString(36).substring(2, 9) + '_' + Date.now().toString(36);
      try {
        await setDoc(doc(db, 'guides', guideId), {
          id: guideId,
          userId: currentUser.uid,
          title: safeTitle,
          game: safeGame,
          category: safeCategory,
          author: (currentUser.displayName || 'Pilot').slice(0, 100),
          verified: false,
          upvotes: 0,
          content: safeContent,
          keySteps: safeSteps,
          tags: safeTags,
          recommendedTier: 'recruit',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setIsModalOpen(false);
        setNewTitle("");
        setNewContent("");
        setStepsList([]);
        return;
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.CREATE, `guides/${guideId}`);
        } catch (loggedErr) {
          console.error('Failed to save guide to Firestore:', loggedErr);
        }
      }
    }

    try {
      const res = await fetch('/api/guides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: safeTitle,
          game: safeGame,
          category: safeCategory,
          content: safeContent,
          keySteps: safeSteps,
          tags: safeTags
        })
      });
      const created = await res.json();
      setGuides([created, ...guides]);
      setIsModalOpen(false);
      setNewTitle("");
      setNewContent("");
      setStepsList([]);
    } catch (err) {
      console.error("Failed to create guide", err);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-cyan-400" />
            Tactical Guides & Verified Methodologies
          </h2>
          <p className="text-slate-400 text-sm">
            Exploits, mechanical frameworks, and frame-accurate timing routes vetted by Sensei coaches.
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-cyan-500/20 cursor-pointer w-fit"
        >
          <Plus className="w-4 h-4" />
          Publish Tactical Guide
        </button>
      </div>

      {/* Quick Coach Tips Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {tips.map((tip) => (
          <div key={tip.id} className="p-3.5 rounded-xl border border-slate-800 bg-slate-900/60 flex items-start gap-3">
            <div className="w-7 h-7 rounded-lg bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center text-yellow-400 shrink-0 mt-0.5">
              <Lightbulb className="w-4 h-4" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-cyan-400 font-bold">{tip.game}</span>
                <span className="text-emerald-400">Impact {tip.impactScore}</span>
              </div>
              <p className="text-xs text-slate-300 font-sans leading-snug">{tip.tip}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filter & Search Controls */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search guides by title, hero, exploit or mechanic..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-800 bg-slate-900 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <select
          value={selectedGame}
          onChange={(e) => setSelectedGame(e.target.value)}
          className="px-4 py-2.5 rounded-xl border border-slate-800 bg-slate-900 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500 cursor-pointer"
        >
          <option value="all">All Disciplines</option>
          <option value="Marvel Rivals">Marvel Rivals</option>
          <option value="Kingdom Come">Kingdom Come: Deliverance</option>
          <option value="Forza">Forza Horizon</option>
          <option value="Cyberpunk">Cyberpunk 2077</option>
        </select>
      </div>

      {/* Guides Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredGuides.map((guide) => (
          <div
            key={guide.id}
            onClick={() => setSelectedGuide(guide)}
            className="p-5 rounded-2xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900 hover:border-slate-700 transition-all cursor-pointer flex flex-col justify-between space-y-4"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/60 text-cyan-400 border border-cyan-800/40">
                  {guide.category}
                </span>

                <div className="flex items-center gap-2">
                  {guide.verified && (
                    <span className="flex items-center gap-1 text-[10px] font-mono text-emerald-400">
                      <CheckCircle className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  )}
                  <button
                    onClick={(e) => handleUpvote(guide.id, e)}
                    className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-mono transition-colors"
                  >
                    <ThumbsUp className="w-3 h-3 text-cyan-400" />
                    {guide.upvotes}
                  </button>
                </div>
              </div>

              <h3 className="text-base font-bold text-white tracking-tight leading-snug">
                {guide.title}
              </h3>
              <div className="text-xs text-slate-400 font-mono mt-1">
                {guide.game} • by {guide.author}
              </div>

              <p className="text-xs text-slate-300 font-sans mt-3 line-clamp-2 leading-relaxed">
                {guide.content}
              </p>
            </div>

            <div className="pt-3 border-t border-slate-800/60 flex items-center justify-between">
              <div className="flex flex-wrap gap-1.5">
                {guide.tags.map((tag, i) => (
                  <span key={i} className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-950 text-slate-400 border border-slate-800">
                    #{tag}
                  </span>
                ))}
              </div>

              <span className="text-xs text-cyan-400 font-mono flex items-center gap-1">
                View <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Guide Detail Modal */}
      {selectedGuide && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-800 pb-4">
              <div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-400 border border-cyan-800/40">
                  {selectedGuide.category} • {selectedGuide.game}
                </span>
                <h3 className="text-xl font-bold text-white mt-2">{selectedGuide.title}</h3>
                <div className="text-xs text-slate-400 font-mono mt-1">
                  Authored by {selectedGuide.author} • {selectedGuide.upvotes} endorsements
                </div>
              </div>
              <button 
                onClick={() => setSelectedGuide(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm text-slate-300 leading-relaxed font-sans">
              <p>{selectedGuide.content}</p>

              <div>
                <h4 className="text-xs font-mono uppercase text-cyan-400 tracking-wider font-semibold mb-2">
                  Execution Protocol:
                </h4>
                <div className="space-y-2">
                  {selectedGuide.keySteps.map((step, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-start gap-3">
                      <span className="w-5 h-5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 flex items-center justify-center text-xs font-mono shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-xs text-slate-200">{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-between items-center pt-4 border-t border-slate-800">
              <button
                onClick={(e) => handleUpvote(selectedGuide.id, e)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono flex items-center gap-2 cursor-pointer"
              >
                <ThumbsUp className="w-4 h-4 text-cyan-400" />
                Upvote ({selectedGuide.upvotes})
              </button>

              <button
                onClick={() => setSelectedGuide(null)}
                className="px-4 py-2 rounded-xl bg-cyan-500 text-black font-bold text-xs cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Guide Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">Publish New Tactical Guide</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateGuide} className="space-y-4">
              <div>
                <label className="text-xs text-slate-400 font-mono block mb-1">Guide Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Midtown Point 2 Psionic Gap Jump"
                  className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400 font-mono block mb-1">Game</label>
                  <select
                    value={newGame}
                    onChange={(e) => setNewGame(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs font-mono text-white"
                  >
                    <option value="Marvel Rivals">Marvel Rivals</option>
                    <option value="Forza Horizon">Forza Horizon</option>
                    <option value="Cyberpunk 2077">Cyberpunk 2077</option>
                    <option value="Kingdom Come: Deliverance">Kingdom Come: Deliverance</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400 font-mono block mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-xs font-mono text-white"
                  >
                    <option value="Macro Strategy">Macro Strategy</option>
                    <option value="Mechanics & Aim">Mechanics & Aim</option>
                    <option value="Economic Exploit">Economic Exploit</option>
                    <option value="Team-Up Synergy">Team-Up Synergy</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-400 font-mono block mb-1">Overview & Context</label>
                <textarea
                  rows={3}
                  required
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Describe the strategic advantage and timing requirements..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-sm text-white font-sans"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 font-mono block mb-1">Key Steps</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newStep}
                    onChange={(e) => setNewStep(e.target.value)}
                    placeholder="Add step..."
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddStep}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-mono text-cyan-400 hover:bg-slate-700 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
                {stepsList.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {stepsList.map((s, i) => (
                      <div key={i} className="text-xs text-slate-300 font-mono bg-slate-950 p-1.5 rounded border border-slate-800">
                        {i + 1}. {s}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-mono text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-xs font-bold text-black cursor-pointer"
                >
                  Publish Guide
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
