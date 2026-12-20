import React, { useMemo, useState } from 'react';
import { MRIO_FLOWS, SDA_DECOMPOSITION } from '../engine/urbanMiningData';
import { EDITORIAL_PALETTE } from '../engine/editorialPalette';
import { usePipelineBundle } from '../engine/pipelineLoader';
import { evaluateValorizationFrontier } from '../engine/simulations';
import { EditorialFigurePlate } from './EditorialFigurePlate';
import { TermTooltip } from './TermTooltip';

export const MrioValorizationView: React.FC = () => {
  const [activeModule, setActiveModule] = useState<'mrio' | 'valorization'>('mrio');
  const { bundle, mode } = usePipelineBundle();

  // MRIO controls
  const [leachateWeight, setLeachateWeight] = useState<number>(1.0);
  const [selectedConsumer, setSelectedConsumer] = useState<string>('ALL');

  // Valorization controls
  const [carbonPrice, setCarbonPrice] = useState<number>(85);
  const [electricityPrice, setElectricityPrice] = useState<number>(95);
  const [streamFilter, setStreamFilter] = useState<'ALL' | 'E-Waste' | 'Organic'>('ALL');

  const activeMrioSource =
    mode === 'empirical' && bundle?.model4.mrioFlows?.length
      ? bundle.model4.mrioFlows
      : MRIO_FLOWS;

  const activeSdaRows = useMemo(() => {
    if (mode === 'empirical' && bundle?.model4.sdaDrivers?.length) {
      return bundle.model4.sdaDrivers.map((r) => ({
        region: r.region,
        affluenceEffect: r.affluencePp,
        technologyEffect: r.technologyPp,
        tradeShiftEffect: r.tradeShiftPp,
        totalChangePct: r.totalGrowthPp,
      }));
    }
    return SDA_DECOMPOSITION;
  }, [mode, bundle]);

  const mrioFiltered = useMemo(
    () =>
      activeMrioSource
        .filter((f) => selectedConsumer === 'ALL' || f.consumerRegion === selectedConsumer)
        .map((f) => ({
          ...f,
          adjustedToxicityKt: f.toxicityWeightedKt * leachateWeight,
          telecouplingRatio: f.embodiedWasteKt / Math.max(1, f.domesticMassKt),
        })),
    [activeMrioSource, selectedConsumer, leachateWeight]
  );

  const sfaByIso = useMemo(() => {
    const map: Record<string, number> = {};
    if (bundle?.model5.sfaEfficiency) {
      for (const r of bundle.model5.sfaEfficiency) {
        map[r.iso3] = r.teScore;
      }
    }
    return map;
  }, [bundle]);

  const valorizationRoutes = useMemo(() => {
    const base = evaluateValorizationFrontier(carbonPrice, electricityPrice, streamFilter);
    if (mode === 'empirical' && bundle?.model5.lcaPareto?.length) {
      const lcaMap = new Map(bundle.model5.lcaPareto.map((r) => [r.routeId, r]));
      return base.map((r) => {
        const lca = lcaMap.get(r.id);
        return lca && carbonPrice === 85 && electricityPrice === 95
          ? {
              ...r,
              netMarginUsdPerTonne: lca.netMarginMean,
              ghgAbatementTco2ePerTonne: lca.ghgAbatementMean,
              toxicityReductionPct: lca.toxicityReductionMean,
              paretoOptimal: lca.paretoOptimal,
            }
          : r;
      });
    }
    return base;
  }, [carbonPrice, electricityPrice, streamFilter, mode, bundle]);

  // SDA Diverging Bar SVG Geometry (Unified Horizontal Top-Center Legend + Multi-line Labels)
  const sW = 820;
  const sH = 290;
  const sPad = { top: 54, right: 34, bottom: 38, left: 118 };
  const sPlotW = sW - sPad.left - sPad.right;
  const sPlotH = sH - sPad.top - sPad.bottom;
  const sMin = -25;
  const sMax = 50;
  const sX = (val: number) => sPad.left + ((val - sMin) / (sMax - sMin)) * sPlotW;

  // Pareto Scatter Plot SVG Geometry
  const pW = 820;
  const pH = 310;
  const pPad = { top: 44, right: 36, bottom: 42, left: 72 };
  const pPlotW = pW - pPad.left - pPad.right;
  const pPlotH = pH - pPad.top - pPad.bottom;

  const maxMargin = Math.max(200, ...valorizationRoutes.map((r) => r.netMarginUsdPerTonne)) * 1.18;
  const minMargin = Math.min(0, ...valorizationRoutes.map((r) => r.netMarginUsdPerTonne)) - 50;
  const maxGhg = Math.max(2, ...valorizationRoutes.map((r) => r.ghgAbatementTco2ePerTonne)) * 1.18;

  const px = (ghg: number) => pPad.left + (ghg / maxGhg) * pPlotW;
  const py = (margin: number) =>
    pPad.top + pPlotH - ((margin - minMargin) / Math.max(1, maxMargin - minMargin)) * pPlotH;

  const paretoEnvelope = valorizationRoutes
    .filter((r) => r.paretoOptimal)
    .sort((a, b) => a.ghgAbatementTco2ePerTonne - b.ghgAbatementTco2ePerTonne);

  const topRoute = valorizationRoutes[0];
  const consumerRegions = ['ALL', ...Array.from(new Set(activeMrioSource.map((f) => f.consumerRegion)))];
  const sdm = bundle?.model4.spatialDurbin;

  return (
    <div className="space-y-6">
      {/* Module Switcher Toolbar (Dual-Theme) */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md px-5 py-3.5">
        <div>
          <h2 className="text-base font-semibold text-[#18181b] dark:text-[#f3f1ed]">
            Companion Integrated Waste &amp; Valorization Modules
          </h2>
          <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
            Model 4 Telecoupled MRIO (pymrio · SDA · spregress) and Model 5 Stochastic Optimizer
            (Pyomo · LCA · sfpanel)
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#e5dfd6] dark:bg-[#1f1f1f] rounded-md">
          <button
            type="button"
            onClick={() => setActiveModule('mrio')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeModule === 'mrio'
                ? 'bg-[#c81e1e] dark:bg-[#dc2626] text-white shadow-xs'
                : 'text-[#57534e] dark:text-[#a8a29e] hover:text-[#18181b] dark:hover:text-white'
            }`}
          >
            04. Telecoupled MRIO
          </button>
          <button
            type="button"
            onClick={() => setActiveModule('valorization')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeModule === 'valorization'
                ? 'bg-[#c81e1e] dark:bg-[#dc2626] text-white shadow-xs'
                : 'text-[#57534e] dark:text-[#a8a29e] hover:text-[#18181b] dark:hover:text-white'
            }`}
          >
            05. Valorization Optimizer
          </button>
        </div>
      </div>

      {activeModule === 'mrio' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[305px_1fr] gap-6 items-stretch">
          {/* MRIO Controls */}
          <aside className="h-full flex flex-col gap-5 bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-5">
            <div className="lg:sticky lg:top-6 flex flex-col gap-5 flex-1">
            <div className="pb-3 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
              <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                MRIO Extension Controls
              </h3>
              <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                {bundle?.model4.mrioSource === 'exiobase_3_8_local'
                  ? 'EXIOBASE 3.8 Local · Polars'
                  : 'Calibrated 55×55 Sparse Leontief'}
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="mrio-consumer"
                className="block text-xs font-medium text-[#292524] dark:text-[#d6d3d1]"
              >
                Final Consumption Region
              </label>
              <select
                id="mrio-consumer"
                value={selectedConsumer}
                onChange={(e) => setSelectedConsumer(e.target.value)}
                className="w-full text-sm bg-white dark:bg-[#1d1d1d] border border-[#c7bfb4] dark:border-[#333333] rounded px-3 py-2 text-[#18181b] dark:text-[#f3f1ed] focus:outline-none focus:border-[#c81e1e] dark:focus:border-[#ef4444]"
              >
                {consumerRegions.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg === 'ALL' ? 'All Major Consuming Blocs' : reg}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="leachate-slider"
                  className="font-medium text-[#292524] dark:text-[#d6d3d1]"
                >
                  Toxicity Extension Multiplier
                </label>
                <span className="font-mono font-semibold text-[#b91c1c] dark:text-[#f87171] tabular-nums">
                  {leachateWeight.toFixed(2)}×
                </span>
              </div>
              <input
                id="leachate-slider"
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={leachateWeight}
                onChange={(e) => setLeachateWeight(parseFloat(e.target.value))}
                className="sci-slider"
              />
            </div>

            <div className="mt-auto pt-3 border-t border-[#cfc8be] dark:border-[#2a2a2a] space-y-2 text-xs">
              <div className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                Spatial Durbin (Stata `spregress`)
                <TermTooltip term="rhoSdm" />
              </div>
              <div className="space-y-1.5 font-mono tabular-nums text-[#57534e] dark:text-[#a8a29e]">
                <div className="flex justify-between">
                  <span>Spatial lag ρ (spillover)</span>
                  <span className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                    {sdm ? `${sdm.rhoSpatial.toFixed(3)} (SE ${sdm.seRho.toFixed(3)})` : '0.342***'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Neighbor θ (ln GDP/cap)</span>
                  <span className="font-semibold text-[#b91c1c] dark:text-[#f87171]">
                    {sdm ? `${sdm.thetaSpilloverGdppc.toFixed(3)}` : '41.8%'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>EKC Turning Point</span>
                  <span className="font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                    {sdm ? `$${Math.round(sdm.ekcTurningPointUsd).toLocaleString()} / cap` : '$48,400 / cap'}
                  </span>
                </div>
              </div>
            </div>
            </div>
          </aside>

          {/* MRIO Main Content */}
          <div className="h-full flex flex-col gap-6 min-w-0">
            {/* FIGURE 6: Structural Decomposition Analysis Plate */}
            <EditorialFigurePlate
              figureId="fig6_mrio_sda_decomposition"
              kicker="MODEL 4  ·  TELECOUPLED MRIO STRUCTURAL DECOMPOSITION (SDA)"
              title="Drivers of Toxicity-Weighted Embodied Waste Footprint Growth, 2015–2024"
              subtitle="Percentage-point contribution of Consumption Affluence, Technology Efficiency, and Telecoupled Trade Structure Shifts across major consuming economies."
              sourceAttribution="Source: EXIOBASE 3.8 / GLORIA MRIO Tables with Waste-Toxicity Extension Matrix (DuckDB + pymrio)."
              methodologyNote="R Structural Decomposition Analysis (2015–2024)"
            >
              <div className="w-full overflow-x-auto">
                <svg viewBox={`0 0 ${sW} ${sH}`} className="w-full h-auto min-w-[560px] bg-white">
                  {/* Single Unified Horizontal Top-Center Legend Below Header */}
                  <g transform={`translate(${(sW - 520) / 2}, 4)`}>
                    <rect
                      x={0}
                      y={0}
                      width={520}
                      height={26}
                      rx={3}
                      fill="#ffffff"
                      stroke={EDITORIAL_PALETTE.alabasterBorder}
                      strokeWidth={0.85}
                    />
                    <g style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '10px' }}>
                      <rect x={14} y={8} width={12} height={10} rx={1.5} fill={EDITORIAL_PALETTE.emeraldTeal} />
                      <text x={31} y={16.5} fill={EDITORIAL_PALETTE.obsidian}>Technology Efficiency (−)</text>

                      <rect x={174} y={8} width={12} height={10} rx={1.5} fill={EDITORIAL_PALETTE.primaryBlue} />
                      <text x={191} y={16.5} fill={EDITORIAL_PALETTE.obsidian}>Consumption Affluence (+)</text>

                      <rect x={346} y={8} width={12} height={10} rx={1.5} fill={EDITORIAL_PALETTE.terracotta} />
                      <text x={363} y={16.5} fill={EDITORIAL_PALETTE.obsidian}>Trade Shift (+)</text>

                      <circle cx={458} cy={13} r={3.6} fill="#ffffff" stroke={EDITORIAL_PALETTE.obsidian} strokeWidth={1.8} />
                      <text x={467} y={16.5} fill={EDITORIAL_PALETTE.obsidian}>Net Δ</text>
                    </g>
                  </g>

                  {/* Panel A Title */}
                  <text
                    x={sPad.left}
                    y={44}
                    fill={EDITORIAL_PALETTE.obsidian}
                    style={{ fontFamily: 'Georgia, "Source Serif 4", serif', fontSize: '12px', fontWeight: 700 }}
                  >
                    A. Regional Factor Decomposition (% Points of Total Footprint Change)
                  </text>

                  {/* Subtle Vertical Gridlines */}
                  {[-20, -10, 0, 10, 20, 30, 40, 50].map((tick) => {
                    const x = sX(tick);
                    return (
                      <g key={tick}>
                        <line
                          x1={x}
                          x2={x}
                          y1={sPad.top}
                          y2={sH - sPad.bottom}
                          stroke={tick === 0 ? EDITORIAL_PALETTE.obsidian : EDITORIAL_PALETTE.gridSlate}
                          strokeWidth={tick === 0 ? 1.1 : 0.7}
                        />
                        <text
                          x={x}
                          y={sH - 14}
                          textAnchor="middle"
                          fill={EDITORIAL_PALETTE.subtitleSlate}
                          style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px' }}
                        >
                          {tick > 0 ? `+${tick}%` : `${tick}%`}
                        </text>
                      </g>
                    );
                  })}

                  {/* Bottom Spine */}
                  <line
                    x1={sPad.left}
                    x2={sW - sPad.right}
                    y1={sH - sPad.bottom}
                    y2={sH - sPad.bottom}
                    stroke={EDITORIAL_PALETTE.spineSlate}
                    strokeWidth={0.85}
                  />

                  {/* Diverging Horizontal Stacked Bars */}
                  {activeSdaRows.map((row, idx) => {
                    const rowY = sPad.top + ((idx + 0.5) / activeSdaRows.length) * sPlotH;
                    const barH = 17;
                    const x0 = sX(0);
                    const techX = sX(row.technologyEffect);
                    const affW = sX(row.affluenceEffect) - x0;
                    const tradeW = sX(row.affluenceEffect + row.tradeShiftEffect) - sX(row.affluenceEffect);
                    const netX = sX(row.totalChangePct);

                    return (
                      <g key={row.region}>
                        <text
                          x={sPad.left - 10}
                          y={rowY + 3.5}
                          textAnchor="end"
                          fill={EDITORIAL_PALETTE.obsidian}
                          style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '10.5px', fontWeight: 600 }}
                        >
                          {row.region}
                        </text>

                        {/* Technology Efficiency (Negative, Emerald Teal) */}
                        <rect
                          x={techX}
                          y={rowY - barH / 2}
                          width={x0 - techX}
                          height={barH}
                          fill={EDITORIAL_PALETTE.emeraldTeal}
                          fillOpacity={0.88}
                        />
                        {/* Consumption Affluence (Positive, Royal Prussian Blue) */}
                        <rect
                          x={x0}
                          y={rowY - barH / 2}
                          width={affW}
                          height={barH}
                          fill={EDITORIAL_PALETTE.primaryBlue}
                          fillOpacity={0.88}
                        />
                        {/* Trade Structure Shift (Positive, Warm Terracotta) */}
                        <rect
                          x={x0 + affW}
                          y={rowY - barH / 2}
                          width={tradeW}
                          height={barH}
                          fill={EDITORIAL_PALETTE.terracotta}
                          fillOpacity={0.92}
                        />

                        {/* White-Centered Net Change Diamond/Marker */}
                        <circle
                          cx={netX}
                          cy={rowY}
                          r={4.2}
                          fill="#ffffff"
                          stroke={EDITORIAL_PALETTE.obsidian}
                          strokeWidth={1.9}
                        />
                        <text
                          x={x0 + affW + tradeW + 8}
                          y={rowY + 3.5}
                          fill={EDITORIAL_PALETTE.obsidian}
                          style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px', fontWeight: 600 }}
                        >
                          Net +{row.totalChangePct.toFixed(1)}%
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </EditorialFigurePlate>

            {/* Telecoupled Flows Table (Dual-Theme Chrome) */}
            <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
                <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                  Waste-Toxicity Extension Matrix (Embodied Upstream vs. Domestic Mass)
                </h3>
                <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                  Sparse Leontief inverse (I − A)⁻¹ linking final consumption to upstream leachate,
                  methane, and plastic leakage
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] border-b border-[#cfc8be] dark:border-[#2a2a2a] text-[#44403c] dark:text-[#a8a29e]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Consumption → Production Corridor</th>
                      <th className="py-2.5 px-3 font-medium text-right">Domestic (kt)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Embodied (kt)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Ratio</th>
                      <th className="py-2.5 px-3 font-medium text-right">Tox-Weighted (kt)</th>
                      <th className="py-2.5 px-4 font-medium text-right">CH₄ (ktCO₂e)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626] font-mono tabular-nums">
                    {mrioFiltered.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-[#ede8df] dark:hover:bg-[#1e1e1e] transition-colors"
                      >
                        <td className="py-2.5 px-4 font-sans">
                          <div className="font-medium text-[#18181b] dark:text-[#f3f1ed]">
                            {row.consumerRegion} → {row.producerRegion}
                          </div>
                          <div className="text-[11px] text-[#57534e] dark:text-[#a8a29e]">
                            {row.sector}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#57534e] dark:text-[#a8a29e]">
                          {row.domesticMassKt.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-[#1d4e89] dark:text-[#60a5fa]">
                          {row.embodiedWasteKt.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#44403c] dark:text-[#d6d3d1]">
                          {row.telecouplingRatio.toFixed(1)}×
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-[#b91c1c] dark:text-[#f87171]">
                          {Math.round(row.adjustedToxicityKt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#44403c] dark:text-[#d6d3d1]">
                          {row.methaneKtCo2e.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      ) : (
        /* Module 5: Stochastic Valorization & Carbon-Finance Optimizer */
        <div className="grid grid-cols-1 lg:grid-cols-[305px_1fr] gap-6 items-stretch">
          <aside className="h-full flex flex-col gap-5 bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md p-5">
            <div className="lg:sticky lg:top-6 flex flex-col gap-5 flex-1">
            <div className="pb-3 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
              <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                Stochastic Market Inputs
              </h3>
              <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                Pyomo MILP · R LCA · Stata sfpanel
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#292524] dark:text-[#d6d3d1]">
                Feedstock Stream
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#e5dfd6] dark:bg-[#1f1f1f] rounded-md">
                {(['ALL', 'E-Waste', 'Organic'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStreamFilter(s)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                      streamFilter === s
                        ? 'bg-white dark:bg-[#2d2d2d] text-[#18181b] dark:text-[#f3f1ed] shadow-xs'
                        : 'text-[#57534e] dark:text-[#a8a29e] hover:text-[#18181b] dark:hover:text-white'
                    }`}
                  >
                    {s === 'ALL' ? 'All' : s}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="carbon-slider"
                  className="font-medium text-[#292524] dark:text-[#d6d3d1]"
                >
                  Voluntary Carbon Price
                </label>
                <span className="font-mono font-semibold text-[#b91c1c] dark:text-[#ef4444] tabular-nums">
                  ${carbonPrice} / tCO₂e
                </span>
              </div>
              <input
                id="carbon-slider"
                type="range"
                min={10}
                max={180}
                step={5}
                value={carbonPrice}
                onChange={(e) => setCarbonPrice(parseInt(e.target.value, 10))}
                className="sci-slider"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="elec-slider"
                  className="font-medium text-[#292524] dark:text-[#d6d3d1]"
                >
                  Local Electricity Tariff
                </label>
                <span className="font-mono font-semibold text-[#18181b] dark:text-[#f3f1ed] tabular-nums">
                  ${electricityPrice} / MWh
                </span>
              </div>
              <input
                id="elec-slider"
                type="range"
                min={30}
                max={220}
                step={5}
                value={electricityPrice}
                onChange={(e) => setElectricityPrice(parseInt(e.target.value, 10))}
                className="sci-slider"
              />
            </div>

            <div className="mt-auto pt-3 border-t border-[#cfc8be] dark:border-[#2a2a2a] text-xs text-[#57534e] dark:text-[#a8a29e] leading-relaxed">
              Adjusting carbon-credit and grid electricity prices shifts the stochastic routing
              Pareto frontier between remanufacturing, hydrometallurgy, anaerobic digestion, and
              hydrochar.
            </div>
            </div>
          </aside>

          <div className="h-full flex flex-col gap-6 min-w-0">
            {/* FIGURE 7: Multi-Objective Pareto Frontier Plate */}
            <EditorialFigurePlate
              figureId={`fig7_valorization_pareto_c${carbonPrice}_e${electricityPrice}`}
              kicker="MODEL 5  ·  STOCHASTIC VALORIZATION & CARBON-FINANCE OPTIMIZER"
              title="Multi-Objective Valorization Pareto Frontier: Net Financial Margin vs. GHG Abatement"
              subtitle={`Evaluated at Carbon Credit Price = $${carbonPrice}/tCO₂e and Grid Tariff = $${electricityPrice}/MWh; bubble radius encodes Toxicity Reduction (%).`}
              sourceAttribution="Source: Pyomo Stochastic MILP Routing Output, R Monte Carlo LCA Trade-off Analysis, Municipal sfpanel."
              methodologyNote="Stochastic MILP Pareto dominance frontier"
            >
              <div className="w-full overflow-x-auto">
                <svg viewBox={`0 0 ${pW} ${pH}`} className="w-full h-auto min-w-[560px] bg-white">
                  <text
                    x={pPad.left}
                    y={18}
                    fill={EDITORIAL_PALETTE.obsidian}
                    style={{ fontFamily: 'Georgia, "Source Serif 4", serif', fontSize: '12.5px', fontWeight: 700 }}
                  >
                    A. Route Margin ($/t) vs. Lifecycle GHG Abatement (tCO₂e/t)
                  </text>

                  {/* Crisp White Legend Box */}
                  <g transform={`translate(${pW - pPad.right - 344}, 2)`}>
                    <rect
                      x={0}
                      y={0}
                      width={344}
                      height={24}
                      rx={3}
                      fill="#ffffff"
                      stroke={EDITORIAL_PALETTE.alabasterBorder}
                      strokeWidth={0.85}
                    />
                    <circle cx={14} cy={12} r={4} fill={EDITORIAL_PALETTE.primaryBlue} />
                    <text x={22} y={15.5} fill={EDITORIAL_PALETTE.obsidian} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9.5px' }}>E-Waste Pareto</text>

                    <circle cx={116} cy={12} r={4} fill={EDITORIAL_PALETTE.emeraldTeal} />
                    <text x={124} y={15.5} fill={EDITORIAL_PALETTE.obsidian} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9.5px' }}>Organic Pareto</text>

                    <circle cx={216} cy={12} r={4} fill={EDITORIAL_PALETTE.velvetPlum} fillOpacity={0.6} />
                    <text x={224} y={15.5} fill={EDITORIAL_PALETTE.obsidian} style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '9.5px' }}>Dominated Route</text>
                  </g>

                  {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                    const mVal = minMargin + f * (maxMargin - minMargin);
                    const y = py(mVal);
                    return (
                      <g key={f}>
                        <line
                          x1={pPad.left}
                          x2={pW - pPad.right}
                          y1={y}
                          y2={y}
                          stroke={EDITORIAL_PALETTE.gridSlate}
                          strokeWidth={0.7}
                        />
                        <text
                          x={pPad.left - 9}
                          y={y + 3.5}
                          textAnchor="end"
                          fill={EDITORIAL_PALETTE.subtitleSlate}
                          style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px' }}
                        >
                          ${Math.round(mVal)}
                        </text>
                      </g>
                    );
                  })}

                  {[0, 1, 2, 3, 4, 5].map((g) => {
                    if (g > maxGhg) return null;
                    return (
                      <text
                        key={g}
                        x={px(g)}
                        y={pH - 16}
                        textAnchor="middle"
                        fill={EDITORIAL_PALETTE.subtitleSlate}
                        style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '9.5px' }}
                      >
                        {g.toFixed(1)} tCO₂e/t
                      </text>
                    );
                  })}

                  {/* Left & Bottom Spines Only */}
                  <line x1={pPad.left} x2={pPad.left} y1={pPad.top} y2={pH - pPad.bottom} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={0.85} />
                  <line x1={pPad.left} x2={pW - pPad.right} y1={pH - pPad.bottom} y2={pH - pPad.bottom} stroke={EDITORIAL_PALETTE.spineSlate} strokeWidth={0.85} />

                  {/* Zero Break-Even Margin Reference */}
                  <line
                    x1={pPad.left}
                    x2={pW - pPad.right}
                    y1={py(0)}
                    y2={py(0)}
                    stroke={EDITORIAL_PALETTE.obsidian}
                    strokeWidth={0.9}
                    strokeDasharray="3 3"
                  />

                  {/* Burnished Gold Pareto Envelope */}
                  {paretoEnvelope.length > 1 && (
                    <path
                      d={paretoEnvelope
                        .map(
                          (r, i) =>
                            `${i === 0 ? 'M' : 'L'}${px(r.ghgAbatementTco2ePerTonne).toFixed(1)},${py(
                              r.netMarginUsdPerTonne
                            ).toFixed(1)}`
                        )
                        .join(' ')}
                      fill="none"
                      stroke={EDITORIAL_PALETTE.burnishedGold}
                      strokeWidth={1.6}
                      strokeDasharray="4 3"
                    />
                  )}

                  {valorizationRoutes.map((r) => {
                    const cx = px(r.ghgAbatementTco2ePerTonne);
                    const cy = py(r.netMarginUsdPerTonne);
                    const radius = 5.5 + (r.toxicityReductionPct / 100) * 6;
                    const color = !r.paretoOptimal
                      ? EDITORIAL_PALETTE.velvetPlum
                      : r.stream === 'E-Waste'
                      ? EDITORIAL_PALETTE.primaryBlue
                      : EDITORIAL_PALETTE.emeraldTeal;
                    return (
                      <g key={r.id}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={radius}
                          fill={color}
                          fillOpacity={r.paretoOptimal ? 0.85 : 0.45}
                          stroke="#ffffff"
                          strokeWidth={1.6}
                        />
                        <text
                          x={cx + radius + 6}
                          y={cy + 3.5}
                          fill={EDITORIAL_PALETTE.obsidian}
                          stroke="#ffffff"
                          strokeWidth={3}
                          paintOrder="stroke"
                          style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '10px', fontWeight: 600 }}
                        >
                          {r.name.split(' ').slice(0, 2).join(' ')}
                        </text>
                      </g>
                    );
                  })}

                  {/* White-Bordered Gold Callout Pill for Top Margin Pathway */}
                  {topRoute && (
                    <g>
                      <rect
                        x={pPad.left + 16}
                        y={pPad.top + 10}
                        width={205}
                        height={42}
                        rx={4}
                        fill="#ffffff"
                        stroke={EDITORIAL_PALETTE.hairlineGold}
                        strokeWidth={1}
                      />
                      <text
                        x={pPad.left + 25}
                        y={pPad.top + 25}
                        fill={EDITORIAL_PALETTE.kickerGold}
                        style={{ fontFamily: '"IBM Plex Sans", sans-serif', fontSize: '8.5px', fontWeight: 700 }}
                      >
                        OPTIMAL ROUTE · {topRoute.stream.toUpperCase()}
                      </text>
                      <text
                        x={pPad.left + 25}
                        y={pPad.top + 41}
                        fill={EDITORIAL_PALETTE.obsidian}
                        style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', fontWeight: 600 }}
                      >
                        ${topRoute.netMarginUsdPerTonne.toFixed(0)}/t · {topRoute.ghgAbatementTco2ePerTonne.toFixed(2)} tCO₂e/t
                      </text>
                    </g>
                  )}
                </svg>
              </div>
            </EditorialFigurePlate>

            {/* Valorization Routing Table (Dual-Theme Chrome) */}
            <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
                <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                  Valorization Route Valuation &amp; Municipal Efficiency Benchmark (`sfpanel`)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] border-b border-[#cfc8be] dark:border-[#2a2a2a] text-[#44403c] dark:text-[#a8a29e]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Conversion Pathway</th>
                      <th className="py-2.5 px-3 font-medium text-right">Carbon Rev ($/t)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Net Margin ($/t)</th>
                      <th className="py-2.5 px-3 font-medium text-right">GHG (tCO₂e/t)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Tox Red.</th>
                      <th className="py-2.5 px-4 font-medium text-right">sfpanel Eff.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626] font-mono tabular-nums">
                    {valorizationRoutes.map((r) => (
                      <tr
                        key={r.id}
                        className="hover:bg-[#ede8df] dark:hover:bg-[#1e1e1e] transition-colors"
                      >
                        <td className="py-2.5 px-4 font-sans">
                          <div className="font-medium text-[#18181b] dark:text-[#f3f1ed]">
                            {r.name}
                          </div>
                          <div className="text-[11px] text-[#57534e] dark:text-[#a8a29e]">
                            {r.stream} · {r.paretoOptimal ? 'Pareto Optimal' : 'Dominated'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#0f766e] dark:text-[#2dd4bf]">
                          +${r.carbonRevenue.toFixed(0)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-semibold ${
                            r.netMarginUsdPerTonne >= 0
                              ? 'text-[#18181b] dark:text-[#f3f1ed]'
                              : 'text-[#b91c1c] dark:text-[#f87171]'
                          }`}
                        >
                          ${r.netMarginUsdPerTonne.toFixed(0)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#44403c] dark:text-[#d6d3d1]">
                          {r.ghgAbatementTco2ePerTonne.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#44403c] dark:text-[#d6d3d1]">
                          {r.toxicityReductionPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-[#1d4e89] dark:text-[#60a5fa]">
                          {(r.sfpanelEfficiency * 100).toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            {/* Stata 17 Panel Stochastic Frontier (xtfrontier) Country Efficiency Benchmark */}
            {bundle?.model5.sfaEfficiency && bundle.model5.sfaEfficiency.length > 0 && (
              <section className="bg-[#f5f2ec] dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#cfc8be] dark:border-[#2a2a2a]">
                  <h3 className="text-sm font-semibold text-[#18181b] dark:text-[#f3f1ed]">
                    Panel Stochastic Frontier (`xtfrontier`, Stata 17 MP) — Top Municipal Technical Efficiency
                  </h3>
                  <p className="text-xs text-[#57534e] dark:text-[#a8a29e] mt-0.5">
                    Estimated γ = {bundle.model5.sfaEfficiency[0].modelGamma.toFixed(3)} · Decay η ={' '}
                    {bundle.model5.sfaEfficiency[0].modelEtaDecay.toFixed(3)} across{' '}
                    {bundle.model5.sfaEfficiency.length} economies (2013–2024)
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#ebe6dd] dark:bg-[#1d1d1d] border-b border-[#cfc8be] dark:border-[#2a2a2a] text-[#44403c] dark:text-[#a8a29e]">
                      <tr>
                        <th className="py-2 px-4 font-medium">Economy</th>
                        <th className="py-2 px-3 font-medium">Region</th>
                        <th className="py-2 px-3 font-medium text-right">Formal Share</th>
                        <th className="py-2 px-3 font-medium text-right">2024 TE Score</th>
                        <th className="py-2 px-4 font-medium text-right">Panel Mean TE</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#dfd8ce] dark:divide-[#262626] font-mono tabular-nums">
                      {bundle.model5.sfaEfficiency.slice(0, 10).map((row) => (
                        <tr key={row.iso3}>
                          <td className="py-2 px-4 font-sans font-medium text-[#18181b] dark:text-[#f3f1ed]">
                            {row.countryName} ({row.iso3})
                          </td>
                          <td className="py-2 px-3 text-[#57534e] dark:text-[#a8a29e]">{row.regionGroup}</td>
                          <td className="py-2 px-3 text-right">{(row.formalCollectionShare * 100).toFixed(1)}%</td>
                          <td className="py-2 px-3 text-right font-semibold text-[#0f766e] dark:text-[#2dd4bf]">
                            {(row.teScore * 100).toFixed(1)}%
                          </td>
                          <td className="py-2 px-4 text-right text-[#44403c] dark:text-[#d6d3d1]">
                            {(row.tePanelMean * 100).toFixed(1)}%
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
      )}
    </div>
  );
};
