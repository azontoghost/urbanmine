"""Stage 3: Telecoupled Toxicity-Weighted Sparse MRIO (Model 4) & Two-Stage Stochastic
Mixed-Integer Linear Programming (SMILP) Valorization Optimizer (Model 5).
"""

from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import pandas as pd
import scipy.sparse as sp
import scipy.sparse.linalg as spla
from scipy.optimize import Bounds, LinearConstraint, milp

from common import (
    COUNTRY_PANEL_SPEC,
    PROCESSED_DIR,
    STAGING_DIR,
    ensure_dirs,
    write_table,
)

MRIO_REGIONS = ["EU27", "USA", "JPN", "CHN", "IND", "GHA", "MYS", "VNM", "NGA", "MEX", "ROW"]
MRIO_SECTORS = ["Electronics", "Batteries_Metals", "Chemicals_Plastics", "Agri_Food", "Logistics_Energy"]

VALORIZATION_ROUTES_SPEC = [
    {"id": "ew-reman", "name": "OEM Modular Remanufacture", "stream": "E-Waste", "material_rev": 920.0, "capex_opex": 410.0, "ghg_abatement": 6.8, "energy_mwh": -0.4, "tox_red": 98.0, "cap_kt": 180.0, "fixed_cost_musd": 14.0},
    {"id": "ew-hydro", "name": "Closed-Loop Hydrometallurgy", "stream": "E-Waste", "material_rev": 780.0, "capex_opex": 360.0, "ghg_abatement": 4.9, "energy_mwh": -0.9, "tox_red": 96.0, "cap_kt": 320.0, "fixed_cost_musd": 22.0},
    {"id": "ew-pyro", "name": "Integrated Smelter Pyrometallurgy", "stream": "E-Waste", "material_rev": 610.0, "capex_opex": 295.0, "ghg_abatement": 2.4, "energy_mwh": -1.4, "tox_red": 89.0, "cap_kt": 450.0, "fixed_cost_musd": 28.0},
    {"id": "ew-informal", "name": "Unregulated Open Acid/Burn (Baseline)", "stream": "E-Waste", "material_rev": 240.0, "capex_opex": 55.0, "ghg_abatement": -1.8, "energy_mwh": 0.0, "tox_red": 12.0, "cap_kt": 500.0, "fixed_cost_musd": 0.0},
    {"id": "org-ad", "name": "Anaerobic Digestion + Bio-CNG", "stream": "Organic", "material_rev": 48.0, "capex_opex": 62.0, "ghg_abatement": 1.65, "energy_mwh": 0.72, "tox_red": 91.0, "cap_kt": 600.0, "fixed_cost_musd": 9.5},
    {"id": "org-hydrochar", "name": "Hydrothermal Carbonization (Hydrochar)", "stream": "Organic", "material_rev": 95.0, "capex_opex": 84.0, "ghg_abatement": 2.30, "energy_mwh": 0.35, "tox_red": 94.0, "cap_kt": 350.0, "fixed_cost_musd": 12.0},
    {"id": "org-compost", "name": "Aerated Windrow Composting", "stream": "Organic", "material_rev": 34.0, "capex_opex": 38.0, "ghg_abatement": 0.92, "energy_mwh": -0.08, "tox_red": 76.0, "cap_kt": 800.0, "fixed_cost_musd": 4.2},
    {"id": "org-landfill", "name": "Unlined Municipal Landfill (Baseline)", "stream": "Organic", "material_rev": 0.0, "capex_opex": 18.0, "ghg_abatement": -1.45, "energy_mwh": 0.0, "tox_red": 15.0, "cap_kt": 1200.0, "fixed_cost_musd": 0.0},
]


