import {
  CriticalMineral,
  DatasetSpec,
  EEEProductCategory,
  HazardousSubstance,
  InformalHubImputation,
  MRIOFlow,
  RegionProfile,
  SDADriver,
  TradeCorridor,
  ValorizationRoute,
} from './types';

export const CRITICAL_MINERALS: CriticalMineral[] = [
  {
    symbol: 'Au',
    name: 'Gold',
    spotPriceUsdPerKg: 82400,
    volatilitySigma: 0.14,
    criticalityWeight: 1.35,
    yieldFormal: 0.94,
    yieldInformal: 0.52,
    supplyRiskIndex: 1.4,
  },
  {
    symbol: 'Pd',
    name: 'Palladium',
    spotPriceUsdPerKg: 34800,
    volatilitySigma: 0.28,
    criticalityWeight: 1.85,
    yieldFormal: 0.91,
    yieldInformal: 0.24,
    supplyRiskIndex: 2.3,
  },
  {
    symbol: 'Co',
    name: 'Cobalt',
    spotPriceUsdPerKg: 28.5,
    volatilitySigma: 0.36,
    criticalityWeight: 2.25,
    yieldFormal: 0.86,
    yieldInformal: 0.19,
    supplyRiskIndex: 2.8,
  },
  {
    symbol: 'Li',
    name: 'Lithium (LCE eq.)',
    spotPriceUsdPerKg: 19.2,
    volatilitySigma: 0.42,
    criticalityWeight: 2.40,
    yieldFormal: 0.78,
    yieldInformal: 0.06,
    supplyRiskIndex: 2.6,
  },
  {
    symbol: 'Nd',
    name: 'Neodymium',
    spotPriceUsdPerKg: 76.4,
    volatilitySigma: 0.31,
    criticalityWeight: 2.50,
    yieldFormal: 0.68,
    yieldInformal: 0.08,
    supplyRiskIndex: 4.1,
  },
  {
    symbol: 'Cu',
    name: 'Copper',
    spotPriceUsdPerKg: 9.45,
    volatilitySigma: 0.18,
    criticalityWeight: 1.25,
    yieldFormal: 0.96,
    yieldInformal: 0.74,
    supplyRiskIndex: 1.1,
  },
];

export const HAZARDOUS_SUBSTANCES: HazardousSubstance[] = [
  {
    symbol: 'BFR',
    name: 'Brominated Flame Retardants (PBDE)',
    containmentFormal: 0.96,
    containmentInformal: 0.14,
    shadowDamageUsdPerKg: 420,
    pathway: 'Open burning dioxin / furan emissions',
  },
  {
    symbol: 'Pb',
    name: 'Lead (Solder & CRT Glass)',
    containmentFormal: 0.98,
    containmentInformal: 0.24,
    shadowDamageUsdPerKg: 185,
    pathway: 'Soil acidification & pediatric neurotoxicity',
  },
  {
    symbol: 'Hg',
    name: 'Mercury (Backlights & Relays)',
    containmentFormal: 0.99,
    containmentInformal: 0.11,
    shadowDamageUsdPerKg: 6800,
    pathway: 'Atmospheric methylation & aquatic bioaccumulation',
  },
  {
    symbol: 'Cd',
    name: 'Cadmium (NiCd & Coatings)',
    containmentFormal: 0.97,
    containmentInformal: 0.18,
    shadowDamageUsdPerKg: 960,
    pathway: 'Groundwater leachate & renal damage',
  },
];

