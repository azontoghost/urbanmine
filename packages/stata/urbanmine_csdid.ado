*! urbanmine_csdid v0.2.0 - Regulatory Waste Leakage Staggered DiD Wrapper
*! Author: Samuel Asumadu Sarkodie (https://orcid.org/0000-0001-5035-5983)
program define urbanmine_csdid
    version 17.0
    syntax varlist(min=1 max=1) [if] [in], Gvar(varname) Id(varname) Time(varname) [Covariates(varlist)]
    marksample touse
    display as text "UrbanMine Twin Staggered DiD Diagnostic on `varlist' (cohort `gvar')"
    xtset `id' `time'
    tempvar treated_post
    gen byte `treated_post' = (`gvar' > 0 & `time' >= `gvar') if `touse'
    xtreg `varlist' `treated_post' `covariates' i.`time' if `touse', fe vce(cluster `id')
end