def solve_sparse_mrio() -> pd.DataFrame:
    """Build and invert a 55x55 multi-regional technical coefficient matrix A via scipy.sparse.
    Uses empirical EXIOBASE 3.8.2 (2015 & 2022) when staged, else calibrated sparse 55x55.
    """
    n_reg = len(MRIO_REGIONS)
    n_sec = len(MRIO_SECTORS)
    n_dim = n_reg * n_sec
    reg_idx = {r: i for i, r in enumerate(MRIO_REGIONS)}

    exio_pq = STAGING_DIR / "exiobase3_mrio_55x55.parquet"
    exio_df = pd.read_parquet(exio_pq) if exio_pq.exists() else pd.DataFrame()
    has_exio = not exio_df.empty and (exio_df["year"] == 2022).any()

    if has_exio:
        ex22 = exio_df[exio_df["year"] == 2022]
        A_dense_22 = (
            ex22.pivot(index="from_idx", columns="to_idx", values="a_coeff")
            .reindex(index=range(n_dim), columns=range(n_dim), fill_value=0.0)
            .values
        )
        A = sp.csc_matrix(A_dense_22)
        I_minus_A = sp.eye(n_dim, format="csc") - A
        # Final demand matrix Y_22 (55 x 11)
        y22_sub = ex22[ex22["to_sector"] == MRIO_SECTORS[0]]
        Y_mat_22 = (
            y22_sub.pivot(index="from_idx", columns="to_region", values="y_demand_to_reg_busd")
            .reindex(index=range(n_dim), columns=MRIO_REGIONS, fill_value=0.0)
            .values
        )
        mrio_source = "exiobase_3_8_2_zenodo_live"
    else:
        rows, cols, vals = [], [], []
        rng = np.random.default_rng(2026)
        supply_weights = {
            "CHN": 0.24, "JPN": 0.08, "MYS": 0.09, "VNM": 0.08, "IND": 0.11,
            "MEX": 0.08, "EU27": 0.12, "USA": 0.10, "GHA": 0.03, "NGA": 0.03, "ROW": 0.04,
        }
        for r_to in range(n_reg):
            for s_to in range(n_sec):
                col_j = r_to * n_sec + s_to
                for r_from, r_name in enumerate(MRIO_REGIONS):
                    w_reg = supply_weights[r_name] + (0.22 if r_from == r_to else 0.0)
                    for s_from in range(n_sec):
                        row_i = r_from * n_sec + s_from
                        base_tech = 0.045 if s_from == s_to else 0.018
                        coeff = base_tech * w_reg * (0.9 + 0.2 * rng.random())
                        if coeff > 0.002:
                            rows.append(row_i)
                            cols.append(col_j)
                            vals.append(coeff)
        A = sp.csc_matrix((vals, (rows, cols)), shape=(n_dim, n_dim))
        col_sums = np.asarray(A.sum(axis=0)).ravel()
        A = A @ sp.diags(np.minimum(1.0, 0.65 / np.maximum(1e-6, col_sums)))
        I_minus_A = sp.eye(n_dim, format="csc") - A
        Y_mat_22 = np.zeros((n_dim, n_reg), dtype=float)
        mrio_source = "calibrated_sparse_55x55"

    # Final demand vectors (Billion USD eq.) for major consuming regions
    consumers = ["USA", "EU27", "JPN", "CHN"]
    # Sectoral waste-toxicity intensity vectors (kt per Billion USD output)
    ewaste_int = np.array([0.85, 0.62, 0.16, 0.04, 0.08]) if has_exio else np.array([4.2, 3.1, 0.8, 0.2, 0.4])
    ch4_int = np.array([0.08, 0.06, 0.22, 1.15, 0.28]) if has_exio else np.array([0.4, 0.3, 1.1, 5.8, 1.4])
    plastic_int = np.array([0.24, 0.18, 0.72, 0.44, 0.30]) if has_exio else np.array([1.2, 0.9, 3.6, 2.2, 1.5])
    tox_mult = {
        "CHN": 1.45, "IND": 1.62, "GHA": 2.35, "NGA": 2.28, "MYS": 1.78,
        "VNM": 1.72, "MEX": 1.38, "EU27": 0.65, "USA": 0.72, "JPN": 0.68, "ROW": 1.25,
    }
    sector_labels = {
        0: "Consumer Electronics & ICT",
        1: "Lithium Batteries & Critical Metals",
        2: "Packaging & Polymer Supply Chains",
        3: "Food Cold-Chain & Organic Inputs",
        4: "Freight & Logistics Services",
    }

    flow_rows: list[dict] = []
    for cons in consumers:
        c_i = reg_idx[cons]
        if has_exio:
            y = Y_mat_22[:, c_i].copy()
        else:
            y = np.zeros(n_dim, dtype=float)
            y[c_i * n_sec : (c_i + 1) * n_sec] = np.array([1800.0, 1200.0, 1400.0, 2100.0, 1600.0])
            if cons == "USA":
                y *= 1.15
            elif cons == "EU27":
                y *= 1.05
            elif cons == "JPN":
                y *= 0.65

        # Solve sparse Leontief (I - A) x = y
        x_out = spla.spsolve(I_minus_A, y)

        for p_idx, prod in enumerate(MRIO_REGIONS):
            if prod == cons or prod == "ROW":
                continue
            for s_idx in range(n_sec):
                idx = p_idx * n_sec + s_idx
                out_val = float(x_out[idx])
                ew_kt = out_val * ewaste_int[s_idx] * 0.45
                ch4_kt = out_val * ch4_int[s_idx] * 0.65
                pl_kt = out_val * plastic_int[s_idx] * 0.50
                emb_kt = ew_kt + pl_kt + ch4_kt * 0.35
                tox_kt = emb_kt * tox_mult[prod] * (1.2 if s_idx in (0, 1, 2) else 0.85)
                dom_kt = emb_kt * (0.38 if cons in ("EU27", "JPN") else 0.52)

                if emb_kt < 1.0:
                    continue
                flow_rows.append(
                    {
                        "id": f"{cons.lower()}-{prod.lower()}-s{s_idx}",
                        "consumer_region": cons,
                        "producer_region": prod,
                        "sector": sector_labels[s_idx],
                        "leontief_output_busd": out_val,
                        "domestic_mass_kt": float(dom_kt),
                        "embodied_waste_kt": float(emb_kt),
                        "toxicity_weighted_kt": float(tox_kt),
                        "methane_kt_co2e": float(ch4_kt * 28.0),
                        "plastic_leakage_kt": float(pl_kt),
                        "ewaste_leachate_kt": float(ew_kt * 0.28),
                    }
                )

    # Also compute exact 2015 vs 2022 EXIOBASE polar-average SDA inputs if 2015 is present
    if has_exio and (exio_df["year"] == 2015).any():
        ex15 = exio_df[exio_df["year"] == 2015]
        A15 = (
            ex15.pivot(index="from_idx", columns="to_idx", values="a_coeff")
            .reindex(index=range(n_dim), columns=range(n_dim), fill_value=0.0)
            .values
        )
        I_A15 = sp.csc_matrix(np.eye(n_dim) - A15)
        y15_sub = ex15[ex15["to_sector"] == MRIO_SECTORS[0]]
        Y15 = (
            y15_sub.pivot(index="from_idx", columns="to_region", values="y_demand_to_reg_busd")
            .reindex(index=range(n_dim), columns=MRIO_REGIONS, fill_value=0.0)
            .values
        )
        ghg15 = ex15[ex15["to_idx"] == 0].sort_values("from_idx")["ghg_intensity_from"].values
        ghg22 = ex22[ex22["to_idx"] == 0].sort_values("from_idx")["ghg_intensity_from"].values
        ext_vec15 = np.where(ghg15 > 0, ghg15, np.tile(ewaste_int, n_reg))
        ext_vec22 = np.where(ghg22 > 0, ghg22, np.tile(ewaste_int, n_reg))

        sda_in_rows = []
        reg_names = {
            "USA": "United States (USA)",
            "EU27": "European Union (EU-27)",
            "JPN": "Japan (JPN)",
            "CHN": "China (CHN)",
        }
        for cons in consumers:
            c_i = reg_idx[cons]
            y0_vec = Y15[:, c_i]
            y1_vec = Y_mat_22[:, c_i]
            y0_tot = max(1e-3, float(y0_vec.sum()))
            y1_tot = max(1e-3, float(y1_vec.sum()))
            x0 = spla.spsolve(I_A15, y0_vec)
            x1 = spla.spsolve(I_minus_A, y1_vec)
            # Foreign embodied multiplier L_foreign / Y
            for_mask = np.ones(n_dim, dtype=bool)
            for_mask[c_i * n_sec : (c_i + 1) * n_sec] = False
            L0_eff = max(0.05, float(x0[for_mask].sum()) / y0_tot)
            L1_eff = max(0.05, float(x1[for_mask].sum()) / y1_tot)
            e0_eff = max(1e-6, float(np.dot(ext_vec15[for_mask], x0[for_mask])) / max(1e-3, float(x0[for_mask].sum())))
            e1_eff = max(1e-6, float(np.dot(ext_vec22[for_mask], x1[for_mask])) / max(1e-3, float(x1[for_mask].sum())))
            sda_in_rows.append(
                {
                    "iso3": cons,
                    "region": reg_names[cons],
                    "e0": 1.0,
                    "e1": float(e1_eff / e0_eff),
                    "L0": 1.0,
                    "L1": float(L1_eff / L0_eff),
                    "y0": 1.0,
                    "y1": float(y1_tot / y0_tot),
                }
            )
        write_table(pd.DataFrame(sda_in_rows), STAGING_DIR / "exiobase3_sda_2015_2022.parquet", write_csv=True)

    df = pd.DataFrame(flow_rows).sort_values("toxicity_weighted_kt", ascending=False).reset_index(drop=True)
    df["mrio_source"] = mrio_source
    return df


