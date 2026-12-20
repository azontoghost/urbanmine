*! Stage 6 (Stata 17 MP): City-Scale Heterogeneity & Spatial Durbin Models (N = 323 GHS-UCDB Cities)
*! Estimates cluster-robust OLS and ML Spatial Durbin regressions for urban ore wealth density
*! and hazardous informal toxicity burden across 323 global urban centres.

version 17.0
clear all
set more off

capture mkdir "data/processed/stata"

use "data/processed/city_econometric_panel.dta", clear
sort city_id

* Set spatial coordinates across 323 cities (WGS84 latlong km)
spset city_id, coord(lon lat) coordsys(latlong, kilometers)
spmatrix create idistance Wcity, replace normalize(row)

tempfile res_dta
postfile ch str20 model_id str20 depvar str24 estimator str32 param double coef double se double stat double pval int n_obs double r2_or_ll using `res_dta', replace

* M1: Cluster-robust OLS for Log Critical-Mineral Ore Density ($M/km2)
regress ln_ore_density ln_gdp_pc_ppp ln_pop_density is_coastal urban_hdi_2020 epr_active, vce(cluster country_id)
local n1 = e(N)
local r2_1 = e(r2)
foreach p in ln_gdp_pc_ppp ln_pop_density is_coastal urban_hdi_2020 epr_active _cons {
    local b = _b[`p']
    local se = _se[`p']
    local tv = `b' / `se'
    local pv = 2 * ttail(e(df_r), abs(`tv'))
    post ch ("M1_OLS_Ore") ("ln_ore_density") ("OLS (Clustered)") ("`p'") (`b') (`se') (`tv') (`pv') (`n1') (`r2_1')
}

* M2: Cluster-robust OLS for Log Toxic External Damage Density ($/km2)
regress ln_tox_density is_coastal is_informal_hub temp_anomaly_2024_c ln_gdp_pc_ppp ln_pop_density basel_active, vce(cluster country_id)
local n2 = e(N)
local r2_2 = e(r2)
foreach p in is_coastal is_informal_hub temp_anomaly_2024_c ln_gdp_pc_ppp ln_pop_density basel_active _cons {
    local b = _b[`p']
    local se = _se[`p']
    local tv = `b' / `se'
    local pv = 2 * ttail(e(df_r), abs(`tv'))
    post ch ("M2_OLS_Tox") ("ln_tox_density") ("OLS (Clustered)") ("`p'") (`b') (`se') (`tv') (`pv') (`n2') (`r2_2')
}

* M3: ML Spatial Durbin Model for Urban Ore Density (dvarlag + ivarlag on ln_gdp_pc_ppp)
spregress ln_ore_density ln_gdp_pc_ppp ln_pop_density is_coastal urban_hdi_2020 epr_active, ///
    ml dvarlag(Wcity) ivarlag(Wcity: ln_gdp_pc_ppp)
local n3 = e(N)
local ll3 = e(ll)
foreach p in ln_gdp_pc_ppp ln_pop_density is_coastal urban_hdi_2020 epr_active _cons {
    local b = _b[ln_ore_density:`p']
    local se = _se[ln_ore_density:`p']
    local zv = `b' / `se'
    local pv = 2 * normal(-abs(`zv'))
    post ch ("M3_SDM_Ore") ("ln_ore_density") ("Spatial Durbin (ML)") ("`p'") (`b') (`se') (`zv') (`pv') (`n3') (`ll3')
}
foreach sp_p in ln_ore_density ln_gdp_pc_ppp {
    local b = _b[Wcity:`sp_p']
    local se = _se[Wcity:`sp_p']
    local zv = `b' / `se'
    local pv = 2 * normal(-abs(`zv'))
    local pname = cond("`sp_p'" == "ln_ore_density", "rho_spatial_lag", "theta_w_gdppc")
    post ch ("M3_SDM_Ore") ("ln_ore_density") ("Spatial Durbin (ML)") ("`pname'") (`b') (`se') (`zv') (`pv') (`n3') (`ll3')
}

* M4: ML Spatial Autoregressive / Durbin Model for Urban Toxic Damage Density
spregress ln_tox_density is_coastal is_informal_hub temp_anomaly_2024_c ln_gdp_pc_ppp ln_pop_density basel_active, ///
    ml dvarlag(Wcity)
local n4 = e(N)
local ll4 = e(ll)
foreach p in is_coastal is_informal_hub temp_anomaly_2024_c ln_gdp_pc_ppp ln_pop_density basel_active _cons {
    local b = _b[ln_tox_density:`p']
    local se = _se[ln_tox_density:`p']
    local zv = `b' / `se'
    local pv = 2 * normal(-abs(`zv'))
    post ch ("M4_SDM_Tox") ("ln_tox_density") ("Spatial Durbin (ML)") ("`p'") (`b') (`se') (`zv') (`pv') (`n4') (`ll4')
}
local b_rt = _b[Wcity:ln_tox_density]
local se_rt = _se[Wcity:ln_tox_density]
local z_rt = `b_rt' / `se_rt'
local p_rt = 2 * normal(-abs(`z_rt'))
post ch ("M4_SDM_Tox") ("ln_tox_density") ("Spatial Durbin (ML)") ("rho_spatial_lag") (`b_rt') (`se_rt') (`z_rt') (`p_rt') (`n4') (`ll4')

postclose ch
use `res_dta', clear
export delimited using "data/processed/stata/city_regressions.csv", replace

display as result "[Stage 6-Stata] City-scale OLS & Spatial Durbin models (N=323) complete."