export const EEE_CATEGORIES: EEEProductCategory[] = [
  {
    unuKey: '0306',
    hs6: '851713',
    eu6Cat: 'Small IT & Telecom',
    name: 'Mobile Phones & Smartphones',
    beta: 1.85,
    eta: 3.9,
    avgUnitWeightKg: 0.18,
    baseAnnualInflowKt: 310,
    annualGrowthRate: 0.048,
    mineralsKgPerTonne: { Au: 0.32, Pd: 0.12, Co: 38.0, Li: 12.5, Nd: 2.1, Cu: 145 },
    toxinsKgPerTonne: { BFR: 11.4, Pb: 4.8, Hg: 0.008, Cd: 0.35 },
  },
  {
    unuKey: '0303',
    hs6: '847130',
    eu6Cat: 'Small IT & Telecom',
    name: 'Laptops & Portable Computers',
    beta: 2.10,
    eta: 5.6,
    avgUnitWeightKg: 1.75,
    baseAnnualInflowKt: 620,
    annualGrowthRate: 0.042,
    mineralsKgPerTonne: { Au: 0.19, Pd: 0.07, Co: 24.0, Li: 9.8, Nd: 3.4, Cu: 118 },
    toxinsKgPerTonne: { BFR: 15.2, Pb: 6.2, Hg: 0.015, Cd: 0.42 },
  },
  {
    unuKey: '0309',
    hs6: '852872',
    eu6Cat: 'Screens & Monitors',
    name: 'Flat-Panel Monitors & TVs',
    beta: 2.45,
    eta: 8.4,
    avgUnitWeightKg: 9.6,
    baseAnnualInflowKt: 1380,
    annualGrowthRate: 0.029,
    mineralsKgPerTonne: { Au: 0.055, Pd: 0.018, Co: 1.2, Li: 0.2, Nd: 1.1, Cu: 64 },
    toxinsKgPerTonne: { BFR: 24.8, Pb: 8.4, Hg: 0.062, Cd: 0.28 },
  },
  {
    unuKey: '0407',
    hs6: '854143',
    eu6Cat: 'Large Equipment',
    name: 'Photovoltaic Panels',
    beta: 3.15,
    eta: 24.5,
    avgUnitWeightKg: 21.5,
    baseAnnualInflowKt: 940,
    annualGrowthRate: 0.115,
    mineralsKgPerTonne: { Au: 0.002, Pd: 0.001, Co: 0.1, Li: 0.0, Nd: 0.3, Cu: 14 },
    toxinsKgPerTonne: { BFR: 1.2, Pb: 5.9, Hg: 0.001, Cd: 0.65 },
  },
  {
    unuKey: '0108',
    hs6: '841810',
    eu6Cat: 'Temperature Exchange',
    name: 'Cooling & Freezing Appliances',
    beta: 2.30,
    eta: 13.2,
    avgUnitWeightKg: 48.0,
    baseAnnualInflowKt: 2450,
    annualGrowthRate: 0.022,
    mineralsKgPerTonne: { Au: 0.006, Pd: 0.002, Co: 0.4, Li: 0.1, Nd: 1.8, Cu: 42 },
    toxinsKgPerTonne: { BFR: 9.6, Pb: 3.1, Hg: 0.012, Cd: 0.19 },
  },
  {
    unuKey: '0502',
    hs6: '850811',
    eu6Cat: 'Small Equipment',
    name: 'Small Appliances & Cordless Tools',
    beta: 1.95,
    eta: 6.4,
    avgUnitWeightKg: 2.8,
    baseAnnualInflowKt: 1890,
    annualGrowthRate: 0.036,
    mineralsKgPerTonne: { Au: 0.038, Pd: 0.011, Co: 8.4, Li: 4.1, Nd: 2.6, Cu: 89 },
    toxinsKgPerTonne: { BFR: 18.4, Pb: 5.5, Hg: 0.009, Cd: 0.51 },
  },
];

export const REGION_PROFILES: RegionProfile[] = [
  {
    iso3: 'EUN',
    m49: '150',
    name: 'European Union (EU-27)',
    gadmRoot: 'EU27_NUTS2',
    scaleFactor: 1.0,
    defaultFormalShare: 0.428,
    eprAdoptionYear: 2014,
    rightToRepairYear: 2021,
    populationMillions: 448.8,
    gdpPerCapitaUsd: 41200,
  },
  {
    iso3: 'USA',
    m49: '840',
    name: 'United States',
    gadmRoot: 'USA_ADM1',
    scaleFactor: 0.92,
    defaultFormalShare: 0.186,
    eprAdoptionYear: 2017,
    rightToRepairYear: 2023,
    populationMillions: 334.9,
    gdpPerCapitaUsd: 81600,
  },
  {
    iso3: 'CHN',
    m49: '156',
    name: 'China',
    gadmRoot: 'CHN_ADM2',
    scaleFactor: 1.48,
    defaultFormalShare: 0.214,
    eprAdoptionYear: 2015,
    rightToRepairYear: null,
    populationMillions: 1410.7,
    gdpPerCapitaUsd: 12614,
  },
  {
    iso3: 'JPN',
    m49: '392',
    name: 'Japan',
    gadmRoot: 'JPN_ADM1',
    scaleFactor: 0.34,
    defaultFormalShare: 0.362,
    eprAdoptionYear: 2014,
    rightToRepairYear: null,
    populationMillions: 124.5,
    gdpPerCapitaUsd: 33834,
  },
  {
    iso3: 'IND',
    m49: '356',
    name: 'India',
    gadmRoot: 'IND_ADM2',
    scaleFactor: 0.54,
    defaultFormalShare: 0.085,
    eprAdoptionYear: 2019,
    rightToRepairYear: null,
    populationMillions: 1428.6,
    gdpPerCapitaUsd: 2485,
  },
  {
    iso3: 'GHA',
    m49: '288',
    name: 'Ghana (Receiving Hub)',
    gadmRoot: 'GHA_ADM2',
    scaleFactor: 0.032,
    defaultFormalShare: 0.042,
    eprAdoptionYear: 2019,
    rightToRepairYear: null,
    populationMillions: 34.1,
    gdpPerCapitaUsd: 2238,
  },
];