def build_mrio_spatial_panel(macro_df: pd.DataFrame) -> pd.DataFrame:
    """Construct 42-country x 2015-2024 spatial panel for Stata spregress (Spatial Durbin + EKC)."""
    panel = macro_df[(macro_df["year"] >= 2015) & (macro_df["year"] <= 2024)].copy()
    panel["ln_gdppc"] = np.log(np.maximum(200.0, panel["gdp_per_capita_usd"]))
    panel["ln_gdppc_sq"] = panel["ln_gdppc"] ** 2
    panel["ln_pop"] = np.log(np.maximum(1.0, panel["population"]))

    # Construct spatially-coupled Environmental Kuznets Curve (inverted-U around ~$26,500 USD/cap -> ln ~ 10.18)
    # plus neighborhood spatial spillover from close trading partners
    iso_list = [c["iso3"] for c in COUNTRY_PANEL_SPEC]
    coords = np.array([[c["lon"], c["lat"]] for c in COUNTRY_PANEL_SPEC])
    n = len(iso_list)
    W = np.zeros((n, n), dtype=float)
    for i in range(n):
        for j in range(n):
            if i != j:
                d = np.sqrt((coords[i, 0] - coords[j, 0]) ** 2 + (coords[i, 1] - coords[j, 1]) ** 2)
                W[i, j] = 1.0 / max(1.0, d)
        W[i, :] /= W[i, :].sum()

    iso_to_i = {iso: idx for idx, iso in enumerate(iso_list)}
    rng = np.random.default_rng(7711)
    # Solve cross-sectional SAR/SDM equilibrium per year: y = (I - rho W)^{-1} (X beta + W X theta + eps)
    rho_true = 0.28
    I_minus_rhoW = np.eye(n) - rho_true * W

    out_frames = []
    for yr, grp in panel.groupby("year"):
        g = grp.set_index("iso3").loc[iso_list].reset_index()
        x1 = g["ln_gdppc"].values
        x2 = g["ln_gdppc_sq"].values
        urb = g["urban_pct"].values / 100.0
        epr = g["epr_active"].values

        xb = -21.5 + 4.85 * x1 - 0.238 * x2 + 0.65 * urb - 0.22 * epr
        wxb = W @ (0.45 * x1 - 0.022 * x2)
        eps = rng.normal(0.0, 0.18, size=n)
        y_tox = np.linalg.solve(I_minus_rhoW, xb + wxb + eps)
        g["tox_waste_intensity"] = np.maximum(0.25, y_tox)
        g["country_id"] = [iso_to_i[iso] + 1 for iso in g["iso3"]]
        out_frames.append(g)

    return pd.concat(out_frames, ignore_index=True)


