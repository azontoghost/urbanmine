export interface EEEProductCategory {
  unuKey: string;
  hs6: string;
  eu6Cat: string;
  name: string;
  beta: number; // Weibull shape parameter
  eta: number; // Weibull scale parameter (years)
  avgUnitWeightKg: number;
  baseAnnualInflowKt: number; // baseline 2010 inflow for normalized EU-scale reference
  annualGrowthRate: number;
  /** Elemental concentration in kg per metric tonne (1,000 kg) of e-waste */
  mineralsKgPerTonne: Record<MineralSymbol, number>;
  /** Hazardous substance concentration in kg per metric tonne of e-waste */
  toxinsKgPerTonne: Record<ToxinSymbol, number>;
}

export type MineralSymbol = 'Li' | 'Co' | 'Nd' | 'Au' | 'Cu' | 'Pd';
export type ToxinSymbol = 'BFR' | 'Pb' | 'Hg' | 'Cd';

export interface CriticalMineral {
  symbol: MineralSymbol;
  name: string;
  spotPriceUsdPerKg: number;
  volatilitySigma: number; // annual log-normal volatility
  criticalityWeight: number; // EU CRM supply-risk weight omega_m (1.0 - 2.5)
  yieldFormal: number; // gamma_{m, formal}
  yieldInformal: number; // gamma_{m, informal}
  supplyRiskIndex: number; // EU CRM SR score
}

export interface HazardousSubstance {
  symbol: ToxinSymbol;
  name: string;
  containmentFormal: number; // kappa_{h, formal}
  containmentInformal: number; // kappa_{h, informal}
  shadowDamageUsdPerKg: number; // lambda_h
  pathway: string;
}

export interface RegionProfile {
  iso3: string;
  m49: string;
  name: string;
  gadmRoot: string;
  scaleFactor: number; // multiplier relative to EU baseline inflows
  defaultFormalShare: number; // theta_formal
  eprAdoptionYear: number | null;
  rightToRepairYear: number | null;
  populationMillions: number;
  gdpPerCapitaUsd: number;
}

export interface StockFlowYearPoint {
  year: number;
  inflowKt: number; // P(t)
  wasteGenKt: number; // W(t)
  activeStockKt: number; // S(t)
  formalWasteKt: number;
  informalWasteKt: number;
  grossMineralValueMUsd: number;
  toxicityDamageMUsd: number;
  netSocialValueMUsd: number;
  byCategoryWasteKt: Record<string, number>;
}

export interface MineralBreakdownRow {
  symbol: MineralSymbol;
  name: string;
  recoverableFormalTonnes: number;
  recoverableInformalTonnes: number;
  spotValueMUsd: number;
  criticalityWeightedMUsd: number;
  criticalityWeight: number;
}

export interface ToxinBreakdownRow {
  symbol: ToxinSymbol;
  name: string;
  leakedFormalTonnes: number;
  leakedInformalTonnes: number;
  externalDamageMUsd: number;
  containmentGapPct: number;
}

export interface MonteCarloSummary {
  year: number;
  draws: number;
  meanMUsd: number;
  p05MUsd: number;
  p25MUsd: number;
  p50MUsd: number;
  p75MUsd: number;
  p95MUsd: number;
  histogram: { binMid: number; count: number }[];
}

export interface TradeCorridor {
  id: string;
  originIso3: string;
  originName: string;
  destIso3: string;
  destName: string;
  originXY: [number, number]; // SVG map coordinates (0-900, 0-420)
  destXY: [number, number];
  hs6: string;
  hsLabel: string;
  year: number;
  observedTonnes: number; // X_{o->d, t}
  expectedTonnes: number; // X_hat_{o->d, t}
  residualSigma: number; // sigma_hat_{o,d}
  gdpRatio: number;
  tariffDiffPct: number;
}

export interface TradeCorridorComputed extends TradeCorridor {
  anomalyIndex: number; // A_{o->d, t}
  excessTonnes: number;
  severity: 'Normal' | 'Elevated' | 'Critical Leakage';
}

export interface InformalHubImputation {
  gadmId: string;
  iso3: string;
  hubName: string;
  countryName: string;
  epsg6933AreaKm2: number;
  populationExposedK: number;
  baseCovariateEffect: number; // x'beta
  spatialRandomEffectU: number; // BYM2 u_r
  temporalEffectDelta: number; // delta_t
  posteriorSd: number; // sigma_y
  reportedFormalKt: number;
}

export interface InformalHubPosterior extends InformalHubImputation {
  inboundAnomalySum: number;
  imputedMeanKt: number;
  hdi50LowKt: number;
  hdi50HighKt: number;
  hdi95LowKt: number;
  hdi95HighKt: number;
  informalSharePct: number;
}

export type PolicyIntervention = 'epr_only' | 'right_to_repair' | 'epr_basel_enforcement';
export type CausalOutcome = 'theta_formal' | 'leakage_index';
export type ControlGroupType = 'never_treated' | 'not_yet_treated';

export interface EventStudyPoint {
  eventTime: number; // e = t - g (-5 to +6)
  att: number;
  se: number;
  ciLow: number;
  ciHigh: number;
  significant: boolean;
}

export interface CohortATT {
  cohortYear: number;
  countriesCount: number;
  postAtt: number;
  se: number;
  pValue: number;
  formalShiftPp: number;
  leakageDeltaSigma: number;
}