export const TRADE_CORRIDORS: TradeCorridor[] = [
  {
    id: 'eu-gha-8528',
    originIso3: 'NLD',
    originName: 'Rotterdam (EU-27)',
    destIso3: 'GHA',
    destName: 'Tema / Agbogbloshie',
    originXY: [442, 112],
    destXY: [436, 248],
    hs6: '852872',
    hsLabel: 'Used Monitors & TVs (Disguised)',
    year: 2024,
    observedTonnes: 68400,
    expectedTonnes: 14200,
    residualSigma: 0.44,
    gdpRatio: 24.8,
    tariffDiffPct: 12.5,
  },
  {
    id: 'eu-nga-8471',
    originIso3: 'DEU',
    originName: 'Hamburg (EU-27)',
    destIso3: 'NGA',
    destName: 'Apapa / Alaba Lagos',
    originXY: [458, 108],
    destXY: [452, 246],
    hs6: '847130',
    hsLabel: 'Used Laptops & IT Assemblies',
    year: 2024,
    observedTonnes: 92100,
    expectedTonnes: 21500,
    residualSigma: 0.41,
    gdpRatio: 26.2,
    tariffDiffPct: 14.0,
  },
  {
    id: 'usa-gha-8517',
    originIso3: 'USA',
    originName: 'Newark / Houston',
    destIso3: 'GHA',
    destName: 'Accra Port Hub',
    originXY: [215, 142],
    destXY: [436, 248],
    hs6: '851713',
    hsLabel: 'Secondhand Telecom Handsets',
    year: 2024,
    observedTonnes: 41200,
    expectedTonnes: 12800,
    residualSigma: 0.48,
    gdpRatio: 36.4,
    tariffDiffPct: 10.2,
  },
  {
    id: 'usa-mys-8549',
    originIso3: 'USA',
    originName: 'Los Angeles / Long Beach',
    destIso3: 'MYS',
    destName: 'Port Klang, Selangor',
    originXY: [148, 152],
    destXY: [684, 256],
    hs6: '854921',
    hsLabel: 'HS-2022 E-Waste PCB Scrap',
    year: 2024,
    observedTonnes: 118500,
    expectedTonnes: 26900,
    residualSigma: 0.43,
    gdpRatio: 6.4,
    tariffDiffPct: 7.8,
  },
  {
    id: 'eu-pak-8548',
    originIso3: 'GBR',
    originName: 'Felixstowe (UK)',
    destIso3: 'PAK',
    destName: 'Karachi / Lyari',
    originXY: [425, 114],
    destXY: [598, 198],
    hs6: '854810',
    hsLabel: 'Spent Cells & Lead Batteries',
    year: 2024,
    observedTonnes: 54600,
    expectedTonnes: 16400,
    residualSigma: 0.46,
    gdpRatio: 31.0,
    tariffDiffPct: 15.4,
  },
  {
    id: 'jpn-vnm-8471',
    originIso3: 'JPN',
    originName: 'Yokohama / Osaka',
    destIso3: 'VNM',
    destName: 'Haiphong / Hung Yen',
    originXY: [766, 154],
    destXY: [702, 214],
    hs6: '847130',
    hsLabel: 'Refurbished Office IT Equipment',
    year: 2024,
    observedTonnes: 48200,
    expectedTonnes: 19800,
    residualSigma: 0.39,
    gdpRatio: 7.9,
    tariffDiffPct: 6.2,
  },
  {
    id: 'usa-ind-7112',
    originIso3: 'USA',
    originName: 'Savannah / Miami',
    destIso3: 'IND',
    destName: 'Nhava Sheva / Delhi NCR',
    originXY: [204, 158],
    destXY: [626, 202],
    hs6: '711299',
    hsLabel: 'Precious Metal Mixed Scrap',
    year: 2024,
    observedTonnes: 74900,
    expectedTonnes: 28100,
    residualSigma: 0.45,
    gdpRatio: 32.8,
    tariffDiffPct: 11.1,
  },
  {
    id: 'jpn-mys-8549',
    originIso3: 'JPN',
    originName: 'Kobe Port',
    destIso3: 'MYS',
    destName: 'Penang / Klang',
    originXY: [758, 160],
    destXY: [684, 256],
    hs6: '854999',
    hsLabel: 'HS-2022 Mixed Electronic Scrap',
    year: 2024,
    observedTonnes: 39100,
    expectedTonnes: 15200,
    residualSigma: 0.42,
    gdpRatio: 2.8,
    tariffDiffPct: 4.5,
  },
  {
    id: 'eu-ind-8517',
    originIso3: 'BEL',
    originName: 'Antwerp (EU-27)',
    destIso3: 'IND',
    destName: 'Mundra / Moradabad',
    originXY: [440, 118],
    destXY: [626, 202],
    hs6: '851713',
    hsLabel: 'Used Telecom Switchboards',
    year: 2024,
    observedTonnes: 32400,
    expectedTonnes: 22100,
    residualSigma: 0.40,
    gdpRatio: 21.4,
    tariffDiffPct: 9.6,
  },
  {
    id: 'usa-mex-8528',
    originIso3: 'USA',
    originName: 'Laredo / El Paso',
    destIso3: 'MEX',
    destName: 'Monterrey / Guadalajara',
    originXY: [176, 174],
    destXY: [188, 208],
    hs6: '852872',
    hsLabel: 'Used CRT & Flat Displays',
    year: 2024,
    observedTonnes: 84500,
    expectedTonnes: 59000,
    residualSigma: 0.36,
    gdpRatio: 6.1,
    tariffDiffPct: 0.0,
  },
];

