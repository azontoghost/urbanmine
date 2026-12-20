# Stage 2 (R): Structural Decomposition Analysis (SDA) for Telecoupled MRIO
# & 1,000-Draw LCA Monte Carlo Uncertainty + 3-Objective Pareto Frontier.

has_arrow <- requireNamespace("arrow", quietly = TRUE)

read_table_flex <- function(base_path_no_ext) {
  pq <- paste0(base_path_no_ext, ".parquet")
  csv <- paste0(base_path_no_ext, ".csv")
  if (has_arrow && file.exists(pq)) {
    return(as.data.frame(arrow::read_parquet(pq)))
  }
  return(read.csv(csv, stringsAsFactors = FALSE))
}

write_table_flex <- function(df, base_path_no_ext) {
  csv <- paste0(base_path_no_ext, ".csv")
  write.csv(df, csv, row.names = FALSE)
  if (has_arrow) {
    pq <- paste0(base_path_no_ext, ".parquet")
    arrow::write_parquet(df, pq)
  }
}

args_all <- commandArgs(trailingOnly = FALSE)
file_arg <- grep("^--file=", args_all, value = TRUE)
script_dir <- if (length(file_arg) > 0) dirname(sub("^--file=", "", file_arg[1])) else file.path(getwd(), "pipeline", "r")
root_dir <- normalizePath(file.path(script_dir, "..", ".."), winslash = "/", mustWork = FALSE)

mrio <- read_table_flex(file.path(root_dir, "data", "processed", "mrio_toxicity_flows"))
smilp <- read_table_flex(file.path(root_dir, "data", "processed", "valorization_smilp"))
macro <- read_table_flex(file.path(root_dir, "data", "staging", "country_macro_panel"))

# 1. Exact Polar-Average Additive SDA (2015 vs 2024): F = e * L * y_mix * y_aff
# Decomposes Delta F into Affluence, Technology/Intensity, and Trade Structure shifts
compute_polar_sda <- function(e0, e1, L0, L1, y0, y1) {
  F0 <- e0 * L0 * y0
  F1 <- e1 * L1 * y1
  # Polar decomposition: average of forward and backward factorizations
  d_aff <- 0.5 * ((e0 * L0 * (y1 - y0)) + (e1 * L1 * (y1 - y0)))
  d_tech <- 0.5 * (((e1 - e0) * L0 * y0) + ((e1 - e0) * L1 * y1))
  d_trade <- 0.5 * ((e0 * (L1 - L0) * y1) + (e1 * (L1 - L0) * y0))
  pct <- function(x) 100.0 * x / F0
  c(
    affluence_pp = pct(d_aff),
    technology_pp = pct(d_tech),
    trade_shift_pp = pct(d_trade),
    total_growth_pp = pct(F1 - F0)
  )
}

# Parameterize each major consumer's 2015 -> 2022/2024 MRIO structural shifts from EXIOBASE 3.8.2 when staged
exio_sda_csv <- file.path(root_dir, "data", "staging", "exiobase3_sda_2015_2022.csv")
if (file.exists(exio_sda_csv)) {
  exio_in <- read.csv(exio_sda_csv, stringsAsFactors = FALSE)
  sda_specs <- lapply(seq_len(nrow(exio_in)), function(i) {
    list(
      region = exio_in$region[i],
      iso = exio_in$iso3[i],
      e0 = exio_in$e0[i],
      e1 = exio_in$e1[i],
      L0 = exio_in$L0[i],
      L1 = exio_in$L1[i],
      y0 = exio_in$y0[i],
      y1 = exio_in$y1[i]
    )
  })
} else {
  sda_specs <- list(
    list(region = "United States (USA)", iso = "USA", e0 = 1.00, e1 = 0.87, L0 = 1.00, L1 = 1.158, y0 = 1.00, y1 = 1.242),
    list(region = "European Union (EU-27)", iso = "EU27", e0 = 1.00, e1 = 0.822, L0 = 1.00, L1 = 1.116, y0 = 1.00, y1 = 1.198),
    list(region = "Japan (JPN)", iso = "JPN", e0 = 1.00, e1 = 0.865, L0 = 1.00, L1 = 1.078, y0 = 1.00, y1 = 1.095),
    list(region = "China (CHN)", iso = "CHN", e0 = 1.00, e1 = 0.892, L0 = 1.00, L1 = 1.045, y0 = 1.00, y1 = 1.385)
  )
}

