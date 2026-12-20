param(
    [switch]$SkipIngest
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $RepoRoot

$RScript = "C:\Program Files\R\R-4.5.2\bin\Rscript.exe"
$StataExe = "C:\Program Files\Stata17\StataMP-64.exe"

function Invoke-Checked {
    param([string]$Label, [scriptblock]$Cmd)
    Write-Host "==> $Label" -ForegroundColor Cyan
    & $Cmd
    if ($LASTEXITCODE -ne 0) {
        throw "$Label failed with exit code $LASTEXITCODE"
    }
}

function Invoke-StataDo {
    param([string]$DoPath, [string]$LogName)
    Write-Host "==> Stata 17 MP: $DoPath" -ForegroundColor Cyan
    Start-Process -FilePath $StataExe -ArgumentList '/e', 'do', "$DoPath" -WorkingDirectory $RepoRoot -Wait
    $LogPath = Join-Path $RepoRoot $LogName
    if (-not (Test-Path $LogPath)) {
        throw "Expected Stata log not found: $LogPath"
    }
    $logText = Get-Content $LogPath -Raw
    if ($logText -match "(?m)^r\(\d+\);") {
        Write-Host $logText
        throw "Stata aborted inside $DoPath (see $LogPath)"
    }
    Write-Host "    Stata log verified clean: $LogName" -ForegroundColor Green
}

try {
    $CacheFlag = if ($SkipIngest) { "--use-cache" } else { "" }
    if ($SkipIngest) {
        Invoke-Checked "Python Module A (cache): GHS-UCDB Global Cities" { python "pipeline/python/00a_ingest_ghs_ucdb.py" --use-cache }
        Invoke-Checked "Python Module B (cache): CEPII BACI V202601 Trade" { python "pipeline/python/00b_ingest_cepii_baci.py" --use-cache }
        Invoke-Checked "Python Module C (cache): JRC ERA5-Land + NASA POWER Climate" { python "pipeline/python/00c_ingest_era5_land.py" --use-cache }
        Invoke-Checked "Python Module E (cache): EXIOBASE 3.8.2 MRIO" { python "pipeline/python/00e_ingest_exiobase_mrio.py" --use-cache }
    } else {
        Invoke-Checked "Python Module A: GHS-UCDB Global Cities" { python "pipeline/python/00a_ingest_ghs_ucdb.py" }
        Invoke-Checked "Python Module B: CEPII BACI V202601 Trade" { python "pipeline/python/00b_ingest_cepii_baci.py" }
        Invoke-Checked "Python Module C: JRC ERA5-Land + NASA POWER Climate" { python "pipeline/python/00c_ingest_era5_land.py" }
        Invoke-Checked "Python Module E: EXIOBASE 3.8.2 MRIO" { python "pipeline/python/00e_ingest_exiobase_mrio.py" }
    }
    Invoke-Checked "Python Module D: Empirical Ground-Truth Audits & Corridors" { python "pipeline/python/00d_ground_truth_validation.py" }
    if (-not $SkipIngest) {
        Invoke-Checked "Python Stage 0: Public API & Primary Staging Merge" { python "pipeline/python/00_ingest_public_data.py" }
    } else {
        Invoke-Checked "Python Stage 0 (cache): Primary Staging Merge" { python "pipeline/python/00_ingest_public_data.py" --use-cache }
    }
    Invoke-Checked "Python Stage 1: Weibull Stock-Flow & Monte Carlo" { python "pipeline/python/01_weibull_urban_mining.py" }
    Invoke-Checked "Python Stage 2: Transboundary Leakage GNN" { python "pipeline/python/02_trade_leakage_gnn.py" }
    Invoke-Checked "Python Stage 3: Sparse MRIO & Two-Stage SMILP" { python "pipeline/python/03_mrio_valorization.py" }
    Invoke-Checked "Python Stage 4: City Inequality & Spatial Econometric Panel" { python "pipeline/python/04_city_econometrics_inequality.py" }

    Invoke-Checked "R Stage 1: BYM2 Spatial-Temporal Bayesian Imputation" { & $RScript "pipeline/r/01_bym2_informal_imputation.R" }
    Invoke-Checked "R Stage 2: MRIO SDA & LCA Pareto Frontier" { & $RScript "pipeline/r/02_sda_lca_pareto.R" }

    Invoke-StataDo "pipeline/stata/01_csdid_epr_policy.do" "01_csdid_epr_policy.log"
    Invoke-StataDo "pipeline/stata/02_spatial_durbin_sfpanel.do" "02_spatial_durbin_sfpanel.log"
    Invoke-StataDo "pipeline/stata/03_city_heterogeneity_regressions.do" "03_city_heterogeneity_regressions.log"

    Invoke-Checked "Python Stage 6: Bundle Export & 300-DPI Figures" { python "pipeline/python/05_export_workbench_bundle.py" }
    Write-Host "`nAll Python -> R -> Stata pipeline stages completed successfully." -ForegroundColor Green
}
finally {
    Pop-Location
}
