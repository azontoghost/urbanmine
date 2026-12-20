"""Stage 4 (Python): City-Scale Environmental-Justice Inequality, Downscaling
Elasticity Sensitivity, and Stata 17 MP Spatial Econometric Panel (N = 323 Cities).
"""

from __future__ import annotations

import json
from typing import Any

import numpy as np
import pandas as pd
from scipy.stats import pearsonr, spearmanr

from common import (
    COUNTRY_PANEL_SPEC,
    PROCESSED_DIR,
    STAGING_DIR,
    ensure_dirs,
    write_table,
)


def weighted_concentration(values: np.ndarray, pop: np.ndarray, rank_by: np.ndarray) -> tuple[float, np.ndarray, np.ndarray]:
    """Compute population-weighted Gini / Concentration Index and 51-point Lorenz curve."""
    order = np.argsort(rank_by, kind="mergesort")
    v = np.maximum(0.0, values[order])
    p = np.maximum(1.0, pop[order])
    w = p / np.sum(p)
    s = v / max(1e-12, float(np.sum(v)))

    cum_p = np.concatenate([[0.0], np.cumsum(w)])
    cum_s = np.concatenate([[0.0], np.cumsum(s)])
    # Trapezoidal area under curve; Concentration Index = 1 - 2 * Area
    area = float(np.sum(0.5 * (cum_s[:-1] + cum_s[1:]) * w))
    index_val = 1.0 - 2.0 * area

    grid = np.linspace(0.0, 1.0, 51)
    interp_s = np.interp(grid, cum_p, cum_s)
    return index_val, grid, interp_s


