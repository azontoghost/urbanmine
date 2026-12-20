"""End-to-end verification tests for the UrbanMine Twin Python -> R -> Stata pipeline,
54 UNU-KEYS expansion, Temporal GAT, Space-Time BYM2, Stata falsification, Flask sidecar,
and frontend hygiene.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
STAGING = ROOT / "data" / "staging"
PROCESSED = ROOT / "data" / "processed"
PUBLIC_BUNDLE = ROOT / "public" / "data" / "pipeline_bundle.json"
FIGURES_DIR = ROOT / "output" / "figures"
TABLES_DIR = ROOT / "output" / "tables"

if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if str(ROOT / "pipeline" / "python") not in sys.path:
    sys.path.insert(0, str(ROOT / "pipeline" / "python"))


def test_staging_parquet_tables_and_54_unu_keys() -> None:
    expected = [
        "country_macro_panel.parquet",
        "eee_catalog_crosswalk.parquet",
        "minerals_toxins_params.parquet",
        "bilateral_eee_trade.parquet",
        "policy_adoption_panel.parquet",
        "informal_hubs_spatial.parquet",
        "hub_climate_panel.parquet",
    ]
    for name in expected:
        p = STAGING / name
        assert p.exists(), f"Missing staging Parquet: {p}"
        df = pd.read_parquet(p)
        assert len(df) > 0, f"Empty staging Parquet: {p}"

    eee = pd.read_parquet(STAGING / "eee_catalog_crosswalk.parquet")
    assert len(eee) == 54, f"Expected 54 UNU-KEYS, found {len(eee)}"
    assert eee["unu_key"].nunique() == 54
    assert (eee["beta"] > 0).all() and (eee["eta"] > 0).all()


def test_weibull_mass_conservation_unu54_and_monte_carlo() -> None:
    sf = pd.read_parquet(PROCESSED / "weibull_stock_flow.parquet")
    assert len(sf) > 0
    for iso, grp in sf.groupby("region_iso3"):
        g = grp.sort_values("year")
        ds = g["active_stock_kt"].diff().iloc[1:]
        net_flow = (g["inflow_kt"] - g["waste_gen_kt"]).iloc[1:]
        max_err = float(np.max(np.abs(ds.values - net_flow.values)))
        assert max_err < 1e-8, f"Mass conservation failed for {iso}: {max_err}"

    u54 = pd.read_parquet(PROCESSED / "weibull_unu54_breakdown.parquet")
    assert len(u54) == 6 * 54, f"Expected 324 focal UNU-54 rows, got {len(u54)}"

    mc = pd.read_parquet(PROCESSED / "monte_carlo_summary.parquet")
    assert len(mc) == 6
    for _, row in mc.iterrows():
        assert row["draws"] == 5000
        assert (
            row["p05_musd"]
            <= row["p25_musd"]
            <= row["p50_musd"]
            <= row["p75_musd"]
            <= row["p95_musd"]
        )


def test_temporal_gat_anomalies_attributions_and_cv() -> None:
    anom = pd.read_parquet(PROCESSED / "trade_gnn_anomalies.parquet")
    assert len(anom) > 1000
    assert (anom["anomaly_index"] >= 0.0).all()
    assert (anom["excess_tonnes"] >= 0.0).all()
    assert np.isfinite(anom["expected_tonnes"]).all()
    assert (anom["gat_attention_weight"] >= 0.0).all()

    attr_sum = (
        anom["attr_distance"]
        + anom["attr_gdp_ratio"]
        + anom["attr_tariff_diff"]
        + anom["attr_policy_gap"]
    )
    assert np.allclose(attr_sum.values, 1.0, atol=1e-3)

    diag = json.loads((PROCESSED / "gnn_diagnostics.json").read_text(encoding="utf-8"))
    assert "GAT" in diag["architecture"]
    assert diag["cv_r2_mean"] > 0.25
    assert diag["cv_rmse_log_mean"] < 3.0


def test_r_spacetime_bym2_convergence_and_hdi_ordering() -> None:
    diag = json.loads((PROCESSED / "bym2_diagnostics.json").read_text(encoding="utf-8"))
    assert diag["n_obs"] == 120
    assert diag["rhat_max"] < 1.05
    assert np.isfinite(diag["rho_mean"])
    assert np.isfinite(diag["gamma_heat_mean"])

    st = pd.read_parquet(PROCESSED / "bym2_spacetime_panel.parquet")
    assert len(st) == 120

    draws = pd.read_csv(PROCESSED / "bym2_posterior_draws.csv")
    assert len(draws) == 200

    hubs = pd.read_parquet(PROCESSED / "informal_hub_posteriors.parquet")
    assert len(hubs) == 12
    for _, r in hubs.iterrows():
        assert (
            r["hdi95_low_kt"]
            <= r["hdi50_low_kt"]
            <= r["imputed_mean_kt"]
            <= r["hdi50_high_kt"]
            <= r["hdi95_high_kt"]
        )
        assert 0.0 < r["informal_share_pct"] < 100.0


def test_stata_csdid_falsification_sdm_and_sfa_outputs() -> None:
    cs_sum = pd.read_parquet(PROCESSED / "csdid_summary.parquet")
    assert len(cs_sum) == 12
    assert np.isfinite(cs_sum["overall_post_att"]).all()
    assert (cs_sum["overall_se"] > 0).all()
    assert ((cs_sum["pretrend_p"] >= 0) & (cs_sum["pretrend_p"] <= 1)).all()

    placebo = pd.read_parquet(PROCESSED / "csdid_placebo.parquet")
    assert len(placebo) == 4
    assert ((placebo["placebo_p"] >= 0) & (placebo["placebo_p"] <= 1)).all()

    jk = pd.read_parquet(PROCESSED / "csdid_jackknife.parquet")
    assert len(jk) == 42
    assert np.isfinite(jk["jackknife_att"]).all()

    honest = pd.read_parquet(PROCESSED / "csdid_honestdid.parquet")
    assert len(honest) == 6
    assert (honest["m_bar_star"] >= 0).all()

    sdm = pd.read_parquet(PROCESSED / "sdm_results.parquet")
    assert len(sdm) == 1
    assert abs(float(sdm.iloc[0]["rho_spatial"])) < 1.0
    assert float(sdm.iloc[0]["ekc_turning_point_usd"]) > 5000.0

    sfa = pd.read_parquet(PROCESSED / "sfa_efficiency.parquet")
    assert len(sfa) == 42
    assert ((sfa["te_score"] > 0.0) & (sfa["te_score"] <= 1.0)).all()

    for tex_name in ("csdid_policy_table.tex", "sdm_sfa_table.tex"):
        tex_p = TABLES_DIR / tex_name
        assert tex_p.exists()
        txt = tex_p.read_text(encoding="utf-8")
        assert r"\toprule" in txt and r"\bottomrule" in txt


def test_mrio_smilp_and_lca_pareto() -> None:
    mrio = pd.read_parquet(PROCESSED / "mrio_toxicity_flows.parquet")
    assert len(mrio) > 20
    assert (mrio["toxicity_weighted_kt"] > 0).all()

    smilp = pd.read_parquet(PROCESSED / "valorization_smilp.parquet")
    assert len(smilp) == 72

    lca = pd.read_parquet(PROCESSED / "lca_pareto.parquet")
    assert len(lca) == 8
    assert lca["pareto_optimal"].sum() >= 2


def test_unified_bundle_three_format_figures_and_hygiene() -> None:
    assert PUBLIC_BUNDLE.exists(), "Missing public/data/pipeline_bundle.json"
    bundle = json.loads(PUBLIC_BUNDLE.read_text(encoding="utf-8"))
    assert bundle["schemaVersion"] == "2.2.0"
    assert bundle["stages"]["python"]["unuKeysCount"] == 54
    assert bundle["stages"]["stata"]["csdidSpecsCount"] == 12
    assert len(bundle["model1"]["tradeCorridors2024"]) >= 1
    assert len(bundle["model1"]["informalHubPosteriors"]) == 12
    assert len(bundle["countryScorecard"]) == 43
    assert bundle["rubinDiagnostics"]["imputationsM"] == 200
    assert len(bundle["parquetInventory"]) >= 20

    assert bundle["cityUrbanOre"]["citiesCount"] >= 200
    assert len(bundle["cityUrbanOre"]["cities"]) >= 100
    assert bundle["empiricalValidation"]["primaryDataCoverage"]["baciTotalRows"] >= 10000
    assert bundle["empiricalValidation"]["primaryDataCoverage"]["baciHs8549Rows"] > 0

    for stem in [
        "fig1_stock_flow",
        "fig2_trade_leakage_bym2",
        "fig3_csdid_event_study",
        "fig4_mrio_valorization",
        "fig5_global_cities_ore_density",
        "fig6_city_inequality_heterogeneity",
    ]:
        for ext in ("png", "svg", "pdf"):
            fp = FIGURES_DIR / f"{stem}.{ext}"
            assert fp.exists() and fp.stat().st_size > 2000, f"Missing or tiny figure: {fp}"

    files_to_check = (
        list((ROOT / "src").rglob("*"))
        + list((ROOT / "pipeline").rglob("*"))
        + list((ROOT / "packages").rglob("*"))
        + list((ROOT / "paper").glob("*.tex"))
        + list((ROOT / "submission").glob("*.tex"))
        + list((ROOT / "submission").glob("*.md"))
        + [ROOT / "README.md", PUBLIC_BUNDLE]
    )
    for target_file in files_to_check:
        if target_file.is_file():
            text = target_file.read_text(encoding="utf-8", errors="ignore").lower()
            assert "luxury editorial" not in text, f"Prohibited label found in {target_file}"
            assert "design system" not in text, f"Prohibited label found in {target_file}"


def test_nature_cities_primary_data_and_empirical_validation() -> None:
    ghs = pd.read_parquet(STAGING / "ghs_ucdb_global_cities.parquet")
    assert len(ghs) >= 200
    assert (ghs["data_source"] == "jrc_ghs_ucdb_r2024a_v1_2").all()

    hubs_match = pd.read_parquet(STAGING / "ghs_ucdb_hub_matches.parquet")
    assert len(hubs_match) == 12
    assert hubs_match["id_uc_g0"].notna().all()

    baci = pd.read_parquet(STAGING / "baci_ewaste_trade.parquet")
    assert len(baci) >= 10000
    assert (baci["data_source"] == "cepii_baci_v202601_live").all()
    assert int(baci["hs8549_native_rows"].sum()) > 0

    clim = pd.read_parquet(STAGING / "hub_climate_panel.parquet")
    assert len(clim) == 120
    assert clim["climate_source"].str.contains("era5_land", case=False).all()
    assert np.isfinite(clim["temp_anomaly_c"]).all()

    city_ore = pd.read_parquet(PROCESSED / "city_urban_ore_panel.parquet")
    assert len(city_ore) >= 200
    assert (city_ore["ore_density_musd_km2"] > 0).all()
    assert np.isfinite(city_ore["ewaste_kg_per_capita"]).all()

    gat_gt = json.loads((PROCESSED / "gat_ground_truth_validation.json").read_text(encoding="utf-8"))
    assert gat_gt["n_evaluated_corridors"] >= 20
    assert np.isfinite(gat_gt["roc_auc"]) and 0.0 <= gat_gt["roc_auc"] <= 1.0
    assert np.isfinite(gat_gt["pr_auc"])
    assert np.isfinite(gat_gt["gravity_baseline_roc_auc"])

    loho = pd.read_parquet(PROCESSED / "bym2_loho_cv.parquet")
    assert len(loho) == 12
    assert np.isfinite(loho["loho_pred_mean_kt"]).all()
    bym2_diag = json.loads((PROCESSED / "bym2_diagnostics.json").read_text(encoding="utf-8"))
    assert bym2_diag["rhat_max"] < 1.05
    assert 0.0 <= bym2_diag["loho_cv"]["loho_coverage_95"] <= 1.0


def test_flask_sidecar_endpoints() -> None:
    from scripts.api_server import app

    client = app.test_client()
    r_health = client.get("/api/health")
    assert r_health.status_code == 200
    assert r_health.get_json()["status"] == "ok"

    r_tables = client.get("/api/tables")
    assert r_tables.status_code == 200
    assert len(r_tables.get_json()["tables"]) >= 15

    r_select = client.post(
        "/api/query",
        json={"sql": "SELECT region_iso3, year FROM weibull_stock_flow WHERE year = 2026 LIMIT 3"},
    )
    assert r_select.status_code == 200
    assert r_select.get_json()["rowCount"] == 3

    r_reject = client.post("/api/query", json={"sql": "DROP TABLE weibull_stock_flow"})
    assert r_reject.status_code == 400


def test_reusable_packages_importable() -> None:
    sys.path.insert(0, str(ROOT / "packages" / "python"))
    from urbanmine import compute_leakage_anomaly_index, simulate_weibull_stock_flow

    inflows = np.full(20, 100.0)
    waste, stock = simulate_weibull_stock_flow(inflows, beta=2.1, eta=5.6)
    assert abs((stock[-1] - stock[-2]) - (inflows[-1] - waste[-1])) < 1e-10
    anom = compute_leakage_anomaly_index(np.array([500.0]), np.array([200.0]), 0.4)
    assert float(anom[0]) > 0.0


def test_exiobase_city_inequality_submission_and_git_policy() -> None:
    import re
    import subprocess

    mrio = pd.read_parquet(PROCESSED / "mrio_toxicity_flows.parquet")
    assert (mrio["mrio_source"] == "exiobase_3_8_2_zenodo_live").all()

    lorenz = pd.read_parquet(PROCESSED / "city_lorenz_curves.parquet")
    assert len(lorenz) > 10

    sens = pd.read_parquet(PROCESSED / "city_downscaling_sensitivity.parquet")
    assert len(sens) == 4
    assert (sens["spearman_r"] > 0.85).all()

    creg = pd.read_parquet(PROCESSED / "city_regressions.parquet")
    assert len(creg) >= 20
    assert {"M5_SDM_Ore_3000", "M7_SDM_Ore_1500"}.issubset(set(creg["model_id"].unique()))

    for pq_name in (
        "hub_counterfactual_impact.parquet",
        "customs_port_watchlist.parquet",
        "city_tier_heterogeneity.parquet",
    ):
        pq_path = PROCESSED / pq_name
        assert pq_path.exists(), f"Missing processed table: {pq_path}"
        assert len(pd.read_parquet(pq_path)) > 0

    csdid_tex = (TABLES_DIR / "csdid_policy_table.tex").read_text(encoding="utf-8")
    assert r"epr\_basel\_enforcement" not in csdid_tex
    assert r"right\_to\_repair" not in csdid_tex

    city_tex = TABLES_DIR / "city_econometrics_table.tex"
    assert city_tex.exists()
    assert r"\toprule" in city_tex.read_text(encoding="utf-8")

    ms_tex = (ROOT / "paper" / "manuscript.tex").read_text(encoding="utf-8")
    assert r"\linenumbers" in ms_tex

    def _wc(s: str) -> int:
        s = re.sub(r"\\begin\{equation\}.*?\\end\{equation\}", " ", s, flags=re.S)
        s = re.sub(r"\\begin\{figure\}.*?\\end\{figure\}", " ", s, flags=re.S)
        s = re.sub(r"\\begin\{table\}.*?\\end\{table\}", " ", s, flags=re.S)
        s = re.sub(r"\\[a-zA-Z]+\*?(\[[^\]]*\])?(\{[^}]*\})?", " ", s)
        return len(re.findall(r"[A-Za-z0-9]+", s))

    intro_m = re.search(r"\\section\*\{Introduction\}(.*?)\\section\*\{Methods\}", ms_tex, re.S)
    meth_m = re.search(r"\\section\*\{Methods\}(.*?)\\section\*\{Data Availability\}", ms_tex, re.S)
    assert intro_m and _wc(intro_m.group(1)) >= 2800
    assert meth_m and _wc(meth_m.group(1)) >= 1000

    for pdf_path in (
        ROOT / "paper" / "manuscript.pdf",
        ROOT / "paper" / "supplementary_information.pdf",
        ROOT / "submission" / "cover_letter.pdf",
    ):
        assert pdf_path.exists(), f"Missing compiled PDF: {pdf_path}"
        assert pdf_path.stat().st_size > 30_000, f"PDF too small: {pdf_path}"

    assert (ROOT / "submission" / "nature_reporting_summary.md").exists()
    assert (ROOT / "submission" / "submission_manifest.md").exists()

    ms_log = (ROOT / "paper" / "manuscript.log").read_text(encoding="utf-8", errors="ignore")
    assert not re.search(r"Citation .* undefined|Reference .* undefined|^!", ms_log, re.MULTILINE)

    pre_push = ROOT / ".git" / "hooks" / "pre-push"
    assert pre_push.exists(), "Missing .git/hooks/pre-push safeguard"

    tree = subprocess.check_output(
        ["git", "ls-tree", "-r", "--name-only", "HEAD"],
        cwd=str(ROOT),
        text=True,
    ).splitlines()
    assert len(tree) >= 50
    forbidden_re = re.compile(
        r"^(paper/|submission/|output/|data/|public/data/|\.gemini/|\.antigravity/|chats/|transcripts/)"
        r"|\.(pdf|tex|bib|parquet|dta|png|svg|jsonl)$"
        r"|(transcript|antigravity|chat_log|session_log)"
    )
    bad = [p for p in tree if forbidden_re.search(p)]
    assert not bad, f"Forbidden paths in code-only Git HEAD: {bad}"
