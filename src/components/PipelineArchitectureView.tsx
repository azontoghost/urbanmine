import React, { useEffect, useState } from 'react';
import { Check, Copy, Database, Download, Play, RefreshCw } from 'lucide-react';
import { DATASET_REGISTRY, PIPELINE_SCRIPTS } from '../engine/urbanMiningData';
import { usePipelineBundle } from '../engine/pipelineLoader';

const EDITORIAL_STYLE_SCRIPT = {
  filename: 'src/python/04_publication_figure_style.py',
  language: 'Python 3.11 (Matplotlib / Cartopy)',
  role: 'Publication Figure Style & Layout Helper',
  outputArtifact: 'figures/fig*.png',
  code: `import matplotlib as mpl
import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap

# Harmonized Publication Palette (Nature / Econometrica / FT Monograph Style)
PALETTE = {
    "canvas": "#ffffff",
    "alabaster": "#f9f8f4",
    "alabaster_edge": "#d6d3cb",
    "kicker_gold": "#9a7332",
    "hairline_gold": "#b08d57",
    "obsidian": "#0f172a",
    "subtitle_slate": "#475569",
    "footer_slate": "#64748b",
    "spine_slate": "#94a3b8",
    "grid_slate": "#e2e8f0",
    "primary_blue": "#1d4e89",
    "emerald_teal": "#0f766e",
    "burnished_gold": "#b07d2b",
    "terracotta": "#c86d2d",
    "imperial_claret": "#9f1d35",
    "velvet_plum": "#6b3fa0",
    "ocean_pearl": "#eef4f8",
}

HEAT_CMAP = LinearSegmentedColormap.from_list(
    "editorial_heat",
    ["#efeae0", "#e5cca3", "#d99252", "#b5383c", "#7a1632", "#3b0a1c"],
)

def apply_editorial_rcparams():
    mpl.rcParams.update({
        "figure.facecolor": PALETTE["canvas"],
        "axes.facecolor": PALETTE["canvas"],
        "savefig.facecolor": PALETTE["canvas"],
        "savefig.dpi": 300,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.edgecolor": PALETTE["spine_slate"],
        "axes.linewidth": 0.85,
        "grid.color": PALETTE["grid_slate"],
        "grid.linewidth": 0.7,
        "font.sans-serif": ["Segoe UI", "DejaVu Sans"],
        "font.serif": ["Georgia", "DejaVu Serif"],
        "lines.markerfacecolor": "#ffffff",
        "lines.markeredgewidth": 1.6,
    })

def add_editorial_chrome(fig, kicker: str, title: str, subtitle: str, source: str, method: str):
    """Explicit fig.add_axes header band & micro-footer (never crowded by tight_layout)."""
    fig.text(0.05, 0.945, kicker.upper(), color=PALETTE["kicker_gold"], fontsize=8.8, fontweight="bold")
    fig.text(0.05, 0.902, title, color=PALETTE["obsidian"], fontfamily="serif", fontsize=18, fontweight="bold")
    line = plt.Line2D([0.05, 0.95], [0.885, 0.885], color=PALETTE["hairline_gold"], lw=0.85, alpha=0.65)
    fig.add_artist(line)
    fig.text(0.05, 0.858, subtitle, color=PALETTE["subtitle_slate"], fontsize=9.5)
    fig.text(0.05, 0.025, source, color=PALETTE["footer_slate"], fontsize=7.6, ha="left")
    fig.text(0.95, 0.025, method, color=PALETTE["footer_slate"], fontsize=7.6, ha="right")`,
};

const ALL_SCRIPTS = {
  ...PIPELINE_SCRIPTS,
  editorial: EDITORIAL_STYLE_SCRIPT,
};

type ScriptKey = keyof typeof ALL_SCRIPTS;

