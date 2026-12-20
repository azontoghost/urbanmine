"""Stage 1: Dynamic Weibull Stock-Flow Urban Ore Body (Full 54 UNITAR UNU-KEYS),
Criticality-Toxicity Valuation, and 5,000-Draw Cholesky Monte Carlo Simulation.
"""

from __future__ import annotations

import json

import numpy as np
import pandas as pd

from common import (
    CRITICAL_MINERALS_SPEC,
    HAZARDOUS_SUBSTANCES_SPEC,
    HEADLINE_REGION_PROFILES,
    PROCESSED_DIR,
    STAGING_DIR,
    UNU_KEYS_54,
    ensure_dirs,
    write_table,
)

SPINUP_START = 1985
OUTPUT_START = 2010
END_YEAR = 2035
FOCAL_YEAR = 2026
MC_DRAWS = 5000

# Normalization factor so 54-category aggregate matches calibrated EU-27 ~10.2 Mt/yr POM scale
SCALE_54_NORM = 0.88


def weibull_pdf(tau: np.ndarray, beta: float, eta: float) -> np.ndarray:
    """Two-parameter Weibull PDF f_i(tau; beta_i, eta_i) for tau >= 0."""
    out = np.zeros_like(tau, dtype=float)
    pos = tau > 0
    ratio = tau[pos] / eta
    out[pos] = (beta / eta) * (ratio ** (beta - 1.0)) * np.exp(-(ratio ** beta))
    return out