def main() -> None:
    ensure_dirs()
    city_df = pd.read_parquet(PROCESSED_DIR / "city_urban_ore_panel.parquet").copy()
    macro_df = pd.read_parquet(STAGING_DIR / "country_macro_panel.parquet")
    sf_df = pd.read_parquet(PROCESSED_DIR / "weibull_stock_flow.parquet")
    anom_df = pd.read_parquet(PROCESSED_DIR / "trade_gnn_anomalies.parquet")

    # 1. Environmental-Justice Inequality: Formal Critical-Mineral Wealth vs. Informal Toxic-Heat Burden
    pop = city_df["pop_2025"].values.astype(float)
    gdp_pc_ppp = (city_df["gdp_ppp_musd"].values * 1e6) / np.maximum(1.0, pop)
    city_df["gdp_per_capita_ppp"] = gdp_pc_ppp

    formal_ore_musd = city_df["gross_mineral_value_musd"].values * (city_df["formal_share"].values)
    # Heat-amplified informal toxic burden (captures open-burn volatilization under thermal stress)
    informal_tox_burden_musd = city_df["toxicity_damage_musd"].values * (
        1.0 + 0.14 * np.maximum(0.0, city_df["temp_anomaly_2024_c"].values)
    )

    gini_formal_ore, grid_p, lorenz_ore = weighted_concentration(
        formal_ore_musd, pop, formal_ore_musd / np.maximum(1.0, pop)
    )
    gini_inf_tox, _, lorenz_tox = weighted_concentration(
        informal_tox_burden_musd, pop, informal_tox_burden_musd / np.maximum(1.0, pop)
    )
    conc_formal_ore, _, conc_curve_ore = weighted_concentration(formal_ore_musd, pop, gdp_pc_ppp)
    conc_inf_tox, _, conc_curve_tox = weighted_concentration(informal_tox_burden_musd, pop, gdp_pc_ppp)

    lorenz_df = pd.DataFrame(
        {
            "cum_pop_share": np.round(grid_p, 4),
            "lorenz_formal_ore_share": np.round(lorenz_ore, 5),
            "lorenz_informal_tox_share": np.round(lorenz_tox, 5),
            "conc_income_formal_ore_share": np.round(conc_curve_ore, 5),
            "conc_income_informal_tox_share": np.round(conc_curve_tox, 5),
        }
    )
    write_table(lorenz_df, PROCESSED_DIR / "city_lorenz_curves.parquet", write_csv=True)

    # Top-20% vs Bottom-20% income-ranked city shares
    bottom20_ore_pct = float(np.interp(0.20, grid_p, conc_curve_ore) * 100.0)
    top20_ore_pct = float((1.0 - np.interp(0.80, grid_p, conc_curve_ore)) * 100.0)
    bottom20_tox_pct = float(np.interp(0.20, grid_p, conc_curve_tox) * 100.0)
    top20_tox_pct = float((1.0 - np.interp(0.80, grid_p, conc_curve_tox)) * 100.0)

    ineq_summary = {
        "n_cities": int(len(city_df)),
        "total_urban_pop_2025_m": round(float(pop.sum() / 1e6), 2),
        "total_gross_ore_musd": round(float(city_df["gross_mineral_value_musd"].sum()), 1),
        "total_formal_ore_musd": round(float(formal_ore_musd.sum()), 1),
        "total_toxicity_damage_musd": round(float(city_df["toxicity_damage_musd"].sum()), 1),
        "gini_formal_ore_wealth": round(gini_formal_ore, 4),
        "gini_informal_tox_burden": round(gini_inf_tox, 4),
        "conc_idx_formal_ore": round(conc_formal_ore, 4),
        "conc_idx_informal_tox": round(conc_inf_tox, 4),
        "bottom20_income_formal_ore_pct": round(bottom20_ore_pct, 2),
        "top20_income_formal_ore_pct": round(top20_ore_pct, 2),
        "bottom20_income_tox_burden_pct": round(bottom20_tox_pct, 2),
        "top20_income_tox_burden_pct": round(top20_tox_pct, 2),
    }
    (PROCESSED_DIR / "city_inequality_summary.json").write_text(
        json.dumps(ineq_summary, indent=2), encoding="utf-8"
    )

    # 2. Downscaling Elasticity Sensitivity Analysis (alpha in {0.00, 0.35, 0.65, 1.00})
    sf_2026 = sf_df[sf_df["year"] == 2026].set_index("region_iso3")
    mac_24 = macro_df[macro_df["year"] == 2024].set_index("iso3")

    base_ore = city_df["ore_density_musd_km2"].values
    base_ranks = pd.Series(base_ore).rank(ascending=False).values
    base_top25 = set(city_df.sort_values("ore_density_musd_km2", ascending=False).head(25)["id_uc_g0"].astype(str))

    sens_rows: list[dict[str, Any]] = []
    for alpha in [0.00, 0.35, 0.65, 1.00]:
        alt_dens = np.zeros(len(city_df), dtype=float)
        for iso3, idx_list in city_df.groupby("iso3").groups.items():
            idx_arr = np.array(list(idx_list))
            g = city_df.loc[idx_arr]
            urb_pct = float(mac_24.loc[iso3, "urban_pct"])
            nat_urb_pop = max(1.0, float(mac_24.loc[iso3, "population"]) * (urb_pct / 100.0))
            ucdb_pop_sum = float(g["pop_2025"].sum())
            urban_share = float(np.clip(0.55 + 0.45 * (urb_pct / 100.0), 0.55, 0.98))
            coverage = float(np.clip(ucdb_pop_sum / nat_urb_pop, 0.08, 0.95))

            raw_w = (np.maximum(1.0, g["gdp_ppp_musd"].values) ** alpha) * (
                np.maximum(1.0, g["pop_2025"].values) ** (1.0 - alpha)
            )
            alloc = urban_share * coverage * (raw_w / max(1e-9, float(raw_w.sum())))
            gross_m = float(sf_2026.loc[iso3, "gross_mineral_value_musd"]) * alloc
            alt_dens[idx_arr] = gross_m / np.maximum(1.0, g["area_km2"].values)

        sp_r, _ = spearmanr(base_ore, alt_dens)
        pe_r, _ = pearsonr(np.log1p(base_ore), np.log1p(alt_dens))
        alt_ranks = pd.Series(alt_dens).rank(ascending=False).values
        med_shift = float(np.median(np.abs(base_ranks - alt_ranks)))
        alt_top25 = set(
            city_df.assign(_alt=alt_dens).sort_values("_alt", ascending=False).head(25)["id_uc_g0"].astype(str)
        )
        overlap_pct = 100.0 * len(base_top25 & alt_top25) / 25.0
        label = (
            "Pure Population (alpha=0.00)"
            if alpha == 0.0
            else "GDP-Population Baseline (alpha=0.65)"
            if alpha == 0.65
            else "Pure GDP PPP (alpha=1.00)"
            if alpha == 1.0
            else f"Blended (alpha={alpha:.2f})"
        )
        sens_rows.append(
            {
                "alpha_gdp": alpha,
                "specification": label,
                "spearman_r": round(float(sp_r), 4),
                "pearson_log_r": round(float(pe_r), 4),
                "top25_overlap_pct": round(overlap_pct, 1),
                "median_rank_shift": round(med_shift, 1),
                "is_baseline": int(abs(alpha - 0.65) < 1e-6),
            }
        )

    sens_df = pd.DataFrame(sens_rows)
    write_table(sens_df, PROCESSED_DIR / "city_downscaling_sensitivity.parquet", write_csv=True)

    # 3. Prepare N = 323 City Econometric Cross-Section for Stata 17 MP
    inb_24 = (
        anom_df[anom_df["year"] == 2024]
        .groupby("dest_iso3", as_index=False)["anomaly_index"]
        .mean()
        .rename(columns={"dest_iso3": "iso3", "anomaly_index": "inbound_leakage_sigma"})
    )
    mac_24_df = mac_24.reset_index()[["iso3", "epr_active", "r2r_active", "basel_active"]]
    iso_sorted = sorted([c["iso3"] for c in COUNTRY_PANEL_SPEC])
    c_id_map = {iso: i + 1 for i, iso in enumerate(iso_sorted)}

    econ = city_df.merge(mac_24_df, on="iso3", how="left").merge(inb_24, on="iso3", how="left")
    econ["inbound_leakage_sigma"] = econ["inbound_leakage_sigma"].fillna(0.0)
    econ["city_id"] = np.arange(1, len(econ) + 1)
    econ["country_id"] = econ["iso3"].map(c_id_map).astype(int)

    # Ensure strictly unique coordinates for Stata spmatrix idistance
    seen_coords: dict[tuple[float, float], int] = {}
    clean_lons = econ["lon"].values.copy()
    clean_lats = econ["lat"].values.copy()
    for idx in range(len(econ)):
        key = (round(float(clean_lons[idx]), 3), round(float(clean_lats[idx]), 3))
        if key in seen_coords:
            clean_lats[idx] += 0.002 * seen_coords[key]
            seen_coords[key] += 1
        else:
            seen_coords[key] = 1
    econ["lon"] = clean_lons
    econ["lat"] = clean_lats

    econ["ln_ore_density"] = np.log(np.maximum(1e-4, econ["ore_density_musd_km2"].values))
    econ["ln_tox_density"] = np.log(np.maximum(1.0, econ["toxicity_usd_per_km2"].values))
    econ["ln_ewaste_pc"] = np.log(np.maximum(0.1, econ["ewaste_kg_per_capita"].values))
    econ["ln_gdp_pc_ppp"] = np.log(np.maximum(200.0, econ["gdp_per_capita_ppp"].values))
    econ["ln_pop_density"] = np.log(np.maximum(10.0, econ["pop_2025"].values / np.maximum(1.0, econ["area_km2"].values)))
    econ["formal_share_pct"] = econ["formal_share"].values * 100.0

    keep_cols = [
        "city_id", "country_id", "iso3", "city_name", "lon", "lat",
        "ln_ore_density", "ln_tox_density", "ln_ewaste_pc", "ln_gdp_pc_ppp", "ln_pop_density",
        "urban_hdi_2020", "is_coastal", "is_informal_hub", "temp_anomaly_2024_c",
        "heat_days_gt35c_2024", "formal_share_pct", "epr_active", "basel_active", "inbound_leakage_sigma",
    ]
    econ_out = econ[keep_cols].copy()
    write_table(
        econ_out,
        PROCESSED_DIR / "city_econometric_panel.parquet",
        write_csv=True,
        dta_path=PROCESSED_DIR / "city_econometric_panel.dta",
    )
    print(
        f"[Stage 4] City inequality & sensitivity complete: N={len(econ_out)} cities, "
        f"Formal Ore Conc={conc_formal_ore:+.3f}, Toxic Burden Conc={conc_inf_tox:+.3f}, "
        f"Min Alpha Spearman={sens_df['spearman_r'].min():.3f}."
    )


if __name__ == "__main__":
    main()