export const INFORMAL_HUBS: InformalHubImputation[] = [
  {
    gadmId: 'NGA.25.1_1',
    iso3: 'NGA',
    hubName: 'Alaba International & Ikeja',
    countryName: 'Nigeria',
    epsg6933AreaKm2: 1171,
    populationExposedK: 1480,
    baseCovariateEffect: 4.65,
    spatialRandomEffectU: 0.42,
    temporalEffectDelta: 0.14,
    posteriorSd: 0.24,
    reportedFormalKt: 18.2,
  },
  {
    gadmId: 'GHA.6.1_1',
    iso3: 'GHA',
    hubName: 'Greater Accra / Agbogbloshie Corridor',
    countryName: 'Ghana',
    epsg6933AreaKm2: 892,
    populationExposedK: 615,
    baseCovariateEffect: 4.18,
    spatialRandomEffectU: 0.51,
    temporalEffectDelta: 0.11,
    posteriorSd: 0.27,
    reportedFormalKt: 9.4,
  },
  {
    gadmId: 'MYS.12.3_1',
    iso3: 'MYS',
    hubName: 'Klang Valley / Selangor',
    countryName: 'Malaysia',
    epsg6933AreaKm2: 2430,
    populationExposedK: 940,
    baseCovariateEffect: 4.52,
    spatialRandomEffectU: 0.36,
    temporalEffectDelta: 0.19,
    posteriorSd: 0.21,
    reportedFormalKt: 62.0,
  },
  {
    gadmId: 'IND.10.2_1',
    iso3: 'IND',
    hubName: 'Seelampur / Moradabad Belt',
    countryName: 'India',
    epsg6933AreaKm2: 3718,
    populationExposedK: 3120,
    baseCovariateEffect: 5.54,
    spatialRandomEffectU: 0.48,
    temporalEffectDelta: 0.16,
    posteriorSd: 0.22,
    reportedFormalKt: 146.5,
  },
  {
    gadmId: 'PAK.5.1_1',
    iso3: 'PAK',
    hubName: 'Karachi / Shershah & Lyari',
    countryName: 'Pakistan',
    epsg6933AreaKm2: 1520,
    populationExposedK: 1180,
    baseCovariateEffect: 4.41,
    spatialRandomEffectU: 0.33,
    temporalEffectDelta: 0.12,
    posteriorSd: 0.26,
    reportedFormalKt: 14.8,
  },
  {
    gadmId: 'VNM.28.2_1',
    iso3: 'VNM',
    hubName: 'Hung Yen / Red River Delta',
    countryName: 'Vietnam',
    epsg6933AreaKm2: 930,
    populationExposedK: 520,
    baseCovariateEffect: 3.92,
    spatialRandomEffectU: 0.29,
    temporalEffectDelta: 0.15,
    posteriorSd: 0.23,
    reportedFormalKt: 24.5,
  },
];

