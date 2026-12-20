import { REGION_PROFILES } from './urbanMiningData';
import { SimulationParams } from './simulations';
import { WorkbenchDataMode } from './pipelineLoader';

export type WorkbenchTab = 'twin' | 'gnn' | 'causal' | 'mrio' | 'scorecard' | 'pipeline';

export interface GuidedPreset {
  id: string;
  label: string;
  description: string;
  patch: Partial<Omit<SimulationParams, 'region'>> & { regionIso3?: string };
}

export const GUIDED_POLICY_PRESETS: GuidedPreset[] = [
  {
    id: 'eu-circular-2030',
    label: 'EU Circular Economy 2030',
    description: '65% formal recovery + 25% Right-to-Repair lifespan extension',
    patch: {
      regionIso3: 'EU27',
      formalShare: 0.65,
      lifespanMultiplier: 1.25,
      criticalityWeighting: true,
      toxicityMultiplier: 1.0,
      priceShockPct: 10,
      targetYear: 2030,
    },
  },
  {
    id: 'unchecked-epr',
    label: 'Unchecked Domestic EPR',
    description: 'Low domestic formal capture with elevated toxicity cost',
    patch: {
      regionIso3: 'USA',
      formalShare: 0.24,
      lifespanMultiplier: 0.95,
      toxicityMultiplier: 1.5,
      priceShockPct: 0,
      targetYear: 2026,
    },
  },
  {
    id: 'crm-price-shock',
    label: 'High CRM Volatility Shock',
    description: '+55% critical mineral spot price surge under baseline recovery',
    patch: {
      regionIso3: 'CHN',
      formalShare: 0.34,
      lifespanMultiplier: 1.0,
      criticalityWeighting: true,
      priceShockPct: 55,
      targetYear: 2028,
    },
  },
  {
    id: 'r2r-basel-2032',
    label: 'Right-to-Repair + Basel HS-8549',
    description: '72% domestic formal recovery + 40% product lifespan gain',
    patch: {
      regionIso3: 'JPN',
      formalShare: 0.72,
      lifespanMultiplier: 1.4,
      criticalityWeighting: true,
      toxicityMultiplier: 1.2,
      priceShockPct: 15,
      targetYear: 2032,
    },
  },
];

export function readInitialUrlState(defaultParams: SimulationParams): {
  tab: WorkbenchTab;
  params: SimulationParams;
  mode: WorkbenchDataMode;
} {
  if (typeof window === 'undefined') {
    return { tab: 'twin', params: defaultParams, mode: 'empirical' };
  }
  const sp = new URLSearchParams(window.location.search);
  const rawTab = sp.get('tab') as WorkbenchTab | null;
  const validTabs: WorkbenchTab[] = ['twin', 'gnn', 'causal', 'mrio', 'scorecard', 'pipeline'];
  const tab = rawTab && validTabs.includes(rawTab) ? rawTab : 'twin';

  const rawMode = sp.get('mode');
  const mode: WorkbenchDataMode = rawMode === 'counterfactual' ? 'counterfactual' : 'empirical';

  const iso = sp.get('iso');
  const region = REGION_PROFILES.find((r) => r.iso3 === iso) ?? defaultParams.region;

  const num = (key: string, fallback: number, min: number, max: number) => {
    const v = sp.get(key);
    if (v === null) return fallback;
    const parsed = Number(v);
    return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
  };

  return {
    tab,
    mode,
    params: {
      ...defaultParams,
      region,
      selectedUnuKey: sp.get('unu') ?? defaultParams.selectedUnuKey,
      formalShare: num('theta', iso ? region.defaultFormalShare : defaultParams.formalShare, 0.05, 0.95),
      lifespanMultiplier: num('eta', defaultParams.lifespanMultiplier, 0.7, 1.6),
      shapeMultiplier: num('beta', defaultParams.shapeMultiplier, 0.7, 1.4),
      toxicityMultiplier: num('tox', defaultParams.toxicityMultiplier, 0, 2.5),
      priceShockPct: num('shock', defaultParams.priceShockPct, -40, 80),
      targetYear: Math.round(num('year', defaultParams.targetYear, 2015, 2035)),
      criticalityWeighting: sp.get('crm') !== '0',
    },
  };
}

export function syncUrlState(
  tab: WorkbenchTab,
  params: SimulationParams,
  mode: WorkbenchDataMode
): void {
  if (typeof window === 'undefined') return;
  const sp = new URLSearchParams();
  sp.set('tab', tab);
  sp.set('mode', mode);
  sp.set('iso', params.region.iso3);
  sp.set('unu', params.selectedUnuKey);
  sp.set('theta', params.formalShare.toFixed(2));
  sp.set('eta', params.lifespanMultiplier.toFixed(2));
  sp.set('shock', String(params.priceShockPct));
  sp.set('year', String(params.targetYear));
  if (!params.criticalityWeighting) sp.set('crm', '0');

  const nextUrl = `${window.location.pathname}?${sp.toString()}`;
  window.history.replaceState(null, '', nextUrl);
}