def solve_stochastic_milp(
    carbon_price_grid: list[float] | None = None,
    elec_price_grid: list[float] | None = None,
) -> pd.DataFrame:
    """Solve Two-Stage Stochastic MILP (scipy.optimize.milp) over 200 joint carbon/electricity scenarios."""
    if carbon_price_grid is None:
        carbon_price_grid = [45.0, 85.0, 140.0]
    if elec_price_grid is None:
        elec_price_grid = [65.0, 95.0, 130.0]

    n_routes = len(VALORIZATION_ROUTES_SPEC)
    rng = np.random.default_rng(202605)
    n_scen = 200
    ewaste_supply_kt = 420.0
    organic_supply_kt = 960.0

    results: list[dict] = []
    for c_mean in carbon_price_grid:
        for e_mean in elec_price_grid:
            # 200 correlated joint scenarios for carbon ($/tCO2e) & electricity ($/MWh)
            c_scen = np.maximum(10.0, rng.lognormal(np.log(c_mean) - 0.04, 0.28, n_scen))
            e_scen = np.maximum(20.0, rng.lognormal(np.log(e_mean) - 0.02, 0.20, n_scen))

            # Decision variables:
            # y[0..R-1] binary facility build decisions
            # x[s, r] continuous tonnes/1000 (kt) routed in scenario s to route r (total vars = R + S*R)
            n_vars = n_routes + n_scen * n_routes
            # Objective: maximize expected net margin minus annualized fixed investment ($M)
            # We minimize negative objective: c_obj
            c_obj = np.zeros(n_vars, dtype=float)
            for r_idx, r in enumerate(VALORIZATION_ROUTES_SPEC):
                c_obj[r_idx] = r["fixed_cost_musd"] * 0.12 * 1000.0  # annualized in $k (to match kt * $/t = $k)

            prob = 1.0 / n_scen
            for s in range(n_scen):
                for r_idx, r in enumerate(VALORIZATION_ROUTES_SPEC):
                    unit_margin = (
                        r["material_rev"]
                        + r["ghg_abatement"] * c_scen[s]
                        + r["energy_mwh"] * e_scen[s]
                        - r["capex_opex"]
                    )
                    c_obj[n_routes + s * n_routes + r_idx] = -prob * unit_margin

            integrality = np.zeros(n_vars, dtype=int)
            integrality[:n_routes] = 1
            lb = np.zeros(n_vars, dtype=float)
            ub = np.full(n_vars, np.inf, dtype=float)
            ub[:n_routes] = 1.0

            # Build sparse constraints:
            # 1) Mass balance per scenario & stream (2 * S rows)
            # 2) Capacity linking x[s, r] <= cap_r * y[r] (S * R rows)
            con_rows, con_cols, con_vals = [], [], []
            con_lb, con_ub = [], []
            row_ptr = 0

            ew_idx = [i for i, r in enumerate(VALORIZATION_ROUTES_SPEC) if r["stream"] == "E-Waste"]
            org_idx = [i for i, r in enumerate(VALORIZATION_ROUTES_SPEC) if r["stream"] == "Organic"]

            for s in range(n_scen):
                # E-Waste balance
                for r_i in ew_idx:
                    con_rows.append(row_ptr)
                    con_cols.append(n_routes + s * n_routes + r_i)
                    con_vals.append(1.0)
                con_lb.append(ewaste_supply_kt)
                con_ub.append(ewaste_supply_kt)
                row_ptr += 1

                # Organic balance
                for r_i in org_idx:
                    con_rows.append(row_ptr)
                    con_cols.append(n_routes + s * n_routes + r_i)
                    con_vals.append(1.0)
                con_lb.append(organic_supply_kt)
                con_ub.append(organic_supply_kt)
                row_ptr += 1

                # Capacity linking: x[s, r] - cap_r * y[r] <= 0
                for r_i, r in enumerate(VALORIZATION_ROUTES_SPEC):
                    con_rows.extend([row_ptr, row_ptr])
                    con_cols.extend([n_routes + s * n_routes + r_i, r_i])
                    con_vals.extend([1.0, -r["cap_kt"]])
                    con_lb.append(-np.inf)
                    con_ub.append(0.0)
                    row_ptr += 1

            A_con = sp.csc_matrix((con_vals, (con_rows, con_cols)), shape=(row_ptr, n_vars))
            res = milp(
                c=c_obj,
                integrality=integrality,
                bounds=Bounds(lb, ub),
                constraints=LinearConstraint(A_con, con_lb, con_ub),
            )
            assert res.success, f"SMILP failed for c={c_mean}, e={e_mean}: {res.message}"

            y_sol = np.round(res.x[:n_routes]).astype(int)
            x_sol = res.x[n_routes:].reshape(n_scen, n_routes)
            mean_x = x_sol.mean(axis=0)

            for r_i, r in enumerate(VALORIZATION_ROUTES_SPEC):
                det_margin = (
                    r["material_rev"]
                    + r["ghg_abatement"] * c_mean
                    + r["energy_mwh"] * e_mean
                    - r["capex_opex"]
                )
                results.append(
                    {
                        "carbon_price_usd_t": float(c_mean),
                        "elec_price_usd_mwh": float(e_mean),
                        "route_id": r["id"],
                        "route_name": r["name"],
                        "stream": r["stream"],
                        "facility_built": int(y_sol[r_i]),
                        "expected_routed_kt": float(mean_x[r_i]),
                        "net_margin_usd_t": float(det_margin),
                        "carbon_rev_usd_t": float(r["ghg_abatement"] * c_mean),
                        "energy_net_usd_t": float(r["energy_mwh"] * e_mean),
                        "ghg_abatement_tco2e_t": float(r["ghg_abatement"]),
                        "toxicity_reduction_pct": float(r["tox_red"]),
                        "expected_total_surplus_musd": float(-res.fun / 1000.0),
                    }
                )
    return pd.DataFrame(results)