export const MRIO_FLOWS: MRIOFlow[] = [
  {
    id: 'mrio-1',
    consumerRegion: 'EU-27',
    producerRegion: 'China & East Asia',
    sector: 'Semiconductors & Consumer EEE',
    domesticMassKt: 4920,
    embodiedWasteKt: 14850,
    toxicityWeightedKt: 23410,
    methaneKtCo2e: 620,
    plasticLeakageKt: 412,
    ewasteLeachateIndex: 8.4,
  },
  {
    id: 'mrio-2',
    consumerRegion: 'United States',
    producerRegion: 'Southeast Asia & China',
    sector: 'Cloud Hardware & Displays',
    domesticMassKt: 6810,
    embodiedWasteKt: 18420,
    toxicityWeightedKt: 29180,
    methaneKtCo2e: 790,
    plasticLeakageKt: 538,
    ewasteLeachateIndex: 9.2,
  },
  {
    id: 'mrio-3',
    consumerRegion: 'EU-27',
    producerRegion: 'Sub-Saharan Africa',
    sector: 'Battery Precursors & Cobalt Refining',
    domesticMassKt: 640,
    embodiedWasteKt: 6120,
    toxicityWeightedKt: 15840,
    methaneKtCo2e: 185,
    plasticLeakageKt: 94,
    ewasteLeachateIndex: 9.6,
  },
  {
    id: 'mrio-4',
    consumerRegion: 'Japan & Korea',
    producerRegion: 'ASEAN & Australia',
    sector: 'Rare Earths & Solar Modules',
    domesticMassKt: 2560,
    embodiedWasteKt: 8940,
    toxicityWeightedKt: 14210,
    methaneKtCo2e: 310,
    plasticLeakageKt: 218,
    ewasteLeachateIndex: 7.3,
  },
  {
    id: 'mrio-5',
    consumerRegion: 'United States',
    producerRegion: 'Latin America',
    sector: 'Copper Smelting & Agri-Organics',
    domesticMassKt: 3180,
    embodiedWasteKt: 11290,
    toxicityWeightedKt: 13680,
    methaneKtCo2e: 1420,
    plasticLeakageKt: 310,
    ewasteLeachateIndex: 6.1,
  },
  {
    id: 'mrio-6',
    consumerRegion: 'China',
    producerRegion: 'Domestic & Global South',
    sector: 'Industrial Electronics & Packaging',
    domesticMassKt: 11940,
    embodiedWasteKt: 19680,
    toxicityWeightedKt: 27450,
    methaneKtCo2e: 1890,
    plasticLeakageKt: 764,
    ewasteLeachateIndex: 8.1,
  },
];

export const SDA_DECOMPOSITION: SDADriver[] = [
  {
    region: 'EU-27',
    totalChangePct: 11.4,
    affluenceEffect: 19.2,
    technologyEffect: -14.8,
    tradeShiftEffect: 7.0,
  },
  {
    region: 'United States',
    totalChangePct: 18.6,
    affluenceEffect: 24.1,
    technologyEffect: -11.3,
    tradeShiftEffect: 5.8,
  },
  {
    region: 'China',
    totalChangePct: 26.8,
    affluenceEffect: 41.5,
    technologyEffect: -19.2,
    tradeShiftEffect: 4.5,
  },
  {
    region: 'India',
    totalChangePct: 34.2,
    affluenceEffect: 38.4,
    technologyEffect: -8.9,
    tradeShiftEffect: 4.7,
  },
  {
    region: 'Japan',
    totalChangePct: 3.1,
    affluenceEffect: 8.6,
    technologyEffect: -10.4,
    tradeShiftEffect: 4.9,
  },
];

