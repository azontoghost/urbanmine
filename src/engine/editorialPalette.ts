/**
 * Publication Figure Palette
 * (Nature / Econometrica monograph style — 300 DPI)
 */
export const EDITORIAL_PALETTE = {
  // Canvas & Surfaces
  canvasWhite: '#ffffff',
  alabaster: '#f9f8f4',
  alabasterBorder: '#d6d3cb',

  // Typography & Chrome
  kickerGold: '#9a7332',
  hairlineGold: '#b08d57',
  obsidian: '#0f172a',
  subtitleSlate: '#475569',
  footerSlate: '#64748b',
  spineSlate: '#94a3b8',
  gridSlate: '#e2e8f0',

  // Harmonized Publication Series Colors
  groundTruth: '#0f172a', // Deep Obsidian
  primaryBlue: '#1d4e89', // Royal Prussian Blue
  emeraldTeal: '#0f766e', // Deep Emerald Teal
  burnishedGold: '#b07d2b', // Burnished Gold
  terracotta: '#c86d2d', // Warm Terracotta
  imperialClaret: '#9f1d35', // Imperial Claret
  velvetPlum: '#6b3fa0', // Velvet Plum

  // Spatial Equal Earth Ocean & Graticule
  oceanPearl: '#eef4f8',
  landBase: '#f3f1ec',
  graticule: '#cbd5e1',

  // Sequential Heat / Risk Ramp (on white)
  heatRamp: ['#efeae0', '#e5cca3', '#d99252', '#b5383c', '#7a1632', '#3b0a1c'] as const,
} as const;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Smoothly interpolates across the 6-stop editorial sequential heat ramp:
 * #efeae0 -> #e5cca3 -> #d99252 -> #b5383c -> #7a1632 -> #3b0a1c
 */
export function sampleHeatRamp(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const stops = EDITORIAL_PALETTE.heatRamp;
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const localT = scaled - idx;
  const [r1, g1, b1] = hexToRgb(stops[idx]);
  const [r2, g2, b2] = hexToRgb(stops[idx + 1]);
  const r = Math.round(r1 + (r2 - r1) * localT);
  const g = Math.round(g1 + (g2 - g1) * localT);
  const b = Math.round(b1 + (b2 - b1) * localT);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Exact real-world [longitude, latitude] coordinates for Equal Earth (EPSG:8857) projection
 * and Natural Earth ISO numeric IDs for country choropleth fill
 */
export const CORRIDOR_GEO_COORDS: Record<
  string,
  {
    originLonLat: [number, number];
    destLonLat: [number, number];
    destIsoNumeric: string;
  }
> = {
  'eu-gha-8528': { originLonLat: [4.48, 51.92], destLonLat: [-0.02, 5.64], destIsoNumeric: '288' },
  'eu-nga-8471': { originLonLat: [9.99, 53.55], destLonLat: [3.38, 6.45], destIsoNumeric: '566' },
  'usa-gha-8517': { originLonLat: [-74.17, 40.73], destLonLat: [-0.20, 5.56], destIsoNumeric: '288' },
  'usa-mys-8549': { originLonLat: [-118.24, 33.75], destLonLat: [101.39, 3.00], destIsoNumeric: '458' },
  'eu-pak-8548': { originLonLat: [1.35, 51.96], destLonLat: [67.01, 24.86], destIsoNumeric: '586' },
  'jpn-vnm-8471': { originLonLat: [139.64, 35.44], destLonLat: [106.68, 20.84], destIsoNumeric: '704' },
  'usa-ind-7112': { originLonLat: [-81.09, 32.08], destLonLat: [72.95, 18.95], destIsoNumeric: '356' },
  'jpn-mys-8549': { originLonLat: [135.19, 34.69], destLonLat: [100.33, 5.41], destIsoNumeric: '458' },
  'eu-ind-8517': { originLonLat: [4.40, 51.22], destLonLat: [69.72, 22.84], destIsoNumeric: '356' },
  'usa-mex-8528': { originLonLat: [-99.51, 27.51], destLonLat: [-100.31, 25.69], destIsoNumeric: '484' },
};
