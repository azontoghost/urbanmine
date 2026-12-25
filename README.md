# UrbanMine Twin

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25453072.svg)](https://doi.org/10.5281/zenodo.25453072)

Dynamic Urban Mining E-Waste Digital Twin & Polyglot Econometric Research Pipeline (**Python → R → Stata**) paired with an interactive React/TypeScript research workbench.

## Architecture Overview

The pipeline uses **Apache Parquet** as a zero-copy data handoff layer across three specialized statistical and scientific computing languages, avoiding fragile in-process language bridges:

1. **Python (`pipeline/python/`)**:
   - `00a_ingest_ghs_ucdb.py`, `00b_ingest_cepii_baci.py`, `00c_ingest_era5_land.py`, `00d_ground_truth_validation.py`, `00e_ingest_exiobase_mrio.py`, and `00_ingest_public_data.py`: Ingest live primary datasets from **JRC GHS-UCDB R2024A** (11,422 global urban centres; 323 focal cities), **CEPII BACI V202601** (87,615 bilateral e-waste & EEE flows, 2012–2024, including HS-2022 `8549`), **JRC ERA5-Land + NASA POWER MERRA-2** (1991–2024 daily thermal anomalies), **EXIOBASE 3.8.2** (2015 & 2022 MRIO tables), **World Bank WDI v2**, **OECD SDMX (`DSD_EWASTE@DF_EWASTE`)**, and empirical field-audit / trafficking ground-truth benchmarks.
   - `01_weibull_urban_mining.py`: Discrete Weibull obsolescence convolution $W_{i,r}(t)$ across all **54 UNITAR UNU-KEYS** (`unu_keys_54.py`), exact mass-conserving active urban stock $S_{i,r}(t)$, criticality- and toxicity-weighted valuation $V_{r,t}$, 5,000-draw Cholesky Monte Carlo, and city-scale urban ore downscaling (`city_urban_ore_panel`).
   - `02_trade_leakage_gnn.py`: Unsupervised Temporal 2-Head Graph Attention Network (GAT) predicting directed bilateral trade asymmetries across 42 economies, benchmarked against classical Gravity OLS on 48 held-out BAN/IMPEL-TFS/UNODC corridors (`ROC-AUC = 0.832`).
   - `03_mrio_valorization.py`: Sparse Leontief Multi-Regional Input-Output (MRIO) toxicity footprint solver (`scipy.sparse.linalg.spsolve`) driven by empirical EXIOBASE 3.8.2 matrices and Two-Stage Stochastic MILP (`scipy.optimize.milp`) over 200 joint carbon/electricity scenarios.
   - `04_city_econometrics_inequality.py`: Population-weighted Lorenz & income-ranked concentration curves, 4-elasticity downscaling sensitivity ($\alpha \in \{0.00, 0.35, 0.65, 1.00\}$), and preparation of the 323-city spatial econometric panel.
   - `05_export_workbench_bundle.py`: Converts R and Stata outputs to Parquet, propagates Rubin's Rules multiple-imputation variance, generates LaTeX `booktabs` tables (`output/tables/*.tex`), renders 6 publication figures in PNG (300 DPI), SVG, and PDF (`output/figures/`), and exports `public/data/pipeline_bundle.json`.

2. **R (`pipeline/r/`)**:
   - `01_bym2_informal_imputation.R`: 10-year spatial-temporal BYM2 MCMC model ($12 \text{ hubs} \times 10 \text{ years, } N = 120$) with collapsed marginal spatial mixing updates, ERA5-Land/NASA POWER thermal anomalies, 12-fold Leave-One-Hub-Out spatial cross-validation, Gelman-Rubin $\hat{R}$ diagnostics, and 200 thinned posterior draws for Rubin's Rules propagation.
   - `02_sda_lca_pareto.R`: Polar-average Structural Decomposition Analysis (SDA) on 2015–2022 EXIOBASE 3.8.2 matrices and 1,000-draw LCA Monte Carlo uncertainty propagation across 3-objective Pareto valorization routes.

3. **Stata 17 MP (`pipeline/stata/`)**:
   - `01_csdid_epr_policy.do`: Callaway & Sant'Anna (2021) doubly-robust group-time $ATT(g,t)$, dynamic event-study aggregation ($e = -5 \dots +6$), cohort decomposition, joint pre-trend Wald tests across 12 specifications, Placebo adoption-year falsification ($g - 3$), 42-country Leave-One-Out Jackknife stability bounds, and HonestDiD relative-magnitude breakdown ($\bar{M}^*$).
   - `02_spatial_durbin_sfpanel.do`: Maximum-likelihood Spatial Durbin Model (`spregress ..., ml`) with EKC turning-point estimation (`nlcom`) and Panel Stochastic Frontier efficiency benchmarking (`xtfrontier ..., tvd`).
   - `03_city_heterogeneity_regressions.do`: Cluster-robust OLS and `323×323` maximum-likelihood Spatial Durbin regressions across 323 GHS-UCDB global urban centres.

## Workbench & Sidecar Features

- **Route-level Code Splitting & Web Worker Monte Carlo** for fast initial load and smooth counterfactual scrubbing.
- **Scenario A vs. Scenario B Diff Mode**, URL-encoded shareable links, Guided Policy Presets, and plain-English econometric tooltips.
- **Equal Earth Map Zoom/Pan**, clickable city-level informal hub pins, and Temporal GAT feature attribution bars.
- **Country Urban Ore Scorecard & 1-Page Policy Brief** across 43 economies with 1200×630 PNG social card export and print-ready PDF styling.
- **Publication Packet (.zip)** exporting CSV data, Stata LaTeX tables, BibTeX references, provenance JSON, and active SVG figures.
- **Local Flask + Polars SQL Sidecar** (`scripts/api_server.py`) enabling read-only Parquet SQL exploration and Python stage recomputation.

## Quickstart

### Run the Full Polyglot Pipeline (Windows PowerShell)

```powershell
# Full run including live public API ingestion
.\scripts\run_pipeline.ps1

# Offline / cached raw data run
.\scripts\run_pipeline.ps1 -SkipIngest
```

### Run Verification Tests, Sidecar & Web Workbench

```bash
pytest -v tests/test_pipeline.py
python scripts/api_server.py   # optional local sidecar on 127.0.0.1:5055
npm install --legacy-peer-deps
npm run lint
npm run build
npm run dev
```

## Reusable Package Scaffolds

- Python package: `packages/python/urbanmine/`
- R companion package: `packages/r/urbanmineR/`
- Stata ado module: `packages/stata/`
- Citation metadata: `CITATION.cff`

## Author & Citation

- **Samuel Asumadu Sarkodie** (El99Link Research and Technologies LTD, Kumasi, Ghana)
- Email: `asumadusarkodiesamuel@yahoo.com`
- ORCID: https://orcid.org/0000-0001-5035-5983
- Repository: https://github.com/azontoghost/urbanmine
- Archival DOI: https://doi.org/10.5281/zenodo.25453072 (Concept DOI: `10.5281/zenodo.25453071`)

```bibtex
@software{sarkodie2026urbanmine,
  author       = {Sarkodie, Samuel Asumadu},
  title        = {{UrbanMine Twin: City-Scale Dynamic Urban Mining E-Waste Digital Twin \& Polyglot Econometric Research Pipeline}},
  year         = {2026},
  publisher    = {Zenodo},
  version      = {v1.0.0},
  doi          = {10.5281/zenodo.25453072},
  url          = {https://github.com/azontoghost/urbanmine}
}
```
