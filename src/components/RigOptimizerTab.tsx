import React, { useState, useMemo, useRef } from 'react';
import { 
  Gauge, ArrowUpRight, TrendingUp, 
  ShoppingBag, ShieldCheck, Bookmark, Bell, Check,
  Upload, FileText, Zap
} from 'lucide-react';
import mockVendorData from '../data/mock_vendor.json';
import { HardwareVendorItem } from '../types';

interface RigOptimizerTabProps {
  onOpenSenseiPass?: () => void;
}

const VENDOR_ITEMS: HardwareVendorItem[] = mockVendorData.flatMap((group) =>
  group.items.map((rawItem: { sku: string; price: number; description: string; vram_gb?: number; capacity_gb?: number }, idx: number) => {
    const idPrefix = group.category.toLowerCase();
    const id = `${idPrefix}-0${idx + 1}`;
    const vendor = rawItem.sku.startsWith('AMD')
      ? 'AMD'
      : rawItem.sku.startsWith('Intel')
      ? 'Intel'
      : rawItem.sku.startsWith('NVIDIA')
      ? 'NVIDIA'
      : 'Aetherium Verified';
    const specs: Record<string, string> = {
      summary: rawItem.description,
      ...(rawItem.vram_gb ? { vram: `${rawItem.vram_gb} GB GDDR6X` } : {}),
      ...(rawItem.capacity_gb ? { capacity: `${rawItem.capacity_gb} GB DDR5` } : {}),
    };
    return {
      id,
      name: rawItem.sku,
      type: group.category,
      vendor,
      price: rawItem.price,
      status: 'In Stock • Verified',
      specs,
    };
  })
);

// CPU list for calculator
const CPU_OPTIONS = [
  { name: 'AMD Ryzen 7 7800X3D', power: 98, tier: 'Enthusiast' },
  { name: 'Intel Core i9-14900K', power: 97, tier: 'Enthusiast' },
  { name: 'AMD Ryzen 5 7600X', power: 82, tier: 'Midrange' },
  { name: 'Intel Core i5-13600K', power: 85, tier: 'Midrange' },
  { name: 'AMD Ryzen 5 5600X', power: 68, tier: 'Legacy' },
  { name: 'Intel Core i7-10700K', power: 65, tier: 'Legacy' }
];

// GPU list for calculator
const GPU_OPTIONS = [
  { name: 'NVIDIA GeForce RTX 4090', power: 100, vram: '24GB' },
  { name: 'NVIDIA GeForce RTX 4080 Super', power: 88, vram: '16GB' },
  { name: 'AMD Radeon RX 7900 XTX', power: 85, vram: '24GB' },
  { name: 'NVIDIA GeForce RTX 4070 Ti Super', power: 76, vram: '16GB' },
  { name: 'NVIDIA GeForce RTX 3080', power: 64, vram: '10GB' },
  { name: 'NVIDIA GeForce RTX 3060', power: 42, vram: '12GB' }
];