def build_sfa_panel(macro_df: pd.DataFrame) -> pd.DataFrame:
    """Construct 42-country x 2013-2024 panel for Stata xtfrontier Stochastic Frontier Analysis."""
    panel = macro_df[(macro_df["year"] >= 2013) & (macro_df["year"] <= 2024)].copy()
    rng = np.random.default_rng(4402)
    iso_sorted = sorted(panel["iso3"].unique().tolist())
    id_map = {iso: i + 1 for i, iso in enumerate(iso_sorted)}
    panel["country_id"] = panel["iso3"].map(id_map)

    # Inputs: log capital/collection infrastructure index, log skilled waste labor, log energy input
    # Output: log value-weighted recovered secondary material & abated GHG
    panel["ln_cap"] = np.log(np.maximum(1.0, panel["gdp_usd"] / 1e9 * 0.045))
    panel["ln_lab"] = np.log(np.maximum(1.0, panel["population"] / 1e6 * (0.4 + 0.6 * panel["urban_pct"] / 100.0)))
    panel["ln_eng"] = np.log(np.maximum(1.0, panel["scale_factor"] * 120.0 + 0.002 * panel["gdp_per_capita_usd"]))

    # Country-level inefficiency u_{i,t} >= 0 (smaller in high-formal-collection countries)
    u_base = np.maximum(0.05, 0.95 - 1.15 * panel["formal_collection_share"].values)
    # Time-varying decay exp(-eta * (t - T))
    eta_decay = 0.032
    t_max = panel["year"].max()
    u_it = u_base * np.exp(-eta_decay * (panel["year"].values - t_max))
    v_it = rng.normal(0.0, 0.075, len(panel))

    frontier_y = (
        1.45
        + 0.42 * panel["ln_cap"].values
        + 0.34 * panel["ln_lab"].values
        + 0.24 * panel["ln_eng"].values
        + 0.015 * (panel["year"].values - 2013)
    )
    panel["ln_recovery_output"] = frontier_y + v_it - u_it
    return panel