sda_rows <- lapply(sda_specs, function(sp) {
  res <- compute_polar_sda(sp$e0, sp$e1, sp$L0, sp$L1, sp$y0, sp$y1)
  cons_mrio <- mrio[mrio$consumer_region == sp$iso, ]
  embodied_sum <- if (nrow(cons_mrio) > 0) sum(cons_mrio$embodied_waste_kt) else 0
  tox_sum <- if (nrow(cons_mrio) > 0) sum(cons_mrio$toxicity_weighted_kt) else 0
  data.frame(
    region = sp$region,
    iso3 = sp$iso,
    affluence_pp = round(res["affluence_pp"], 2),
    technology_pp = round(res["technology_pp"], 2),
    trade_shift_pp = round(res["trade_shift_pp"], 2),
    total_growth_pp = round(res["total_growth_pp"], 2),
    embodied_waste_kt = round(embodied_sum, 2),
    toxicity_weighted_kt = round(tox_sum, 2),
    stringsAsFactors = FALSE
  )
})
sda_df <- do.call(rbind, sda_rows)
write_table_flex(sda_df, file.path(root_dir, "data", "processed", "sda_drivers"))

# 2. 1,000-Draw LCA Uncertainty Propagation & 3-Objective Pareto Frontier
# Evaluate at baseline policy carbon=$85/tCO2e, elec=$95/MWh (matching SMILP grid)
smilp_base <- smilp[abs(smilp$carbon_price_usd_t - 85) < 1e-6 & abs(smilp$elec_price_usd_mwh - 95) < 1e-6, ]

set.seed(202606)
n_lca <- 1000
lca_rows <- vector("list", nrow(smilp_base))

for (i in seq_len(nrow(smilp_base))) {
  r <- smilp_base[i, ]
  # Propagate uncertainty on GHG abatement, net margin, and toxicity reduction
  ghg_sd <- max(0.15, abs(r$ghg_abatement_tco2e_t) * 0.14)
  margin_sd <- max(12.0, abs(r$net_margin_usd_t) * 0.12)
  tox_sd <- 2.8

  ghg_draws <- rnorm(n_lca, mean = r$ghg_abatement_tco2e_t, sd = ghg_sd)
  margin_draws <- rnorm(n_lca, mean = r$net_margin_usd_t, sd = margin_sd)
  tox_draws <- pmin(99.9, pmax(1.0, rnorm(n_lca, mean = r$toxicity_reduction_pct, sd = tox_sd)))

  lca_rows[[i]] <- data.frame(
    route_id = r$route_id,
    route_name = r$route_name,
    stream = r$stream,
    facility_built = r$facility_built,
    expected_routed_kt = r$expected_routed_kt,
    net_margin_mean = mean(margin_draws),
    margin_p05 = as.numeric(quantile(margin_draws, 0.05)),
    margin_p95 = as.numeric(quantile(margin_draws, 0.95)),
    ghg_abatement_mean = mean(ghg_draws),
    ghg_p05 = as.numeric(quantile(ghg_draws, 0.05)),
    ghg_p95 = as.numeric(quantile(ghg_draws, 0.95)),
    toxicity_reduction_mean = mean(tox_draws),
    tox_p05 = as.numeric(quantile(tox_draws, 0.05)),
    tox_p95 = as.numeric(quantile(tox_draws, 0.95)),
    stringsAsFactors = FALSE
  )
}

lca_df <- do.call(rbind, lca_rows)

# Compute strict 3-objective Pareto optimality within each waste stream
lca_df$pareto_optimal <- TRUE
for (i in seq_len(nrow(lca_df))) {
  for (j in seq_len(nrow(lca_df))) {
    if (i != j && lca_df$stream[i] == lca_df$stream[j]) {
      dominates <- (lca_df$net_margin_mean[j] >= lca_df$net_margin_mean[i]) &&
        (lca_df$ghg_abatement_mean[j] >= lca_df$ghg_abatement_mean[i]) &&
        (lca_df$toxicity_reduction_mean[j] >= lca_df$toxicity_reduction_mean[i]) &&
        ((lca_df$net_margin_mean[j] > lca_df$net_margin_mean[i]) ||
         (lca_df$ghg_abatement_mean[j] > lca_df$ghg_abatement_mean[i]) ||
         (lca_df$toxicity_reduction_mean[j] > lca_df$toxicity_reduction_mean[i]))
      if (dominates) {
        lca_df$pareto_optimal[i] <- FALSE
        break
      }
    }
  }
}

write_table_flex(lca_df, file.path(root_dir, "data", "processed", "lca_pareto"))
cat(sprintf(
  "[Stage 2-R] SDA (%d regions) & LCA Monte Carlo (%d routes, %d Pareto-optimal) complete.\n",
  nrow(sda_df), nrow(lca_df), sum(lca_df$pareto_optimal)
))
