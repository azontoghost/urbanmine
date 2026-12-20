import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  CityInequalityBundle,
  CityUrbanOreRow,
  CohortATT,
  EEEProductCategory,
  EmpiricalValidationBundle,
  EventStudyPoint,
  GhsUcdbGlobalSummary,
  InformalHubPosterior,
  MonteCarloSummary,
  TradeCorridorComputed,
} from './types';

export type WorkbenchDataMode = 'empirical' | 'counterfactual';

export interface PipelineStockFlowRecord {
  region_iso3: string;
  year: number;
  inflow_kt: number;
  waste_gen_kt: number;
  active_stock_kt: number;
  formal_waste_kt: number;
  informal_waste_kt: number;
  gross_mineral_value_musd: number;
  toxicity_damage_musd: number;
  net_social_value_musd: number;
  [key: string]: number | string;
}

export interface PipelineMineralToxinRecord {
  region_iso3: string;
  year: number;
  kind: 'mineral' | 'toxin';
  symbol: string;
  name: string;
  formal_tonnes: number;
  informal_tonnes: number;
  spot_value_musd: number;
  weighted_value_musd: number;
  criticality_weight: number | null;
  containment_gap_pct: number | null;
}

export interface Unu54FocalRecord {
  region_iso3: string;
  year: number;
  unu_key: string;
  hs6: string;
  eu6_cat: string;
  name: string;
  beta: number;
  eta: number;
  inflow_kt: number;
  waste_gen_kt: number;
  active_stock_kt: number;
  gross_mineral_value_musd: number;
  toxicity_damage_musd: number;
  net_social_value_musd: number;
}

export interface CountryScorecardItem {
  iso3: string;
  countryName: string;
  populationMillions: number;
  gdpPerCapitaUsd: number;
  formalSharePct: number;
  wasteGenKt: number;
  grossMineralValueMUsd: number;
  toxicityDamageMUsd: number;
  netSocialValueMUsd: number;
  outboundLeakageSigma: number;
  sfaEfficiencyPct: number;
}

export interface PipelineTradeCorridor extends TradeCorridorComputed {
  dataSource?: string;
  gatAttentionWeight?: number;
  attributions?: {
    distance: number;
    gdpRatio: number;
    tariffDiff: number;
    policyGap: number;
  };
}

export interface PipelineInformalHub extends InformalHubPosterior {
  lon?: number;
  lat?: number;
  tempAnomalyC?: number;
  heatRiskMultiplier?: number;
  posteriorLogMean?: number;
}