export interface MRIOFlow {
  id: string;
  consumerRegion: string;
  producerRegion: string;
  sector: string;
  domesticMassKt: number;
  embodiedWasteKt: number;
  toxicityWeightedKt: number;
  methaneKtCo2e: number;
  plasticLeakageKt: number;
  ewasteLeachateIndex: number;
}

export interface SDADriver {
  region: string;
  totalChangePct: number;
  affluenceEffect: number;
  technologyEffect: number;
  tradeShiftEffect: number;
}

export interface ValorizationRoute {
  id: string;
  stream: 'Organic' | 'E-Waste';
  name: string;
  capexOpexUsdPerTonne: number;
  materialRevenueUsdPerTonne: number;
  energyYieldMwhPerTonne: number;
  ghgAbatementTco2ePerTonne: number;
  toxicityReductionPct: number;
  sfpanelEfficiency: number; // municipal technical efficiency [0,1]
}

export interface CityUrbanOreRow {
  idUcG0: string;
  cityName: string;
  iso3: string;
  countryName: string;
  regionGroup: string;
  lon: number;
  lat: number;
  areaKm2: number;
  pop2025: number;
  gdpPppMUsd: number;
  urbanHdi2020: number;
  isCoastal: number;
  isInformalHub: number;
  matchedHubGadmId: string;
  formalSharePct: number;
  wasteGenKt: number;
  activeStockKt: number;
  grossMineralValueMUsd: number;
  toxicityDamageMUsd: number;
  netSocialValueMUsd: number;
  oreDensityMUsdKm2: number;
  toxicityUsdPerKm2: number;
  netValueUsdPerCapita: number;
  ewasteKgPerCapita: number;
  tempMean2024C: number;
  tempAnomaly2024C: number;
  heatDaysGt35c2024: number;
  climateMatchType: string;
}

export interface GhsUcdbGlobalSummary {
  total_urban_centres_global: number;
  valid_populated_centres: number;
  global_urban_pop_2025_bn: number;
  global_urban_area_km2: number;
  median_city_pop_2025_k: number;
  countries_matched: number;
}

export interface GatTraffickingValidation {
  status: string;
  benchmark_sources?: string[];
  n_evaluated_corridors: number;
  n_positives: number;
  n_negatives: number;
  roc_auc: number;
  pr_auc: number;
  precision_at_10: number;
  precision_at_15: number;
  precision_at_20: number;
  gravity_baseline_roc_auc: number;
  gravity_baseline_pr_auc: number;
  gravity_precision_at_10: number;
  auc_gain_over_gravity: number;
  rocCurve?: { fpr: number; gatTpr: number; gravityTpr: number }[];
  top_flagged_benchmark_corridors?: {
    origin_iso3: string;
    dest_iso3: string;
    ground_truth_label: number;
    gat_score: number;
    gravity_score: number;
    evidence_source: string;
  }[];
}

export interface Bym2LohoCvRow {
  gadmId: string;
  iso3: string;
  hubName: string;
  observedKt: number;
  lohoPredMeanKt: number;
  lohoHdi95LowKt: number;
  lohoHdi95HighKt: number;
  absLogErr: number;
  covered95: boolean;
  primaryCitation: string;
}

export interface EmpiricalValidationBundle {
  gatTrafficking?: GatTraffickingValidation;
  bym2LohoCv?: {
    nFolds: number;
    lohoRmseLog: number;
    lohoR2: number;
    lohoSpearman: number;
    lohoCoverage95: number;
    rows: Bym2LohoCvRow[];
  };
  primaryDataCoverage?: {
    ghsUcdbCitiesSelected: number;
    ghsUcdbGlobalCentres: number;
    baciTotalRows: number;
    baciHs8549Rows: number;
    baciPairsCount: number;
    era5ClimateHubRows: number;
    era5ClimateCityRows: number;
    wdiLiveRows: number;
    oecdLiveRows: number;
  };
}

export interface CityInequalityBundle {
  summary: {
    n_cities: number;
    total_urban_pop_2025_m: number;
    total_gross_ore_musd: number;
    total_formal_ore_musd: number;
    total_toxicity_damage_musd: number;
    gini_formal_ore_wealth: number;
    gini_informal_tox_burden: number;
    conc_idx_formal_ore: number;
    conc_idx_informal_tox: number;
    bottom20_income_formal_ore_pct: number;
    top20_income_formal_ore_pct: number;
    bottom20_income_tox_burden_pct: number;
    top20_income_tox_burden_pct: number;
  };
  lorenzCurves: {
    cumPopShare: number;
    concFormalOreShare: number;
    concInformalToxShare: number;
  }[];
  downscalingSensitivity: {
    alphaGdp: number;
    specification: string;
    spearmanR: number;
    pearsonLogR: number;
    top25OverlapPct: number;
    medianRankShift: number;
  }[];
  cityRegressions: {
    modelId: string;
    depvar: string;
    estimator: string;
    param: string;
    coef: number;
    se: number;
    stat: number;
    pval: number;
    nObs: number;
    r2OrLl: number;
  }[];
}

export interface DatasetSpec {
  source: string;
  variables: string;
  coverage: string;
  linkageKeys: string;
  pipelineStage: 'Python' | 'R' | 'Stata';
}