def compute_region_stock_flow(
    region_iso3: str,
    scale_factor: float,
    theta_formal: float,
    macro_growth_adj: float = 1.0,
    include_unu54_focal: bool = False,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Compute exact discrete Weibull convolution W_{i,r}(t), mass-conserving S_{i,r}(t),
    and criticality- & toxicity-weighted net social value V_{r,t} across all 54 UNU-KEYS.
    """
    years = np.arange(SPINUP_START, END_YEAR + 1)
    n_years = len(years)
    theta_f = float(np.clip(theta_formal, 0.0, 1.0))
    theta_i = 1.0 - theta_f

    minerals = CRITICAL_MINERALS_SPEC
    toxins = HAZARDOUS_SUBSTANCES_SPEC

    cat_inflows: dict[str, np.ndarray] = {}
    cat_waste: dict[str, np.ndarray] = {}
    cat_stock: dict[str, np.ndarray] = {}

    for cat in UNU_KEYS_54:
        unu = cat["unu_key"]
        beta = float(cat["beta"])
        eta = float(cat["eta"])
        g = float(cat["annual_growth_rate"]) * macro_growth_adj

        ages = np.arange(0, n_years, dtype=float)
        kernel = weibull_pdf(ages, beta, eta)
        inflows = np.zeros(n_years, dtype=float)
        waste = np.zeros(n_years, dtype=float)
        stock = np.zeros(n_years, dtype=float)

        for t_idx, yr in enumerate(years):
            rel = yr - 2010
            eff_rate = g if yr >= 2005 else g * 0.7
            base_kt = float(cat["base_inflow_kt"]) * SCALE_54_NORM
            inflows[t_idx] = max(0.02, base_kt * scale_factor * ((1.0 + eff_rate) ** rel))

            if t_idx > 0:
                w_val = float(np.dot(inflows[:t_idx], kernel[1 : t_idx + 1][::-1]))
            else:
                w_val = 0.0
            prev_s = stock[t_idx - 1] if t_idx > 0 else 0.0
            w_val = min(w_val, prev_s + inflows[t_idx])
            waste[t_idx] = w_val
            stock[t_idx] = prev_s + inflows[t_idx] - w_val

        cat_inflows[unu] = inflows
        cat_waste[unu] = waste
        cat_stock[unu] = stock

    sf_rows: list[dict] = []
    min_rows: list[dict] = []
    unu54_rows: list[dict] = []

    focal_keys = {"0306", "0303", "0309", "0407", "0108", "0502"}

    for t_idx, yr in enumerate(years):
        if yr < OUTPUT_START:
            continue

        inflow_kt = 0.0
        waste_kt = 0.0
        stock_kt = 0.0
        gross_m_usd = 0.0
        tox_dmg_m_usd = 0.0
        by_cat: dict[str, float] = {f"waste_kt_{k}": 0.0 for k in focal_keys}

        m_rec_formal = {m["symbol"]: 0.0 for m in minerals}
        m_rec_informal = {m["symbol"]: 0.0 for m in minerals}
        t_leak_formal = {h["symbol"]: 0.0 for h in toxins}
        t_leak_informal = {h["symbol"]: 0.0 for h in toxins}

        for cat in UNU_KEYS_54:
            unu = cat["unu_key"]
            p_kt = float(cat_inflows[unu][t_idx])
            w_kt = float(cat_waste[unu][t_idx])
            s_kt = float(cat_stock[unu][t_idx])
            inflow_kt += p_kt
            waste_kt += w_kt
            stock_kt += s_kt
            if unu in focal_keys:
                by_cat[f"waste_kt_{unu}"] = w_kt

            w_tonnes = w_kt * 1000.0
            cat_gross = 0.0
            cat_tox = 0.0

            for m in minerals:
                sym = m["symbol"]
                conc = float(cat[sym])
                rf_t = theta_f * w_tonnes * conc * float(m["yield_formal"]) / 1000.0
                ri_t = theta_i * w_tonnes * conc * float(m["yield_informal"]) / 1000.0
                m_rec_formal[sym] += rf_t
                m_rec_informal[sym] += ri_t
                val_m = (rf_t + ri_t) * float(m["spot_price_usd_kg"]) * float(m["criticality_weight"]) / 1000.0
                gross_m_usd += val_m
                cat_gross += val_m

            for h in toxins:
                sym = h["symbol"]
                conc = float(cat[sym])
                lf_t = theta_f * w_tonnes * conc * (1.0 - float(h["containment_formal"])) / 1000.0
                li_t = theta_i * w_tonnes * conc * (1.0 - float(h["containment_informal"])) / 1000.0
                t_leak_formal[sym] += lf_t
                t_leak_informal[sym] += li_t
                dmg_h = (lf_t + li_t) * float(h["shadow_damage_usd_kg"]) / 1000.0
                tox_dmg_m_usd += dmg_h
                cat_tox += dmg_h

            if include_unu54_focal and yr == FOCAL_YEAR:
                unu54_rows.append(
                    {
                        "region_iso3": region_iso3,
                        "year": int(yr),
                        "unu_key": unu,
                        "hs6": cat["hs6"],
                        "eu6_cat": cat["eu6_cat"],
                        "name": cat["name"],
                        "beta": float(cat["beta"]),
                        "eta": float(cat["eta"]),
                        "inflow_kt": p_kt,
                        "waste_gen_kt": w_kt,
                        "active_stock_kt": s_kt,
                        "gross_mineral_value_musd": cat_gross,
                        "toxicity_damage_musd": cat_tox,
                        "net_social_value_musd": cat_gross - cat_tox,
                    }
                )

        sf_rows.append(
            {
                "region_iso3": region_iso3,
                "year": int(yr),
                "inflow_kt": inflow_kt,
                "waste_gen_kt": waste_kt,
                "active_stock_kt": stock_kt,
                "formal_waste_kt": waste_kt * theta_f,
                "informal_waste_kt": waste_kt * theta_i,
                "gross_mineral_value_musd": gross_m_usd,
                "toxicity_damage_musd": tox_dmg_m_usd,
                "net_social_value_musd": gross_m_usd - tox_dmg_m_usd,
                **by_cat,
            }
        )

        if yr == FOCAL_YEAR:
            for m in minerals:
                sym = m["symbol"]
                rec_tot = m_rec_formal[sym] + m_rec_informal[sym]
                spot_val = rec_tot * float(m["spot_price_usd_kg"]) / 1000.0
                min_rows.append(
                    {
                        "region_iso3": region_iso3,
                        "year": int(yr),
                        "kind": "mineral",
                        "symbol": sym,
                        "name": m["name"],
                        "formal_tonnes": m_rec_formal[sym],
                        "informal_tonnes": m_rec_informal[sym],
                        "spot_value_musd": spot_val,
                        "weighted_value_musd": spot_val * float(m["criticality_weight"]),
                        "criticality_weight": float(m["criticality_weight"]),
                        "containment_gap_pct": np.nan,
                    }
                )
            for h in toxins:
                sym = h["symbol"]
                leak_tot = t_leak_formal[sym] + t_leak_informal[sym]
                dmg = leak_tot * float(h["shadow_damage_usd_kg"]) / 1000.0
                min_rows.append(
                    {
                        "region_iso3": region_iso3,
                        "year": int(yr),
                        "kind": "toxin",
                        "symbol": sym,
                        "name": h["name"],
                        "formal_tonnes": t_leak_formal[sym],
                        "informal_tonnes": t_leak_informal[sym],
                        "spot_value_musd": dmg,
                        "weighted_value_musd": -dmg,
                        "criticality_weight": np.nan,
                        "containment_gap_pct": (float(h["containment_formal"]) - float(h["containment_informal"])) * 100.0,
                    }
                )

    return pd.DataFrame(sf_rows), pd.DataFrame(min_rows), pd.DataFrame(unu54_rows)


def run_correlated_monte_carlo(
    region_iso3: str,
    focal_minerals_df: pd.DataFrame,
    focal_tox_damage_musd: float,
    seed: int = 2026,
    draws: int = MC_DRAWS,
) -> dict:
    """5,000-draw Cholesky-correlated log-normal price simulation for Net Social Value V_{r,t}."""
    rng = np.random.default_rng(seed)
    symbols = [m["symbol"] for m in CRITICAL_MINERALS_SPEC]
    sigmas = np.array([float(m["volatility_sigma"]) for m in CRITICAL_MINERALS_SPEC])
    corr = np.array(
        [
            [1.00, 0.62, 0.18, 0.14, 0.20, 0.32],
            [0.62, 1.00, 0.25, 0.20, 0.28, 0.42],
            [0.18, 0.25, 1.00, 0.72, 0.45, 0.48],
            [0.14, 0.20, 0.72, 1.00, 0.41, 0.39],
            [0.20, 0.28, 0.45, 0.41, 1.00, 0.56],
            [0.32, 0.42, 0.48, 0.39, 0.56, 1.00],
        ]
    )
    chol = np.linalg.cholesky(corr)
    z = rng.standard_normal((draws, len(symbols))) @ chol.T
    mult = np.exp(-0.5 * (sigmas ** 2) + z * sigmas)

    base_vals = np.array(
        [
            float(
                focal_minerals_df.loc[
                    focal_minerals_df["symbol"] == sym, "weighted_value_musd"
                ].iloc[0]
            )
            for sym in symbols
        ]
    )
    gross_draws = mult @ base_vals
    net_draws = gross_draws - focal_tox_damage_musd

    counts, edges = np.histogram(net_draws, bins=24)
    hist_bins = [
        {"bin_mid": float(0.5 * (edges[i] + edges[i + 1])), "count": int(counts[i])}
        for i in range(len(counts))
    ]
    return {
        "region_iso3": region_iso3,
        "year": FOCAL_YEAR,
        "draws": draws,
        "mean_musd": float(np.mean(net_draws)),
        "sd_musd": float(np.std(net_draws, ddof=1)),
        "p05_musd": float(np.percentile(net_draws, 5)),
        "p25_musd": float(np.percentile(net_draws, 25)),
        "p50_musd": float(np.percentile(net_draws, 50)),
        "p75_musd": float(np.percentile(net_draws, 75)),
        "p95_musd": float(np.percentile(net_draws, 95)),
        "histogram_json": json.dumps(hist_bins),
    }


def build_city_urban_ore_panel(
    sf_out: pd.DataFrame, macro_df: pd.DataFrame
) -> pd.DataFrame:
    """Stage 1B: Downscale national 54-UNU Weibull urban ore bodies onto JRC GHS-UCDB
    R2024A global urban centres, joining live Copernicus ERA5-Land thermal metrics.
    """
    cities_p = STAGING_DIR / "ghs_ucdb_global_cities.parquet"
    if not cities_p.exists():
        return pd.DataFrame()

    cities = pd.read_parquet(cities_p).copy()
    sf_2026 = sf_out[sf_out["year"] == FOCAL_YEAR].set_index("region_iso3")
    # Build EU27 fallback share ratios for EU member countries vs standalone countries
    macro_24 = macro_df[macro_df["year"] == 2024].set_index("iso3")

    # Join live ERA5-Land 2024 city climate metrics where available, else country primary city climate
    clim_p = STAGING_DIR / "city_climate_panel.parquet"
    clim_by_city: dict[str, tuple[float, int, float]] = {}
    clim_by_iso: dict[str, tuple[float, int, float]] = {}
    if clim_p.exists():
        clim_df = pd.read_parquet(clim_p)
        c24 = clim_df[clim_df["year"] == 2024]
        for _, r in c24.iterrows():
            tup = (
                float(r["temp_anomaly_c"]),
                int(r["heat_days_gt35c"]),
                float(r["temp_mean_c"]),
            )
            clim_by_city[str(r["id_uc_g0"])] = tup
            clim_by_iso.setdefault(str(r["iso3"]), tup)

    rows: list[dict] = []
    for iso3, grp in cities.groupby("iso3"):
        if iso3 not in sf_2026.index or iso3 not in macro_24.index:
            continue
        sf_c = sf_2026.loc[iso3]
        mac_c = macro_24.loc[iso3]
        urb_pct = float(mac_c["urban_pct"])
        nat_pop = float(mac_c["population"])
        nat_urb_pop = max(1.0, nat_pop * (urb_pct / 100.0))

        # Empirical economic-demographic city allocation weights
        raw_w = (np.maximum(1.0, grp["gdp_ppp_musd"].values) ** 0.65) * (
            np.maximum(1.0, grp["pop_2025"].values) ** 0.35
        )
        sum_w = max(1e-9, float(np.sum(raw_w)))
        ucdb_pop_sum = float(grp["pop_2025"].sum())

        urban_waste_share = float(np.clip(0.55 + 0.45 * (urb_pct / 100.0), 0.55, 0.98))
        city_coverage = float(np.clip(ucdb_pop_sum / nat_urb_pop, 0.08, 0.95))

        for idx_pos, (_, cr) in enumerate(grp.iterrows()):
            alloc_share = urban_waste_share * city_coverage * (float(raw_w[idx_pos]) / sum_w)
            waste_kt = float(sf_c["waste_gen_kt"]) * alloc_share
            stock_kt = float(sf_c["active_stock_kt"]) * alloc_share
            gross_musd = float(sf_c["gross_mineral_value_musd"]) * alloc_share
            tox_musd = float(sf_c["toxicity_damage_musd"]) * alloc_share
            net_musd = gross_musd - tox_musd

            area_km2 = max(1.0, float(cr["area_km2"]))
            pop25 = max(1.0, float(cr["pop_2025"]))
            cid = str(cr["id_uc_g0"])
            if cid in clim_by_city:
                t_anom, heat_d, t_mean = clim_by_city[cid]
                clim_match = "exact_city_era5_land"
            elif iso3 in clim_by_iso:
                t_anom, heat_d, t_mean = clim_by_iso[iso3]
                clim_match = "nearest_country_city_era5_land"
            else:
                t_anom, heat_d, t_mean = (1.15, 12, 16.0)
                clim_match = "climatology_fallback"

            rows.append(
                {
                    "id_uc_g0": cid,
                    "city_name": str(cr["city_name"]),
                    "iso3": str(iso3),
                    "country_name": str(cr["country_name"]),
                    "region_group": str(cr["region_group"]),
                    "year": FOCAL_YEAR,
                    "lon": round(float(cr["lon"]), 4),
                    "lat": round(float(cr["lat"]), 4),
                    "area_km2": round(area_km2, 1),
                    "pop_2025": round(pop25, 0),
                    "gdp_ppp_musd": round(float(cr["gdp_ppp_musd"]), 2),
                    "urban_hdi_2020": round(float(cr.get("urban_hdi_2020", 0.72)), 3),
                    "is_coastal": int(cr["is_coastal"]),
                    "is_informal_hub": int(cr["is_informal_hub"]),
                    "matched_hub_gadm_id": str(cr.get("matched_hub_gadm_id", "")),
                    "formal_share": float(mac_c["formal_collection_share"]),
                    "alloc_share_pct": round(alloc_share * 100.0, 3),
                    "waste_gen_kt": round(waste_kt, 3),
                    "active_stock_kt": round(stock_kt, 3),
                    "gross_mineral_value_musd": round(gross_musd, 3),
                    "toxicity_damage_musd": round(tox_musd, 3),
                    "net_social_value_musd": round(net_musd, 3),
                    "ore_density_musd_km2": round(gross_musd / area_km2, 4),
                    "toxicity_usd_per_km2": round((tox_musd * 1e6) / area_km2, 1),
                    "net_value_usd_per_capita": round((net_musd * 1e6) / pop25, 2),
                    "ewaste_kg_per_capita": round((waste_kt * 1e6) / pop25, 2),
                    "temp_mean_2024_c": round(t_mean, 2),
                    "temp_anomaly_2024_c": round(t_anom, 3),
                    "heat_days_gt35c_2024": int(heat_d),
                    "climate_match_type": clim_match,
                    "data_source": "jrc_ghs_ucdb_r2024a_plus_weibull_unu54",
                }
            )

    out_df = pd.DataFrame(rows).sort_values("net_social_value_musd", ascending=False).reset_index(drop=True)
    return out_df


def main() -> None:
    ensure_dirs()
    macro_df = pd.read_parquet(STAGING_DIR / "country_macro_panel.parquet")
    latest_macro = macro_df[macro_df["year"] == 2023].set_index("iso3")

    all_sf: list[pd.DataFrame] = []
    all_mt: list[pd.DataFrame] = []
    all_unu54: list[pd.DataFrame] = []
    mc_rows: list[dict] = []

    for reg in HEADLINE_REGION_PROFILES:
        iso3 = reg["iso3"]
        scale = float(reg["scale_factor"])
        theta_f = float(reg["default_formal_share"])
        growth_adj = 1.0
        if iso3 in latest_macro.index:
            gdp_pc = float(latest_macro.loc[iso3, "gdp_per_capita_usd"])
            growth_adj = float(np.clip(0.95 + 0.05 * np.log1p(gdp_pc) / np.log1p(reg["gdp_per_capita"]), 0.90, 1.12))

        sf_df, mt_df, u54_df = compute_region_stock_flow(
            iso3, scale, theta_f, growth_adj, include_unu54_focal=True
        )
        all_sf.append(sf_df)
        all_mt.append(mt_df)
        all_unu54.append(u54_df)

        focal_row = sf_df[sf_df["year"] == FOCAL_YEAR].iloc[0]
        focal_mins = mt_df[mt_df["kind"] == "mineral"]
        mc = run_correlated_monte_carlo(
            iso3, focal_mins, float(focal_row["toxicity_damage_musd"]), seed=2026
        )
        mc_rows.append(mc)

    for iso3, grp in macro_df.groupby("iso3"):
        if iso3 in {r["iso3"] for r in HEADLINE_REGION_PROFILES}:
            continue
        row0 = grp.iloc[0]
        sf_c, mt_c, _ = compute_region_stock_flow(
            str(iso3), float(row0["scale_factor"]), float(row0["formal_collection_share"])
        )
        all_sf.append(sf_c)
        all_mt.append(mt_c)

    sf_out = pd.concat(all_sf, ignore_index=True)
    mt_out = pd.concat(all_mt, ignore_index=True)
    u54_out = pd.concat(all_unu54, ignore_index=True)
    mc_out = pd.DataFrame(mc_rows)

    for iso3, g in sf_out.groupby("region_iso3"):
        g = g.sort_values("year")
        ds = g["active_stock_kt"].diff().iloc[1:]
        net_flow = (g["inflow_kt"] - g["waste_gen_kt"]).iloc[1:]
        max_err = float(np.max(np.abs(ds.values - net_flow.values)))
        assert max_err < 1e-8, f"Mass conservation violated for {iso3}: {max_err}"

    write_table(sf_out, PROCESSED_DIR / "weibull_stock_flow.parquet", write_csv=True)
    write_table(mt_out, PROCESSED_DIR / "mineral_toxin_breakdown.parquet", write_csv=True)
    write_table(u54_out, PROCESSED_DIR / "weibull_unu54_breakdown.parquet", write_csv=True)
    write_table(mc_out, PROCESSED_DIR / "monte_carlo_summary.parquet", write_csv=True)

    city_df = build_city_urban_ore_panel(sf_out, macro_df)
    if not city_df.empty:
        write_table(city_df, PROCESSED_DIR / "city_urban_ore_panel.parquet", write_csv=True)

    print(
        f"[Stage 1] 54-UNU Weibull stock-flow ({len(sf_out)} rows), UNU-54 focal ({len(u54_out)} rows), "
        f"mineral/toxin ({len(mt_out)} rows), Monte Carlo ({len(mc_out)} regions x {MC_DRAWS} draws), "
        f"GHS-UCDB city ore panel ({len(city_df)} cities) complete."
    )


if __name__ == "__main__":
    main()