export interface PipelineBundle {
  schemaVersion: string;
  generatedUtc: string;
  stages: {
    python: {
      status: string;
      unuKeysCount?: number;
      modules: string[];
      gnnCvR2: number;
      gnnCvRmse: number;
      architecture?: string;
    };
    r: {
      status: string;
      engine: string;
      nObs?: number;
      rhatMax: number;
      rhoMean: number;
      gammaHeatMean?: number;
      rhoCi95: [number, number];
      phiMean: number;
    };
    stata: {
      status: string;
      engine: string;
      csdidSpecsCount: number;
      sdmAvailable: boolean;
      sfaCountriesCount: number;
      jackknifeCount?: number;
    };
  };
  provenance: {
    generated_utc?: string;
    countries_count?: number;
    years_range?: [number, number];
    apis?: Record<string, any>;
    row_counts_by_source?: Record<string, Record<string, number>>;
  };
  parquetInventory: {
    layer: 'staging' | 'processed';
    name: string;
    path: string;
    rows: number;
    cols: number;
    bytes: number;
  }[];
  figures: string[];
  latexTables?: {
    csdidPolicyTex: string;
    sdmSfaTex: string;
    cityEconometricsTex?: string;
  };
  cityInequality?: CityInequalityBundle;
  cityWKernelRobustness?: {
    modelId: string;
    kernelLabel: string;
    depvar: string;
    rhoSpatial: number;
    rhoSe: number;
    keyPolicyOrHubCoef: number;
    baselCoef: number | null;
    logLik: number;
  }[];
  hubCounterfactuals?: {
    gadm_id: string;
    iso3: string;
    hub_name: string;
    current_informal_kt: number;
    formalized_50pct_kt: number;
    unlocked_crm_musd: number;
    avoided_toxicity_musd: number;
    ghg_abated_ktco2e: number;
    carbon_rev_85_musd: number;
    carbon_rev_150_musd: number;
    total_gain_85_musd: number;
    total_gain_150_musd: number;
  }[];
  customsWatchlist?: {
    rank: number;
    originIso3: string;
    destIso3: string;
    hsCategory: string;
    anomalyIndex: number;
    excessTonnes: number;
    dominantDriver: string;
  }[];
  rubinDiagnostics?: {
    imputationsM: number;
    globalHubsMeanKt: number;
    withinVar: number;
    betweenVar: number;
    totalRubinSdKt: number;
    fractionMissingInfo: number;
    baselineStataSe: number;
    rubinAdjustedStataSe: number;
  };
  unu54Catalog?: EEEProductCategory[];
  countryScorecard?: CountryScorecardItem[];
  cityUrbanOre?: {
    globalSummary?: GhsUcdbGlobalSummary;
    citiesCount?: number;
    cities: CityUrbanOreRow[];
  };
  empiricalValidation?: EmpiricalValidationBundle;
  model1: {
    stockFlow: PipelineStockFlowRecord[];
    mineralToxinBreakdown: PipelineMineralToxinRecord[];
    unu54Focal?: Unu54FocalRecord[];
    monteCarlo: (MonteCarloSummary & { regionIso3: string })[];
    tradeCorridors2024: PipelineTradeCorridor[];
    gnnDiagnostics: {
      architecture?: string;
      total_edges?: number;
      baseline_training_edges?: number;
      cv_folds?: number;
      cv_r2_mean?: number;
      cv_rmse_log_mean?: number;
      mean_attention_weight?: number;
    };
    bym2Diagnostics: {
      engine?: string;
      n_obs?: number;
      icar_scaling_s?: number;
      chains?: number;
      draws_total?: number;
      rho_mean?: number;
      rho_sd?: number;
      rho_ci95?: [number, number];
      gamma_heat_mean?: number;
      gamma_heat_sd?: number;
      phi_mean?: number;
      rhat_max?: number;
      ess_rho?: number;
    };
    informalHubPosteriors: PipelineInformalHub[];
    csdid: Record<
      string,
      {
        overallPostAtt: number;
        overallSe: number;
        preTrendPValue: number;
        preTrendChi2: number;
        eventStudy: EventStudyPoint[];
        cohorts: CohortATT[];
      }
    >;
    csdidRobustness?: {
      placebo: {
        intervention: string;
        outcome: string;
        placeboAtt: number;
        placeboSe: number;
        placeboP: number;
      }[];
      jackknife: {
        nEconomies: number;
        minAtt: number;
        maxAtt: number;
        meanAtt: number;
      };
      honestDid: {
        intervention: string;
        outcome: string;
        postAtt: number;
        postSe: number;
        maxPreSlope: number;
        mBarStar: number;
      }[];
    };
  };
  model4: {
    mrioSource?: string;
    mrioFlows: {
      id: string;
      consumerRegion: string;
      producerRegion: string;
      sector: string;
      domesticMassKt: number;
      embodiedWasteKt: number;
      toxicityWeightedKt: number;
      methaneKtCo2e: number;
      plasticLeakageKt: number;
      ewasteLeachateKt: number;
    }[];
    sdaDrivers: {
      region: string;
      iso3: string;
      affluencePp: number;
      technologyPp: number;
      tradeShiftPp: number;
      totalGrowthPp: number;
      embodiedWasteKt: number;
      toxicityWeightedKt: number;
    }[];
    spatialDurbin: {
      rhoSpatial: number;
      seRho: number;
      thetaSpilloverGdppc: number;
      seTheta: number;
      betaLnGdppc: number;
      betaLnGdppcSq: number;
      ekcTurningPointUsd: number;
      ekcSeUsd: number;
      ekcCiLowUsd: number;
      ekcCiHighUsd: number;
      nCountries: number;
    };
  };
  model5: {
    smilpGrid: {
      carbon_price_usd_t: number;
      elec_price_usd_mwh: number;
      route_id: string;
      route_name: string;
      stream: 'E-Waste' | 'Organic';
      facility_built: number;
      expected_routed_kt: number;
      net_margin_usd_t: number;
      carbon_rev_usd_t: number;
      energy_net_usd_t: number;
      ghg_abatement_tco2e_t: number;
      toxicity_reduction_pct: number;
      expected_total_surplus_musd: number;
    }[];
    lcaPareto: {
      routeId: string;
      routeName: string;
      stream: 'E-Waste' | 'Organic';
      facilityBuilt: boolean;
      expectedRoutedKt: number;
      netMarginMean: number;
      marginP05: number;
      marginP95: number;
      ghgAbatementMean: number;
      ghgP05: number;
      ghgP95: number;
      toxicityReductionMean: number;
      paretoOptimal: boolean;
    }[];
    sfaEfficiency: {
      iso3: string;
      countryName: string;
      regionGroup: string;
      formalCollectionShare: number;
      teScore: number;
      tePanelMean: number;
      modelGamma: number;
      modelEtaDecay: number;
    }[];
  };
}

interface PipelineContextValue {
  bundle: PipelineBundle | null;
  loading: boolean;
  error: string | null;
  mode: WorkbenchDataMode;
  setMode: (mode: WorkbenchDataMode) => void;
  refreshBundle: () => void;
}

const PipelineContext = createContext<PipelineContextValue>({
  bundle: null,
  loading: true,
  error: null,
  mode: 'empirical',
  setMode: () => {},
  refreshBundle: () => {},
});

export const PipelineProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [bundle, setBundle] = useState<PipelineBundle | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<WorkbenchDataMode>('empirical');
  const [reloadTick, setReloadTick] = useState<number>(0);

  useEffect(() => {
    let active = true;
    fetch(`/data/pipeline_bundle.json?v=${reloadTick}`)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.json() as Promise<PipelineBundle>;
      })
      .then((data) => {
        if (active) {
          setBundle(data);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load pipeline bundle');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  return React.createElement(
    PipelineContext.Provider,
    {
      value: {
        bundle,
        loading,
        error,
        mode,
        setMode,
        refreshBundle: () => setReloadTick((t) => t + 1),
      },
    },
    children
  );
};

export function usePipelineBundle(): PipelineContextValue {
  return useContext(PipelineContext);
}