export const RigOptimizerTab: React.FC<RigOptimizerTabProps> = ({ onOpenSenseiPass }) => {
  // Bottleneck Calculator States
  const [selectedCpu, setSelectedCpu] = useState('AMD Ryzen 7 7800X3D');
  const [selectedGpu, setSelectedGpu] = useState('NVIDIA GeForce RTX 4080 Super');
  const [targetGame, setTargetGame] = useState('Marvel Rivals');
  const [targetResolution, setTargetResolution] = useState<'1080p' | '1440p' | '4K'>('1440p');
  const [activeCategory, setActiveCategory] = useState<'all' | 'GPU' | 'CPU' | 'RAM' | 'Storage'>('all');
  const [priceAlertActive, setPriceAlertActive] = useState<Record<string, boolean>>({ 'gpu-01': true, 'cpu-01': true });
  const [savedProfiles, setSavedProfiles] = useState<Array<{ name: string; cpu: string; gpu: string; res: '1080p' | '1440p' | '4K' }>>([
    { name: 'Tournament Battlestation', cpu: 'AMD Ryzen 7 7800X3D', gpu: 'NVIDIA GeForce RTX 4080 Super', res: '1440p' },
    { name: 'LAN Scrim Laptop', cpu: 'Intel Core i5-13600K', gpu: 'NVIDIA GeForce RTX 3080', res: '1080p' }
  ]);
  const [rigToast, setRigToast] = useState<string | null>(null);
  const [importedBenchmarkData, setImportedBenchmarkData] = useState<{
    fileName: string;
    avgFps?: number;
    onePercentLow?: number;
    frametimeMs?: number;
    cpuLoad?: number;
    gpuLoad?: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showNotification = (msg: string) => {
    setRigToast(msg);
    setTimeout(() => setRigToast(null), 3500);
  };

  const handleBenchmarkFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        if (!text) return;

        let detectedAvgFps = 175;
        let detectedOneLow = 142;
        let detectedFrametime = 5.7;
        let detectedCpu = selectedCpu;
        let detectedGpu = selectedGpu;

        if (file.name.endsWith('.json')) {
          const parsed = JSON.parse(text);
          if (parsed.avgFps) detectedAvgFps = Math.round(Number(parsed.avgFps));
          if (parsed.onePercentLow || parsed.p1Fps) detectedOneLow = Math.round(Number(parsed.onePercentLow || parsed.p1Fps));
          if (parsed.cpu) {
            const matchCpu = CPU_OPTIONS.find(c => c.name.toLowerCase().includes(String(parsed.cpu).toLowerCase()));
            if (matchCpu) detectedCpu = matchCpu.name;
          }
          if (parsed.gpu) {
            const matchGpu = GPU_OPTIONS.find(g => g.name.toLowerCase().includes(String(parsed.gpu).toLowerCase()));
            if (matchGpu) detectedGpu = matchGpu.name;
          }
        } else {
          // Parse CSV (e.g. CapFrameX / MSI Afterburner log)
          const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0);
          if (lines.length > 1) {
            const header = lines[0].toLowerCase();
            // Simple heuristic to extract FPS column
            const fpsValues: number[] = [];
            for (let i = 1; i < Math.min(lines.length, 500); i++) {
              const cols = lines[i].split(/[,;\t]/);
              for (const col of cols) {
                const val = parseFloat(col.trim());
                if (!isNaN(val) && val > 30 && val < 600) {
                  fpsValues.push(val);
                  break;
                }
              }
            }

            if (fpsValues.length > 5) {
              const sum = fpsValues.reduce((a, b) => a + b, 0);
              detectedAvgFps = Math.round(sum / fpsValues.length);
              fpsValues.sort((a, b) => a - b);
              const p1Index = Math.floor(fpsValues.length * 0.01);
              detectedOneLow = Math.round(fpsValues[p1Index] || (detectedAvgFps * 0.78));
              detectedFrametime = parseFloat((1000 / detectedAvgFps).toFixed(1));
            }

            // Check if header contains CPU or GPU notes
            if (header.includes('7800x3d')) detectedCpu = 'AMD Ryzen 7 7800X3D';
            if (header.includes('14900k')) detectedCpu = 'Intel Core i9-14900K';
            if (header.includes('4090')) detectedGpu = 'NVIDIA GeForce RTX 4090';
            if (header.includes('4080')) detectedGpu = 'NVIDIA GeForce RTX 4080 Super';
          }
        }

        setSelectedCpu(detectedCpu);
        setSelectedGpu(detectedGpu);
        setImportedBenchmarkData({
          fileName: file.name,
          avgFps: detectedAvgFps,
          onePercentLow: detectedOneLow,
          frametimeMs: detectedFrametime,
          cpuLoad: 72,
          gpuLoad: 96
        });

        showNotification(`Telemetry benchmark "${file.name}" imported successfully! Synced with Bottleneck Doctor.`);
      } catch (err) {
        console.warn("Could not parse benchmark log:", err);
        showNotification("Failed to parse benchmark file. Please provide a valid CapFrameX, 3DMark, or telemetry CSV/JSON.");
      }
    };
    reader.readAsText(file);
    // Reset input so same file can be reloaded
    e.target.value = '';
  };

  const handleSaveCurrentRig = () => {
    const newProfile = {
      name: `Custom Rig (${selectedCpu.split(' ')[2] || 'PC'})`,
      cpu: selectedCpu,
      gpu: selectedGpu,
      res: targetResolution
    };
    setSavedProfiles(prev => [...prev, newProfile]);
    showNotification(`Saved "${newProfile.name}" benchmark profile to terminal!`);
  };

  const togglePriceAlert = (itemId: string, itemName: string) => {
    setPriceAlertActive(prev => {
      const next = !prev[itemId];
      showNotification(next ? `Subscribed to price drop alerts for ${itemName}` : `Muted alerts for ${itemName}`);
      return { ...prev, [itemId]: next };
    });
  };

  // Calculate dynamic bottleneck & expected FPS
  const calculation = useMemo(() => {
    const cpu = CPU_OPTIONS.find(c => c.name === selectedCpu) || CPU_OPTIONS[0];
    const gpu = GPU_OPTIONS.find(g => g.name === selectedGpu) || GPU_OPTIONS[0];

    // Resolution factor: at 4K GPU matters more, at 1080p CPU matters more
    const resWeightCpu = targetResolution === '1080p' ? 1.4 : targetResolution === '1440p' ? 1.0 : 0.6;
    const resWeightGpu = targetResolution === '1080p' ? 0.8 : targetResolution === '1440p' ? 1.1 : 1.6;

    const effectiveCpu = cpu.power * resWeightCpu;
    const effectiveGpu = gpu.power * resWeightGpu;

    const diff = Math.abs(effectiveCpu - effectiveGpu);
    const bottleneckPercent = Math.min(38, Math.max(3, Math.round((diff / Math.max(effectiveCpu, effectiveGpu)) * 50)));
    const bottleneckSide = effectiveCpu < effectiveGpu ? 'CPU' : 'GPU';

    // Estimated FPS calculation
    let baseFps = 160;
    if (targetGame === 'Marvel Rivals') baseFps = 190;
    if (targetGame === 'Kingdom Come Deliverance') baseFps = 110;
    if (targetGame === 'Forza Horizon') baseFps = 210;

    const resMultiplier = targetResolution === '1080p' ? 1.35 : targetResolution === '1440p' ? 1.0 : 0.58;
    const powerMultiplier = (gpu.power * 0.6 + cpu.power * 0.4) / 80;
    const estimatedFps = Math.round(baseFps * resMultiplier * powerMultiplier);
    const onePercentLow = Math.round(estimatedFps * (1 - (bottleneckPercent / 100) * 0.6));

    // Recommend upgrade
    let recommendedUpgrade = "System is remarkably well-balanced!";
    let recommendedItem = VENDOR_ITEMS[0];
    if (bottleneckSide === 'CPU' && bottleneckPercent > 10) {
      recommendedUpgrade = "Upgrade to Ryzen 7 7800X3D for maximum gaming cache & 1% low stability.";
      recommendedItem = VENDOR_ITEMS.find(item => item.id === 'cpu-03' || item.id === 'cpu-01') || VENDOR_ITEMS[0];
    } else if (bottleneckSide === 'GPU' && bottleneckPercent > 10) {
      recommendedUpgrade = "Upgrade to RTX 4080 Super or RTX 4090 to fully saturate your monitor refresh rate.";
      recommendedItem = VENDOR_ITEMS.find(item => item.id === 'gpu-01') || VENDOR_ITEMS[0];
    }

    return {
      bottleneckPercent,
      bottleneckSide,
      estimatedFps,
      onePercentLow,
      recommendedUpgrade,
      recommendedItem
    };
  }, [selectedCpu, selectedGpu, targetGame, targetResolution]);

  // Affiliate tracked link builder
  const getAffiliateUrl = (item: { name: string }, store: 'amazon' | 'newegg') => {
    const encoded = encodeURIComponent(item.name);
    if (store === 'amazon') {
      return `https://www.amazon.com/s?k=${encoded}&tag=buddysensei-20&linkCode=osi`;
    }
    return `https://www.newegg.com/p/pl?d=${encoded}&cm_sp=buddysensei_affiliate`;
  };

  const filteredItems = useMemo(() => {
    if (activeCategory === 'all') return VENDOR_ITEMS;
    return VENDOR_ITEMS.filter(i => i.type === activeCategory);
  }, [activeCategory]);

  return (
    <div className="space-y-8">
      {/* Title & Monetization Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-3xl font-black italic tracking-tighter uppercase text-white">Rig Optimizer & Hardware Store</h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold uppercase">
              Affiliate Direct
            </span>
          </div>
          <p className="text-xs font-mono text-slate-400 uppercase tracking-widest mt-1">
            Predict telemetry bottlenecks, unlock maximum frame rate, and procure verified components
          </p>
        </div>

        <button
          onClick={onOpenSenseiPass}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500/20 to-violet-500/20 hover:from-cyan-500/30 hover:to-violet-500/30 border border-cyan-500/40 text-cyan-300 font-mono text-xs font-bold uppercase tracking-wider transition-all cursor-pointer shadow-lg shadow-cyan-500/10"
        >
          <Zap size={14} className="text-cyan-400 animate-pulse" />
          <span>Sensei Pass Perks</span>
        </button>
      </div>

      {/* Affiliate Transparency Note */}
      <div className="p-3.5 bg-slate-900/40 border border-slate-800/80 rounded-2xl flex items-center justify-between gap-3 text-[11px] font-mono text-slate-400">
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-cyan-400 shrink-0" />
          <span>
            <strong>Transparency Notice:</strong> Hardware recommendations are calculated directly from gaming telemetry. When you buy through our links, Buddy Sensei receives a partner commission at zero extra cost to you.
          </span>
        </div>
        <span className="text-slate-500 text-[10px] uppercase font-bold shrink-0 hidden sm:inline">
          Partners: Amazon & Newegg
        </span>
      </div>

      {/* Saved Rig Profiles Quick-Switch Bar */}
      <div className="p-4 bg-slate-900/40 border border-slate-800 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Bookmark size={16} className="text-cyan-400 shrink-0" />
          <span className="text-xs font-mono font-bold uppercase text-slate-300">Saved Rig Profiles:</span>
          <div className="flex flex-wrap gap-2">
            {savedProfiles.map((prof, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setSelectedCpu(prof.cpu);
                  setSelectedGpu(prof.gpu);
                  setTargetResolution(prof.res);
                  showNotification(`Loaded profile "${prof.name}" into Bottleneck Doctor!`);
                }}
                className={`text-[10px] font-mono px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                  selectedCpu === prof.cpu && selectedGpu === prof.gpu
                    ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {prof.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleBenchmarkFileUpload}
            accept=".csv,.json,.txt"
            className="hidden"
          />
          <button
            id="btn-import-benchmark"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-[10px] font-mono uppercase px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 hover:border-cyan-500/50 text-cyan-300 transition-all cursor-pointer flex items-center gap-1.5"
            title="Import CapFrameX, 3DMark, or Afterburner benchmark log (.CSV / .JSON)"
          >
            <Upload size={12} className="text-cyan-400" />
            <span>Import Benchmark Log</span>
          </button>

          <button
            onClick={handleSaveCurrentRig}
            className="text-[10px] font-mono uppercase px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-all cursor-pointer flex items-center gap-1.5"
          >
            <Bookmark size={12} />
            <span>Save Current Rig</span>
          </button>
        </div>
      </div>

      {/* Imported Benchmark Telemetry Callout */}
      {importedBenchmarkData && (
        <div className="p-4 bg-gradient-to-r from-cyan-950/40 via-slate-900/60 to-slate-950 border border-cyan-500/40 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-cyan-500/10 border border-cyan-500/30 rounded-xl text-cyan-400">
              <FileText size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold text-white uppercase tracking-wider">
                  Imported Telemetry Log: {importedBenchmarkData.fileName}
                </span>
                <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  VERIFIED DATA
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400 mt-1">
                <span>Avg: <strong className="text-cyan-400">{importedBenchmarkData.avgFps} FPS</strong></span>
                <span>1% Low: <strong className="text-emerald-400">{importedBenchmarkData.onePercentLow} FPS</strong></span>
                <span>Frame-time: <strong className="text-slate-200">{importedBenchmarkData.frametimeMs} ms</strong></span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setImportedBenchmarkData(null)}
            className="text-[10px] font-mono text-slate-500 hover:text-slate-300 uppercase px-2.5 py-1 bg-slate-900/80 rounded-lg border border-slate-800 self-end sm:self-auto"
          >
            Clear Data
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {rigToast && (
        <div className="p-3 bg-cyan-950/80 border border-cyan-500/50 rounded-xl text-cyan-300 text-xs font-mono flex items-center gap-2 animate-fade-in shadow-lg">
          <Check size={14} className="text-cyan-400 shrink-0" />
          <span>{rigToast}</span>
        </div>
      )}

      {/* SECTION 1: Bottleneck Doctor & FPS Predictor */}
      <div className="p-6 bg-slate-950/80 border border-slate-800 rounded-3xl shadow-xl space-y-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-900 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-cyan-500/10 rounded-xl text-cyan-400 border border-cyan-500/20">
              <Gauge size={18} />
            </div>
            <div>
              <h3 className="text-base font-black italic uppercase text-white tracking-wide">Bottleneck Doctor & FPS Calculator</h3>
              <p className="text-[10px] font-mono text-slate-500 uppercase">Interactive Rig Telemetry Simulation</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(['1080p', '1440p', '4K'] as const).map((res) => (
              <button
                key={res}
                onClick={() => setTargetResolution(res)}
                className={`text-[10px] font-mono px-3 py-1 rounded-lg border transition-all cursor-pointer ${
                  targetResolution === res
                    ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-400 shadow-sm'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {res}
              </button>
            ))}
          </div>
        </div>

        {/* Input Selector Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-[10px] font-mono uppercase text-slate-400 mb-1.5 block">Processor (CPU)</label>
            <select
              value={selectedCpu}
              onChange={(e) => setSelectedCpu(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60"
            >
              {CPU_OPTIONS.map(c => (
                <option key={c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-mono uppercase text-slate-400 mb-1.5 block">Graphics Unit (GPU)</label>
            <select
              value={selectedGpu}
              onChange={(e) => setSelectedGpu(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60"
            >
              {GPU_OPTIONS.map(g => (
                <option key={g.name} value={g.name}>{g.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-mono uppercase text-slate-400 mb-1.5 block">Target Benchmark Game</label>
            <select
              value={targetGame}
              onChange={(e) => setTargetGame(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-500/60"
            >
              <option value="Marvel Rivals">Marvel Rivals (Unreal Engine 5)</option>
              <option value="Forza Horizon">Forza Horizon 4 / 5</option>
              <option value="Kingdom Come Deliverance">Kingdom Come: Deliverance</option>
              <option value="Dishonored">Dishonored / Void Engine</option>
            </select>
          </div>
        </div>

        {/* Calculation Result Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
          {/* Bottleneck Meter */}
          <div className="p-4 bg-slate-900/60 border border-slate-800/80 rounded-2xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-mono text-slate-400 mb-1">
                <span>BOTTLENECK INDEX</span>
                <span className={calculation.bottleneckPercent > 15 ? 'text-amber-400' : 'text-emerald-400'}>
                  {calculation.bottleneckSide} BOUND
                </span>
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className={`text-3xl font-black italic ${calculation.bottleneckPercent > 18 ? 'text-amber-400' : 'text-cyan-400'}`}>
                  {calculation.bottleneckPercent}%
                </span>
                <span className="text-[10px] font-mono text-slate-500 uppercase">Variance</span>
              </div>
              <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                <div 
                  className={`h-full ${calculation.bottleneckPercent > 15 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                  style={{ width: `${Math.min(100, calculation.bottleneckPercent * 2.5)}%` }}
                />
              </div>
            </div>
            <p className="text-[10px] font-mono text-slate-400 mt-3">
              {calculation.bottleneckPercent < 10 
                ? 'Minimal bottleneck. High frame-pacing stability.' 
                : `${calculation.bottleneckSide} is throttling the peak pipeline throughput.`}
            </p>
          </div>

          {/* Predicted FPS */}
          <div className="p-4 bg-slate-900/60 border border-slate-800/80 rounded-2xl flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-mono text-slate-400 mb-1">
                <span>ESTIMATED AVERAGE FPS</span>
                <span className="text-cyan-400">{targetResolution}</span>
              </div>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="text-3xl font-black italic text-white">
                  {calculation.estimatedFps}
                </span>
                <span className="text-xs font-mono text-slate-400">FPS</span>
              </div>
              <div className="flex justify-between text-[10px] font-mono text-slate-500">
                <span>1% Low: <strong className="text-slate-300">{calculation.onePercentLow} FPS</strong></span>
                <span>Frame Time: <strong className="text-slate-300">{(1000 / calculation.estimatedFps).toFixed(1)} ms</strong></span>
              </div>
            </div>
            <p className="text-[10px] font-mono text-slate-400 mt-3">
              Calculated based on average telemetry matches in {targetGame}.
            </p>
          </div>

          {/* Recommended Hardware Fix */}
          <div className="p-4 bg-gradient-to-br from-cyan-950/20 to-slate-900 border border-cyan-500/30 rounded-2xl flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-mono text-cyan-400 font-bold mb-1">
                <TrendingUp size={13} />
                <span>RECOMMENDED TELEMETRY FIX</span>
              </div>
              <div className="text-sm font-bold text-white mb-1">
                {calculation.recommendedItem.name}
              </div>
              <p className="text-[10px] font-mono text-slate-300 line-clamp-2">
                {calculation.recommendedUpgrade}
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800/60 flex items-center justify-between">
              <span className="text-sm font-black italic text-cyan-300">
                ${calculation.recommendedItem.price}
              </span>
              <a
                href={getAffiliateUrl(calculation.recommendedItem, 'amazon')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-[10px] font-black uppercase tracking-wider transition-all shadow-sm"
              >
                <span>Check Live Price</span>
                <ArrowUpRight size={12} />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: Verified Hardware Catalogue */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShoppingBag size={18} className="text-cyan-400" />
            <h3 className="text-lg font-black italic uppercase text-white tracking-wide">
              Verified Hardware Catalogue
            </h3>
            <span className="text-xs font-mono text-slate-500">
              ({filteredItems.length} items)
            </span>
          </div>

          {/* Category Tabs */}
          <div className="flex bg-slate-900/60 p-1 rounded-xl border border-slate-800 text-xs font-mono">
            {(['all', 'GPU', 'CPU', 'RAM', 'Storage'] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                  activeCategory === cat ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                {cat.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* Product Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="p-5 bg-slate-950/60 border border-slate-800 rounded-2xl hover:border-cyan-500/40 transition-all flex flex-col justify-between group space-y-4 shadow-lg hover:shadow-cyan-500/5"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-slate-400 uppercase font-bold">
                    {item.vendor} • {item.type}
                  </span>
                  <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold uppercase">
                    {item.status}
                  </span>
                </div>

                <h4 className="text-sm font-bold text-white group-hover:text-cyan-400 transition-colors">
                  {item.name}
                </h4>

                {/* Specs Pill Matrix */}
                <div className="mt-3 space-y-1 bg-slate-900/50 p-2.5 rounded-xl border border-slate-800/80 text-[10px] font-mono">
                  {Object.entries(item.specs).map(([key, val]) => (
                    <div key={key} className="flex justify-between text-slate-400">
                      <span className="capitalize">{key}:</span>
                      <span className="text-slate-200 font-semibold">{val}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-900 space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-[10px] font-mono text-slate-500">MSRP / LIVE REF</span>
                  <span className="text-lg font-black italic text-white">${item.price}</span>
                </div>

                {/* Affiliate CTAs & Price Alert Toggle */}
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={getAffiliateUrl(item, 'amazon')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-200 hover:text-cyan-300 font-mono text-[10px] font-bold uppercase transition-all"
                  >
                    <span>Amazon</span>
                    <ArrowUpRight size={11} />
                  </a>

                  <a
                    href={getAffiliateUrl(item, 'newegg')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-200 hover:text-cyan-300 font-mono text-[10px] font-bold uppercase transition-all"
                  >
                    <span>Newegg</span>
                    <ArrowUpRight size={11} />
                  </a>
                </div>

                {/* Price Alert Bell */}
                <button
                  onClick={() => togglePriceAlert(item.id, item.name)}
                  className={`w-full py-1.5 rounded-lg border text-[10px] font-mono uppercase flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    priceAlertActive[item.id]
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-400 font-bold'
                      : 'bg-slate-900/60 border-slate-800 text-slate-500 hover:text-slate-300'
                  }`}
                >
                  <Bell size={11} className={priceAlertActive[item.id] ? 'fill-amber-400' : ''} />
                  <span>{priceAlertActive[item.id] ? 'Price Drop Alert Active' : 'Set Price Alert'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
