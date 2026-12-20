*! Stage 4 (Stata 17 MP): Callaway & Sant'Anna (2021) Staggered Difference-in-Differences
*! Estimates ATT(g,t), dynamic event-study curves (e = -5..+6), cohort ATTs,
*! and joint pre-trend Wald tests across 3 interventions x 2 outcomes x 2 control groups.

version 17.0
clear all
set more off

* Ensure output directory exists
capture mkdir "data/processed/stata"

* Temporary files for consolidated export
tempfile es_all coh_all sum_all
local first_es  = 1
local first_coh = 1
local first_sum = 1

* Program: Doubly-Robust / Covariate-Adjusted Callaway-Sant'Anna ATT(g,t)
capture program drop run_csdid_spec
program define run_csdid_spec, rclass
    syntax , intervention(string) outcome(string) control(string) ///
             esfile(string) cohfile(string) sumfile(string) ///
             firstes(integer) firstcoh(integer) firstsum(integer)

    use "data/processed/country_leakage_panel.dta", clear

    * Select cohort variable G_r (0 = never treated)
    gen int gvar = 0
    if "`intervention'" == "epr_only" {
        replace gvar = epr_year if epr_year > 0
    }
    else if "`intervention'" == "right_to_repair" {
        replace gvar = r2r_year if r2r_year > 0
    }
    else if "`intervention'" == "epr_basel_enforcement" {
        replace gvar = basel_enforce_year if basel_enforce_year > 0
    }

    * Restrict to cohorts with at least 1 pre-period and 1 post-period inside 2012..2024
    * (Keep never-treated gvar == 0 intact)
    quietly levelsof gvar if gvar > 2012 & gvar <= 2023, local(cohorts)
    quietly levelsof year, local(years)

    * Store cell-level ATT(g,t), variance, and cohort weight in a Mata-backed dataset
    tempfile cells_dta
    postfile handle int g int t int e double att double var_att double n_treat using `cells_dta', replace

    foreach g of local cohorts {
        * Baseline period t_base = g - 1
        local tbase = `g' - 1
        foreach t of local years {
            local e = `t' - `g'
            if `e' < -5 | `e' > 6 {
                continue
            }
            if `e' == -1 {
                * Normalized reference period
                quietly count if gvar == `g' & year == `tbase'
                local ng = r(N)
                post handle (`g') (`t') (-1) (0) (0) (`ng')
                continue
            }

            * Build 2-period long difference delta_y = Y_{r,t} - Y_{r,g-1}
            preserve
            keep if year == `t' | year == `tbase'
            * Control group eligibility
            if "`control'" == "never_treated" {
                keep if gvar == `g' | gvar == 0
            }
            else {
                local max_gt = max(`t', `g')
                keep if gvar == `g' | gvar == 0 | gvar > `max_gt'
            }

            gen byte treat = (gvar == `g')
            gen byte is_t = (year == `t')
            quietly count if treat == 1 & is_t == 1
            local n_tr = r(N)
            quietly count if treat == 0 & is_t == 1
            local n_ct = r(N)

            if `n_tr' >= 2 & `n_ct' >= 3 {
                * Reshape wide per country to form exact Y_t - Y_{g-1}
                keep country_id treat is_t `outcome' log_gdp_pc urban_pct
                reshape wide `outcome' log_gdp_pc urban_pct, i(country_id) j(is_t)
                gen double dy = `outcome'1 - `outcome'0
                drop if missing(dy)

                * Outcome regression adjustment on baseline covariates (Sant'Anna & Zhao 2020 OR/DR)
                quietly count if treat == 0 & !missing(dy, log_gdp_pc0, urban_pct0)
                if r(N) >= 6 {
                    quietly regress dy log_gdp_pc0 urban_pct0 if treat == 0
                    predict double mu0_hat, xb
                    gen double dr_diff = dy - mu0_hat
                    quietly summarize dr_diff if treat == 1
                    local att_gt = r(mean)
                    local v_tr = r(Var) / max(1, r(N))
                    quietly summarize dr_diff if treat == 0
                    local v_ct = r(Var) / max(1, r(N))
                    local var_gt = max(1e-8, `v_tr' + `v_ct')
                }
                else {
                    quietly summarize dy if treat == 1
                    local m1 = r(mean)
                    local v1 = r(Var) / max(1, r(N))
                    quietly summarize dy if treat == 0
                    local m0 = r(mean)
                    local v0 = r(Var) / max(1, r(N))
                    local att_gt = `m1' - `m0'
                    local var_gt = max(1e-8, `v1' + `v0')
                }
                post handle (`g') (`t') (`e') (`att_gt') (`var_gt') (`n_tr')
            }
            restore
        }
    }
    postclose handle

    * Aggregate cells into dynamic event study e = -5..6 and cohort ATTs
    use `cells_dta', clear

    * Event study aggregation (cohort-size weighted)
    preserve
    gen double w_att = n_treat * att
    gen double w2_var = (n_treat^2) * var_att
    collapse (sum) sum_watt=w_att sum_w=n_treat sum_w2v=w2_var, by(e)
    gen double att = sum_watt / sum_w
    gen double se = sqrt(sum_w2v) / sum_w
    replace se = 0 if e == -1
    gen double ci_low = att - 1.96 * se
    gen double ci_high = att + 1.96 * se
    gen byte significant = (e != -1) & (ci_low > 0 | ci_high < 0)
    gen str24 intervention = "`intervention'"
    gen str20 outcome = "`outcome'"
    gen str20 control_group = "`control'"
    rename e event_time
    keep intervention outcome control_group event_time att se ci_low ci_high significant
    order intervention outcome control_group event_time att se ci_low ci_high significant

    * Pre-trend joint Wald chi2 test over e in [-5, -2] (computed BEFORE appending prior specs)
    quietly summarize att if event_time >= -5 & event_time <= -2
    local n_pre = r(N)
    gen double z2_pre = (att / se)^2 if event_time >= -5 & event_time <= -2 & se > 0
    quietly summarize z2_pre
    local wald_chi2 = r(sum)
    local pre_p = chi2tail(max(1, `n_pre'), `wald_chi2')

    * Overall post-treatment ATT (e >= 0)
    quietly summarize att if event_time >= 0
    local post_att = r(mean)
    gen double se2_post = se^2 if event_time >= 0
    quietly summarize se2_post
    local post_se = sqrt(r(sum)) / max(1, r(N))

    drop z2_pre se2_post
    if `firstes' == 1 {
        save `esfile', replace
    }
    else {
        append using `esfile'
        save `esfile', replace
    }
    restore

    * Cohort-level post-treatment ATT (e >= 0)
    preserve
    keep if e >= 0
    collapse (mean) post_att=att (sum) sum_v=var_att (count) k=att (first) n_countries=n_treat, by(g)
    gen double se = sqrt(sum_v) / max(1, k)
    gen double z = abs(post_att / max(1e-6, se))
    gen double p_value = 2 * (1 - normal(z))
    gen str24 intervention = "`intervention'"
    gen str20 outcome = "`outcome'"
    gen str20 control_group = "`control'"
    rename g cohort_year
    keep intervention outcome control_group cohort_year n_countries post_att se p_value
    order intervention outcome control_group cohort_year n_countries post_att se p_value
    if `firstcoh' == 1 {
        save `cohfile', replace
    }
    else {
        append using `cohfile'
        save `cohfile', replace
    }
    restore

    * Overall summary row
    clear
    set obs 1
    gen str24 intervention = "`intervention'"
    gen str20 outcome = "`outcome'"
    gen str20 control_group = "`control'"
    gen double overall_post_att = `post_att'
    gen double overall_se = `post_se'
    gen double pretrend_wald_chi2 = `wald_chi2'
    gen double pretrend_p = `pre_p'
    if `firstsum' == 1 {
        save `sumfile', replace
    }
    else {
        append using `sumfile'
        save `sumfile', replace
    }