export const PipelineArchitectureView: React.FC = () => {
  const [activeScript, setActiveScript] = useState<ScriptKey>('python');
  const [stageFilter, setStageFilter] = useState<'ALL' | 'Python' | 'R' | 'Stata'>('ALL');
  const [copied, setCopied] = useState(false);
  const { bundle, refreshBundle } = usePipelineBundle();

  // Optional Local Flask + Polars SQL Sidecar state
  const [sidecarOnline, setSidecarOnline] = useState<boolean>(false);
  const [sidecarSql, setSidecarSql] = useState<string>(
    "SELECT region_iso3, year, ROUND(net_social_value_musd, 1) AS net_musd FROM weibull_stock_flow WHERE year = 2026 ORDER BY net_musd DESC LIMIT 10"
  );
  const [sqlResult, setSqlResult] = useState<{ columns: string[]; rows: Record<string, unknown>[] } | null>(null);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [recomputing, setRecomputing] = useState<boolean>(false);
  const [recomputeMsg, setRecomputeMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('http://127.0.0.1:5055/api/health')
      .then((r) => setSidecarOnline(r.ok))
      .catch(() => setSidecarOnline(false));
  }, []);

  const handleRunSql = async () => {
    setSqlError(null);
    try {
      const res = await fetch('http://127.0.0.1:5055/api/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql: sidecarSql }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSqlError(data.error ?? 'Query failed');
        return;
      }
      setSqlResult({ columns: data.columns, rows: data.rows });
    } catch {
      setSqlError('Sidecar unreachable at http://127.0.0.1:5055');
    }
  };

  const handleTriggerRecompute = async () => {
    setRecomputing(true);
    setRecomputeMsg(null);
    try {
      const res = await fetch('http://127.0.0.1:5055/api/recompute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'python' }),
      });
      const data = await res.json();
      if (data.ok) {
        setRecomputeMsg('Python stages recomputed and bundle refreshed.');
        refreshBundle();
      } else {
        setRecomputeMsg(data.error ?? 'Recompute failed');
      }
    } catch {
      setRecomputeMsg('Sidecar offline.');
    } finally {
      setRecomputing(false);
    }
  };

  const script = ALL_SCRIPTS[activeScript];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(script.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadScript = () => {
    const blob = new Blob([script.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = script.filename.split('/').pop() ?? 'script.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredDatasets = DATASET_REGISTRY.filter(
    (d) => stageFilter === 'ALL' || d.pipelineStage === stageFilter
  );

  return (
    <div className="space-y-6">
      {/* Polyglot Zero-Copy Parquet Architecture Strip */}
      <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-5">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[#18181b] dark:text-[#f3f1ed]">
            Reproducible Polyglot Pipeline Architecture (Zero-Copy Apache Parquet)
          </h2>
          <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
            Decoupled language execution orchestrated via GNU Make — avoiding fragile reticulate or
            r2py memory bridges
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-[#faf8f4] dark:bg-[#1b1b1b] border border-[#cfc8be] dark:border-[#2c2c2c] rounded p-4 space-y-2">
            <div className="text-xs font-mono text-[#b91c1c] dark:text-[#ef4444] font-semibold">
              Layer 1 · Python (Data &amp; Physics)
            </div>
            <div className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              Weibull Convolution, GNN &amp; Optimization
            </div>
            <p className="text-xs text-[#57534e] dark:text-[#a8a29e] leading-relaxed">
              Heavy ETL, MRIO sparse matrix inversion, PyTorch Geometric bilateral trade anomaly
              detection, and Pyomo stochastic MILP routing.
            </p>
            <div className="pt-2 border-t border-[#dfd8ce] dark:border-[#2a2a2a] text-[11px] font-mono text-[#78716c] dark:text-[#8c857d]">
              duckdb · polars · pymrio · PyTorch · Pyomo · Cartopy
            </div>
            <div className="text-[11px] font-mono text-[#292524] dark:text-[#d6d3d1]">
              Output → data/interim/gnn_leakage_index.parquet
            </div>
          </div>

          <div className="bg-[#faf8f4] dark:bg-[#1b1b1b] border border-[#cfc8be] dark:border-[#2c2c2c] rounded p-4 space-y-2">
            <div className="text-xs font-mono text-[#b91c1c] dark:text-[#ef4444] font-semibold">
              Layer 2 · R (Spatial &amp; Bayes)
            </div>
            <div className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              BYM2 Imputation, SDA &amp; LCA Uncertainty
            </div>
            <p className="text-xs text-[#57534e] dark:text-[#a8a29e] leading-relaxed">
              Reads Parquet via Arrow, builds EPSG:6933 / EPSG:8857 spatial models, fits
              hierarchical BYM2 informal hub imputations, and propagates LCA intervals.
            </p>
            <div className="pt-2 border-t border-[#dfd8ce] dark:border-[#2a2a2a] text-[11px] font-mono text-[#78716c] dark:text-[#8c857d]">
              arrow · brms · INLA · sf · terra · ggplot2 · ggdist
            </div>
            <div className="text-[11px] font-mono text-[#292524] dark:text-[#d6d3d1]">
              Output → data/processed/panel_epr_ready.parquet
            </div>
          </div>

          <div className="bg-[#faf8f4] dark:bg-[#1b1b1b] border border-[#cfc8be] dark:border-[#2c2c2c] rounded p-4 space-y-2">
            <div className="text-xs font-mono text-[#b91c1c] dark:text-[#ef4444] font-semibold">
              Layer 3 · Stata (Causal Inference)
            </div>
            <div className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              Staggered DiD, Spatial Durbin &amp; Frontiers
            </div>
            <p className="text-xs text-[#57534e] dark:text-[#a8a29e] leading-relaxed">
              Estimates Callaway &amp; Sant&apos;Anna ATT(g,t) for EPR/Right-to-Repair leakage
              identification, Spatial Durbin spillovers, and municipal stochastic frontiers.
            </p>
            <div className="pt-2 border-t border-[#dfd8ce] dark:border-[#2a2a2a] text-[11px] font-mono text-[#78716c] dark:text-[#8c857d]">
              reghdfe · csdid · ivreghdfe · sfpanel · spregress
            </div>
            <div className="text-[11px] font-mono text-[#292524] dark:text-[#d6d3d1]">
              Output → output/tables/csdid_epr_leakage.tex
            </div>
          </div>
        </div>
      </section>

      {/* Reproducible Code Blueprint Inspector */}
      <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a] bg-[#ebe6dd] dark:bg-[#1b1b1b]">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#dfd8ce] dark:bg-[#121212] rounded-md">
            {(
              [
                { id: 'python', label: '01_weibull_gnn.py' },
                { id: 'r', label: '02_bym2_imputation.R' },
                { id: 'stata', label: '03_csdid_epr.do' },
                { id: 'editorial', label: '04_publication_figure_style.py' },
                { id: 'makefile', label: 'Makefile' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveScript(tab.id);
                  setCopied(false);
                }}
                className={`px-3 py-1.5 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeScript === tab.id
                    ? 'bg-white dark:bg-[#2a2a2a] text-[#18181b] dark:text-[#f3f1ed] font-semibold shadow-xs'
                    : 'text-[#57534e] dark:text-[#a8a29e] hover:text-[#18181b] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#18181b] dark:text-[#f3f1ed] bg-white dark:bg-[#242424] border border-[#c7bfb4] dark:border-[#383838] rounded hover:bg-[#faf8f4] dark:hover:bg-[#2f2f2f] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[#0f766e] dark:text-[#2dd4bf]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Copied' : 'Copy Script'}
            </button>
            <button
              type="button"
              onClick={handleDownloadScript}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#c81e1e] dark:bg-[#dc2626] rounded hover:bg-[#991b1b] dark:hover:bg-[#b91c1c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download File
            </button>
          </div>
        </div>

        <div className="px-5 py-2.5 border-b border-[#cfc8be] dark:border-[#2a2a2a] flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534e] dark:text-[#a8a29e]">
          <span>
            {script.language} · {script.role}
          </span>
          <span className="font-mono text-[#18181b] dark:text-[#f3f1ed]">
            Artifact: {script.outputArtifact}
          </span>
        </div>

        <pre className="p-5 text-xs font-mono leading-relaxed text-[#18181b] dark:text-[#e5e2dc] bg-[#faf8f4] dark:bg-[#121212] overflow-x-auto">
          <code>{script.code}</code>
        </pre>
      </section>

      {/* Canonical Linkage Keys & Crosswalk Architecture */}
      <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-5">
        <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed] mb-3">
          Canonical Linkage Keys &amp; Crosswalk Architecture
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
          <div className="space-y-1.5">
            <div className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              1. Country &amp; Territory Key (
              <code className="font-mono text-[#b91c1c] dark:text-[#ef4444]">iso3 + m49</code>)
            </div>
            <p className="text-[#57534e] dark:text-[#a8a29e] leading-relaxed">
              Standardize onto ISO 3166-1 alpha-3 as master key. Map UN Comtrade and FAOSTAT numeric
              UN M49 codes via <code className="font-mono">countrycode</code> (R) or{' '}
              <code className="font-mono">pycountry</code> (Python), harmonizing edge cases (TWN,
              HKG, MAC, XKX, SDN/SSD).
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              2. Product &amp; Trade Key (
              <code className="font-mono text-[#b91c1c] dark:text-[#ef4444]">hs6 → unu_key</code>)
            </div>
            <p className="text-[#57534e] dark:text-[#a8a29e] leading-relaxed">
              Incorporate HS-2022 dedicated e-waste heading <code className="font-mono">8549</code>{' '}
              (854911–854999) alongside <code className="font-mono">854810</code> and{' '}
              <code className="font-mono">7112</code>. Pull ~270 active EEE codes across Chapters
              84, 85, 90 joined to 54 UNU-KEYS via revision-aware crosswalks.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              3. Spatial &amp; Cartographic Key (
              <code className="font-mono text-[#b91c1c] dark:text-[#ef4444]">
                EPSG:6933 / EPSG:8857
              </code>
              )
            </div>
            <p className="text-[#57534e] dark:text-[#a8a29e] leading-relaxed">
              Reproject GADM v4.1 ADM1/ADM2 polygons &amp; WorldPop rasters to{' '}
              <code className="font-mono">EPSG:6933</code> for area-preserving modeling and render
              publication world maps in Equal Earth (<code className="font-mono">EPSG:8857</code>).
            </p>
          </div>
        </div>
      </section>

      {/* Live Executed Parquet Inventory & Public API Provenance */}
      {bundle && (
        <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                Verified Apache Parquet Artifact Inventory &amp; API Provenance
              </h3>
              <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                Generated {new Date(bundle.generatedUtc).toLocaleString()} ·{' '}
                {bundle.parquetInventory.length} Parquet tables ·{' '}
                {bundle.figures.length} 300-DPI figures
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#0f766e] dark:text-[#2dd4bf]">
              <span>
                GHS-UCDB:{' '}
                {(bundle.empiricalValidation?.primaryDataCoverage?.ghsUcdbCitiesSelected ?? 0).toLocaleString()} cities
              </span>
              <span>·</span>
              <span>
                CEPII BACI:{' '}
                {(bundle.empiricalValidation?.primaryDataCoverage?.baciTotalRows ?? 0).toLocaleString()} rows
              </span>
              <span>·</span>
              <span>
                ERA5+POWER:{' '}
                {((bundle.empiricalValidation?.primaryDataCoverage?.era5ClimateHubRows ?? 0) +
                  (bundle.empiricalValidation?.primaryDataCoverage?.era5ClimateCityRows ?? 0)).toLocaleString()} clim-yrs
              </span>
              <span>·</span>
              <span>WDI: {bundle.provenance?.apis?.world_bank_wdi?.live_rows ?? 0}</span>
              <span>·</span>
              <span>OECD: {bundle.provenance?.apis?.oecd_ewaste_sdmx?.records_fetched ?? 0}</span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] border-b border-[#cfc8be] dark:border-[#2a2a2a] text-[#44403c] dark:text-[#a8a29e]">
                <tr>
                  <th className="py-2 px-4 font-medium">Artifact Path</th>
                  <th className="py-2 px-3 font-medium">Layer</th>
                  <th className="py-2 px-3 font-medium text-right">Rows</th>
                  <th className="py-2 px-3 font-medium text-right">Cols</th>
                  <th className="py-2 px-4 font-medium text-right">Size (KB)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626] font-mono tabular-nums">
                {bundle.parquetInventory.map((item) => (
                  <tr key={item.path} className="hover:bg-[#ede8df] dark:hover:bg-[#1e1e1e]">
                    <td className="py-2 px-4 text-[#18181b] dark:text-[#f3f1ed]">{item.path}</td>
                    <td className="py-2 px-3 text-[#57534e] dark:text-[#a8a29e]">{item.layer}</td>
                    <td className="py-2 px-3 text-right">{item.rows.toLocaleString()}</td>
                    <td className="py-2 px-3 text-right">{item.cols}</td>
                    <td className="py-2 px-4 text-right">{(item.bytes / 1024).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Optional Local Flask + Polars SQL Sidecar Explorer */}
      <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#9a7332]" />
              Local Polars SQL &amp; Live Recompute Sidecar
            </h3>
            <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
              {sidecarOnline
                ? 'Connected to http://127.0.0.1:5055 — read-only Parquet SQL & Python stage recomputation enabled.'
                : 'Sidecar offline. Launch locally via: python scripts/api_server.py'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-mono ${
                sidecarOnline
                  ? 'bg-[#0f766e]/15 text-[#0f766e] dark:text-[#2dd4bf]'
                  : 'bg-[#e5dfd6] dark:bg-[#222222] text-[#57534e] dark:text-[#a8a29e]'
              }`}
            >
              {sidecarOnline ? 'ONLINE :5055' : 'OFFLINE'}
            </span>
            <button
              type="button"
              disabled={!sidecarOnline || recomputing}
              onClick={handleTriggerRecompute}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#c81e1e] rounded disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${recomputing ? 'animate-spin' : ''}`} />
              {recomputing ? 'Running…' : 'Recompute Python'}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={sidecarSql}
            onChange={(e) => setSidecarSql(e.target.value)}
            aria-label="Polars SQL read-only query"
            className="flex-1 text-xs font-mono bg-white dark:bg-[#1d1d1d] border border-[#c7bfb4] dark:border-[#333333] rounded px-3 py-2 text-[#18181b] dark:text-[#f3f1ed]"
          />
          <button
            type="button"
            disabled={!sidecarOnline}
            onClick={handleRunSql}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1d4e89] text-white rounded disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Run SELECT
          </button>
        </div>

        {recomputeMsg && <div className="text-xs font-mono text-[#0f766e] dark:text-[#2dd4bf]">{recomputeMsg}</div>}
        {sqlError && <div className="text-xs font-mono text-[#b91c1c] dark:text-[#f87171]">{sqlError}</div>}
        {sqlResult && (
          <div className="overflow-x-auto border border-[#cfc8be] dark:border-[#2a2a2a] rounded">
            <table className="w-full text-xs font-mono text-left">
              <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d]">
                <tr>
                  {sqlResult.columns.map((c) => (
                    <th key={c} className="py-1.5 px-3 font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626]">
                {sqlResult.rows.map((r, i) => (
                  <tr key={i}>
                    {sqlResult.columns.map((c) => (
                      <td key={c} className="py-1.5 px-3">
                        {String(r[c] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Empirical Dataset Registry */}
      <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
          <div>
            <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              Model 1 Empirical Dataset Registry
            </h3>
            <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
              Harmonized primary data sources mapped onto Parquet linkage keys
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#e5dfd6] dark:bg-[#1f1f1f] rounded-md">
            {(['ALL', 'Python', 'R', 'Stata'] as const).map((stage) => (
              <button
                key={stage}
                type="button"
                onClick={() => setStageFilter(stage)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  stageFilter === stage
                    ? 'bg-white dark:bg-[#2d2d2d] text-[#18181b] dark:text-[#f3f1ed] shadow-xs'
                    : 'text-[#57534e] dark:text-[#a8a29e] hover:text-[#18181b] dark:hover:text-white'
                }`}
              >
                {stage === 'ALL' ? 'All Stages' : stage}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] border-b border-[#cfc8be] dark:border-[#2a2a2a] text-[#44403c] dark:text-[#a8a29e]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Dataset / Source</th>
                <th className="py-2.5 px-3 font-medium">Model Variables</th>
                <th className="py-2.5 px-3 font-medium">Coverage &amp; Format</th>
                <th className="py-2.5 px-3 font-medium">Primary Linkage Keys</th>
                <th className="py-2.5 px-4 font-medium text-right">Layer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626]">
              {filteredDatasets.map((ds) => (
                <tr
                  key={ds.source}
                  className="hover:bg-[#ede8df] dark:hover:bg-[#1e1e1e] transition-colors"
                >
                  <td className="py-2.5 px-4 font-medium text-[#18181b] dark:text-[#f3f1ed]">
                    {ds.source}
                  </td>
                  <td className="py-2.5 px-3 text-[#57534e] dark:text-[#a8a29e]">{ds.variables}</td>
                  <td className="py-2.5 px-3 text-[#57534e] dark:text-[#a8a29e]">{ds.coverage}</td>
                  <td className="py-2.5 px-3 font-mono text-[#b91c1c] dark:text-[#ef4444]">
                    {ds.linkageKeys}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-medium text-[#44403c] dark:text-[#d6d3d1]">
                    {ds.pipelineStage}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