export const VALORIZATION_ROUTES: ValorizationRoute[] = [
  {
    id: 'ew-reman',
    stream: 'E-Waste',
    name: 'Modular Remanufacture & Component Harvest',
    capexOpexUsdPerTonne: 420,
    materialRevenueUsdPerTonne: 1380,
    energyYieldMwhPerTonne: 0.15,
    ghgAbatementTco2ePerTonne: 4.85,
    toxicityReductionPct: 94.2,
    sfpanelEfficiency: 0.89,
  },
  {
    id: 'ew-hydro',
    stream: 'E-Waste',
    name: 'Closed-Loop Hydrometallurgical Recovery',
    capexOpexUsdPerTonne: 340,
    materialRevenueUsdPerTonne: 1090,
    energyYieldMwhPerTonne: -0.25,
    ghgAbatementTco2ePerTonne: 3.42,
    toxicityReductionPct: 97.6,
    sfpanelEfficiency: 0.84,
  },
  {
    id: 'ew-pyro',
    stream: 'E-Waste',
    name: 'Smelter Pyrometallurgy (Cu/Au Focus)',
    capexOpexUsdPerTonne: 210,
    materialRevenueUsdPerTonne: 740,
    energyYieldMwhPerTonne: -0.60,
    ghgAbatementTco2ePerTonne: 1.95,
    toxicityReductionPct: 86.0,
    sfpanelEfficiency: 0.78,
  },
  {
    id: 'org-ad',
    stream: 'Organic',
    name: 'Anaerobic Digestion + RNG Upgrading',
    capexOpexUsdPerTonne: 92,
    materialRevenueUsdPerTonne: 38,
    energyYieldMwhPerTonne: 0.68,
    ghgAbatementTco2ePerTonne: 1.18,
    toxicityReductionPct: 79.4,
    sfpanelEfficiency: 0.86,
  },
  {
    id: 'org-hydrochar',
    stream: 'Organic',
    name: 'Hydrothermal Carbonization (Hydrochar)',
    capexOpexUsdPerTonne: 128,
    materialRevenueUsdPerTonne: 74,
    energyYieldMwhPerTonne: 0.42,
    ghgAbatementTco2ePerTonne: 1.64,
    toxicityReductionPct: 91.5,
    sfpanelEfficiency: 0.81,
  },
  {
    id: 'org-compost',
    stream: 'Organic',
    name: 'In-Vessel Aerated Composting',
    capexOpexUsdPerTonne: 58,
    materialRevenueUsdPerTonne: 26,
    energyYieldMwhPerTonne: -0.08,
    ghgAbatementTco2ePerTonne: 0.64,
    toxicityReductionPct: 68.0,
    sfpanelEfficiency: 0.91,
  },
];

export const DATASET_REGISTRY: DatasetSpec[] = [
  {
    source: 'UNITAR / ITU Global E-Waste Monitor (2024)',
    variables: 'Domestic e-waste W, formal share theta_formal, legislation flags',
    coverage: '190+ countries, 2010–2024 (CSV / XLSX)',
    linkageKeys: 'iso3, year',
    pipelineStage: 'Python',
  },
  {
    source: 'OECD Data Explorer (DSD_EWASTE@DF_EWASTE)',
    variables: 'Put on Market (POM), collected/treated mass, recycling rates',
    coverage: 'OECD + partners, 2010–present (SDMX API)',
    linkageKeys: 'iso3, year, eu6_cat',
    pipelineStage: 'Python',
  },
  {
    source: 'CEPII BACI / UN Comtrade (v2 API)',
    variables: 'Bilateral EEE inflows P_{i,r} & disguised exports X_{o->d,t}',
    coverage: '200+ countries, 1995–2024 (Parquet)',
    linkageKeys: 'origin_iso3, dest_iso3, hs6, year',
    pipelineStage: 'Python',
  },
  {
    source: 'UNITAR UNU-KEYS & Weibull Lifespan Table',
    variables: 'Product-level Weibull shape beta_i & scale eta_i',
    coverage: '54 UNU-KEYS product categories (CSV)',
    linkageKeys: 'hs6 <-> unu_key <-> eu6_cat',
    pipelineStage: 'Python',
  },
  {
    source: 'ProSUM Urban Mine Platform',
    variables: 'Elemental concentrations c_{i,m} & hazardous toxins c_{i,h}',
    coverage: 'EU-28+ reference compositions (CSV / API)',
    linkageKeys: 'unu_key, element_symbol',
    pipelineStage: 'Python',
  },
  {
    source: 'USGS Mineral Commodity Summaries & EU CRM',
    variables: 'Spot prices p_m(t), supply-risk criticality weights omega_m',
    coverage: 'Global annual, 1996–2025 (CSV)',
    linkageKeys: 'element_symbol, year',
    pipelineStage: 'Python',
  },
  {
    source: 'GADM v4.1 + WorldPop / GHS-POP + ERA5-Land',
    variables: 'Subnational boundaries, pop-weighted climate for BYM2 u_r',
    coverage: 'Global ADM0–ADM2 polygons (GeoPackage / GeoTIFF)',
    linkageKeys: 'gadm_id, iso3, EPSG:6933',
    pipelineStage: 'R',
  },
  {
    source: 'OECD PINE & Basel Convention Reports',
    variables: 'EPR & Right-to-Repair cohort adoption dates G_r for csdid',
    coverage: 'Global policy registry (CSV / API)',
    linkageKeys: 'iso3, policy_year',
    pipelineStage: 'Stata',
  },
];