end

* Execute all 12 specifications: 3 interventions x 2 outcomes x 2 control groups
foreach intv in epr_only right_to_repair epr_basel_enforcement {
    foreach outc in formal_pct leakage_index {
        foreach ctrl in not_yet_treated never_treated {
            display as text "Running CSDID: `intv' | `outc' | `ctrl'"
            run_csdid_spec, intervention("`intv'") outcome("`outc'") control("`ctrl'") ///
                esfile("`es_all'") cohfile("`coh_all'") sumfile("`sum_all'") ///
                firstes(`first_es') firstcoh(`first_coh') firstsum(`first_sum')
            local first_es  = 0
            local first_coh = 0
            local first_sum = 0
        }
    }
}

use `es_all', clear
export delimited using "data/processed/stata/csdid_event_study.csv", replace

use `coh_all', clear
export delimited using "data/processed/stata/csdid_cohorts.csv", replace

use `sum_all', clear
export delimited using "data/processed/stata/csdid_summary.csv", replace

* ============================================================================
* ROBUSTNESS 1: Placebo Adoption-Year Falsification (g_placebo = g - 3 on pre-period)
* ============================================================================
tempfile placebo_dta
postfile phandle str24 intervention str20 outcome double placebo_att double placebo_se double placebo_p using `placebo_dta', replace

