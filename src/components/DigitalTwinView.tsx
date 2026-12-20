import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pin, PinOff, RefreshCw, RotateCcw } from 'lucide-react';
import { EEE_CATEGORIES, REGION_PROFILES } from '../engine/urbanMiningData';
import { EDITORIAL_PALETTE } from '../engine/editorialPalette';
import { usePipelineBundle } from '../engine/pipelineLoader';
import {
  runMonteCarloValuation,
  runUrbanMiningSimulation,
  SimulationParams,
  UrbanMiningSimulationOutput,
} from '../engine/simulations';
import { MonteCarloSummary } from '../engine/types';
import { FormulaBlock } from './FormulaBlock';
import { EditorialFigurePlate } from './EditorialFigurePlate';
import { TermTooltip } from './TermTooltip';

interface DigitalTwinViewProps {
  params: SimulationParams;
  onChangeParams: (next: SimulationParams) => void;
  onResetParams: () => void;
}

export const DigitalTwinView: React.FC<DigitalTwinViewProps> = ({
  params,
  onChangeParams,
  onResetParams,
}) => {
  const [chartMode, setChartMode] = useState<'value' | 'mass'>('value');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [mcSeed, setMcSeed] = useState<number>(2026);
  const [cityQuery, setCityQuery] = useState<string>('');
  const [onlyHubCities, setOnlyHubCities] = useState<boolean>(false);
  const [pinnedBaseline, setPinnedBaseline] = useState<{
    label: string;
    sim: UrbanMiningSimulationOutput;
  } | null>(null);
  const { bundle, mode } = usePipelineBundle();

  const activeCatalog = bundle?.unu54Catalog ?? EEE_CATEGORIES;
  const eu6Groups = useMemo(
    () => Array.from(new Set(activeCatalog.map((c) => c.eu6Cat))),
    [activeCatalog]
  );

  const isRegionBaseline =
    mode === 'empirical' &&
    params.selectedUnuKey === 'ALL' &&
    Math.abs(params.lifespanMultiplier - 1.0) < 0.001 &&
    Math.abs(params.shapeMultiplier - 1.0) < 0.001 &&
    Math.abs(params.formalShare - params.region.defaultFormalShare) < 0.005 &&
    params.criticalityWeighting &&
    Math.abs(params.toxicityMultiplier - 1.0) < 0.001 &&
    params.priceShockPct === 0;

  const browserSim = useMemo(
    () => runUrbanMiningSimulation(params, activeCatalog),
    [params, activeCatalog]
  );

  const sim = useMemo(() => {
    if (!isRegionBaseline || !bundle) return browserSim;
    const pySeries = bundle.model1.stockFlow
      .filter((r) => r.region_iso3 === params.region.iso3)
      .sort((a, b) => a.year - b.year);
    if (pySeries.length === 0) return browserSim;

    const timeSeries = pySeries.map((r) => ({
      year: r.year,
      inflowKt: r.inflow_kt,
      wasteGenKt: r.waste_gen_kt,
      activeStockKt: r.active_stock_kt,
      formalWasteKt: r.formal_waste_kt,
      informalWasteKt: r.informal_waste_kt,
      grossMineralValueMUsd: r.gross_mineral_value_musd,
      toxicityDamageMUsd: r.toxicity_damage_musd,
      netSocialValueMUsd: r.net_social_value_musd,
      byCategoryWasteKt: {
        '0306': Number(r.waste_kt_0306 ?? 0),
        '0303': Number(r.waste_kt_0303 ?? 0),
        '0309': Number(r.waste_kt_0309 ?? 0),
        '0407': Number(r.waste_kt_0407 ?? 0),
        '0108': Number(r.waste_kt_0108 ?? 0),
        '0502': Number(r.waste_kt_0502 ?? 0),
      },
    }));

    const pyBreakdown = bundle.model1.mineralToxinBreakdown.filter(
      (r) => r.region_iso3 === params.region.iso3
    );
    const mineralRows = pyBreakdown
      .filter((r) => r.kind === 'mineral')
      .map((r) => ({
        symbol: r.symbol as 'Li' | 'Co' | 'Nd' | 'Au' | 'Cu' | 'Pd',
        name: r.name,
        recoverableFormalTonnes: r.formal_tonnes,
        recoverableInformalTonnes: r.informal_tonnes,
        spotValueMUsd: r.spot_value_musd,
        criticalityWeightedMUsd: r.weighted_value_musd,
        criticalityWeight: r.criticality_weight ?? 1.0,
      }));
    const toxinRows = pyBreakdown
      .filter((r) => r.kind === 'toxin')
      .map((r) => ({
        symbol: r.symbol as 'BFR' | 'Pb' | 'Hg' | 'Cd',
        name: r.name,
        leakedFormalTonnes: r.formal_tonnes,
        leakedInformalTonnes: r.informal_tonnes,
        externalDamageMUsd: r.spot_value_musd,
        containmentGapPct: r.containment_gap_pct ?? 0,
      }));

    const focalPoint =
      timeSeries.find((p) => p.year === params.targetYear) ??
      timeSeries[timeSeries.length - 1];

    return {
      timeSeries,
      weibullCurve: browserSim.weibullCurve,
      mineralBreakdown:
        params.targetYear === 2026 && mineralRows.length > 0
          ? mineralRows
          : browserSim.mineralBreakdown,
      toxinBreakdown:
        params.targetYear === 2026 && toxinRows.length > 0
          ? toxinRows
          : browserSim.toxinBreakdown,
      focalPoint,
    };
  }, [isRegionBaseline, bundle, browserSim, params.region.iso3, params.targetYear]);

  const pyMc =
    isRegionBaseline && params.targetYear === 2026
      ? bundle?.model1.monteCarlo.find((m) => m.regionIso3 === params.region.iso3)
      : undefined;

  const [workerMc, setWorkerMc] = useState<MonteCarloSummary | null>(null);
  const mcReqRef = useRef(0);

  useEffect(() => {
    if (pyMc) {
      setWorkerMc(null);
      return;
    }
    if (typeof Worker === 'undefined') {
      setWorkerMc(
        runMonteCarloValuation(sim.mineralBreakdown, sim.focalPoint.toxicityDamageMUsd, mcSeed, 1000)
      );
      return;
    }
    const reqId = ++mcReqRef.current;
    const worker = new Worker(new URL('../engine/monteCarlo.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<{ requestId: number; summary: MonteCarloSummary }>) => {
      if (ev.data.requestId === reqId) {
        setWorkerMc(ev.data.summary);
      }
      worker.terminate();
    };
    worker.onerror = () => {
      if (mcReqRef.current === reqId) {
        setWorkerMc(
          runMonteCarloValuation(
            sim.mineralBreakdown,
            sim.focalPoint.toxicityDamageMUsd,
            mcSeed,
            1000
          )
        );
      }
      worker.terminate();
    };
    worker.postMessage({
      requestId: reqId,
      mineralBreakdown: sim.mineralBreakdown,
      toxicityDamageMUsd: sim.focalPoint.toxicityDamageMUsd,
      seed: mcSeed,
      draws: 1000,
    });
    return () => worker.terminate();
  }, [pyMc, sim.mineralBreakdown, sim.focalPoint.toxicityDamageMUsd, mcSeed]);

  const mcSummary = useMemo(
    () =>
      pyMc ??
      workerMc ??
      runMonteCarloValuation(
        sim.mineralBreakdown,
        sim.focalPoint.toxicityDamageMUsd,
        mcSeed,
        1000
      ),
    [pyMc, workerMc, sim.mineralBreakdown, sim.focalPoint.toxicityDamageMUsd, mcSeed]
  );

  const activeCategory = useMemo(
    () =>
      params.selectedUnuKey === 'ALL' || params.selectedUnuKey.startsWith('EU6:')
        ? null
        : activeCatalog.find((c) => c.unuKey === params.selectedUnuKey) ?? null,
    [params.selectedUnuKey, activeCatalog]
  );

  const hoveredPoint = hoverIdx !== null ? sim.timeSeries[hoverIdx] : sim.focalPoint;

  // Main Time-Series Chart Geometry (White-Background Editorial Plate)
  const W = 820;
  const H = 310;
  const pad = { top: 44, right: 28, bottom: 38, left: 68 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const series = sim.timeSeries;
  const xScale = (i: number) => pad.left + (i / Math.max(1, series.length - 1)) * plotW;

  const maxY = useMemo(() => {
    if (chartMode === 'mass') {
      return Math.max(...series.map((d) => Math.max(d.inflowKt, d.wasteGenKt))) * 1.18;
    }
    return (
      Math.max(
        ...series.map((d) =>
          Math.max(d.grossMineralValueMUsd, d.toxicityDamageMUsd, Math.abs(d.netSocialValueMUsd))
        )
      ) * 1.22
    );
  }, [series, chartMode]);

  const minY = useMemo(() => {
    if (chartMode === 'mass') return 0;
    const lowest = Math.min(...series.map((d) => d.netSocialValueMUsd));
    return lowest < 0 ? lowest * 1.22 : 0;
  }, [series, chartMode]);

  const yScale = (val: number) => {
    const span = Math.max(1, maxY - minY);
    return pad.top + plotH - ((val - minY) / span) * plotH;
  };

  const makePath = (getter: (d: (typeof series)[number]) => number) =>
    series
      .map((d, i) => `${i === 0 ? 'M' : 'L'}${xScale(i).toFixed(1)},${yScale(getter(d)).toFixed(1)}`)
      .join(' ');

  const focalIdx = Math.max(0, series.findIndex((d) => d.year === params.targetYear));
  const focalX = xScale(focalIdx);
  const focalY = yScale(
    chartMode === 'value' ? sim.focalPoint.netSocialValueMUsd : sim.focalPoint.wasteGenKt
  );
  const calloutOnLeft = focalIdx > series.length * 0.52;
  const calloutBoxX = calloutOnLeft ? Math.max(pad.left + 12, focalX - 208) : Math.min(W - pad.right - 190, focalX + 26);
  const calloutBoxY = Math.max(pad.top + 8, Math.min(pad.top + plotH - 54, focalY - 36));

  // Combined 2-Panel Diagnostics SVG Geometry (Panel A: Weibull PDF, Panel B: Monte Carlo)
  const dW = 820;
  const dH = 248;
  const leftPad = { top: 38, right: 20, bottom: 38, left: 50 };
  const panelGap = 54;
  const halfW = (dW - leftPad.left - leftPad.right - panelGap) / 2;
  const dPlotH = dH - leftPad.top - leftPad.bottom;

  // Panel A (Weibull)
  const wOriginX = leftPad.left;
  const maxPdf =
    Math.max(0.05, ...sim.weibullCurve.map((p) => Math.max(p.baselinePdf, p.adjustedPdf))) * 1.18;
  const wPath = (key: 'baselinePdf' | 'adjustedPdf') =>
    sim.weibullCurve
      .map((pt, i) => {
        const x = wOriginX + (pt.age / 30) * halfW;
        const y = leftPad.top + dPlotH - (pt[key] / maxPdf) * dPlotH;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  // Panel B (Monte Carlo Histogram)
  const mOriginX = leftPad.left + halfW + panelGap;
  const maxBinCount = Math.max(1, ...mcSummary.histogram.map((b) => b.count));
  const histMin = mcSummary.histogram[0]?.binMid ?? 0;
  const histMax = mcSummary.histogram[mcSummary.histogram.length - 1]?.binMid ?? 1;
  const mcXScale = (v: number) =>
    mOriginX + ((v - histMin) / Math.max(1, histMax - histMin)) * halfW;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[315px_1fr] gap-6 items-stretch">
      {/* Left Control & Parameter Rail (Dual-Theme: Charcoal Dark / Warm Parchment) */}
      <aside className="h-full flex flex-col gap-5 bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-5">
        <div className="lg:sticky lg:top-6 flex flex-col gap-5 flex-1">
        <div className="flex items-center justify-between pb-3 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
          <div>
            <h2 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              Model Calibration
            </h2>
            <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
              Python Stage 1 · {activeCatalog.length} UNU-KEYS
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                pinnedBaseline
                  ? setPinnedBaseline(null)
                  : setPinnedBaseline({
                      label: `${params.region.iso3} ${params.targetYear} (θ=${Math.round(
                        params.formalShare * 100
                      )}%)`,
                      sim,
                    })
              }
              title={pinnedBaseline ? 'Unpin Scenario A Baseline' : 'Pin Current State as Scenario A'}
              className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-1.5 border rounded transition-colors cursor-pointer ${
                pinnedBaseline
                  ? 'bg-[#c81e1e] text-white border-[#c81e1e]'
                  : 'text-[#44403c] dark:text-[#d6d3d1] border-[#cfc8be] dark:border-[#333333] bg-[#faf8f4] dark:bg-[#1d1d1d]'
              }`}
            >
              {pinnedBaseline ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
              {pinnedBaseline ? 'Unpin' : 'Pin A'}
            </button>
            <button
              type="button"
              onClick={onResetParams}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#44403c] dark:text-[#d6d3d1] hover:text-[#b91c1c] dark:hover:text-[#ef4444] px-2 py-1.5 border border-[#cfc8be] dark:border-[#333333] bg-[#faf8f4] dark:bg-[#1d1d1d] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Region Selector */}
        <div className="space-y-1.5">
          <label
            htmlFor="region-select"
            className="block text-xs font-medium text-[#292524] dark:text-[#d6d3d1]"
          >
            Region / Economy (ISO3 · M49)
          </label>
          <select
            id="region-select"
            value={params.region.iso3}
            onChange={(e) => {
              const found = REGION_PROFILES.find((r) => r.iso3 === e.target.value);
              if (found) {
                onChangeParams({
                  ...params,
                  region: found,
                  formalShare: found.defaultFormalShare,
                });
              }
            }}
            className="w-full text-sm bg-white dark:bg-[#1d1d1d] border border-[#c7bfb4] dark:border-[#333333] rounded px-3 py-2 text-[#18181b] dark:text-[#f3f1ed] focus:outline-none focus:border-[#c81e1e] dark:focus:border-[#ef4444]"
          >
            {REGION_PROFILES.map((r) => (
              <option key={r.iso3} value={r.iso3}>
                {r.name} ({r.iso3} / {r.m49})
              </option>
            ))}
          </select>
          <div className="text-[11px] font-mono text-[#57534e] dark:text-[#a8a29e] tabular-nums">
            GADM: {params.region.gadmRoot} · Pop: {params.region.populationMillions.toFixed(1)}M
          </div>
        </div>

        {/* UNU-KEY Category Selector (All 54 Keys + 6 EU-6 Groups) */}
        <div className="space-y-1.5">
          <label
            htmlFor="unu-select"
            className="block text-xs font-medium text-[#292524] dark:text-[#d6d3d1]"
          >
            Product Stream ({activeCatalog.length} UNU-KEYS · HS6)
          </label>
          <select
            id="unu-select"
            value={params.selectedUnuKey}
            onChange={(e) => onChangeParams({ ...params, selectedUnuKey: e.target.value })}
            className="w-full text-sm bg-white dark:bg-[#1d1d1d] border border-[#c7bfb4] dark:border-[#333333] rounded px-3 py-2 text-[#18181b] dark:text-[#f3f1ed] focus:outline-none focus:border-[#c81e1e] dark:focus:border-[#ef4444]"
          >
            <option value="ALL">All {activeCatalog.length} UNITAR UNU-KEYS (Full Ore Body)</option>
            <optgroup label="EU-6 Waste Categories">
              {eu6Groups.map((grp) => (
                <option key={`EU6:${grp}`} value={`EU6:${grp}`}>
                  EU-6: {grp}
                </option>
              ))}
            </optgroup>
            <optgroup label={`Individual UNITAR UNU-KEYS (${activeCatalog.length})`}>
              {activeCatalog.map((c) => (
                <option key={c.unuKey} value={c.unuKey}>
                  {c.unuKey} — {c.name} (HS {c.hs6})
                </option>
              ))}
            </optgroup>
          </select>
          {activeCategory && (
            <div className="text-[11px] font-mono text-[#57534e] dark:text-[#a8a29e] tabular-nums">
              Base β={activeCategory.beta.toFixed(2)} · η={activeCategory.eta.toFixed(1)} yr ·{' '}
              {activeCategory.eu6Cat}
            </div>
          )}
        </div>

        <hr className="border-[#cfc8be] dark:border-[#2a2a2a]" />

        {/* Formal Collection Share */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="formal-slider"
              className="font-medium text-[#292524] dark:text-[#d6d3d1]"
            >
              Formal Channel Share (θ<sub>formal</sub>)
            </label>
            <span className="font-mono font-semibold text-[#b91c1c] dark:text-[#ef4444] tabular-nums">
              {(params.formalShare * 100).toFixed(1)}%
            </span>
          </div>
          <input
            id="formal-slider"
            type="range"
            min={0.02}
            max={0.95}
            step={0.01}
            value={params.formalShare}
            onChange={(e) =>
              onChangeParams({ ...params, formalShare: parseFloat(e.target.value) })
            }
            className="sci-slider"
          />
          <div className="flex justify-between text-[11px] font-mono text-[#78716c] dark:text-[#8c857d] tabular-nums">
            <span>2% Informal</span>
            <span>Inf: {((1 - params.formalShare) * 100).toFixed(1)}%</span>
            <span>95% Formal</span>
          </div>
        </div>

        {/* Lifespan Extension eta */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="eta-slider" className="font-medium text-[#292524] dark:text-[#d6d3d1]">
              Weibull Scale Multiplier (η<sub>i</sub>)
            </label>
            <span className="font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed] tabular-nums">
              {params.lifespanMultiplier.toFixed(2)}×
            </span>
          </div>
          <input
            id="eta-slider"
            type="range"
            min={0.7}
            max={1.6}
            step={0.05}
            value={params.lifespanMultiplier}
            onChange={(e) =>
              onChangeParams({ ...params, lifespanMultiplier: parseFloat(e.target.value) })
            }
            className="sci-slider"
          />
          <div className="flex justify-between text-[11px] text-[#78716c] dark:text-[#8c857d]">
            <span>Fast obsolescence</span>
            <span>Right-to-Repair (+60%)</span>
          </div>
        </div>

        {/* Weibull Shape beta */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="beta-slider" className="font-medium text-[#292524] dark:text-[#d6d3d1]">
              Obsolescence Clustering (β<sub>i</sub>)
              <TermTooltip term="beta" />
            </label>
            <span className="font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed] tabular-nums">
              {params.shapeMultiplier.toFixed(2)}×
            </span>
          </div>
          <input
            id="beta-slider"
            type="range"
            min={0.7}
            max={1.4}
            step={0.05}
            value={params.shapeMultiplier}
            onChange={(e) =>
              onChangeParams({ ...params, shapeMultiplier: parseFloat(e.target.value) })
            }
            className="sci-slider"
          />
        </div>

        {/* CRM Spot Price Shock */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="price-slider" className="font-medium text-[#292524] dark:text-[#d6d3d1]">
              CRM Spot Price Shock (p<sub>m</sub>)
            </label>
            <span className="font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed] tabular-nums">
              {params.priceShockPct >= 0 ? '+' : ''}
              {params.priceShockPct}%
            </span>
          </div>
          <input
            id="price-slider"
            type="range"
            min={-40}
            max={80}
            step={5}
            value={params.priceShockPct}
            onChange={(e) =>
              onChangeParams({ ...params, priceShockPct: parseInt(e.target.value, 10) })
            }
            className="sci-slider"
          />
        </div>

        {/* Toxicity Shadow Penalty */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="tox-slider" className="font-medium text-[#292524] dark:text-[#d6d3d1]">
              Toxicity Shadow Cost (λ<sub>h</sub>)
              <TermTooltip term="lambda" />
            </label>
            <span className="font-mono font-semibold text-[#b91c1c] dark:text-[#f87171] tabular-nums">
              {params.toxicityMultiplier.toFixed(2)}×
            </span>
          </div>
          <input
            id="tox-slider"
            type="range"
            min={0}
            max={2.5}
            step={0.1}
            value={params.toxicityMultiplier}
            onChange={(e) =>
              onChangeParams({ ...params, toxicityMultiplier: parseFloat(e.target.value) })
            }
            className="sci-slider"
          />
        </div>

        {/* Focal Year */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="year-slider" className="font-medium text-[#292524] dark:text-[#d6d3d1]">
              Valuation Focal Year (t)
            </label>
            <span className="font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed] tabular-nums">
              {params.targetYear}
            </span>
          </div>
          <input
            id="year-slider"
            type="range"
            min={2015}
            max={2035}
            step={1}
            value={params.targetYear}
            onChange={(e) =>
              onChangeParams({ ...params, targetYear: parseInt(e.target.value, 10) })
            }
            className="sci-slider"
          />
        </div>

        <label className="mt-auto flex items-start gap-2.5 pt-3 border-t border-[#cfc8be] dark:border-[#2a2a2a] cursor-pointer">
          <input
            type="checkbox"
            checked={params.criticalityWeighting}
            onChange={(e) =>
              onChangeParams({ ...params, criticalityWeighting: e.target.checked })
            }
            className="mt-0.5 rounded border-[#cfc8be] dark:border-[#444] accent-[#c81e1e]"
          />
          <span className="text-xs text-[#44403c] dark:text-[#d6d3d1] leading-snug">
            Apply EU CRM Supply-Risk Criticality Weights (ω<sub>m</sub>)
            <TermTooltip term="omega" /> to spot mineral revenues
          </span>
        </label>
        </div>
      </aside>

      {/* Main Viewport Stage */}
      <div className="h-full flex flex-col gap-6 min-w-0">
        {/* Scenario A vs B Diff Strip (when Baseline A is Pinned) */}
        {pinnedBaseline && (
          <div className="bg-[#f5f2ec] dark:bg-[#1b1616] border border-[#b08d57] dark:border-[#9a7332] rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div>
              <span className="font-semibold text-[#9a7332] dark:text-[#d6a95c] uppercase tracking-wider text-[11px]">
                Scenario A vs. B Diff
              </span>
              <span className="ml-2 text-[#57534e] dark:text-[#a8a29e]">
                Baseline A: {pinnedBaseline.label}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
              {(() => {
                const dVal = sim.focalPoint.netSocialValueMUsd - pinnedBaseline.sim.focalPoint.netSocialValueMUsd;
                const dForm = sim.focalPoint.formalWasteKt - pinnedBaseline.sim.focalPoint.formalWasteKt;
                const dTox = pinnedBaseline.sim.focalPoint.toxicityDamageMUsd - sim.focalPoint.toxicityDamageMUsd;
                return (
                  <>
                    <span className={dVal >= 0 ? 'text-[#0f766e] dark:text-[#2dd4bf]' : 'text-[#b91c1c] dark:text-[#f87171]'}>
                      Δ Net V: {dVal >= 0 ? '+' : ''}${dVal.toFixed(1)}M
                    </span>
                    <span className={dForm >= 0 ? 'text-[#0f766e] dark:text-[#2dd4bf]' : 'text-[#b91c1c] dark:text-[#f87171]'}>
                      Δ Formal: {dForm >= 0 ? '+' : ''}{dForm.toFixed(1)} kt
                    </span>
                    <span className={dTox >= 0 ? 'text-[#0f766e] dark:text-[#2dd4bf]' : 'text-[#b91c1c] dark:text-[#f87171]'}>
                      Avoided Toxin: {dTox >= 0 ? '+' : ''}${dTox.toFixed(1)}M
                    </span>
                  </>
                );
              })()}
            </div>
          </div>
        )}
        {/* 4-Column Quantitative KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-4">
            <div className="text-xs text-[#57534e] dark:text-[#a8a29e]">
              Net Social Urban Mining Value · {sim.focalPoint.year}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-mono font-semibold tabular-nums ${
                  sim.focalPoint.netSocialValueMUsd >= 0
                    ? 'text-[#18181b] dark:text-[#f3f1ed]'
                    : 'text-[#b91c1c] dark:text-[#f87171]'
                }`}
              >
                {sim.focalPoint.netSocialValueMUsd >= 0 ? '$' : '-$'}
                {Math.abs(sim.focalPoint.netSocialValueMUsd).toLocaleString(undefined, {
                  maximumFractionDigits: 1,
                })}
              </span>
              <span className="text-xs font-mono text-[#78716c] dark:text-[#8c857d]">M USD</span>
            </div>
            <div className="mt-1 text-xs font-mono text-[#57534e] dark:text-[#a8a29e] tabular-nums">
              Gross ${sim.focalPoint.grossMineralValueMUsd.toFixed(0)}M − Tox $
              {sim.focalPoint.toxicityDamageMUsd.toFixed(0)}M
            </div>
          </div>

          <div className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-4">
            <div className="text-xs text-[#57534e] dark:text-[#a8a29e]">
              E-Waste Generated W(t) · {sim.focalPoint.year}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed] tabular-nums">
                {sim.focalPoint.wasteGenKt.toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}
              </span>
              <span className="text-xs font-mono text-[#78716c] dark:text-[#8c857d]">kt / yr</span>
            </div>
            <div className="mt-1 text-xs font-mono text-[#57534e] dark:text-[#a8a29e] tabular-nums">
              Formal {sim.focalPoint.formalWasteKt.toFixed(0)} kt · Informal{' '}
              {sim.focalPoint.informalWasteKt.toFixed(0)} kt
            </div>
          </div>

          <div className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-4">
            <div className="text-xs text-[#57534e] dark:text-[#a8a29e]">
              In-Use Urban Ore Stock S(t) · {sim.focalPoint.year}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed] tabular-nums">
                {(sim.focalPoint.activeStockKt / 1000).toFixed(2)}
              </span>
              <span className="text-xs font-mono text-[#78716c] dark:text-[#8c857d]">Mt active</span>
            </div>
            <div className="mt-1 text-xs font-mono text-[#57534e] dark:text-[#a8a29e] tabular-nums">
              Inflow P(t): {sim.focalPoint.inflowKt.toFixed(0)} kt / yr
            </div>
          </div>

          <div className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-4">
            <div className="text-xs text-[#57534e] dark:text-[#a8a29e]">
              Externalized Toxicity Damage
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-mono font-semibold text-[#b91c1c] dark:text-[#f87171] tabular-nums">
                ${sim.focalPoint.toxicityDamageMUsd.toFixed(1)}
              </span>
              <span className="text-xs font-mono text-[#78716c] dark:text-[#8c857d]">M USD</span>
            </div>
            <div className="mt-1 text-xs font-mono text-[#57534e] dark:text-[#a8a29e] tabular-nums">
              Damage/Gross:{' '}
              {(
                (sim.focalPoint.toxicityDamageMUsd /
                  Math.max(1, sim.focalPoint.grossMineralValueMUsd)) *
                100
              ).toFixed(1)}
              %
            </div>
          </div>
        </div>

        {/* Formula Block */}
        <FormulaBlock
          label="Equations 1 & 2: Discrete Weibull Stock-Flow & Criticality-Toxicity Valuation"
          stage="Python · NumPy / Polars"
          note="Active urban stock S evolves by mass conservation; V weights recoverable critical minerals by supply-risk ω_m and deducts uncaptured hazardous substance externalities λ_h."
        >
          <div className="flex flex-col gap-1.5">
            <div>
              <i>W</i>
              <sub>i,r</sub>(<i>t</i>) = &sum;
              <sub>s=t₀</sub>
              <sup>t−1</sup> <i>P</i>
              <sub>i,r</sub>(<i>s</i>) &middot; <i>f</i>
              <sub>i</sub>(<i>t − s</i>; <i>&beta;</i>
              <sub>i</sub>, <i>&eta;</i>
              <sub>i</sub>) &emsp;|&emsp; <i>S</i>
              <sub>i,r</sub>(<i>t</i>) = <i>S</i>
              <sub>i,r</sub>(<i>t − 1</i>) + <i>P</i>
              <sub>i,r</sub>(<i>t</i>) &minus; <i>W</i>
              <sub>i,r</sub>(<i>t</i>)
            </div>
            <div>
              <i>V</i>
              <sub>r,t</sub> = &sum;
              <sub>i</sub> &sum;
              <sub>k&isin;&#123;formal, inf&#125;</sub> &theta;
              <sub>i,r,k,t</sub> <i>W</i>
              <sub>i,r</sub>(<i>t</i>) &Bigl[ &sum;
              <sub>m&isin;M</sub> <i>c</i>
              <sub>i,m</sub> &gamma;
              <sub>m,k</sub> &omega;
              <sub>m</sub> <i>p</i>
              <sub>m</sub>(<i>t</i>) &minus; &sum;
              <sub>h&isin;H</sub> <i>c</i>
              <sub>i,h</sub>(1 &minus; &kappa;
              <sub>h,k</sub>) &lambda;
              <sub>h</sub> &Bigr]
            </div>
          </div>
        </FormulaBlock>

        {/* FIGURE 1: Publication Monograph Plate */}
        <EditorialFigurePlate
          figureId={`fig1_urban_ore_${params.region.iso3.toLowerCase()}_${chartMode}`}
          kicker={`URBANMINE TWIN  ·  WEIBULL STOCK-FLOW & VALUATION (${params.region.iso3})`}
          title={
            chartMode === 'value'
              ? `Criticality- & Toxicity-Weighted Net Social Urban Mining Value, 2010–2035`
              : `Dynamic Urban Ore Body Inflows & Channel-Split E-Waste Generation, 2010–2035`
          }
          subtitle={`${params.region.name} (${
            params.selectedUnuKey === 'ALL' ? '6 core UNU-KEYS aggregate' : `UNU-KEY ${params.selectedUnuKey}`
          }); formal recovery share θ = ${(params.formalShare * 100).toFixed(1)}%, lifespan scale ${params.lifespanMultiplier.toFixed(
            2
          )}×, CRM price shock ${params.priceShockPct >= 0 ? '+' : ''}${params.priceShockPct}%.`}
          sourceAttribution="Source: UNITAR Global E-Waste Monitor (2024), ProSUM Urban Mine Platform, USGS Mineral Commodity Summaries (2025)."
          methodologyNote="Discrete Weibull convolution · Criticality-toxicity valuation"
          controls={
            <div className="flex items-center gap-0.5 p-0.5 bg-[#f9f8f4] border border-[#d6d3cb] rounded">
              <button
                type="button"
                onClick={() => setChartMode('value')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                  chartMode === 'value'
                    ? 'bg-[#0f172a] text-white'
                    : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                Social Value ($M)
              </button>
              <button
                type="button"
                onClick={() => setChartMode('mass')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                  chartMode === 'mass'
                    ? 'bg-[#0f172a] text-white'
                    : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                Stock-Flow Mass (kt)
              </button>
            </div>
          }
        >
          {/* Alabaster Crosshair Telemetry Strip inside Pure White Plate */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-2 px-3.5 py-2 bg-[#f9f8f4] border border-[#d6d3cb] rounded text-[11px] font-mono tabular-nums text-[#0f172a]">
            <span className="font-semibold">
              Crosshair Readout · Year {hoveredPoint.year}
            </span>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              {chartMode === 'value' ? (
                <>
                  <span style={{ color: EDITORIAL_PALETTE.primaryBlue }}>
                    Net Social Value V: ${hoveredPoint.netSocialValueMUsd.toFixed(1)}M
                  </span>
                  <span style={{ color: EDITORIAL_PALETTE.emeraldTeal }}>
                    Gross CRM: ${hoveredPoint.grossMineralValueMUsd.toFixed(1)}M
                  </span>
                  <span style={{ color: EDITORIAL_PALETTE.imperialClaret }}>
                    Toxicity Damage: −${hoveredPoint.toxicityDamageMUsd.toFixed(1)}M
                  </span>
                </>
              ) : (
                <>
                  <span style={{ color: EDITORIAL_PALETTE.groundTruth }}>
                    Inflow P(t): {hoveredPoint.inflowKt.toFixed(0)} kt
                  </span>
                  <span style={{ color: EDITORIAL_PALETTE.primaryBlue }}>
                    Waste W(t): {hoveredPoint.wasteGenKt.toFixed(0)} kt
                  </span>
                  <span style={{ color: EDITORIAL_PALETTE.emeraldTeal }}>
                    Formal: {hoveredPoint.formalWasteKt.toFixed(0)} kt
                  </span>
                  <span style={{ color: EDITORIAL_PALETTE.terracotta }}>
                    Informal: {hoveredPoint.informalWasteKt.toFixed(0)} kt
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto min-w-[560px] cursor-crosshair select-none bg-white"
              onMouseLeave={() => setHoverIdx(null)}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const relX = ((e.clientX - rect.left) / rect.width) * W;
                const clamped = Math.max(pad.left, Math.min(W - pad.right, relX));
                const idx = Math.round(((clamped - pad.left) / plotW) * (series.length - 1));
                setHoverIdx(idx);
              }}
            >
              {/* Panel A Title */}
              <text
                x={pad.left}
                y={18}
                fill={EDITORIAL_PALETTE.obsidian}
                style={{ fontFamily: 'Georgia, "Source Serif 4", serif', fontSize: '12.5px', fontWeight: 700 }}
              >
                {chartMode === 'value'
                  ? 'A. Annual Criticality-Weighted Value vs. Externalized Toxicity Cost (Million USD)'
                  : 'A. Annual Put-on-Market Inflows & Convolved Waste Generation by Channel (kt / yr)'}
              </text>

              {/* Unified Horizontal White Legend Box with #d6d3cb Frame */}
              <g transform={`translate(${W - pad.right - (chartMode === 'value' ? 378 : 420)}, 2)`}>
                <rect
                  x={0}
                  y={0}
                  width={chartMode === 'value' ? 378 : 420}
                  height={24}
                  rx={3}
                  fill="#ffffff"
                  stroke={EDITORIAL_PALETTE.alabasterBorder}
                  strokeWidth={0.85}
                />
                {chartMode === 'value' ? (
                  <g style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '10px' }}>
                    <line x1={10} x2={26} y1={12} y2={12} stroke={EDITORIAL_PALETTE.primaryBlue} strokeWidth={2.2} />
                    <circle cx={18} cy={12} r={2.8} fill="#ffffff" stroke={EDITORIAL_PALETTE.primaryBlue} strokeWidth={1.5} />
                    <text x={32} y={15.5} fill={EDITORIAL_PALETTE.obsidian}>Net Social V(r,t)</text>

                    <line x1={130} x2={146} y1={12} y2={12} stroke={EDITORIAL_PALETTE.emeraldTeal} strokeWidth={1.8} strokeDasharray="4 2.5" />
                    <text x={152} y={15.5} fill={EDITORIAL_PALETTE.obsidian}>Gross CRM Value</text>

                    <line x1={252} x2={268} y1={12} y2={12} stroke={EDITORIAL_PALETTE.imperialClaret} strokeWidth={1.8} />
                    <text x={274} y={15.5} fill={EDITORIAL_PALETTE.obsidian}>Toxicity Cost</text>
                  </g>
                ) : (
                  <g style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '10px' }}>
                    <line x1={10} x2={24} y1={12} y2={12} stroke={EDITORIAL_PALETTE.groundTruth} strokeWidth={1.6} strokeDasharray="4 2.5" />
                    <text x={29} y={15.5} fill={EDITORIAL_PALETTE.obsidian}>Inflow P(t)</text>

                    <line x1={100} x2={114} y1={12} y2={12} stroke={EDITORIAL_PALETTE.primaryBlue} strokeWidth={2.2} />
                    <text x={119} y={15.5} fill={EDITORIAL_PALETTE.obsidian}>Waste W(t)</text>

                    <line x1={196} x2={210} y1={12} y2={12} stroke={EDITORIAL_PALETTE.emeraldTeal} strokeWidth={1.8} />
                    <text x={215} y={15.5} fill={EDITORIAL_PALETTE.obsidian}>Formal</text>

                    <line x1={270} x2={284} y1={12} y2={12} stroke={EDITORIAL_PALETTE.terracotta} strokeWidth={1.8} />
                    <text x={289} y={15.5} fill={EDITORIAL_PALETTE.obsidian}>Informal Channel</text>
                  </g>
                )}
              </g>

              {/* Subtle Light Horizontal Gridlines (#e2e8f0, lw=0.7) */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const val = minY + frac * (maxY - minY);
                const y = yScale(val);
                return (
                  <g key={frac}>
                    <line
                      x1={pad.left}
                      x2={W - pad.right}
                      y1={y}
                      y2={y}
                      stroke={EDITORIAL_PALETTE.gridSlate}
                      strokeWidth={0.7}
                    />
                    <text
                      x={pad.left - 9}
                      y={y + 3.5}
                      textAnchor="end"
                      fill={EDITORIAL_PALETTE.subtitleSlate}
                      style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px' }}
                    >
                      {chartMode === 'value' ? `$${Math.round(val)}M` : `${Math.round(val)}`}
                    </text>
                  </g>
                );
              })}

              {/* Left & Bottom Spines Only (#94a3b8, lw=0.85) */}
              <line
                x1={pad.left}
                x2={pad.left}
                y1={pad.top}
                y2={H - pad.bottom}
                stroke={EDITORIAL_PALETTE.spineSlate}
                strokeWidth={0.85}
              />
              <line
                x1={pad.left}
                x2={W - pad.right}
                y1={H - pad.bottom}
                y2={H - pad.bottom}
                stroke={EDITORIAL_PALETTE.spineSlate}
                strokeWidth={0.85}
              />

              {/* Zero Reference Line if negative values exist */}
              {minY < 0 && (
                <line
                  x1={pad.left}
                  x2={W - pad.right}
                  y1={yScale(0)}
                  y2={yScale(0)}
                  stroke={EDITORIAL_PALETTE.obsidian}
                  strokeDasharray="3 3"
                  strokeWidth={0.9}
                />
              )}

              {/* X-Axis Year Ticks */}
              {series
                .filter((d) => d.year % 5 === 0)
                .map((d) => {
                  const idx = series.findIndex((s) => s.year === d.year);
                  const x = xScale(idx);
                  return (
                    <g key={d.year}>
                      <line
                        x1={x}
                        x2={x}
                        y1={H - pad.bottom}
                        y2={H - pad.bottom + 4}
                        stroke={EDITORIAL_PALETTE.spineSlate}
                        strokeWidth={0.85}
                      />
                      <text
                        x={x}
                        y={H - 14}
                        textAnchor="middle"
                        fill={EDITORIAL_PALETTE.subtitleSlate}
                        style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px' }}
                      >
                        {d.year}
                      </text>
                    </g>
                  );
                })}

              {/* Focal Year Vertical Dotted Gold Reference */}
              <line
                x1={focalX}
                x2={focalX}
                y1={pad.top}
                y2={H - pad.bottom}
                stroke={EDITORIAL_PALETTE.hairlineGold}
                strokeDasharray="3 3"
                strokeWidth={1}
              />

              {/* Series Lines */}
              {chartMode === 'value' ? (
                <>
                  {pinnedBaseline && (
                    <path
                      d={pinnedBaseline.sim.timeSeries
                        .map(
                          (d, i) =>
                            `${i === 0 ? 'M' : 'L'}${xScale(i).toFixed(1)},${yScale(
                              d.netSocialValueMUsd
                            ).toFixed(1)}`
                        )
                        .join(' ')}
                      fill="none"
                      stroke={EDITORIAL_PALETTE.groundTruth}
                      strokeWidth={1.6}
                      strokeDasharray="3 3"
                      opacity={0.65}
                    />
                  )}
                  <path
                    d={makePath((d) => d.grossMineralValueMUsd)}
                    fill="none"
                    stroke={EDITORIAL_PALETTE.emeraldTeal}
                    strokeWidth={1.85}
                    strokeDasharray="5 3"
                  />
                  <path
                    d={makePath((d) => d.toxicityDamageMUsd)}
                    fill="none"
                    stroke={EDITORIAL_PALETTE.imperialClaret}
                    strokeWidth={1.85}
                  />
                  <path
                    d={makePath((d) => d.netSocialValueMUsd)}
                    fill="none"
                    stroke={EDITORIAL_PALETTE.primaryBlue}
                    strokeWidth={2.4}
                  />
                  {/* White-centered editorial markers every 5 years */}
                  {series.map((d, i) =>
                    d.year % 5 === 0 ? (
                      <circle
                        key={`m-${d.year}`}
                        cx={xScale(i)}
                        cy={yScale(d.netSocialValueMUsd)}
                        r={3.5}
                        fill="#ffffff"
                        stroke={EDITORIAL_PALETTE.primaryBlue}
                        strokeWidth={1.6}
                      />
                    ) : null
                  )}
                </>
              ) : (
                <>
                  <path
                    d={makePath((d) => d.inflowKt)}
                    fill="none"
                    stroke={EDITORIAL_PALETTE.groundTruth}
                    strokeWidth={1.6}
                    strokeDasharray="5 3"
                  />
                  <path
                    d={makePath((d) => d.wasteGenKt)}
                    fill="none"
                    stroke={EDITORIAL_PALETTE.primaryBlue}
                    strokeWidth={2.4}
                  />
                  <path
                    d={makePath((d) => d.formalWasteKt)}
                    fill="none"
                    stroke={EDITORIAL_PALETTE.emeraldTeal}
                    strokeWidth={1.85}
                  />
                  <path
                    d={makePath((d) => d.informalWasteKt)}
                    fill="none"
                    stroke={EDITORIAL_PALETTE.terracotta}
                    strokeWidth={1.85}
                  />
                  {series.map((d, i) =>
                    d.year % 5 === 0 ? (
                      <circle
                        key={`mw-${d.year}`}
                        cx={xScale(i)}
                        cy={yScale(d.wasteGenKt)}
                        r={3.5}
                        fill="#ffffff"
                        stroke={EDITORIAL_PALETTE.primaryBlue}
                        strokeWidth={1.6}
                      />
                    ) : null
                  )}
                </>
              )}

              {/* White-Bordered Gold Callout Pill with Leader Arrow in Empty Whitespace */}
              <g>
                <line
                  x1={calloutOnLeft ? calloutBoxX + 182 : calloutBoxX}
                  y1={calloutBoxY + 20}
                  x2={focalX}
                  y2={focalY}
                  stroke={EDITORIAL_PALETTE.hairlineGold}
                  strokeWidth={1}
                />
                <circle
                  cx={focalX}
                  cy={focalY}
                  r={4.2}
                  fill="#ffffff"
                  stroke={EDITORIAL_PALETTE.burnishedGold}
                  strokeWidth={2}
                />
                <rect
                  x={calloutBoxX}
                  y={calloutBoxY}
                  width={182}
                  height={40}
                  rx={4}
                  fill="#ffffff"
                  stroke={EDITORIAL_PALETTE.hairlineGold}
                  strokeWidth={1}
                />
                <text
                  x={calloutBoxX + 9}
                  y={calloutBoxY + 15}
                  fill={EDITORIAL_PALETTE.kickerGold}
                  style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9px', fontWeight: 700 }}
                >
                  FOCAL YEAR {sim.focalPoint.year}
                </text>
                <text
                  x={calloutBoxX + 9}
                  y={calloutBoxY + 30}
                  fill={EDITORIAL_PALETTE.obsidian}
                  style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10.5px', fontWeight: 600 }}
                >
                  {chartMode === 'value'
                    ? `V = $${sim.focalPoint.netSocialValueMUsd.toFixed(1)}M USD`
                    : `W = ${sim.focalPoint.wasteGenKt.toFixed(0)} kt / yr`}
                </text>
              </g>

              {/* Interactive Crosshair */}
              {hoverIdx !== null && (
                <g>
                  <line
                    x1={xScale(hoverIdx)}
                    x2={xScale(hoverIdx)}
                    y1={pad.top}
                    y2={H - pad.bottom}
                    stroke={EDITORIAL_PALETTE.obsidian}
                    strokeWidth={0.9}
                    strokeDasharray="2 2"
                  />
                  <circle
                    cx={xScale(hoverIdx)}
                    cy={yScale(
                      chartMode === 'value'
                        ? series[hoverIdx].netSocialValueMUsd
                        : series[hoverIdx].wasteGenKt
                    )}
                    r={4.5}
                    fill="#ffffff"
                    stroke={EDITORIAL_PALETTE.primaryBlue}
                    strokeWidth={2}
                  />
                </g>
              )}
            </svg>
          </div>
        </EditorialFigurePlate>

        {/* FIGURE 2: Unified 2-Panel Weibull Kernel & Monte Carlo Volatility Plate */}
        <EditorialFigurePlate
          figureId={`fig2_weibull_montecarlo_${params.region.iso3.toLowerCase()}`}
          kicker="MODEL 1  ·  OBSOLESCENCE KERNEL & STOCHASTIC PRICE RISK"
          title="Weibull Lifespan Hazard Density and Monte Carlo Valuation Uncertainty"
          subtitle={`Two-parameter Weibull kernel f(τ; β, η) paired with N = 1,000 log-normal CRM spot-price draws for ${sim.focalPoint.year} (${params.region.iso3}).`}
          sourceAttribution="Source: UNITAR UNU-KEYS Weibull Lifespan Table; USGS/EU CRM Annual Volatility Matrix."
          methodologyNote="Box-Muller log-normal price sampling (N = 1,000)"
          controls={
            <button
              type="button"
              onClick={() => setMcSeed((s) => s + 17)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#0f172a] bg-[#f9f8f4] border border-[#d6d3cb] rounded hover:bg-[#efeae0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3 text-[#1d4e89]" />
              Resample Draws
            </button>
          }
        >
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${dW} ${dH}`} className="w-full h-auto min-w-[560px] bg-white">
              {/* PANEL A: Weibull Obsolescence Density */}
              <text
                x={wOriginX}
                y={18}
                fill={EDITORIAL_PALETTE.obsidian}
                style={{ fontFamily: 'Georgia, "Source Serif 4", serif', fontSize: '12px', fontWeight: 700 }}
              >
                A. Weibull Obsolescence PDF f(τ; β, η)
              </text>

              {/* Panel A Legend */}
              <g transform={`translate(${wOriginX + halfW - 186}, 3)`}>
                <rect
                  x={0}
                  y={0}
                  width={186}
                  height={22}
                  rx={3}
                  fill="#ffffff"
                  stroke={EDITORIAL_PALETTE.alabasterBorder}
                  strokeWidth={0.8}
                />
                <line x1={8} x2={22} y1={11} y2={11} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={1.6} strokeDasharray="3.5 2.5" />
                <text x={26} y={14.5} fill={EDITORIAL_PALETTE.subtitleSlate} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9.5px' }}>Baseline</text>
                <line x1={88} x2={102} y1={11} y2={11} stroke={EDITORIAL_PALETTE.primaryBlue} strokeWidth={2.2} />
                <text x={106} y={14.5} fill={EDITORIAL_PALETTE.obsidian} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9.5px' }}>Calibrated</text>
              </g>

              {[0, 0.5, 1].map((frac) => {
                const y = leftPad.top + dPlotH - frac * dPlotH;
                return (
                  <g key={`wa-${frac}`}>
                    <line
                      x1={wOriginX}
                      x2={wOriginX + halfW}
                      y1={y}
                      y2={y}
                      stroke={EDITORIAL_PALETTE.gridSlate}
                      strokeWidth={0.7}
                    />
                    <text
                      x={wOriginX - 7}
                      y={y + 3.5}
                      textAnchor="end"
                      fill={EDITORIAL_PALETTE.subtitleSlate}
                      style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px' }}
                    >
                      {(frac * maxPdf).toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {/* Panel A Left & Bottom Spines */}
              <line x1={wOriginX} x2={wOriginX} y1={leftPad.top} y2={leftPad.top + dPlotH} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={0.85} />
              <line x1={wOriginX} x2={wOriginX + halfW} y1={leftPad.top + dPlotH} y2={leftPad.top + dPlotH} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={0.85} />

              {[0, 5, 10, 15, 20, 25, 30].map((age) => (
                <text
                  key={`age-${age}`}
                  x={wOriginX + (age / 30) * halfW}
                  y={dH - 15}
                  textAnchor="middle"
                  fill={EDITORIAL_PALETTE.subtitleSlate}
                  style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px' }}
                >
                  {age} yr
                </text>
              ))}

              <path
                d={wPath('baselinePdf')}
                fill="none"
                stroke={EDITORIAL_PALETTE.spineSlate}
                strokeWidth={1.7}
                strokeDasharray="4 3"
              />
              <path
                d={wPath('adjustedPdf')}
                fill="none"
                stroke={EDITORIAL_PALETTE.primaryBlue}
                strokeWidth={2.25}
              />

              {/* PANEL B: Monte Carlo Net Social Value Distribution */}
              <text
                x={mOriginX}
                y={18}
                fill={EDITORIAL_PALETTE.obsidian}
                style={{ fontFamily: 'Georgia, "Source Serif 4", serif', fontSize: '12px', fontWeight: 700 }}
              >
                B. Monte Carlo Net Value Distribution (N = 1,000)
              </text>

              {[0, 0.5, 1].map((frac) => {
                const y = leftPad.top + dPlotH - frac * dPlotH;
                return (
                  <line
                    key={`mb-${frac}`}
                    x1={mOriginX}
                    x2={mOriginX + halfW}
                    y1={y}
                    y2={y}
                    stroke={EDITORIAL_PALETTE.gridSlate}
                    strokeWidth={0.7}
                  />
                );
              })}

              {mcSummary.histogram.map((bin, idx) => {
                const barW = halfW / mcSummary.histogram.length - 1.5;
                const x = mOriginX + (idx / mcSummary.histogram.length) * halfW;
                const h = (bin.count / maxBinCount) * dPlotH;
                const y = leftPad.top + dPlotH - h;
                const isTail = bin.binMid < mcSummary.p05MUsd || bin.binMid > mcSummary.p95MUsd;
                return (
                  <rect
                    key={idx}
                    x={x}
                    y={y}
                    width={Math.max(2, barW)}
                    height={h}
                    fill={isTail ? EDITORIAL_PALETTE.burnishedGold : EDITORIAL_PALETTE.primaryBlue}
                    fillOpacity={isTail ? 0.52 : 0.82}
                  />
                );
              })}

              {/* Panel B Left & Bottom Spines */}
              <line x1={mOriginX} x2={mOriginX} y1={leftPad.top} y2={leftPad.top + dPlotH} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={0.85} />
              <line x1={mOriginX} x2={mOriginX + halfW} y1={leftPad.top + dPlotH} y2={leftPad.top + dPlotH} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={0.85} />

              {/* Median P50 Reference Line with Opaque White Halo Label */}
              <line
                x1={mcXScale(mcSummary.p50MUsd)}
                x2={mcXScale(mcSummary.p50MUsd)}
                y1={leftPad.top}
                y2={leftPad.top + dPlotH}
                stroke={EDITORIAL_PALETTE.obsidian}
                strokeWidth={1.4}
                strokeDasharray="3 2.5"
              />
              <text
                x={mcXScale(mcSummary.p50MUsd)}
                y={leftPad.top + 12}
                textAnchor="middle"
                fill={EDITORIAL_PALETTE.obsidian}
                stroke="#ffffff"
                strokeWidth={3.5}
                paintOrder="stroke"
                style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px', fontWeight: 600 }}
              >
                P50: ${mcSummary.p50MUsd.toFixed(0)}M
              </text>

              <text
                x={mOriginX}
                y={dH - 15}
                fill={EDITORIAL_PALETTE.subtitleSlate}
                style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px' }}
              >
                P05: ${mcSummary.p05MUsd.toFixed(0)}M
              </text>
              <text
                x={mOriginX + halfW}
                y={dH - 15}
                textAnchor="end"
                fill={EDITORIAL_PALETTE.subtitleSlate}
                style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px' }}
              >
                P95: ${mcSummary.p95MUsd.toFixed(0)}M
              </text>
            </svg>
          </div>
        </EditorialFigurePlate>

        {/* Bottom Analytical Tables (Dual-Theme Chrome) */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
          <section className="h-full flex flex-col bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
              <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                Critical Mineral Ore Recovery · {sim.focalPoint.year}
              </h3>
              <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                ProSUM elemental concentrations × channel recovery yields γ<sub>m,k</sub>
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] border-b border-[#cfc8be] dark:border-[#2a2a2a] text-[#44403c] dark:text-[#a8a29e]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Mineral</th>
                    <th className="py-2.5 px-3 font-medium text-right">Formal (t)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Informal (t)</th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      ω<sub>m</sub>
                    </th>
                    <th className="py-2.5 px-4 font-medium text-right">Value ($M)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626] font-mono tabular-nums">
                  {sim.mineralBreakdown.map((row) => (
                    <tr
                      key={row.symbol}
                      className="hover:bg-[#ede8df] dark:hover:bg-[#1e1e1e] transition-colors"
                    >
                      <td className="py-2.5 px-4 font-sans text-[#18181b] dark:text-[#f3f1ed] font-medium">
                        {row.symbol}{' '}
                        <span className="text-[#57534e] dark:text-[#a8a29e] font-normal">
                          · {row.name}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#0f766e] dark:text-[#2dd4bf]">
                        {row.recoverableFormalTonnes.toLocaleString(undefined, {
                          maximumFractionDigits: 1,
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#57534e] dark:text-[#a8a29e]">
                        {row.recoverableInformalTonnes.toLocaleString(undefined, {
                          maximumFractionDigits: 1,
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#78716c] dark:text-[#8c857d]">
                        {row.criticalityWeight.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                        ${row.criticalityWeightedMUsd.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="h-full flex flex-col bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
              <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                Uncaptured Hazardous Substance Leakage · {sim.focalPoint.year}
              </h3>
              <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                Containment deficit (1 − κ<sub>h,k</sub>) × shadow damage cost λ<sub>h</sub>
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] border-b border-[#cfc8be] dark:border-[#2a2a2a] text-[#44403c] dark:text-[#a8a29e]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Substance</th>
                    <th className="py-2.5 px-3 font-medium text-right">Formal Leak (t)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Informal Leak (t)</th>
                    <th className="py-2.5 px-4 font-medium text-right">Damage ($M)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626] font-mono tabular-nums">
                  {sim.toxinBreakdown.map((row) => (
                    <tr
                      key={row.symbol}
                      className="hover:bg-[#ede8df] dark:hover:bg-[#1e1e1e] transition-colors"
                    >
                      <td className="py-2.5 px-4 font-sans text-[#18181b] dark:text-[#f3f1ed] font-medium">
                        {row.symbol}{' '}
                        <span className="text-[#57534e] dark:text-[#a8a29e] font-normal">
                          · {row.name}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#57534e] dark:text-[#a8a29e]">
                        {row.leakedFormalTonnes.toLocaleString(undefined, {
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#b91c1c] dark:text-[#f87171]">
                        {row.leakedInformalTonnes.toLocaleString(undefined, {
                          maximumFractionDigits: 1,
                        })}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-[#9f1d35] dark:text-[#f87171]">
                        -${row.externalDamageMUsd.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {bundle?.cityUrbanOre && bundle.cityUrbanOre.cities.length > 0 && (
          <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                  JRC GHS-UCDB Global Urban Centres · City-Scale Urban Ore Density ({bundle.cityUrbanOre.citiesCount ?? bundle.cityUrbanOre.cities.length} Cities)
                </h3>
                <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                  Downscaled 54-UNU urban ore stocks across {(bundle.cityUrbanOre.globalSummary?.total_urban_centres_global ?? 11422).toLocaleString()} global urban centres paired with Copernicus ERA5-Land &amp; NASA POWER heat stress
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  placeholder="Filter city or ISO3..."
                  aria-label="Filter GHS-UCDB cities"
                  className="text-xs bg-white dark:bg-[#1d1d1d] border border-[#c7bfb4] dark:border-[#333333] rounded px-2.5 py-1.5 text-[#18181b] dark:text-[#f3f1ed]"
                />
                <button
                  type="button"
                  onClick={() => setOnlyHubCities((v) => !v)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                    onlyHubCities
                      ? 'bg-[#1d4e89] text-white border-[#1d4e89]'
                      : 'bg-white dark:bg-[#1d1d1d] text-[#44403c] dark:text-[#d6d3d1] border-[#c7bfb4] dark:border-[#333333]'
                  }`}
                >
                  {onlyHubCities ? 'Informal Hubs Only' : 'All Top Cities'}
                </button>
              </div>
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] border-b border-[#cfc8be] dark:border-[#2a2a2a] text-[#44403c] dark:text-[#a8a29e] sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Urban Centre (ID_UC_G0)</th>
                    <th className="py-2.5 px-3 font-medium">Country</th>
                    <th className="py-2.5 px-3 font-medium text-right">Pop 2025</th>
                    <th className="py-2.5 px-3 font-medium text-right">Area (km²)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Ore Density ($M/km²)</th>
                    <th className="py-2.5 px-3 font-medium text-right">E-Waste (kg/cap)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Net Value ($M)</th>
                    <th className="py-2.5 px-4 font-medium text-right">2024 ΔT (°C)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626] font-mono tabular-nums">
                  {bundle.cityUrbanOre.cities
                    .filter((c) => {
                      if (onlyHubCities && c.isInformalHub !== 1) return false;
                      const q = cityQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        c.cityName.toLowerCase().includes(q) ||
                        c.countryName.toLowerCase().includes(q) ||
                        c.iso3.toLowerCase().includes(q)
                      );
                    })
                    .slice(0, 40)
                    .map((c) => (
                      <tr key={c.idUcG0} className="hover:bg-[#ede8df] dark:hover:bg-[#1e1e1e] transition-colors">
                        <td className="py-2 px-4 font-sans text-[#18181b] dark:text-[#f3f1ed] font-medium">
                          {c.cityName}{' '}
                          <span className="text-[10px] font-mono text-[#78716c] dark:text-[#8c857d]">
                            #{c.idUcG0}
                          </span>
                          {c.isInformalHub === 1 && (
                            <span className="ml-1.5 px-1.5 py-0.5 text-[10px] rounded bg-[#9f1d35]/15 text-[#9f1d35] dark:text-[#f87171]">
                              Hub
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-sans text-[#57534e] dark:text-[#a8a29e]">
                          {c.iso3} · {c.countryName}
                        </td>
                        <td className="py-2 px-3 text-right">{(c.pop2025 / 1e6).toFixed(2)}M</td>
                        <td className="py-2 px-3 text-right">{c.areaKm2.toLocaleString()}</td>
                        <td className="py-2 px-3 text-right font-semibold text-[#1d4e89] dark:text-[#60a5fa]">
                          ${c.oreDensityMUsdKm2.toFixed(2)}
                        </td>
                        <td className="py-2 px-3 text-right">{c.ewasteKgPerCapita.toFixed(1)}</td>
                        <td className="py-2 px-3 text-right font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                          ${c.netSocialValueMUsd.toFixed(1)}
                        </td>
                        <td className="py-2 px-4 text-right text-[#c86d2d] dark:text-[#fb923c]">
                          {c.tempAnomaly2024C >= 0 ? '+' : ''}
                          {c.tempAnomaly2024C.toFixed(2)} ({c.heatDaysGt35c2024}d)
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