export const PIPELINE_SCRIPTS: Record<
  'makefile' | 'python' | 'r' | 'stata',
  { filename: string; language: string; role: string; outputArtifact: string; code: string }
> = {
  makefile: {
    filename: 'Makefile',
    language: 'GNU Make',
    role: 'Zero-Copy Apache Parquet Orchestration',
    outputArtifact: 'data/final/policy_results.parquet',
    code: `# UrbanMine Twin — Reproducible Polyglot Pipeline (Python -> R -> Stata)
# Zero-copy Apache Parquet handoff; avoids brittle reticulate/r2py bridges

.PHONY: all stage1_python stage2_r stage3_stata clean

all: stage1_python stage2_r stage3_stata

stage1_python: data/raw/baci_hs2022.parquet
\t@echo "Stage 1 (Python): Weibull convolution, criticality valuation & GNN leakage"
\tpython3 src/python/01_weibull_gnn.py \\
\t\t--baci data/raw/baci_hs2022.parquet \\
\t\t--unu-keys data/raw/unu_weibull_params.csv \\
\t\t--prosum data/raw/prosum_concentrations.csv \\
\t\t--out-stock data/interim/urban_stock_flow.parquet \\
\t\t--out-gnn data/interim/gnn_leakage_index.parquet

stage2_r: stage1_python
\t@echo "Stage 2 (R): BYM2 spatial-temporal Bayesian informal hub imputation"
\tRscript src/r/02_bym2_imputation.R \\
\t\t--gnn data/interim/gnn_leakage_index.parquet \\
\t\t--gadm data/raw/gadm_v41_epsg6933.gpkg \\
\t\t--out data/processed/panel_epr_ready.parquet

stage3_stata: stage2_r
\t@echo "Stage 3 (Stata): Callaway & Sant'Anna staggered DiD (csdid)"
\tstata-mp -b do src/stata/03_csdid_epr.do

clean:
\trm -rf data/interim/*.parquet data/processed/*.parquet`,
  },
  python: {
    filename: 'src/python/01_weibull_gnn.py',
    language: 'Python 3.11',
    role: 'Weibull Stock-Flow, Criticality Value & Bilateral Trade GNN',
    outputArtifact: 'data/interim/gnn_leakage_index.parquet',
    code: `import duckdb
import polars as pl
import numpy as np
import torch
from torch_geometric.nn import SAGEConv

def weibull_pdf(tau: np.ndarray, beta: float, eta: float) -> np.ndarray:
    """Two-parameter Weibull obsolescence PDF f_i(tau; beta_i, eta_i)."""
    tau = np.maximum(tau, 1e-9)
    return (beta / eta) * (tau / eta) ** (beta - 1.0) * np.exp(-((tau / eta) ** beta))

def convolve_urban_ore_body(inflows: np.ndarray, beta: float, eta: float):
    """Discrete convolution W(t) = sum_{s<t} P(s) * f(t-s) and mass conservation S(t)."""
    T = len(inflows)
    waste = np.zeros(T)
    stock = np.zeros(T)
    ages = np.arange(1, T + 1, dtype=float)
    kernel = weibull_pdf(ages, beta, eta)

    for t in range(T):
        if t > 0:
            waste[t] = np.dot(inflows[:t][::-1], kernel[:t])
        prev_stock = stock[t - 1] if t > 0 else 0.0
        stock[t] = prev_stock + inflows[t] - waste[t]
    return waste, stock

class BilateralTradeGNN(torch.nn.Module):
    """GraphSAGE gravity encoder predicting expected legitimate bilateral EEE trade."""
    def __init__(self, in_dim: int, hidden_dim: int = 64):
        super().__init__()
        self.conv1 = SAGEConv(in_dim, hidden_dim)
        self.conv2 = SAGEConv(hidden_dim, hidden_dim)
        self.edge_head = torch.nn.Sequential(
            torch.nn.Linear(hidden_dim * 2 + 4, 32),
            torch.nn.ReLU(),
            torch.nn.Linear(32, 2),  # predicts log_x_hat and log_sigma
        )

    def forward(self, x, edge_index, edge_attr):
        h = torch.relu(self.conv1(x, edge_index))
        h = self.conv2(h, edge_index)
        src, dst = edge_index
        z_od = torch.cat([h[src], h[dst], edge_attr], dim=-1)
        out = self.edge_head(z_od)
        return out[:, 0], torch.nn.functional.softplus(out[:, 1]) + 0.15

def compute_leakage_anomaly(obs_x: np.ndarray, hat_x: np.ndarray, sigma_od: np.ndarray):
    """Standardized upper-tail residual A_{o->d, t}."""
    z = (np.log1p(obs_x) - np.log1p(hat_x)) / sigma_od
    return np.maximum(0.0, z)`,
  },
  r: {
    filename: 'src/r/02_bym2_imputation.R',
    language: 'R 4.4',
    role: 'BYM2 Spatial-Temporal Bayesian Imputation (INLA / brms)',
    outputArtifact: 'data/processed/panel_epr_ready.parquet',
    code: `library(arrow)
library(sf)
library(spdep)
library(INLA)
library(dplyr)

# 1. Read zero-copy Parquet handoff from Python Stage 1
gnn_df <- read_parquet("data/interim/gnn_leakage_index.parquet")
gadm   <- st_read("data/raw/gadm_v41_epsg6933.gpkg") |> st_transform("EPSG:6933")

# 2. Aggregate inbound transboundary leakage anomaly sum_o A_{o->r,t}
hub_panel <- gnn_df |>
  group_by(dest_iso3, gadm_id, year) |>
  summarise(
    inbound_A = sum(anomaly_index, na.rm = TRUE),
    .groups = "drop"
  ) |>
  left_join(st_drop_geometry(gadm), by = "gadm_id")

# 3. Construct Besag-York-Mollie (BYM2) queen contiguity adjacency graph
nb <- poly2nb(gadm, queen = TRUE)
nb2INLA("data/interim/gadm_adj.graph", nb)

# 4. Hierarchical spatial-temporal log-normal model for unobserved informal processing
formula_bym2 <- log_W_inf ~ 1 + log_gdp_pc + pop_density + port_dist +
  inbound_A +
  f(region_idx, model = "bym2", graph = "data/interim/gadm_adj.graph",
    scale.model = TRUE, hyper = list(
      prec = list(prior = "pc.prec", param = c(1, 0.01)),
      phi  = list(prior = "pc", param = c(0.5, 2/3))
    )) +
  f(year_idx, model = "rw1")

fit_bym2 <- inla(
  formula_bym2,
  family = "gaussian",
  data = hub_panel,
  control.predictor = list(compute = TRUE),
  control.compute = list(dic = TRUE, waic = TRUE, config = TRUE)
)

# 5. Export posterior means & 95% HDI to Parquet for Stata Stage 3
hub_panel$imputed_W_inf <- exp(fit_bym2$summary.fitted.values$mean)
write_parquet(hub_panel, "data/processed/panel_epr_ready.parquet")`,
  },
  stata: {
    filename: 'src/stata/03_csdid_epr.do',
    language: 'Stata 18 MP',
    role: 'Callaway & Sant\'Anna Staggered DiD (csdid) for EPR & Right-to-Repair',
    outputArtifact: 'output/tables/csdid_epr_leakage.tex',
    code: `* Stage 3: Causal Policy Evaluation of EPR & Right-to-Repair Mandates
* Formal identification of domestic recovery gains vs. regulatory waste leakage

clear all
set more off

* Load harmonized Parquet panel via parquet / frame bridge
use "data/processed/panel_epr_ready.dta", clear
encode iso3, gen(region_id)
xtset region_id year

* Outcome 1: Formal domestic collection share theta_{r,formal,t}
csdid theta_formal log_gdp_pc urban_share port_access, ///
    ivar(region_id) time(year) gvar(epr_cohort_year) ///
    method(dripw) notyet wboot reps(999)
estat event, window(-5 6) estore(es_formal)

* Outcome 2: Outbound transboundary leakage index sum_d A_{r->d,t}
* Positive post-treatment ATT formally identifies regulatory waste leakage
csdid outbound_leakage_A log_gdp_pc urban_share port_access, ///
    ivar(region_id) time(year) gvar(epr_cohort_year) ///
    method(dripw) notyet wboot reps(999)
estat event, window(-5 6) estore(es_leakage)

* Subgroup heterogeneity: EPR + Basel Export Enforcement vs. EPR-Only
csdid outbound_leakage_A log_gdp_pc urban_share if basel_enforced == 1, ///
    ivar(region_id) time(year) gvar(epr_cohort_year) method(dripw) notyet
estat simple

* Export LaTeX regression table for manuscript
esttab es_formal es_leakage using "output/tables/csdid_epr_leakage.tex", ///
    replace se(3) b(3) star(* 0.10 ** 0.05 *** 0.01) booktabs`,
  },
};
