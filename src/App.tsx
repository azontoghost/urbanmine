import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FlaskConical,
  Link2,
  Moon,
  Package,
  Sun,
} from 'lucide-react';
import { ExecutiveStoryModal } from './components/ExecutiveStoryModal';
import { REGION_PROFILES } from './engine/urbanMiningData';
import { runUrbanMiningSimulation, SimulationParams } from './engine/simulations';
import { PipelineProvider, usePipelineBundle } from './engine/pipelineLoader';
import {
  GUIDED_POLICY_PRESETS,
  readInitialUrlState,
  syncUrlState,
  WorkbenchTab,
} from './engine/urlState';
import { buildZipBlob, ZipInputEntry } from './engine/zipBuilder';

// Route-level code splitting so every chunk stays well under Vite's 500 kB limit
const DigitalTwinView = lazy(() =>
  import('./components/DigitalTwinView').then((m) => ({ default: m.DigitalTwinView }))
);
const TradeGnnView = lazy(() =>
  import('./components/TradeGnnView').then((m) => ({ default: m.TradeGnnView }))
);
const CausalPolicyView = lazy(() =>
  import('./components/CausalPolicyView').then((m) => ({ default: m.CausalPolicyView }))
);
const MrioValorizationView = lazy(() =>
  import('./components/MrioValorizationView').then((m) => ({ default: m.MrioValorizationView }))
);
const ScorecardBriefView = lazy(() =>
  import('./components/ScorecardBriefView').then((m) => ({ default: m.ScorecardBriefView }))
);
const PipelineArchitectureView = lazy(() =>
  import('./components/PipelineArchitectureView').then((m) => ({
    default: m.PipelineArchitectureView,
  }))
);

type WorkspaceTheme = 'dark' | 'cream';

const DEFAULT_PARAMS: SimulationParams = {
  region: REGION_PROFILES[0],
  selectedUnuKey: 'ALL',
  lifespanMultiplier: 1.0,
  shapeMultiplier: 1.0,
  formalShare: REGION_PROFILES[0].defaultFormalShare,
  criticalityWeighting: true,
  toxicityMultiplier: 1.0,
  priceShockPct: 0,
  targetYear: 2026,
};

const NAV_ITEMS: { id: WorkbenchTab; label: string; title: string; summary: string }[] = [
  {
    id: 'twin',
    label: 'Digital Twin',
    title: 'Dynamic Urban Mining E-Waste Digital Twin',
    summary:
      '54-category Weibull stock-flow convolution, criticality-weighted mineral ore valuation, toxicity externalities, and Monte Carlo price volatility.',
  },
  {
    id: 'gnn',
    label: 'Trade GNN',
    title: 'Transboundary Leakage GAT & Space-Time BYM2 Imputation',
    summary:
      'Equal Earth (EPSG:8857) vector mapping of disguised HS-2022 trade anomalies coupled with R 10-year spatial-temporal Bayesian imputation.',
  },
  {
    id: 'causal',
    label: 'Causal Policy',
    title: 'Staggered DiD Policy Evaluation of EPR & Right-to-Repair',
    summary:
      'Callaway & Sant’Anna ATT(g, t) event-study identification with placebo, jackknife, HonestDiD, and Rubin’s Rules diagnostics.',
  },
  {
    id: 'mrio',
    label: 'MRIO & Optimizer',
    title: 'Telecoupled MRIO & Stochastic Valorization Frontier',
    summary:
      'Toxicity-weighted embodied supply-chain waste decomposition, Spatial Durbin spillovers, and multi-objective carbon-finance Pareto routing.',
  },
  {
    id: 'scorecard',
    label: 'Scorecard & Brief',
    title: 'Country Urban Ore Scorecard & Executive Policy Brief',
    summary:
      'Shareable 43-economy critical-mineral scorecards, 1200×630 social cards, and print-ready 1-page regulatory policy briefs.',
  },
  {
    id: 'pipeline',
    label: 'Pipeline & Data',
    title: 'Polyglot Research Pipeline & Canonical Crosswalk Architecture',
    summary:
      'Zero-copy Apache Parquet orchestration linking Python, R, and Stata across ISO3, 54 UNU-KEYS, HS-2022, and GADM.',
  },
];

