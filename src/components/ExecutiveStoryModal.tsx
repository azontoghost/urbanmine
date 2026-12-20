import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { usePipelineBundle } from '../engine/pipelineLoader';
import { WorkbenchTab } from '../engine/urlState';

interface ExecutiveStoryModalProps {
  open: boolean;
  onClose: () => void;
  onJumpToTab: (tab: WorkbenchTab) => void;
}

export const ExecutiveStoryModal: React.FC<ExecutiveStoryModalProps> = ({
  open,
  onClose,
  onJumpToTab,
}) => {
  const { bundle } = usePipelineBundle();
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setStepIdx((s) => Math.min(4, s + 1));
      if (e.key === 'ArrowLeft') setStepIdx((s) => Math.max(0, s - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const gat = bundle?.empiricalValidation?.gatTrafficking;
  const ineq = bundle?.cityInequality?.summary;
  const rubin = bundle?.rubinDiagnostics;
  const hubsTotalGain85 = (bundle?.hubCounterfactuals ?? []).reduce(
    (acc, h) => acc + h.total_gain_85_musd,
    0
  );

  const stops: {
    kicker: string;
    title: string;
    headlineStat: string;
    body: string;
    tab: WorkbenchTab;
    cta: string;
  }[] = [
    {
      kicker: 'STOP 1 OF 5 · DYNAMIC URBAN ORE BODY',
      title: 'Cities Hold $193.1B in Critical Minerals—And $163.3B in Toxic Risk',
      headlineStat: `$${Math.round(ineq?.total_gross_ore_musd ?? 193065).toLocaleString()}M Gross Ore`,
      body: 'Tracking 54 equipment categories with Weibull obsolescence and EU criticality weights reveals that mass-only metrics hide whether cities unlock cobalt, gold, and neodymium—or leak lead and flame retardants.',
      tab: 'twin',
      cta: 'Explore Digital Twin',
    },
    {
      kicker: 'STOP 2 OF 5 · UNSUPERVISED TRADE SURVEILLANCE',
      title: 'Directed-Asymmetry GAT Catches Disguised Scrap Exports',
      headlineStat: `${((gat?.roc_auc ?? 0.8316) * 100).toFixed(1)}% ROC-AUC · 100% P@15`,
      body: 'Trained strictly without enforcement labels across 87,615 CEPII BACI trade edges, our two-head GAT separates one-way dumping toward weak-enforcement ports from bidirectional intra-EU smelter commerce (+40.6 pp AUC over classical gravity).',
      tab: 'gnn',
      cta: 'Inspect Trade Corridors',
    },
    {
      kicker: 'STOP 3 OF 5 · NON-CIRCULAR HUB IMPUTATION',
      title: 'Bayesian Space-Time BYM2 Uncovers 2,070 kt of Informal Dismantling',
      headlineStat: `${Math.round(rubin?.globalHubsMeanKt ?? 2070).toLocaleString()} ± ${Math.round(rubin?.totalRubinSdKt ?? 220)} kt/yr`,
      body: 'Calibrated solely against 12 peer-reviewed field audits (91.7% leave-one-hub-out coverage), shifting 50% of hub throughput into formal hydrometallurgy unlocks $2.91B/yr in combined mineral, health, and carbon-finance gains.',
      tab: 'gnn',
      cta: 'View Hub Posteriors',
    },
    {
      kicker: 'STOP 4 OF 5 · CAUSAL POLICY PROOF',
      title: 'EPR + Basel Enforcement Cuts Leakage Without Displacing Waste',
      headlineStat: '-0.123σ Leakage (p < 0.001)',
      body: 'Staggered Callaway & Sant’Anna difference-in-differences across 42 economies rejects regulatory waste leakage: combining Extended Producer Responsibility with Basel border enforcement cuts disguised exports with HonestDiD robustness M* = 3.67.',
      tab: 'causal',
      cta: 'Review Event Studies',
    },
    {
      kicker: 'STOP 5 OF 5 · CITY-SCALE ENVIRONMENTAL JUSTICE',
      title: 'Affluent Cities Capture 55% of Formal Ore; Informal Hubs Bear Toxic Heat',
      headlineStat: `Gini ${(ineq?.gini_formal_ore_wealth ?? 0.5359).toFixed(3)} · +13.9% Hub Tox`,
      body: `Across ${ineq?.n_cities ?? 323} global urban centres (${(ineq?.total_urban_pop_2025_m ?? 1345.9).toFixed(0)}M residents), Spatial Durbin models confirm strong metropolitan spillovers and an EKC turning point at $26,310/cap—plus $${Math.round(hubsTotalGain85).toLocaleString()}M/yr hub formalization upside.`,
      tab: 'scorecard',
      cta: 'Search My City',
    },
  ];

  const current = stops[stepIdx];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2e2e2e] rounded-md shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 bg-gradient-to-r from-[#b8862d] via-[#143a52] to-[#9b2c2c]" />
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-mono font-semibold tracking-wider text-[#9c6f19] dark:text-[#d4a84f]">
                {current.kicker}
              </p>
              <h2
                id="story-modal-title"
                className="mt-1 text-lg font-serif font-bold text-[#1c1917] dark:text-[#f5f5f4] leading-snug"
              >
                {current.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close story walkthrough"
              className="p-1.5 rounded text-[#57534e] dark:text-[#a8a29e] hover:bg-[#f5f2ec] dark:hover:bg-[#242424]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-4 py-3 rounded bg-[#f9f8f4] dark:bg-[#1e1e1e] border border-[#e5dfd5] dark:border-[#2c2c2c]">
            <div className="text-xl font-mono font-bold text-[#143a52] dark:text-[#7dd3fc]">
              {current.headlineStat}
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[#44403c] dark:text-[#d6d3d1]">
              {current.body}
            </p>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-1.5">
              {stops.map((s, idx) => (
                <button
                  key={s.kicker}
                  type="button"
                  onClick={() => setStepIdx(idx)}
                  aria-label={`Go to stop ${idx + 1}`}
                  className={`h-2 rounded-full transition-all ${
                    idx === stepIdx
                      ? 'w-6 bg-[#143a52] dark:bg-[#7dd3fc]'
                      : 'w-2 bg-[#d6d3cb] dark:bg-[#3a3a3a]'
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={stepIdx === 0}
                onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#cfc8be] dark:border-[#333] text-[#44403c] dark:text-[#d6d3d1] disabled:opacity-40"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Prev
              </button>

              <button
                type="button"
                onClick={() => {
                  onJumpToTab(current.tab);
                  onClose();
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-[#143a52] text-white hover:bg-[#1c4e6d]"
              >
                <Compass className="w-3.5 h-3.5" /> {current.cta}
              </button>

              {stepIdx < stops.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStepIdx((s) => Math.min(stops.length - 1, s + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-[#cfc8be] dark:border-[#333] text-[#44403c] dark:text-[#d6d3d1]"
                >
                  Next <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-[#9c6f19] text-white"
                >
                  Done
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