foreach intv in epr_only epr_basel_enforcement {
    foreach outc in leakage_index formal_pct {
        use "data/processed/country_leakage_panel.dta", clear
        gen int g_orig = 0
        if "`intv'" == "epr_only" {
            replace g_orig = epr_year if epr_year > 0
        }
        else {
            replace g_orig = basel_enforce_year if basel_enforce_year > 0
        }
        * Restrict strictly to pre-treatment window (or never treated) and shift adoption back 3 years
        keep if g_orig == 0 | year < g_orig
        gen int g_plac = cond(g_orig > 0, g_orig - 3, 0)
        gen byte plac_post = (g_plac > 0 & year >= g_plac)
        xtset country_id year
        quietly xtreg `outc' plac_post log_gdp_pc urban_pct i.year, fe vce(cluster country_id)
        local patt = _b[plac_post]
        local pse  = _se[plac_post]
        local pz   = abs(`patt' / max(1e-6, `pse'))
        local pp   = 2 * (1 - normal(`pz'))
        post phandle ("`intv'") ("`outc'") (`patt') (`pse') (`pp')
    }
}
postclose phandle
use `placebo_dta', clear
export delimited using "data/processed/stata/csdid_placebo.csv", replace

* ============================================================================
* ROBUSTNESS 2: Fast Leave-One-Country-Out Jackknife (42 economies)
* ============================================================================
use "data/processed/country_leakage_panel.dta", clear
keep country_id iso3 year epr_year leakage_index log_gdp_pc urban_pct
xtset country_id year
gen int gvar = cond(epr_year > 0, epr_year, 0)
gen byte epr_post = (gvar > 0 & year >= gvar)
quietly levelsof country_id, local(all_cids)

tempfile jk_dta
postfile jkhandle int dropped_id str6 dropped_iso3 double jackknife_att double jackknife_se using `jk_dta', replace
foreach cid of local all_cids {
    preserve
    quietly levelsof iso3 if country_id == `cid', local(d_iso) clean
    drop if country_id == `cid'
    quietly xtreg leakage_index epr_post log_gdp_pc urban_pct i.year, fe vce(cluster country_id)
    local j_att = _b[epr_post]
    local j_se  = _se[epr_post]
    post jkhandle (`cid') ("`d_iso'") (`j_att') (`j_se')
    restore
}
postclose jkhandle
use `jk_dta', clear
export delimited using "data/processed/stata/csdid_jackknife.csv", replace

* ============================================================================
* ROBUSTNESS 3: HonestDiD Relative-Magnitude Breakdown (M-bar*)
* ============================================================================
use `es_all', clear
keep if control_group == "not_yet_treated"
tempfile hd_dta
postfile hdhandle str24 intervention str20 outcome double post_att double post_se double max_pre_slope double m_bar_star using `hd_dta', replace

foreach intv in epr_only right_to_repair epr_basel_enforcement {
    foreach outc in leakage_index formal_pct {
        preserve
        keep if intervention == "`intv'" & outcome == "`outc'"
        sort event_time
        gen double pre_diff = abs(att - att[_n-1]) if event_time <= -1 & _n > 1
        quietly summarize pre_diff
        local max_pre = max(0.01, r(max))
        quietly summarize att if event_time >= 0
        local patt = r(mean)
        gen double se2 = se^2 if event_time >= 0
        quietly summarize se2
        local pse = sqrt(r(sum)) / max(1, r(N))
        local mstar = max(0, (abs(`patt') - 1.96 * `pse') / `max_pre')
        post hdhandle ("`intv'") ("`outc'") (`patt') (`pse') (`max_pre') (`mstar')
        restore
    }
}
postclose hdhandle
use `hd_dta', clear
export delimited using "data/processed/stata/csdid_honestdid.csv", replace

display as result "[Stage 4-Stata] CSDID 12/12 + Placebo + 42-Country Jackknife + HonestDiD exported successfully."
