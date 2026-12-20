*! Stage 5 (Stata 17 MP): Spatial Durbin Model (spregress / spxtregress) for EKC
*! & Cross-Border Waste Spillovers, plus Panel Stochastic Frontier (xtfrontier)

version 17.0
clear all
set more off

capture mkdir "data/processed/stata"

* ============================================================================
* PART A: Spatial Durbin Model (Model 4 — Cross-Border Spillovers & EKC)
* ============================================================================
use "data/processed/mrio_spatial_panel.dta", clear

* Cross-sectional GS2SLS Spatial Durbin Model on 2024 equilibrium (N = 42 countries)
keep if year == 2024
sort country_id
spset country_id, coord(lon lat) coordsys(latlong, kilometers)
spmatrix create idistance W, replace normalize(row)

spregress tox_waste_intensity ln_gdppc ln_gdppc_sq urban_pct epr_active, ///
    ml dvarlag(W) ivarlag(W: ln_gdppc)

scalar b_y1 = _b[tox_waste_intensity:ln_gdppc]
scalar b_y2 = _b[tox_waste_intensity:ln_gdppc_sq]
scalar se_y1 = _se[tox_waste_intensity:ln_gdppc]
scalar se_y2 = _se[tox_waste_intensity:ln_gdppc_sq]
scalar rho_spatial = _b[W:tox_waste_intensity]
scalar se_rho = _se[W:tox_waste_intensity]
scalar theta_w1 = _b[W:ln_gdppc]
scalar se_theta1 = _se[W:ln_gdppc]

* Environmental Kuznets Curve turning point: exp(-b1 / (2*b2))
nlcom (ekc_usd: exp(-_b[tox_waste_intensity:ln_gdppc] / (2 * _b[tox_waste_intensity:ln_gdppc_sq])))
matrix V_ekc = r(V)
matrix b_ekc = r(b)
scalar ekc_tp = b_ekc[1,1]
scalar ekc_se = sqrt(V_ekc[1,1])
scalar ekc_ci_low = ekc_tp - 1.96 * ekc_se
scalar ekc_ci_high = ekc_tp + 1.96 * ekc_se

* Export SDM summary table
clear
set obs 1
gen double rho_spatial = scalar(rho_spatial)
gen double se_rho = scalar(se_rho)
gen double theta_spillover_gdppc = scalar(theta_w1)
gen double se_theta = scalar(se_theta1)
gen double beta_ln_gdppc = scalar(b_y1)
gen double beta_ln_gdppc_sq = scalar(b_y2)
gen double ekc_turning_point_usd = scalar(ekc_tp)
gen double ekc_se_usd = scalar(ekc_se)
gen double ekc_ci_low_usd = scalar(ekc_ci_low)
gen double ekc_ci_high_usd = scalar(ekc_ci_high)
gen int n_countries = 42
export delimited using "data/processed/stata/sdm_results.csv", replace

* ============================================================================
* PART B: Panel Stochastic Frontier Analysis (Model 5 — Municipal Efficiency)
* ============================================================================
use "data/processed/sfa_panel.dta", clear
xtset country_id year

xtfrontier ln_recovery_output ln_cap ln_lab ln_eng year, tvd
predict double te_score, te

scalar sfa_ll = e(ll)
scalar sfa_gamma = e(gamma)
scalar sfa_sigma2 = e(sigma2)
scalar sfa_eta = _b[eta:_cons]
scalar sfa_mu = _b[mu:_cons]

* Keep 2024 country technical efficiency scores alongside panel mean efficiency
bysort country_id: egen double te_panel_mean = mean(te_score)
keep if year == 2024
gsort -te_score

gen double model_gamma = scalar(sfa_gamma)
gen double model_sigma2 = scalar(sfa_sigma2)
gen double model_eta_decay = scalar(sfa_eta)
gen double model_loglik = scalar(sfa_ll)

keep iso3 country_name region_group year formal_collection_share te_score te_panel_mean ///
     model_gamma model_sigma2 model_eta_decay model_loglik
export delimited using "data/processed/stata/sfa_efficiency.csv", replace

display as result "[Stage 5-Stata] Spatial Durbin (spregress) & Panel SFA (xtfrontier) complete."