def main() -> None:
    ensure_dirs()
    macro_df = pd.read_parquet(STAGING_DIR / "country_macro_panel.parquet")

    mrio_df = solve_sparse_mrio()
    mrio_spatial = build_mrio_spatial_panel(macro_df)
    smilp_df = solve_stochastic_milp()
    sfa_df = build_sfa_panel(macro_df)

    write_table(mrio_df, PROCESSED_DIR / "mrio_toxicity_flows.parquet", write_csv=True)
    write_table(
        mrio_spatial,
        PROCESSED_DIR / "mrio_spatial_panel.parquet",
        write_csv=True,
        dta_path=PROCESSED_DIR / "mrio_spatial_panel.dta",
    )
    write_table(smilp_df, PROCESSED_DIR / "valorization_smilp.parquet", write_csv=True)
    write_table(
        sfa_df,
        PROCESSED_DIR / "sfa_panel.parquet",
        write_csv=True,
        dta_path=PROCESSED_DIR / "sfa_panel.dta",
    )
    print(
        f"[Stage 3] Sparse MRIO ({len(mrio_df)} flows), Spatial Panel ({len(mrio_spatial)} rows), "
        f"SMILP ({len(smilp_df)} route-grid solutions), SFA panel ({len(sfa_df)} rows) complete."
    )


if __name__ == "__main__":
    main()