function ViewLoadingCard() {
  return (
    <div className="p-8 bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md text-xs font-mono text-[#57534e] dark:text-[#a8a29e]">
      Loading workbench module…
    </div>
  );
}

function AppContent() {
  const [initialUrl] = useState(() => readInitialUrlState(DEFAULT_PARAMS));
  const [activeTab, setActiveTab] = useState<WorkbenchTab>(initialUrl.tab);
  const [theme, setTheme] = useState<WorkspaceTheme>('dark');
  const [simParams, setSimParams] = useState<SimulationParams>(initialUrl.params);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedBibtex, setCopiedBibtex] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const { bundle, loading: bundleLoading, mode, setMode } = usePipelineBundle();

  // Apply URL mode once on mount
  useEffect(() => {
    if (initialUrl.mode !== 'empirical') {
      setMode(initialUrl.mode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    syncUrlState(activeTab, simParams, mode);
  }, [activeTab, simParams, mode]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const idx = Number(e.key);
      if (idx >= 1 && idx <= NAV_ITEMS.length) {
        e.preventDefault();
        setActiveTab(NAV_ITEMS[idx - 1].id);
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        setActiveTab('scorecard');
        setTimeout(() => document.getElementById('city-mine-search')?.focus(), 120);
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setStoryOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const BIBTEX_ENTRY = `@software{sarkodie2026urbanmine,
  author       = {Sarkodie, Samuel Asumadu},
  title        = {{UrbanMine Twin: City-Scale Dynamic Urban Mining E-Waste Digital Twin \\& Polyglot Econometric Research Pipeline}},
  year         = {2026},
  publisher    = {Zenodo},
  version      = {v1.0.0},
  doi          = {10.5281/zenodo.25453072},
  url          = {https://github.com/azontoghost/urbanmine}
}`;

  const handleCopyBibtex = async () => {
    try {
      await navigator.clipboard.writeText(BIBTEX_ENTRY);
      setCopiedBibtex(true);
      setTimeout(() => setCopiedBibtex(false), 1800);
    } catch {
      setCopiedBibtex(false);
    }
  };

  const activeMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const handleApplyPreset = (presetId: string) => {
    const preset = GUIDED_POLICY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const reg = preset.patch.regionIso3
      ? REGION_PROFILES.find((r) => r.iso3 === preset.patch.regionIso3) ?? simParams.region
      : simParams.region;
    setSimParams({
      ...simParams,
      region: reg,
      formalShare: preset.patch.formalShare ?? simParams.formalShare,
      lifespanMultiplier: preset.patch.lifespanMultiplier ?? simParams.lifespanMultiplier,
      criticalityWeighting: preset.patch.criticalityWeighting ?? simParams.criticalityWeighting,
      toxicityMultiplier: preset.patch.toxicityMultiplier ?? simParams.toxicityMultiplier,
      priceShockPct: preset.patch.priceShockPct ?? simParams.priceShockPct,
      targetYear: preset.patch.targetYear ?? simParams.targetYear,
    });
    setMode('counterfactual');
    setActiveTab('twin');
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleExportSnapshot = () => {
    const sim = runUrbanMiningSimulation(simParams, bundle?.unu54Catalog);
    const payload = {
      exportedAt: new Date().toISOString(),
      specification: 'UrbanMine Twin · Python -> R -> Stata Polyglot Pipeline',
      parameters: {
        regionIso3: simParams.region.iso3,
        regionM49: simParams.region.m49,
        selectedUnuKey: simParams.selectedUnuKey,
        formalShareTheta: simParams.formalShare,
        lifespanMultiplierEta: simParams.lifespanMultiplier,
        shapeMultiplierBeta: simParams.shapeMultiplier,
        criticalityWeighting: simParams.criticalityWeighting,
        toxicityMultiplierLambda: simParams.toxicityMultiplier,
        priceShockPct: simParams.priceShockPct,
        targetYear: simParams.targetYear,
      },
      focalYearSummary: sim.focalPoint,
      mineralBreakdown: sim.mineralBreakdown,
      toxinBreakdown: sim.toxinBreakdown,
      timeSeries: sim.timeSeries,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `urbanmine_${simParams.region.iso3.toLowerCase()}_${simParams.targetYear}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPublicationPacket = () => {
    const sim = runUrbanMiningSimulation(simParams, bundle?.unu54Catalog);
    const csvHeader = 'year,inflow_kt,waste_gen_kt,active_stock_kt,formal_kt,informal_kt,gross_musd,tox_dmg_musd,net_musd';
    const csvRows = sim.timeSeries.map(
      (r) =>
        `${r.year},${r.inflowKt.toFixed(3)},${r.wasteGenKt.toFixed(3)},${r.activeStockKt.toFixed(3)},${r.formalWasteKt.toFixed(3)},${r.informalWasteKt.toFixed(3)},${r.grossMineralValueMUsd.toFixed(2)},${r.toxicityDamageMUsd.toFixed(2)},${r.netSocialValueMUsd.toFixed(2)}`
    );

    const bibtex = `@software{sarkodie2026urbanmine,
  author       = {Sarkodie, Samuel Asumadu},
  title        = {{UrbanMine Twin: City-Scale Dynamic Urban Mining E-Waste Digital Twin \\& Polyglot Econometric Research Pipeline}},
  year         = {2026},
  publisher    = {Zenodo},
  version      = {v1.0.0},
  doi          = {10.5281/zenodo.25453072},
  url          = {https://github.com/azontoghost/urbanmine}
}
`;
    const entries: ZipInputEntry[] = [
      {
        path: `data/${simParams.region.iso3.toLowerCase()}_stock_flow.csv`,
        content: [csvHeader, ...csvRows].join('\n'),
      },
      {
        path: 'references/urbanmine_references.bib',
        content: bibtex,
      },
      {
        path: 'provenance/data_provenance.json',
        content: JSON.stringify(bundle?.provenance ?? {}, null, 2),
      },
    ];

    if (bundle?.latexTables?.csdidPolicyTex) {
      entries.push({
        path: 'tables/csdid_policy_table.tex',
        content: bundle.latexTables.csdidPolicyTex,
      });
    }
    if (bundle?.latexTables?.sdmSfaTex) {
      entries.push({
        path: 'tables/sdm_sfa_table.tex',
        content: bundle.latexTables.sdmSfaTex,
      });
    }
    if (bundle?.latexTables?.cityEconometricsTex) {
      entries.push({
        path: 'tables/city_econometrics_table.tex',
        content: bundle.latexTables.cityEconometricsTex,
      });
    }

    const activeSvg = document.querySelector('figure svg');
    if (activeSvg) {
      const cloned = activeSvg.cloneNode(true) as SVGSVGElement;
      cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      entries.push({
        path: `figures/${activeTab}_active_figure.svg`,
        content: new XMLSerializer().serializeToString(cloned),
      });
    }

    const zipBlob = buildZipBlob(entries);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `urbanmine_publication_packet_${simParams.region.iso3.toLowerCase()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#e8e3dc] dark:bg-[#0f0f0f] text-[#18181b] dark:text-[#f3f1ed] transition-colors">
      {/* Top Bar */}
      <header className="bg-[#f5f2ec] dark:bg-[#141414] border-b border-[#cfc8be] dark:border-[#262626]">
        <div className="max-w-[1440px] mx-auto px-6 h-15 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('twin')}
            className="font-editorial-serif text-xl font-bold tracking-tight text-[#18181b] dark:text-[#f3f1ed] whitespace-nowrap shrink-0 cursor-pointer"
          >
            UrbanMine Twin
          </button>

          <nav
            aria-label="Primary workbench sections"
            className="hidden lg:flex items-center gap-5 text-sm font-medium text-[#57534e] dark:text-[#a8a29e]"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-[#18181b] dark:text-[#f3f1ed] border-[#c81e1e] dark:border-[#ef4444]'
                      : 'border-transparent hover:text-[#18181b] dark:hover:text-[#f3f1ed] hover:border-[#b5ada2] dark:hover:border-[#444444]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setStoryOpen(true)}
              title="60-Second Executive Story Walkthrough (Shortcut: ?)"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#143a52] rounded-md hover:bg-[#1c4e6d] transition-colors whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              60s Story
            </button>
            <button
              type="button"
              onClick={handleCopyBibtex}
              title="Copy BibTeX Citation"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181b] dark:text-[#f3f1ed] bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#cfc8be] dark:border-[#333333] rounded-md hover:bg-[#ebe6dd] dark:hover:bg-[#262626] transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedBibtex ? <Check className="w-3.5 h-3.5 text-[#0f766e]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedBibtex ? 'BibTeX Copied' : 'BibTeX'}
            </button>
            <button
              type="button"
              onClick={handleCopyShareLink}
              title="Copy Shareable Scenario URL"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181b] dark:text-[#f3f1ed] bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#cfc8be] dark:border-[#333333] rounded-md hover:bg-[#ebe6dd] dark:hover:bg-[#262626] transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-[#0f766e]" /> : <Link2 className="w-3.5 h-3.5" />}
              {copiedLink ? 'Copied' : 'Share URL'}
            </button>
            <button
              type="button"
              onClick={handleExportPublicationPacket}
              title="Download Reproducible Publication Packet (.zip)"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#18181b] dark:text-[#f3f1ed] bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#cfc8be] dark:border-[#333333] rounded-md hover:bg-[#ebe6dd] dark:hover:bg-[#262626] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Package className="w-3.5 h-3.5 text-[#9a7332]" />
              Packet .zip
            </button>
            <button
              type="button"
              onClick={handleExportSnapshot}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#c81e1e] dark:bg-[#dc2626] rounded-md hover:bg-[#991b1b] dark:hover:bg-[#b91c1c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>
        </div>

        {/* Mobile Secondary Scrollable Nav */}
        <div className="lg:hidden border-t border-[#dfd8ce] dark:border-[#222222] px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 ${
                activeTab === item.id
                  ? 'text-[#18181b] dark:text-[#f3f1ed] border-[#c81e1e] dark:border-[#ef4444]'
                  : 'text-[#57534e] dark:text-[#a8a29e] border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content Stage */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-7 space-y-6">
        {/* Section Heading, Guided Presets & Theme Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[#cfc8be] dark:border-[#262626]">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716c] dark:text-[#a8a29e] mb-1.5">
              <span>Python 54-UNU &amp; GAT</span>
              <span aria-hidden="true">·</span>
              <span>R Space-Time BYM2</span>
              <span aria-hidden="true">·</span>
              <span>Stata csdid &amp; Frontiers</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#9a7332] dark:text-[#d6a95c]">
                Apache Parquet Handoff
              </span>
            </div>
            <h1 className="font-editorial-serif text-2xl sm:text-[30px] font-bold tracking-tight text-[#18181b] dark:text-[#f3f1ed] [text-wrap:balance]">
              {activeMeta.title}
            </h1>
            <p className="mt-1.5 text-sm text-[#44403c] dark:text-[#a8a29e] leading-relaxed">
              {activeMeta.summary}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0 print:hidden">
            <select
              aria-label="Guided policy presets"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) handleApplyPreset(e.target.value);
                e.target.value = '';
              }}
              className="text-xs bg-[#faf8f4] dark:bg-[#1a1a1a] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md px-2.5 py-1.5 text-[#18181b] dark:text-[#f3f1ed]"
            >
              <option value="" disabled>
                Guided Policy Presets…
              </option>
              {GUIDED_POLICY_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <div
              role="group"
              aria-label="Workspace color theme"
              className="flex items-center gap-1 p-1 bg-[#dcd5ca] dark:bg-[#1a1a1a] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md"
            >
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  theme === 'dark'
                    ? 'bg-[#c81e1e] dark:bg-[#dc2626] text-white'
                    : 'text-[#44403c] dark:text-[#a8a29e] hover:text-[#18181b] dark:hover:text-white'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Charcoal Dark
              </button>
              <button
                type="button"
                onClick={() => setTheme('cream')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  theme === 'cream'
                    ? 'bg-[#c81e1e] text-white'
                    : 'text-[#44403c] dark:text-[#a8a29e] hover:text-[#18181b] dark:hover:text-white'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Warm Parchment
              </button>
            </div>
          </div>
        </div>

        {/* Live Polyglot Pipeline Provenance Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md text-xs print:hidden">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  bundle ? 'text-[#0f766e] dark:text-[#2dd4bf]' : 'text-[#9a7332]'
                }`}
              />
              {bundle
                ? 'Verified Polyglot Pipeline Bundle Loaded'
                : bundleLoading
                ? 'Loading Polyglot Pipeline Bundle…'
                : 'Interactive Engine Fallback Active'}
            </span>
            {bundle && (
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#57534e] dark:text-[#a8a29e]">
                <span className="px-2 py-0.5 rounded bg-[#ebe6dd] dark:bg-[#222222] text-[#18181b] dark:text-[#e5e2dc]">
                  Python: {bundle.stages.python.unuKeysCount ?? 54} UNU · GAT R²{' '}
                  {bundle.stages.python.gnnCvR2.toFixed(3)}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#ebe6dd] dark:bg-[#222222] text-[#18181b] dark:text-[#e5e2dc]">
                  R 4.5.2: BYM2 ({bundle.stages.r.nObs ?? 120} obs) R̂{' '}
                  {bundle.stages.r.rhatMax.toFixed(3)}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#ebe6dd] dark:bg-[#222222] text-[#18181b] dark:text-[#e5e2dc]">
                  Stata 17 MP: {bundle.stages.stata.csdidSpecsCount} CSDID · SDM · SFA
                </span>
                <span className="px-2 py-0.5 rounded bg-[#ebe6dd] dark:bg-[#222222] text-[#0f766e] dark:text-[#2dd4bf]">
                  Live WDI {bundle.provenance?.apis?.world_bank_wdi?.live_rows ?? 0} · OECD{' '}
                  {bundle.provenance?.apis?.oecd_ewaste_sdmx?.records_fetched ?? 0}
                </span>
              </div>
            )}
          </div>

          <div
            role="group"
            aria-label="Workbench execution mode"
            className="flex items-center gap-1 p-0.5 bg-[#dcd5ca] dark:bg-[#1f1f1f] border border-[#cfc8be] dark:border-[#2e2e2e] rounded"
          >
            <button
              type="button"
              onClick={() => setMode('empirical')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                mode === 'empirical'
                  ? 'bg-white dark:bg-[#2d2d2d] text-[#18181b] dark:text-[#f3f1ed] shadow-xs'
                  : 'text-[#57534e] dark:text-[#a8a29e] hover:text-[#18181b] dark:hover:text-white'
              }`}
            >
              <Database className="w-3 h-3" />
              Empirical Baseline
            </button>
            <button
              type="button"
              onClick={() => setMode('counterfactual')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                mode === 'counterfactual'
                  ? 'bg-white dark:bg-[#2d2d2d] text-[#18181b] dark:text-[#f3f1ed] shadow-xs'
                  : 'text-[#57534e] dark:text-[#a8a29e] hover:text-[#18181b] dark:hover:text-white'
              }`}
            >
              <FlaskConical className="w-3 h-3" />
              Counterfactual Mode
            </button>
          </div>
        </div>

        {/* Active Lazy-Loaded Module Workspace */}
        <Suspense fallback={<ViewLoadingCard />}>
          {activeTab === 'twin' && (
            <DigitalTwinView
              params={simParams}
              onChangeParams={setSimParams}
              onResetParams={() => setSimParams(DEFAULT_PARAMS)}
            />
          )}
          {activeTab === 'gnn' && <TradeGnnView />}
          {activeTab === 'causal' && <CausalPolicyView />}
          {activeTab === 'mrio' && <MrioValorizationView />}
          {activeTab === 'scorecard' && <ScorecardBriefView />}
          {activeTab === 'pipeline' && <PipelineArchitectureView />}
        </Suspense>
      </main>

      {/* Quiet Institutional Footer */}
      <ExecutiveStoryModal
        open={storyOpen}
        onClose={() => setStoryOpen(false)}
        onJumpToTab={(tab) => setActiveTab(tab)}
      />
      <footer className="bg-[#f5f2ec] dark:bg-[#141414] border-t border-[#cfc8be] dark:border-[#262626] mt-10">
        <div className="max-w-[1440px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-[#57534e] dark:text-[#8c857d]">
          <div>
            UrbanMine Twin — Econometric &amp; Physical Urban Mining Research Specification
          </div>
          <div className="flex items-center gap-4">
            <span>UNITAR 54 UNU-KEYS</span>
            <span aria-hidden="true">·</span>
            <span>ProSUM / USGS CRM</span>
            <span aria-hidden="true">·</span>
            <span>CEPII BACI HS-2022</span>
            <span aria-hidden="true">·</span>
            <span>Natural Earth EPSG:8857</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <PipelineProvider>
      <AppContent />
    </PipelineProvider>
  );
}
