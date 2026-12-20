import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Download, Search } from 'lucide-react';
import { CityUrbanOreRow } from '../engine/types';
import { EDITORIAL_PALETTE } from '../engine/editorialPalette';

interface CityExplorerPanelProps {
  cities: CityUrbanOreRow[];
}

export const CityExplorerPanel: React.FC<CityExplorerPanelProps> = ({ cities }) => {
  const sortedCities = useMemo(
    () => [...cities].sort((a, b) => b.grossMineralValueMUsd - a.grossMineralValueMUsd),
    [cities]
  );

  const defaultPrimary = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const urlCity = params.get('city');
    if (urlCity) {
      const match = sortedCities.find(
        (c) => c.cityName.toLowerCase() === urlCity.toLowerCase()
      );
      if (match) return match.idUcG0;
    }
    const accra = sortedCities.find((c) => c.cityName.toLowerCase().includes('accra'));
    return accra?.idUcG0 ?? sortedCities[0]?.idUcG0 ?? '';
  }, [sortedCities]);

  const defaultPeer = useMemo(() => {
    const london = sortedCities.find((c) => c.cityName.toLowerCase().includes('london'));
    return london?.idUcG0 ?? sortedCities[1]?.idUcG0 ?? sortedCities[0]?.idUcG0 ?? '';
  }, [sortedCities]);

  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(defaultPrimary);
  const [peerId, setPeerId] = useState(defaultPeer);
  const [copiedCityLink, setCopiedCityLink] = useState(false);

  useEffect(() => {
    if (!selectedId && defaultPrimary) setSelectedId(defaultPrimary);
    if (!peerId && defaultPeer) setPeerId(defaultPeer);
  }, [defaultPrimary, defaultPeer, selectedId, peerId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedCities.slice(0, 12);
    return sortedCities
      .filter(
        (c) =>
          c.cityName.toLowerCase().includes(q) ||
          c.countryName.toLowerCase().includes(q) ||
          c.iso3.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [sortedCities, query]);

  const primaryCity = useMemo(
    () => sortedCities.find((c) => c.idUcG0 === selectedId) ?? sortedCities[0],
    [sortedCities, selectedId]
  );
  const peerCity = useMemo(
    () => sortedCities.find((c) => c.idUcG0 === peerId) ?? sortedCities[1] ?? sortedCities[0],
    [sortedCities, peerId]
  );

  const primaryRank = useMemo(() => {
    if (!primaryCity) return 1;
    return sortedCities.findIndex((c) => c.idUcG0 === primaryCity.idUcG0) + 1;
  }, [sortedCities, primaryCity]);

  const handleCopyCityPermalink = async () => {
    if (!primaryCity) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'scorecard');
      url.searchParams.set('city', primaryCity.cityName);
      await navigator.clipboard.writeText(url.toString());
      setCopiedCityLink(true);
      setTimeout(() => setCopiedCityLink(false), 1800);
    } catch {
      setCopiedCityLink(false);
    }
  };

  const handleDownloadCityCard = () => {
    if (!primaryCity) return;
    const W = 1200;
    const H = 630;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#143a52';
    ctx.fillRect(0, 0, W, 10);

    ctx.fillStyle = '#f9f8f4';
    ctx.fillRect(54, 152, W - 108, 355);
    ctx.strokeStyle = '#d6d3cb';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(54, 152, W - 108, 355);

    ctx.fillStyle = EDITORIAL_PALETTE.kickerGold;
    ctx.font = '700 16px "IBM Plex Sans", "Segoe UI", sans-serif';
    ctx.fillText(
      `MY CITY'S URBAN MINE  ·  ${primaryCity.countryName.toUpperCase()} (${primaryCity.iso3})  ·  RANK #${primaryRank}/${sortedCities.length}`,
      54,
      62
    );

    ctx.fillStyle = EDITORIAL_PALETTE.obsidian;
    ctx.font = '700 40px Georgia, serif';
    ctx.fillText(primaryCity.cityName, 54, 114);

    const kpis = [
      {
        label: 'GROSS URBAN ORE',
        val: `$${primaryCity.grossMineralValueMUsd.toFixed(1)}M`,
        sub: `${primaryCity.oreDensityMUsdKm2.toFixed(2)} $M/km²`,
        color: EDITORIAL_PALETTE.emeraldTeal,
      },
      {
        label: 'EXTERNAL TOXICITY',
        val: `-$${primaryCity.toxicityDamageMUsd.toFixed(1)}M`,
        sub: `${primaryCity.formalSharePct.toFixed(1)}% formal capture`,
        color: EDITORIAL_PALETTE.imperialClaret,
      },
      {
        label: 'THERMAL STRESS',
        val: `+${primaryCity.tempAnomaly2024C.toFixed(2)}°C`,
        sub: `${primaryCity.heatDaysGt35c2024} days ≥35°C/yr`,
        color: '#b07d2b',
      },
      {
        label: 'URBAN POPULATION',
        val: `${(primaryCity.pop2025 / 1e6).toFixed(2)}M`,
        sub: `${primaryCity.ewasteKgPerCapita.toFixed(1)} kg/cap e-waste`,
        color: EDITORIAL_PALETTE.primaryBlue,
      },
    ];

    kpis.forEach((k, idx) => {
      const x = 82 + idx * 265;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x, 195, 240, 250);
      ctx.strokeStyle = '#e5dfd5';
      ctx.strokeRect(x, 195, 240, 250);

      ctx.fillStyle = k.color;
      ctx.fillRect(x, 195, 240, 6);

      ctx.fillStyle = '#57534e';
      ctx.font = '700 12px "IBM Plex Sans", sans-serif';
      ctx.fillText(k.label, x + 18, 240);

      ctx.fillStyle = '#1c1917';
      ctx.font = '700 30px Georgia, serif';
      ctx.fillText(k.val, x + 18, 305);

      ctx.fillStyle = '#57534e';
      ctx.font = '500 14px "IBM Plex Sans", sans-serif';
      ctx.fillText(k.sub, x + 18, 355);
    });

    ctx.fillStyle = '#57534e';
    ctx.font = '500 13px "IBM Plex Sans", sans-serif';
    ctx.fillText(
      'Source: UrbanMine Twin · JRC GHS-UCDB R2024A + CEPII BACI V202601 + NASA POWER + 54-UNU Weibull Model',
      54,
      565
    );

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `urbanmine_city_${primaryCity.cityName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.png`;
    a.click();
  };

  if (!primaryCity || !peerCity) return null;

  return (
    <div className="p-5 bg-white dark:bg-[#161616] border border-[#cfc8be] dark:border-[#2a2a2a] rounded-md space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#9c6f19] dark:text-[#d4a84f]">
            My City&apos;s Urban Mine &amp; Side-by-Side Comparator ({sortedCities.length} Global Cities)
          </p>
          <h3 className="text-base font-serif font-bold text-[#1c1917] dark:text-[#f5f5f4]">
            Search Any Metropolitan Centre &amp; Download Shareable City Card
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCityPermalink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#cfc8be] dark:border-[#333] text-[#1c1917] dark:text-[#f5f5f4] hover:bg-[#f5f2ec] dark:hover:bg-[#242424]"
          >
            {copiedCityLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedCityLink ? 'City Link Copied' : 'Copy City Link'}
          </button>
          <button
            type="button"
            onClick={handleDownloadCityCard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#143a52] text-white hover:bg-[#1c4e6d]"
          >
            <Download className="w-3.5 h-3.5" /> Download City Card (PNG)
          </button>
        </div>
      </div>

      {/* Search bar + quick city pills */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#78716c]" />
          <input
            id="city-mine-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any of 323 cities (press / anywhere) — e.g. Accra, London, Delhi, Lagos, Tokyo..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded border border-[#cfc8be] dark:border-[#333] bg-[#f9f8f4] dark:bg-[#1e1e1e] text-[#1c1917] dark:text-[#f5f5f4] focus:outline-none focus:ring-1 focus:ring-[#143a52]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {filtered.map((c) => (
            <button
              key={c.idUcG0}
              type="button"
              onClick={() => setSelectedId(c.idUcG0)}
              className={`px-2 py-1 text-[11px] rounded border transition-colors ${
                c.idUcG0 === primaryCity.idUcG0
                  ? 'bg-[#143a52] text-white border-[#143a52]'
                  : 'bg-[#f9f8f4] dark:bg-[#1e1e1e] text-[#44403c] dark:text-[#d6d3d1] border-[#dfd9cf] dark:border-[#303030] hover:border-[#143a52]'
              }`}
            >
              {c.cityName} ({c.iso3})
            </button>
          ))}
        </div>
      </div>

      {/* Equal-height side-by-side city comparator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {[
          { label: 'PRIMARY CITY', city: primaryCity, isPeer: false },
          { label: 'BENCHMARK PEER CITY', city: peerCity, isPeer: true },
        ].map(({ label, city, isPeer }) => (
          <div
            key={label}
            className="h-full flex flex-col justify-between p-4 rounded border border-[#e5dfd5] dark:border-[#2c2c2c] bg-[#f9f8f4] dark:bg-[#1c1c1c] space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-mono font-bold tracking-wider text-[#9c6f19] dark:text-[#d4a84f]">
                  {label} {city.isInformalHub === 1 ? '· INFORMAL HUB' : ''}
                </span>
                <h4 className="text-base font-serif font-bold text-[#1c1917] dark:text-[#f5f5f4]">
                  {city.cityName}, {city.countryName}
                </h4>
              </div>
              {isPeer ? (
                <select
                  aria-label="Select peer comparison city"
                  value={peerId}
                  onChange={(e) => setPeerId(e.target.value)}
                  className="text-xs px-2 py-1 rounded border border-[#cfc8be] dark:border-[#333] bg-white dark:bg-[#141414] text-[#1c1917] dark:text-[#f5f5f4]"
                >
                  {sortedCities.map((c) => (
                    <option key={c.idUcG0} value={c.idUcG0}>
                      {c.cityName} ({c.iso3})
                    </option>
                  ))}
                </select>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-[#143a52]/10 text-[#143a52] dark:text-[#7dd3fc]">
                  <ArrowLeftRight className="w-3 h-3" /> Rank #{primaryRank}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2 rounded bg-white dark:bg-[#141414] border border-[#e8e2d8] dark:border-[#2a2a2a]">
                <div className="text-[10px] text-[#78716c]">Gross Ore</div>
                <div className="font-mono font-bold text-[#0f766e] dark:text-[#5eead4]">
                  ${city.grossMineralValueMUsd.toFixed(1)}M
                </div>
              </div>
              <div className="p-2 rounded bg-white dark:bg-[#141414] border border-[#e8e2d8] dark:border-[#2a2a2a]">
                <div className="text-[10px] text-[#78716c]">Toxic Cost</div>
                <div className="font-mono font-bold text-[#9b2c2c] dark:text-[#fca5a5]">
                  -${city.toxicityDamageMUsd.toFixed(1)}M
                </div>
              </div>
              <div className="p-2 rounded bg-white dark:bg-[#141414] border border-[#e8e2d8] dark:border-[#2a2a2a]">
                <div className="text-[10px] text-[#78716c]">Formal Share</div>
                <div className="font-mono font-bold text-[#1c1917] dark:text-[#f5f5f4]">
                  {city.formalSharePct.toFixed(1)}%
                </div>
              </div>
              <div className="p-2 rounded bg-white dark:bg-[#141414] border border-[#e8e2d8] dark:border-[#2a2a2a]">
                <div className="text-[10px] text-[#78716c]">Heat Days ≥35°C</div>
                <div className="font-mono font-bold text-[#b45309] dark:text-[#fcd34d]">
                  {city.heatDaysGt35c2024} d/yr
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
