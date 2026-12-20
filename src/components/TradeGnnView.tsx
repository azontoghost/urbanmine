import React, { useMemo, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { geoEqualEarth, geoGraticule10, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlasRaw from 'world-atlas/countries-110m.json';
import { computeBym2Imputations, computeGnnCorridors } from '../engine/simulations';
import {
  CORRIDOR_GEO_COORDS,
  EDITORIAL_PALETTE,
  sampleHeatRamp,
} from '../engine/editorialPalette';
import { PipelineInformalHub, PipelineTradeCorridor, usePipelineBundle } from '../engine/pipelineLoader';
import { FormulaBlock } from './FormulaBlock';
import { EditorialFigurePlate } from './EditorialFigurePlate';
import { TermTooltip } from './TermTooltip';

const HS_OPTIONS = [
  { code: 'ALL', label: 'All HS-2022 / Disguised EEE Codes' },
  { code: '854921', label: '854921 — HS-2022 E-Waste PCB Scrap' },
  { code: '854999', label: '854999 — HS-2022 Mixed Electronic Scrap' },
  { code: '852872', label: '852872 — Used Monitors & Displays' },
  { code: '847130', label: '847130 — Used Laptops & Office IT' },
  { code: '851713', label: '851713 — Secondhand Telecom Handsets' },
  { code: '854810', label: '854810 — Spent Cells & Batteries' },
  { code: '711299', label: '711299 — Precious Metal Mixed Scrap' },
];

// Parse Natural Earth 110m vector boundaries once, excluding Antarctica (ISO numeric 010)
const worldTopology = worldAtlasRaw as unknown as Topology<{
  countries: GeometryCollection<{ name?: string }>;
}>;
const ALL_COUNTRIES = feature(worldTopology, worldTopology.objects.countries).features.filter(
  (f) => String(f.id) !== '010'
);

// Helper for parallels (Equator 0°, Tropic of Cancer 23.44°, Tropic of Capricorn -23.44°)
function makeParallelLine(lat: number) {
  const coords: [number, number][] = [];
  for (let lon = -180; lon <= 180; lon += 4) {
    coords.push([lon, lat]);
  }
  return {
    type: 'LineString' as const,
    coordinates: coords,
  };
}

export const TradeGnnView: React.FC = () => {
  const [hsFilter, setHsFilter] = useState<string>('ALL');
  const [anomalyThreshold, setAnomalyThreshold] = useState<number>(2.0);
  const [enforcementPct, setEnforcementPct] = useState<number>(0);
  const [rhoElasticity, setRhoElasticity] = useState<number>(0.18);
  const [spatialWeight, setSpatialWeight] = useState<number>(1.0);
  const [selectedCorridorId, setSelectedCorridorId] = useState<string | null>('eu-nga-8471');
  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);
  const [mapZoom, setMapZoom] = useState<{ scale: number; tx: number; ty: number }>({
    scale: 1,
    tx: 0,
    ty: 0,
  });
  const { bundle, mode } = usePipelineBundle();

  const useEmpiricalGnn =
    mode === 'empirical' && Boolean(bundle?.model1.tradeCorridors2024?.length) && enforcementPct === 0;

  const corridors: PipelineTradeCorridor[] = useMemo(() => {
    if (useEmpiricalGnn && bundle) {
      return bundle.model1.tradeCorridors2024
        .filter((c) => hsFilter === 'ALL' || c.hs6 === hsFilter)
        .map((c) => ({
          ...c,
          severity: (c.anomalyIndex >= anomalyThreshold
            ? 'Critical Leakage'
            : c.anomalyIndex >= 1.0
            ? 'Elevated'
            : 'Normal') as 'Normal' | 'Elevated' | 'Critical Leakage',
        }))
        .sort((a, b) => b.anomalyIndex - a.anomalyIndex);
    }
    return computeGnnCorridors(anomalyThreshold, hsFilter, enforcementPct);
  }, [useEmpiricalGnn, bundle, anomalyThreshold, hsFilter, enforcementPct]);

  const useEmpiricalBym2 =
    mode === 'empirical' &&
    Boolean(bundle?.model1.informalHubPosteriors?.length) &&
    enforcementPct === 0 &&
    hsFilter === 'ALL' &&
    Math.abs(spatialWeight - 1.0) < 0.01 &&
    Math.abs(rhoElasticity - 0.18) < 0.02;

  const hubImputations: PipelineInformalHub[] = useMemo(() => {
    if (useEmpiricalBym2 && bundle) {
      return bundle.model1.informalHubPosteriors.map((h) => ({
        ...h,
        baseCovariateEffect: h.posteriorLogMean ?? 4.5,
        spatialRandomEffectU: 0.35,
        temporalEffectDelta: 0.14,
      }));
    }
    return computeBym2Imputations(corridors, rhoElasticity, spatialWeight);
  }, [useEmpiricalBym2, bundle, corridors, rhoElasticity, spatialWeight]);

  const selectedCorridor =
    corridors.find((c) => c.id === selectedCorridorId) ?? corridors[0] ?? null;

  const flaggedCount = corridors.filter((c) => c.anomalyIndex >= anomalyThreshold).length;
  const totalExcessKt = corridors.reduce((s, c) => s + c.excessTonnes, 0) / 1000;
  const totalImputedInfKt = hubImputations.reduce((s, h) => s + h.imputedMeanKt, 0);

  // Equal Earth (EPSG:8857) Projection fitted cleanly above the 3-Module Bottom Dock
  const mapW = 860;
  const mapH = 490;
  const globeAreaH = 386;

  const { pathGen, projection, spherePath, graticulePath, equatorPath, cancerPath, capricornPath } =
    useMemo(() => {
      const proj = geoEqualEarth().fitExtent(
        [
          [18, 12],
          [mapW - 18, globeAreaH],
        ],
        { type: 'Sphere' }
      );
      const gen = geoPath(proj);
      return {
        pathGen: gen,
        projection: proj,
        spherePath: gen({ type: 'Sphere' }) ?? '',
        graticulePath: gen(geoGraticule10()) ?? '',
        equatorPath: gen(makeParallelLine(0)) ?? '',
        cancerPath: gen(makeParallelLine(23.436)) ?? '',
        capricornPath: gen(makeParallelLine(-23.436)) ?? '',
      };
    }, []);

  // Aggregate inbound anomaly intensity by ISO numeric country ID for choropleth heat ramp
  const countryRiskByNumeric = useMemo(() => {
    const scores: Record<string, number> = {};
    for (const c of corridors) {
      const geo = CORRIDOR_GEO_COORDS[c.id];
      if (!geo) continue;
      scores[geo.destIsoNumeric] = (scores[geo.destIsoNumeric] ?? 0) + c.anomalyIndex;
    }
    return scores;
  }, [corridors]);

  // Forest Plot SVG Geometry (BYM2 HDI)
  const fW = 820;
  const fH = 264;
  const fPad = { top: 38, right: 32, bottom: 36, left: 225 };
  const fPlotW = fW - fPad.left - fPad.right;
  const fPlotH = fH - fPad.top - fPad.bottom;
  const maxHdiVal = Math.max(250, ...hubImputations.map((h) => h.hdi95HighKt)) * 1.1;
  const fX = (kt: number) => fPad.left + (kt / maxHdiVal) * fPlotW;

  // Projected ocean callout coordinates for top corridor & Pacific corridor
  const selectedGeo = selectedCorridor ? CORRIDOR_GEO_COORDS[selectedCorridor.id] : null;
  const selectedDestProj = selectedGeo ? projection(selectedGeo.destLonLat) : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[315px_1fr] gap-6 items-stretch">
      {/* Left Calibration Column (Dual-Theme) */}
      <aside className="h-full flex flex-col gap-5 bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-5">
        <div className="lg:sticky lg:top-6 flex flex-col gap-5 flex-1">
        <div className="pb-3 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
          <h2 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
            GAT &amp; BYM2 Parameters
            <TermTooltip term="rhat" />
          </h2>
          <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
            {useEmpiricalBym2 && bundle
              ? `Temporal GAT (R² ${bundle.stages.python.gnnCvR2.toFixed(2)}) · Space-Time BYM2 (R̂ ${bundle.stages.r.rhatMax.toFixed(3)})`
              : 'Temporal GAT · Space-Time BYM2 MCMC'}
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="hs-filter"
            className="block text-xs font-medium text-[#292524] dark:text-[#d6d3d1]"
          >
            HS-2022 Trade Classification
          </label>
          <select
            id="hs-filter"
            value={hsFilter}
            onChange={(e) => setHsFilter(e.target.value)}
            className="w-full text-sm bg-white dark:bg-[#1d1d1d] border border-[#c7bfb4] dark:border-[#333333] rounded px-3 py-2 text-[#18181b] dark:text-[#f3f1ed] focus:outline-none focus:border-[#c81e1e] dark:focus:border-[#ef4444]"
          >
            {HS_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="sigma-slider"
              className="font-medium text-[#292524] dark:text-[#d6d3d1]"
            >
              Anomaly Flag Threshold (A<sub>o→d</sub>)
              <TermTooltip term="anomaly" />
            </label>
            <span className="font-mono font-semibold text-[#b91c1c] dark:text-[#ef4444] tabular-nums">
              {anomalyThreshold.toFixed(1)} σ
            </span>
          </div>
          <input
            id="sigma-slider"
            type="range"
            min={1.0}
            max={3.5}
            step={0.1}
            value={anomalyThreshold}
            onChange={(e) => setAnomalyThreshold(parseFloat(e.target.value))}
            className="sci-slider"
          />
          <div className="flex justify-between text-[11px] font-mono text-[#78716c] dark:text-[#8c857d]">
            <span>1.0σ Sensitive</span>
            <span>3.5σ Strict</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="enforce-slider"
              className="font-medium text-[#292524] dark:text-[#d6d3d1]"
            >
              Basel Port Audit Enforcement
            </label>
            <span className="font-mono font-semibold text-[#0f766e] dark:text-[#2dd4bf] tabular-nums">
              −{enforcementPct}% excess
            </span>
          </div>
          <input
            id="enforce-slider"
            type="range"
            min={0}
            max={75}
            step={5}
            value={enforcementPct}
            onChange={(e) => setEnforcementPct(parseInt(e.target.value, 10))}
            className="sci-slider"
          />
          <p className="text-[11px] text-[#57534e] dark:text-[#a8a29e]">
            Simulates customs interdiction of disguised upper-tail shipments above GNN expectation.
          </p>
        </div>

        <hr className="border-[#cfc8be] dark:border-[#2a2a2a]" />

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="rho-slider" className="font-medium text-[#292524] dark:text-[#d6d3d1]">
              BYM2 Leakage Elasticity (ρ)
            </label>
            <span className="font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed] tabular-nums">
              {rhoElasticity.toFixed(2)}
            </span>
          </div>
          <input
            id="rho-slider"
            type="range"
            min={0.05}
            max={0.35}
            step={0.01}
            value={rhoElasticity}
            onChange={(e) => setRhoElasticity(parseFloat(e.target.value))}
            className="sci-slider"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="spatial-slider"
              className="font-medium text-[#292524] dark:text-[#d6d3d1]"
            >
              Spatial Contiguity Effect (u<sub>r</sub>)
            </label>
            <span className="font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed] tabular-nums">
              {spatialWeight.toFixed(2)}×
            </span>
          </div>
          <input
            id="spatial-slider"
            type="range"
            min={0.0}
            max={1.5}
            step={0.1}
            value={spatialWeight}
            onChange={(e) => setSpatialWeight(parseFloat(e.target.value))}
            className="sci-slider"
          />
        </div>

        {selectedCorridor && (
          <div className="mt-auto pt-3 border-t border-[#cfc8be] dark:border-[#2a2a2a] space-y-2">
            <div className="text-xs font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              Selected Corridor Inspection
            </div>
            <div className="text-xs text-[#44403c] dark:text-[#d6d3d1]">
              {selectedCorridor.originName} → {selectedCorridor.destName}
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#cfc8be] dark:border-[#333333] rounded p-2.5">
              <div>
                <div className="text-[#78716c] dark:text-[#8c857d]">Observed X</div>
                <div className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                  {selectedCorridor.observedTonnes.toLocaleString()} t
                </div>
              </div>
              <div>
                <div className="text-[#78716c] dark:text-[#8c857d]">GNN Expected X̂</div>
                <div className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                  {selectedCorridor.expectedTonnes.toLocaleString()} t
                </div>
              </div>
              <div>
                <div className="text-[#78716c] dark:text-[#8c857d]">Anomaly A</div>
                <div className="font-semibold text-[#b91c1c] dark:text-[#f87171]">
                  {selectedCorridor.anomalyIndex.toFixed(2)} σ
                </div>
              </div>
              <div>
                <div className="text-[#78716c] dark:text-[#8c857d]">GDP Ratio</div>
                <div className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                  {selectedCorridor.gdpRatio.toFixed(1)}×
                </div>
              </div>
            </div>
            {selectedCorridor.attributions && (
              <div className="pt-2 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-[#57534e] dark:text-[#a8a29e]">
                  <span>GAT Attention Weight α</span>
                  <span className="font-mono font-semibold text-[#1d4e89] dark:text-[#60a5fa]">
                    {(selectedCorridor.gatAttentionWeight ?? 0).toFixed(3)}
                  </span>
                </div>
                {(
                  [
                    { k: 'Policy Gap', v: selectedCorridor.attributions.policyGap, c: 'bg-[#9f1d35]' },
                    { k: 'GDP Ratio', v: selectedCorridor.attributions.gdpRatio, c: 'bg-[#1d4e89]' },
                    { k: 'Tariff Gap', v: selectedCorridor.attributions.tariffDiff, c: 'bg-[#b07d2b]' },
                    { k: 'Distance', v: selectedCorridor.attributions.distance, c: 'bg-[#0f766e]' },
                  ] as const
                ).map((item) => (
                  <div key={item.k} className="space-y-0.5">
                    <div className="flex justify-between font-mono text-[10px]">
                      <span>{item.k}</span>
                      <span>{(item.v * 100).toFixed(0)}%</span>
                    </div>
                    <div className="h-1.5 bg-[#dfd8ce] dark:bg-[#2a2a2a] rounded overflow-hidden">
                      <div className={`h-full ${item.c}`} style={{ width: `${Math.round(item.v * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        </div>
      </aside>

      {/* Main Spatial & Imputation Viewport */}
      <div className="h-full flex flex-col gap-6 min-w-0">
        {/* Formula Block */}
        <FormulaBlock
          label="Equation 3: GNN Leakage Anomaly Index & R BYM2 Spatial Imputation"
          stage="Python PyTorch Geometric → R INLA / brms"
        >
          <div className="flex flex-col gap-1.5">
            <div>
              <i>A</i>
              <sub>o&rarr;d,t</sub> = max&Bigl(0, [ln(<i>X</i>
              <sub>o&rarr;d,t</sub> + 1) &minus; ln(<i>X&#770;</i>
              <sub>o&rarr;d,t</sub> + 1)] / <i>&sigma;&#770;</i>
              <sub>o,d</sub>&Bigr)
            </div>
            <div>
              ln <i>W</i>
              <sub>r,t</sub>
              <sup>inf</sup> &sim; <i>N</i>(&alpha;<sub>0</sub> + <b>x</b>
              <sub>r,t</sub>
              <sup>&top;</sup>
              <b>&beta;</b> + &rho; &sum;<sub>o</sub> <i>A</i>
              <sub>o&rarr;r,t</sub> + <i>u</i>
              <sub>r</sub> + &delta;<sub>t</sub>, &sigma;<sub>y</sub>
              <sup>2</sup>)
            </div>
          </div>
        </FormulaBlock>

        {/* FIGURE 3: Equal Earth (EPSG:8857) World Map with 3-Module Editorial Bottom Dock */}
        <EditorialFigurePlate
          figureId="fig3_equal_earth_gnn_leakage"
          kicker="MODEL 1  ·  TRANSBOUNDARY LEAKAGE GNN (EPSG:8857 EQUAL EARTH)"
          title="Disguised E-Waste Trade Corridors & Informal Receiving Hub Anomaly Intensity"
          subtitle={`Natural Earth 110m vector boundaries (Antarctica excluded) in Equal Earth projection; HS-2022 filter: ${hsFilter}, anomaly flag threshold A ≥ ${anomalyThreshold.toFixed(
            1
          )}σ.`}
          sourceAttribution="Source: CEPII BACI / UN Comtrade v2 (HS-2022 headings 8549, 8517, 8471, 8528); Natural Earth 110m."
          methodologyNote="Equal Earth EPSG:8857 · Temporal GAT residuals"
          controls={
            <div className="flex flex-wrap items-center gap-1 mr-1">
              {(
                [
                  { label: 'Global', scale: 1, tx: 0, ty: 0 },
                  { label: 'W. Africa', scale: 2.3, tx: -340, ty: -230 },
                  { label: 'SE Asia', scale: 2.1, tx: -560, ty: -210 },
                  { label: 'Europe', scale: 2.3, tx: -360, ty: -60 },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setMapZoom({ scale: preset.scale, tx: preset.tx, ty: preset.ty })}
                  className="px-2 py-1 text-[10px] font-medium bg-[#f9f8f4] border border-[#d6d3cb] rounded hover:bg-[#efeae0] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                aria-label="Zoom in map"
                onClick={() =>
                  setMapZoom((z) => {
                    const ns = Math.min(3.5, +(z.scale + 0.5).toFixed(1));
                    return { scale: ns, tx: -(mapW * (ns - 1)) / 2, ty: -(globeAreaH * (ns - 1)) / 2 };
                  })
                }
                className="p-1 bg-[#f9f8f4] border border-[#d6d3cb] rounded hover:bg-[#efeae0] cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Zoom out map"
                onClick={() =>
                  setMapZoom((z) => {
                    const ns = Math.max(1, +(z.scale - 0.5).toFixed(1));
                    return ns === 1
                      ? { scale: 1, tx: 0, ty: 0 }
                      : { scale: ns, tx: -(mapW * (ns - 1)) / 2, ty: -(globeAreaH * (ns - 1)) / 2 };
                  })
                }
                className="p-1 bg-[#f9f8f4] border border-[#d6d3cb] rounded hover:bg-[#efeae0] cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              {mapZoom.scale > 1 && (
                <button
                  type="button"
                  aria-label="Reset map zoom"
                  onClick={() => setMapZoom({ scale: 1, tx: 0, ty: 0 })}
                  className="p-1 bg-[#f9f8f4] border border-[#d6d3cb] rounded hover:bg-[#efeae0] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          }
        >
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${mapW} ${mapH}`} className="w-full h-auto min-w-[620px] bg-white">
              <defs>
                <clipPath id="equal-earth-sphere-clip">
                  <path d={spherePath} />
                </clipPath>
                <linearGradient id="editorial-heat-ramp-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#efeae0" />
                  <stop offset="20%" stopColor="#e5cca3" />
                  <stop offset="40%" stopColor="#d99252" />
                  <stop offset="60%" stopColor="#b5383c" />
                  <stop offset="80%" stopColor="#7a1632" />
                  <stop offset="100%" stopColor="#3b0a1c" />
                </linearGradient>
              </defs>

              {/* Equal Earth Curved Globe Ocean Fill (#eef4f8) */}
              <path d={spherePath} fill={EDITORIAL_PALETTE.oceanPearl} />

              {/* Clipped Interior Layers with Zoom/Pan Transform */}
              <g clipPath="url(#equal-earth-sphere-clip)">
                <g transform={`translate(${mapZoom.tx}, ${mapZoom.ty}) scale(${mapZoom.scale})`}>
                {/* Subtle Graticules (#cbd5e1) */}
                <path
                  d={graticulePath}
                  fill="none"
                  stroke={EDITORIAL_PALETTE.graticule}
                  strokeWidth={0.5}
                  strokeOpacity={0.75}
                />

                {/* Dotted Antique-Gold Equator & Tropics (#b08d57) */}
                <path
                  d={equatorPath}
                  fill="none"
                  stroke={EDITORIAL_PALETTE.hairlineGold}
                  strokeWidth={0.85}
                  strokeDasharray="2.5 2.5"
                  strokeOpacity={0.85}
                />
                <path
                  d={cancerPath}
                  fill="none"
                  stroke={EDITORIAL_PALETTE.hairlineGold}
                  strokeWidth={0.65}
                  strokeDasharray="2 3"
                  strokeOpacity={0.65}
                />
                <path
                  d={capricornPath}
                  fill="none"
                  stroke={EDITORIAL_PALETTE.hairlineGold}
                  strokeWidth={0.65}
                  strokeDasharray="2 3"
                  strokeOpacity={0.65}
                />

                {/* Real Vector Natural Earth Countries with White Borders & Sequential Heat Ramp */}
                {ALL_COUNTRIES.map((feat, idx) => {
                  const idStr = String(feat.id ?? idx);
                  const riskSum = countryRiskByNumeric[idStr] ?? 0;
                  const fillColor =
                    riskSum > 0
                      ? sampleHeatRamp(Math.min(1, riskSum / 6.0))
                      : EDITORIAL_PALETTE.landBase;
                  return (
                    <path
                      key={idStr}
                      d={pathGen(feat) ?? ''}
                      fill={fillColor}
                      stroke="#ffffff"
                      strokeWidth={0.55}
                    />
                  );
                })}

                {/* Projected Bilateral Trade Flow Arcs & Proportional Excess Bubbles */}
                {corridors.map((c) => {
                  const geo = CORRIDOR_GEO_COORDS[c.id];
                  if (!geo) return null;
                  const p1 = projection(geo.originLonLat);
                  const p2 = projection(geo.destLonLat);
                  if (!p1 || !p2) return null;

                  const [x1, y1] = p1;
                  const [x2, y2] = p2;
                  const dist = Math.hypot(x2 - x1, y2 - y1);
                  const mx = (x1 + x2) / 2;
                  const my = (y1 + y2) / 2 - Math.min(68, dist * 0.22);

                  const isSelected = selectedCorridor?.id === c.id;
                  const strokeColor =
                    c.severity === 'Critical Leakage'
                      ? EDITORIAL_PALETTE.imperialClaret
                      : c.severity === 'Elevated'
                      ? EDITORIAL_PALETTE.primaryBlue
                      : EDITORIAL_PALETTE.spineSlate;

                  const bubbleR = Math.max(3.8, Math.min(11, Math.sqrt(c.excessTonnes / 1000) * 1.15));

                  return (
                    <g
                      key={c.id}
                      onClick={() => setSelectedCorridorId(c.id)}
                      className="cursor-pointer"
                    >
                      <path
                        d={`M ${x1.toFixed(1)},${y1.toFixed(1)} Q ${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isSelected ? 2.6 : c.severity === 'Critical Leakage' ? 1.85 : 1.25}
                        strokeOpacity={isSelected ? 0.98 : 0.72}
                        strokeDasharray={c.severity === 'Normal' ? '3.5 2.5' : undefined}
                      />
                      {/* Origin port marker (white-centered obsidian) */}
                      <circle
                        cx={x1}
                        cy={y1}
                        r={isSelected ? 3.8 : 2.6}
                        fill="#ffffff"
                        stroke={EDITORIAL_PALETTE.obsidian}
                        strokeWidth={1.4}
                      />
                      {/* Proportional destination bubble */}
                      <circle
                        cx={x2}
                        cy={y2}
                        r={bubbleR}
                        fill={strokeColor}
                        fillOpacity={isSelected ? 0.85 : 0.58}
                        stroke="#ffffff"
                        strokeWidth={1.2}
                      />
                    </g>
                  );
                })}

                {/* Clickable Informal Recycling Hub Pins (BYM2 + ERA5 Heat Stress) */}
                {hubImputations.map((hub) => {
                  if (hub.lon === undefined || hub.lat === undefined) return null;
                  const pt = projection([hub.lon, hub.lat]);
                  if (!pt) return null;
                  const isHubSel = selectedHubId === hub.gadmId;
                  return (
                    <g
                      key={`pin-${hub.gadmId}`}
                      onClick={() => setSelectedHubId(isHubSel ? null : hub.gadmId)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pt[0]}
                        cy={pt[1]}
                        r={isHubSel ? 5.5 : 3.4}
                        fill="#b07d2b"
                        stroke="#ffffff"
                        strokeWidth={1.2}
                      />
                      {isHubSel && (
                        <text
                          x={pt[0] + 7}
                          y={pt[1] + 3}
                          fill={EDITORIAL_PALETTE.obsidian}
                          stroke="#ffffff"
                          strokeWidth={2.5}
                          paintOrder="stroke"
                          style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '8.5px', fontWeight: 700 }}
                        >
                          {hub.hubName.split('/')[0].trim()} ({hub.imputedMeanKt.toFixed(0)} kt · +{hub.tempAnomalyC?.toFixed(1) ?? '1.1'}°C)
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* White-Bordered Gold Callout Pill Placed in South Atlantic Ocean Whitespace */}
                {selectedCorridor && selectedDestProj && (
                  <g>
                    <line
                      x1={318}
                      y1={288}
                      x2={selectedDestProj[0]}
                      y2={selectedDestProj[1]}
                      stroke={EDITORIAL_PALETTE.hairlineGold}
                      strokeWidth={1}
                    />
                    <rect
                      x={140}
                      y={270}
                      width={182}
                      height={46}
                      rx={4}
                      fill="#ffffff"
                      stroke={EDITORIAL_PALETTE.hairlineGold}
                      strokeWidth={1}
                    />
                    <text
                      x={149}
                      y={285}
                      fill={EDITORIAL_PALETTE.kickerGold}
                      style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '8.5px', fontWeight: 700 }}
                    >
                      SELECTED CORRIDOR · HS {selectedCorridor.hs6}
                    </text>
                    <text
                      x={149}
                      y={298}
                      fill={EDITORIAL_PALETTE.obsidian}
                      style={{ fontFamily: 'Georgia, "Source Serif 4", serif', fontSize: '10.5px', fontWeight: 700 }}
                    >
                      {selectedCorridor.originIso3} → {selectedCorridor.destIso3} ({selectedCorridor.destName.split('/')[0].trim()})
                    </text>
                    <text
                      x={149}
                      y={310}
                      fill={EDITORIAL_PALETTE.imperialClaret}
                      style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px', fontWeight: 600 }}
                    >
                      A = {selectedCorridor.anomalyIndex.toFixed(2)}σ · +{(selectedCorridor.excessTonnes / 1000).toFixed(1)} kt
                    </text>
                  </g>
                )}
                </g>
              </g>

              {/* Crisp Outer Equal Earth Globe Border */}
              <path
                d={spherePath}
                fill="none"
                stroke={EDITORIAL_PALETTE.spineSlate}
                strokeWidth={0.9}
              />

              {/* 3-MODULE BOTTOM EDITORIAL DOCK (y = 402..478) */}
              {/* Module 1: Slim Horizontal Colorbar (Sequential Heat / Risk Ramp) */}
              <g transform="translate(18, 404)">
                <rect
                  x={0}
                  y={0}
                  width={265}
                  height={72}
                  rx={4}
                  fill="#ffffff"
                  stroke={EDITORIAL_PALETTE.alabasterBorder}
                  strokeWidth={0.85}
                />
                <text
                  x={12}
                  y={18}
                  fill={EDITORIAL_PALETTE.kickerGold}
                  style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '8.5px', fontWeight: 700, letterSpacing: '0.08em' }}
                >
                  INBOUND LEAKAGE ANOMALY (∑A)
                </text>
                <rect
                  x={12}
                  y={28}
                  width={241}
                  height={12}
                  rx={2}
                  fill="url(#editorial-heat-ramp-grad)"
                  stroke={EDITORIAL_PALETTE.alabasterBorder}
                  strokeWidth={0.6}
                />
                <g
                  fill={EDITORIAL_PALETTE.subtitleSlate}
                  style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9px' }}
                >
                  <text x={12} y={54}>0.0σ</text>
                  <text x={92} y={54} textAnchor="middle">2.0σ</text>
                  <text x={172} y={54} textAnchor="middle">4.0σ</text>
                  <text x={253} y={54} textAnchor="end">6.0σ+</text>
                </g>
              </g>

              {/* Module 2: Proportional Bubble Legend */}
              <g transform="translate(296, 404)">
                <rect
                  x={0}
                  y={0}
                  width={220}
                  height={72}
                  rx={4}
                  fill="#ffffff"
                  stroke={EDITORIAL_PALETTE.alabasterBorder}
                  strokeWidth={0.85}
                />
                <text
                  x={12}
                  y={18}
                  fill={EDITORIAL_PALETTE.kickerGold}
                  style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '8.5px', fontWeight: 700, letterSpacing: '0.08em' }}
                >
                  EXCESS DISGUISED FLOW (kt/yr)
                </text>
                <g transform="translate(36, 46)">
                  <circle cx={0} cy={0} r={4.5} fill={EDITORIAL_PALETTE.primaryBlue} fillOpacity={0.65} stroke="#ffffff" strokeWidth={1} />
                  <text x={0} y={17} textAnchor="middle" fill={EDITORIAL_PALETTE.subtitleSlate} style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9px' }}>20 kt</text>

                  <circle cx={72} cy={0} r={7.5} fill={EDITORIAL_PALETTE.imperialClaret} fillOpacity={0.68} stroke="#ffffff" strokeWidth={1} />
                  <text x={72} y={17} textAnchor="middle" fill={EDITORIAL_PALETTE.subtitleSlate} style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9px' }}>55 kt</text>

                  <circle cx={148} cy={0} r={10.5} fill={EDITORIAL_PALETTE.imperialClaret} fillOpacity={0.82} stroke="#ffffff" strokeWidth={1} />
                  <text x={148} y={17} textAnchor="middle" fill={EDITORIAL_PALETTE.subtitleSlate} style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9px' }}>95 kt</text>
                </g>
              </g>

              {/* Module 3: Alabaster 3-Metric KPI Telemetry Card (#f9f8f4 + #d6d3cb) */}
              <g transform="translate(529, 404)">
                <rect
                  x={0}
                  y={0}
                  width={313}
                  height={72}
                  rx={4}
                  fill={EDITORIAL_PALETTE.alabaster}
                  stroke={EDITORIAL_PALETTE.alabasterBorder}
                  strokeWidth={0.9}
                />
                <text
                  x={14}
                  y={18}
                  fill={EDITORIAL_PALETTE.kickerGold}
                  style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '8.5px', fontWeight: 700, letterSpacing: '0.08em' }}
                >
                  TRANSBOUNDARY TELEMETRY SUMMARY
                </text>

                <g transform="translate(14, 42)">
                  <text x={0} y={0} fill={EDITORIAL_PALETTE.imperialClaret} style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '15px', fontWeight: 700 }}>
                    {flaggedCount}/{corridors.length}
                  </text>
                  <text x={0} y={15} fill={EDITORIAL_PALETTE.subtitleSlate} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9px' }}>
                    Flagged Routes
                  </text>

                  <text x={100} y={0} fill={EDITORIAL_PALETTE.obsidian} style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '15px', fontWeight: 700 }}>
                    {totalExcessKt.toFixed(0)} kt
                  </text>
                  <text x={100} y={15} fill={EDITORIAL_PALETTE.subtitleSlate} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9px' }}>
                    Excess Flow
                  </text>

                  <text x={198} y={0} fill={EDITORIAL_PALETTE.primaryBlue} style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '15px', fontWeight: 700 }}>
                    {totalImputedInfKt.toFixed(0)} kt
                  </text>
                  <text x={198} y={15} fill={EDITORIAL_PALETTE.subtitleSlate} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9px' }}>
                    BYM2 Informal
                  </text>
                </g>
              </g>
            </svg>
          </div>
        </EditorialFigurePlate>

        {/* FIGURE 4: R BYM2 Spatial Imputation Forest Plot (White-Background Editorial Plate) */}
        <EditorialFigurePlate
          figureId="fig4_bym2_informal_hubs"
          kicker="MODEL 1  ·  R HIERARCHICAL BAYESIAN SPATIAL IMPUTATION (BYM2)"
          title="Posterior Informal E-Waste Processing Across Receiving ADM2 Hubs"
          subtitle={`Posterior mean W^inf (kt/yr) with 50% core and 95% Highest Density Intervals (HDI); leakage elasticity ρ = ${rhoElasticity.toFixed(
            2
          )}, spatial contiguity weight u_r = ${spatialWeight.toFixed(2)}×.`}
          sourceAttribution="Source: GADM v4.1 ADM2 polygons (EPSG:6933), WorldPop 1km population grid, GNN inbound anomalies."
          methodologyNote="R INLA / brms log-normal BYM2 posterior HDI"
        >
          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${fW} ${fH}`} className="w-full h-auto min-w-[560px] bg-white">
              <text
                x={fPad.left}
                y={18}
                fill={EDITORIAL_PALETTE.obsidian}
                style={{ fontFamily: 'Georgia, "Source Serif 4", serif', fontSize: '12px', fontWeight: 700 }}
              >
                A. Posterior Imputed Informal Volume (kt / yr) vs. Reported Formal Tonnage
              </text>

              {/* Crisp White Legend Box */}
              <g transform={`translate(${fW - fPad.right - 292}, 2)`}>
                <rect
                  x={0}
                  y={0}
                  width={292}
                  height={22}
                  rx={3}
                  fill="#ffffff"
                  stroke={EDITORIAL_PALETTE.alabasterBorder}
                  strokeWidth={0.8}
                />
                <line x1={10} x2={26} y1={11} y2={11} stroke={EDITORIAL_PALETTE.primaryBlue} strokeWidth={5} />
                <text x={32} y={14.5} fill={EDITORIAL_PALETTE.obsidian} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9.5px' }}>50% HDI</text>
                <line x1={96} x2={114} y1={11} y2={11} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={1.6} />
                <text x={120} y={14.5} fill={EDITORIAL_PALETTE.obsidian} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9.5px' }}>95% HDI</text>
                <circle cx={188} cy={11} r={3.5} fill="#ffffff" stroke={EDITORIAL_PALETTE.obsidian} strokeWidth={1.8} />
                <text x={197} y={14.5} fill={EDITORIAL_PALETTE.obsidian} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9.5px' }}>Posterior Mean</text>
              </g>

              {/* Vertical Gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const val = frac * maxHdiVal;
                const x = fX(val);
                return (
                  <g key={frac}>
                    <line
                      x1={x}
                      x2={x}
                      y1={fPad.top}
                      y2={fH - fPad.bottom}
                      stroke={EDITORIAL_PALETTE.gridSlate}
                      strokeWidth={0.7}
                    />
                    <text
                      x={x}
                      y={fH - 14}
                      textAnchor="middle"
                      fill={EDITORIAL_PALETTE.subtitleSlate}
                      style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px' }}
                    >
                      {Math.round(val)} kt
                    </text>
                  </g>
                );
              })}

              {/* Left & Bottom Spines */}
              <line x1={fPad.left} x2={fPad.left} y1={fPad.top} y2={fH - fPad.bottom} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={0.85} />
              <line x1={fPad.left} x2={fW - fPad.right} y1={fH - fPad.bottom} y2={fH - fPad.bottom} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={0.85} />

              {hubImputations.map((hub, idx) => {
                const rowY = fPad.top + ((idx + 0.5) / hubImputations.length) * fPlotH;
                const isHubSel = selectedHubId === hub.gadmId;
                return (
                  <g
                    key={hub.gadmId}
                    onClick={() => setSelectedHubId(isHubSel ? null : hub.gadmId)}
                    className="cursor-pointer"
                  >
                    {isHubSel && (
                      <rect
                        x={fPad.left}
                        y={rowY - 10}
                        width={fPlotW}
                        height={20}
                        fill="#fef3c7"
                        fillOpacity={0.55}
                      />
                    )}
                    {/* Multi-line human-readable hub label */}
                    <text
                      x={fPad.left - 10}
                      y={rowY - 2}
                      textAnchor="end"
                      fill={EDITORIAL_PALETTE.obsidian}
                      style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '10.5px', fontWeight: 600 }}
                    >
                      {hub.hubName}
                    </text>
                    <text
                      x={fPad.left - 10}
                      y={rowY + 10}
                      textAnchor="end"
                      fill={EDITORIAL_PALETTE.footerSlate}
                      style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9px' }}
                    >
                      {hub.countryName} · {hub.gadmId}
                    </text>

                    {/* 95% HDI Whisker */}
                    <line
                      x1={fX(hub.hdi95LowKt)}
                      x2={fX(hub.hdi95HighKt)}
                      y1={rowY}
                      y2={rowY}
                      stroke={EDITORIAL_PALETTE.spineSlate}
                      strokeWidth={1.6}
                    />
                    {/* 50% HDI Core Bar (Royal Prussian Blue) */}
                    <line
                      x1={fX(hub.hdi50LowKt)}
                      x2={fX(hub.hdi50HighKt)}
                      y1={rowY}
                      y2={rowY}
                      stroke={EDITORIAL_PALETTE.primaryBlue}
                      strokeWidth={6}
                      strokeLinecap="round"
                    />
                    {/* Reported Formal Marker (Deep Emerald Teal diamond) */}
                    <circle
                      cx={fX(hub.reportedFormalKt)}
                      cy={rowY}
                      r={3.2}
                      fill={EDITORIAL_PALETTE.emeraldTeal}
                    />
                    {/* White-Centered Posterior Mean Marker */}
                    <circle
                      cx={fX(hub.imputedMeanKt)}
                      cy={rowY}
                      r={4.2}
                      fill="#ffffff"
                      stroke={EDITORIAL_PALETTE.obsidian}
                      strokeWidth={2}
                    />
                    {/* Right Value Annotation */}
                    <text
                      x={fX(hub.hdi95HighKt) + 8}
                      y={rowY + 3.5}
                      fill={EDITORIAL_PALETTE.obsidian}
                      style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px', fontWeight: 600 }}
                    >
                      {hub.imputedMeanKt.toFixed(0)} kt ({hub.informalSharePct.toFixed(0)}% inf.)
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </EditorialFigurePlate>

        {/* Bilateral Corridor Ledger Table (Dual-Theme Chrome) */}
        <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
            <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
              Bilateral Trade Anomaly Ledger
            </h3>
            <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
              Click any corridor row to highlight its Equal Earth arc and ocean callout
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] border-b border-[#cfc8be] dark:border-[#2a2a2a] text-[#44403c] dark:text-[#a8a29e]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Corridor / HS6</th>
                  <th className="py-2.5 px-3 font-medium text-right">Observed (t)</th>
                  <th className="py-2.5 px-3 font-medium text-right">GNN Expected (t)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Excess (t)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Index A</th>
                  <th className="py-2.5 px-4 font-medium text-right">Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626] font-mono tabular-nums">
                {corridors.map((c) => {
                  const isSelected = selectedCorridor?.id === c.id;
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedCorridorId(c.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[#e6dcd0] dark:bg-[#241616]'
                          : 'hover:bg-[#ede8df] dark:hover:bg-[#1e1e1e]'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                          {c.originIso3} → {c.destIso3}{' '}
                          <span className="font-sans font-normal text-[#57534e] dark:text-[#a8a29e]">
                            · {c.destName}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#78716c] dark:text-[#8c857d] font-sans">
                          HS {c.hs6} · {c.hsLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#18181b] dark:text-[#f3f1ed]">
                        {c.observedTonnes.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#57534e] dark:text-[#a8a29e]">
                        {c.expectedTonnes.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#18181b] dark:text-[#f3f1ed]">
                        +{c.excessTonnes.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                        {c.anomalyIndex.toFixed(2)}σ
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-sans font-medium ${
                          c.severity === 'Critical Leakage'
                            ? 'text-[#b91c1c] dark:text-[#f87171]'
                            : c.severity === 'Elevated'
                            ? 'text-[#1d4e89] dark:text-[#60a5fa]'
                            : 'text-[#78716c] dark:text-[#8c857d]'
                        }`}
                      >
                        {c.severity}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {bundle?.empiricalValidation && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
            {bundle.empiricalValidation.gatTrafficking && (
              <section className="h-full flex flex-col bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                      Out-of-Sample Trafficking Validation (BAN / IMPEL-TFS / UNODC)
                    </h3>
                    <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                      Held-out evaluation across {bundle.empiricalValidation.gatTrafficking.n_evaluated_corridors} empirical corridors ({bundle.empiricalValidation.gatTrafficking.n_positives} trafficking vs {bundle.empiricalValidation.gatTrafficking.n_negatives} compliant)
                    </p>
                  </div>
                  <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-[#1d4e89]/12 text-[#1d4e89] dark:text-[#60a5fa]">
                    AUC {bundle.empiricalValidation.gatTrafficking.roc_auc.toFixed(3)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#d6cfc5] dark:border-[#2c2c2c] rounded p-2.5">
                    <div className="text-[11px] text-[#78716c] dark:text-[#8c857d]">GAT ROC-AUC</div>
                    <div className="text-sm font-mono font-semibold text-[#1d4e89] dark:text-[#60a5fa]">
                      {bundle.empiricalValidation.gatTrafficking.roc_auc.toFixed(3)}
                    </div>
                  </div>
                  <div className="bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#d6cfc5] dark:border-[#2c2c2c] rounded p-2.5">
                    <div className="text-[11px] text-[#78716c] dark:text-[#8c857d]">Gravity AUC</div>
                    <div className="text-sm font-mono font-semibold text-[#c86d2d] dark:text-[#fb923c]">
                      {bundle.empiricalValidation.gatTrafficking.gravity_baseline_roc_auc.toFixed(3)}
                    </div>
                  </div>
                  <div className="bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#d6cfc5] dark:border-[#2c2c2c] rounded p-2.5">
                    <div className="text-[11px] text-[#78716c] dark:text-[#8c857d]">GAT PR-AUC</div>
                    <div className="text-sm font-mono font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                      {bundle.empiricalValidation.gatTrafficking.pr_auc.toFixed(3)}
                    </div>
                  </div>
                  <div className="bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#d6cfc5] dark:border-[#2c2c2c] rounded p-2.5">
                    <div className="text-[11px] text-[#78716c] dark:text-[#8c857d]">Precision@10</div>
                    <div className="text-sm font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                      {(bundle.empiricalValidation.gatTrafficking.precision_at_10 * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>

                {bundle.empiricalValidation.gatTrafficking.rocCurve &&
                  bundle.empiricalValidation.gatTrafficking.rocCurve.length > 0 && (
                    <svg viewBox="0 0 360 155" className="w-full h-36 bg-white dark:bg-[#121212] rounded border border-[#dfd8ce] dark:border-[#2a2a2a]">
                      <line x1={38} y1={130} x2={340} y2={15} stroke="#94a3b8" strokeDasharray="3 3" strokeWidth={1} />
                      <polyline
                        fill="none"
                        stroke="#c86d2d"
                        strokeDasharray="4 3"
                        strokeWidth={1.8}
                        points={bundle.empiricalValidation.gatTrafficking.rocCurve
                          .map((pt) => `${38 + pt.fpr * 302},${130 - pt.gravityTpr * 115}`)
                          .join(' ')}
                      />
                      <polyline
                        fill="none"
                        stroke="#1d4e89"
                        strokeWidth={2.4}
                        points={bundle.empiricalValidation.gatTrafficking.rocCurve
                          .map((pt) => `${38 + pt.fpr * 302},${130 - pt.gatTpr * 115}`)
                          .join(' ')}
                      />
                      <text x={44} y={24} fontSize="9.5" fill="#1d4e89" fontFamily="monospace">
                        Solid: Temporal GAT · Dashed: Gravity Baseline
                      </text>
                      <text x={180} y={147} textAnchor="middle" fontSize="9" fill="#64748b">
                        False Positive Rate
                      </text>
                    </svg>
                  )}
              </section>
            )}

            {bundle.empiricalValidation.bym2LohoCv && (
              <section className="h-full flex flex-col bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                      BYM2 Leave-One-Hub-Out Spatial Cross-Validation
                    </h3>
                    <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                      {bundle.empiricalValidation.bym2LohoCv.nFolds}-fold spatial holdout vs. independent field audits
                    </p>
                  </div>
                  <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-[#0f766e]/12 text-[#0f766e] dark:text-[#2dd4bf]">
                    95% Cov: {(bundle.empiricalValidation.bym2LohoCv.lohoCoverage95 * 100).toFixed(0)}%
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#d6cfc5] dark:border-[#2c2c2c] rounded p-2.5">
                    <div className="text-[11px] text-[#78716c] dark:text-[#8c857d]">LOHO RMSE (log)</div>
                    <div className="text-sm font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                      {bundle.empiricalValidation.bym2LohoCv.lohoRmseLog.toFixed(3)}
                    </div>
                  </div>
                  <div className="bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#d6cfc5] dark:border-[#2c2c2c] rounded p-2.5">
                    <div className="text-[11px] text-[#78716c] dark:text-[#8c857d]">Spearman ρ</div>
                    <div className="text-sm font-mono font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                      {bundle.empiricalValidation.bym2LohoCv.lohoSpearman.toFixed(3)}
                    </div>
                  </div>
                  <div className="bg-[#faf8f4] dark:bg-[#1d1d1d] border border-[#d6cfc5] dark:border-[#2c2c2c] rounded p-2.5">
                    <div className="text-[11px] text-[#78716c] dark:text-[#8c857d]">LOHO R²</div>
                    <div className="text-sm font-mono font-semibold text-[#1d4e89] dark:text-[#60a5fa]">
                      {bundle.empiricalValidation.bym2LohoCv.lohoR2.toFixed(3)}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-48 overflow-y-auto border border-[#dfd8ce] dark:border-[#262626] rounded">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] text-[#44403c] dark:text-[#a8a29e] sticky top-0">
                      <tr>
                        <th className="py-1.5 px-2.5 font-medium">Hub</th>
                        <th className="py-1.5 px-2 font-medium text-right">Audit (kt)</th>
                        <th className="py-1.5 px-2 font-medium text-right">Held-Out (kt)</th>
                        <th className="py-1.5 px-2.5 font-medium text-right">95% HDI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626] font-mono tabular-nums">
                      {bundle.empiricalValidation.bym2LohoCv.rows.map((r) => (
                        <tr key={r.gadmId}>
                          <td className="py-1.5 px-2.5 font-sans text-[#18181b] dark:text-[#f3f1ed]">
                            {r.iso3} · {r.hubName.split('/')[0]}
                          </td>
                          <td className="py-1.5 px-2 text-right">{r.observedKt.toFixed(0)}</td>
                          <td className="py-1.5 px-2 text-right font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                            {r.lohoPredMeanKt.toFixed(0)}
                          </td>
                          <td className="py-1.5 px-2.5 text-right text-[#57534e] dark:text-[#a8a29e]">
                            [{r.lohoHdi95LowKt.toFixed(0)}, {r.lohoHdi95HighKt.toFixed(0)}]
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
