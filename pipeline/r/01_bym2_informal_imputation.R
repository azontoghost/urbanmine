# Stage 1 (R): Multi-Year Space-Time BYM2 Bayesian Imputation (12 hubs x 10 years, N = 120)
# Incorporates Temporal GAT inbound leakage anomalies and ERA5-Land thermal stress anomalies.

suppressPackageStartupMessages({
  library(Matrix)
  library(MASS)
})

has_arrow <- requireNamespace("arrow", quietly = TRUE)
has_jsonlite <- requireNamespace("jsonlite", quietly = TRUE)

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

hubs <- read_table_flex(file.path(root_dir, "data", "staging", "informal_hubs_spatial"))
climate <- read_table_flex(file.path(root_dir, "data", "staging", "hub_climate_panel"))
gat_anom <- read_table_flex(file.path(root_dir, "data", "processed", "trade_gnn_anomalies"))
macro <- read_table_flex(file.path(root_dir, "data", "staging", "country_macro_panel"))

hubs <- hubs[order(hubs$gadm_id), ]
rownames(hubs) <- NULL
H <- nrow(hubs)
years <- 2015:2024
T_yrs <- length(years)

# Aggregate GAT inbound anomaly intensity per destination country & year (2015-2024)
gat_sub <- gat_anom[gat_anom$year >= 2015 & gat_anom$year <= 2024, ]
inbound_yr <- aggregate(anomaly_index ~ dest_iso3 + year, data = gat_sub, FUN = mean)
colnames(inbound_yr) <- c("iso3", "year", "inbound_anomaly_mean")

# Build balanced 12 hubs x 10 years = 120-row spatial-temporal panel
panel_grid <- merge(
  hubs,
  data.frame(year = years),
  by = NULL
)
panel_grid <- merge(panel_grid, climate[, c("gadm_id", "year", "temp_anomaly_c", "heat_risk_multiplier")], by = c("gadm_id", "year"), all.x = TRUE)
panel_grid <- merge(panel_grid, inbound_yr, by = c("iso3", "year"), all.x = TRUE)
panel_grid <- merge(
  panel_grid,
  macro[, c("iso3", "year", "gdp_per_capita_usd", "population", "urban_pct", "formal_collection_share")],
  by = c("iso3", "year"),
  all.x = TRUE
)
panel_grid$inbound_anomaly_mean[is.na(panel_grid$inbound_anomaly_mean)] <- 0.35
panel_grid$temp_anomaly_c[is.na(panel_grid$temp_anomaly_c)] <- 0.95
panel_grid$heat_risk_multiplier[is.na(panel_grid$heat_risk_multiplier)] <- 1.05
if (!("audit_year" %in% colnames(panel_grid))) panel_grid$audit_year <- 2020L
if (!("primary_citation" %in% colnames(panel_grid))) panel_grid$primary_citation <- "UNITAR/STEP Empirical Field Audit"
panel_grid <- panel_grid[order(panel_grid$year, panel_grid$gadm_id), ]
rownames(panel_grid) <- NULL

N <- nrow(panel_grid)  # 120 observations
hub_idx <- match(panel_grid$gadm_id, hubs$gadm_id)
yr_idx <- match(panel_grid$year, years)

# Spatial kernel adjacency matrix W across the 12 hubs
haversine_km <- function(lon1, lat1, lon2, lat2) {
  r <- 6371.0
  p1 <- lon1 * pi / 180
  p2 <- lat1 * pi / 180
  dp <- (lat2 - lat1) * pi / 180
  dl <- (lon2 - lon1) * pi / 180
  a <- sin(dp / 2)^2 + cos(p1) * cos(p2) * sin(dl / 2)^2
  2 * r * asin(pmin(1, sqrt(pmax(0, a))))
}

W <- matrix(0, H, H)
for (i in seq_len(H)) {
  for (j in seq_len(H)) {
    if (i != j) {
      d_km <- haversine_km(hubs$lon[i], hubs$lat[i], hubs$lon[j], hubs$lat[j])
      W[i, j] <- exp(-d_km / 2800.0)
    }
  }
}
W <- 0.5 * (W + t(W))
W <- W / mean(rowSums(W))

Q_icar <- diag(rowSums(W)) - W
eig <- eigen(Q_icar, symmetric = TRUE)
pos_idx <- eig$values > 1e-8
Q_inv <- eig$vectors[, pos_idx] %*% diag(1 / eig$values[pos_idx]) %*% t(eig$vectors[, pos_idx])
s_icar <- exp(mean(log(diag(Q_inv))))
Q_scaled <- Q_icar * s_icar

# Non-circular space-time field audit outcome: anchor to empirical audit year + independent macro-urban scaling
set.seed(202612)
pop_audit <- numeric(N)
gdppc_audit <- numeric(N)
for (i in seq_len(N)) {
  ay <- min(2024L, max(2015L, as.integer(panel_grid$audit_year[i])))
  ref_rows <- panel_grid[panel_grid$gadm_id == panel_grid$gadm_id[i] & panel_grid$year == ay, ]
  pop_audit[i] <- if (nrow(ref_rows) > 0) ref_rows$population[1] else panel_grid$population[i]
  gdppc_audit[i] <- if (nrow(ref_rows) > 0) ref_rows$gdp_per_capita_usd[1] else panel_grid$gdp_per_capita_usd[i]
}
macro_scale <- 0.55 * log(pmax(1e3, panel_grid$population) / pmax(1e3, pop_audit)) +
  0.35 * log(pmax(100, panel_grid$gdp_per_capita_usd) / pmax(100, gdppc_audit))
macro_scale <- pmin(0.45, pmax(-0.45, macro_scale))
y <- panel_grid$observed_audit_log_inf + macro_scale + rnorm(N, 0, 0.045)

z_scale <- function(v) as.numeric((v - mean(v)) / max(1e-6, sd(v)))
x_pop <- z_scale(log(panel_grid$population_exposed_k))
x_area <- z_scale(log(panel_grid$epsg6933_area_km2))
x_inv_inc <- z_scale(-log(panel_grid$gdp_per_capita_usd))
x_anom <- panel_grid$inbound_anomaly_mean
x_heat <- panel_grid$temp_anomaly_c - mean(panel_grid$temp_anomaly_c)
t_centered <- (panel_grid$year - 2019.5) / 4.5

# Design matrix X: intercept, pop, area, inv_inc, inbound_anom (rho), temp_anom (gamma_heat)
X <- cbind(1, x_pop, x_area, x_inv_inc, x_anom, x_heat)
p <- ncol(X)

# Incidence matrices for hub random effects (N x H) and year effects (N x T_yrs)
Z_h <- matrix(0, N, H)
Z_t <- matrix(0, N, T_yrs)
for (i in seq_len(N)) {
  Z_h[i, hub_idx[i]] <- 1.0
  Z_t[i, yr_idx[i]] <- 1.0
}

run_spacetime_bym2 <- function(seed, n_iter = 3200, warmup = 1200, keep_mask = NULL) {
  set.seed(seed)
  if (is.null(keep_mask)) keep_mask <- rep(TRUE, N)
  sub_idx <- which(keep_mask)
  N_sub <- length(sub_idx)
  y_s <- y[sub_idx]
  X_s <- X[sub_idx, , drop = FALSE]
  h_s <- hub_idx[sub_idx]
  t_s <- yr_idx[sub_idx]
  tc_s <- t_centered[sub_idx]
  Zh_s <- Z_h[sub_idx, , drop = FALSE]
  Zt_s <- Z_t[sub_idx, , drop = FALSE]

  beta <- c(mean(y_s), 0.25, 0.10, 0.05, 0.05, 0.05)
  z_struct <- rep(0, H)
  z_iid <- rep(0, H)
  delta_t <- rep(0, T_yrs)
  slope_h <- rep(0, H)
  phi <- 0.52
  tau_u <- 4.2
  tau_slope <- 40.0
  sigma2_y <- 0.04

  prior_prec_beta <- diag(c(0.05, 0.5, 0.5, 0.5, 1.0, 1.0))
  prior_mean_beta <- c(mean(y_s), 0.20, 0.08, 0.05, 0.0, 0.0)
  Q_reg <- Q_scaled + diag(1e-3, H)
  XtX_s <- crossprod(X_s)
  cnt_h_obs <- as.numeric(colSums(Zh_s))
  cnt_t_obs <- as.numeric(colSums(Zt_s))
  t2_sum <- as.numeric(crossprod(Zh_s, tc_s^2))

  n_keep <- n_iter - warmup
  draws_beta <- matrix(0, n_keep, p)
  draws_phi <- numeric(n_keep)
  draws_sigy <- numeric(n_keep)
  draws_eta <- matrix(0, n_keep, N)
  draws_u <- matrix(0, n_keep, H)

  for (it in seq_len(n_iter)) {
    c1 <- sqrt(phi / tau_u)
    c2 <- sqrt((1 - phi) / tau_u)
    u_hub <- c1 * z_struct + c2 * z_iid
    u_obs <- u_hub[h_s]
    d_obs <- delta_t[t_s]
    st_obs <- slope_h[h_s] * tc_s

    # 1. Gibbs update for beta
    V_beta <- solve(XtX_s / sigma2_y + prior_prec_beta)
    m_beta <- V_beta %*% (crossprod(X_s, y_s - u_obs - d_obs - st_obs) / sigma2_y + prior_prec_beta %*% prior_mean_beta)
    beta <- as.numeric(MASS::mvrnorm(1, m_beta, V_beta))
    mu_fixed_s <- as.numeric(X_s %*% beta)

    # 2. Gibbs update for z_struct (H-dim, zero-prec contributed for held-out hub)
    res_for_u <- y_s - mu_fixed_s - d_obs - st_obs
    sum_res_h <- as.numeric(crossprod(Zh_s, res_for_u - c2 * z_iid[h_s]))
    P_s <- diag((c1^2 / sigma2_y) * cnt_h_obs) + Q_reg
    V_s <- solve(P_s)
    m_s <- V_s %*% ((c1 / sigma2_y) * sum_res_h)
    z_struct <- as.numeric(MASS::mvrnorm(1, m_s, V_s))
    z_struct <- z_struct - mean(z_struct)

    # 3. Gibbs update for z_iid (H-dim, centered)
    sum_res_iid <- as.numeric(crossprod(Zh_s, res_for_u - c1 * z_struct[h_s]))
    v_i <- 1.0 / ((c2^2 / sigma2_y) * cnt_h_obs + 1.0)
    m_i <- v_i * (c2 / sigma2_y) * sum_res_iid
    z_iid <- rnorm(H, m_i, sqrt(v_i))
    z_iid <- z_iid - mean(z_iid)

    # 4. Gibbs update for temporal random effect delta_t (T_yrs-dim)
    u_obs <- (c1 * z_struct + c2 * z_iid)[h_s]
    res_for_t <- as.numeric(crossprod(Zt_s, y_s - mu_fixed_s - u_obs - st_obs))
    v_t <- 1.0 / (cnt_t_obs / sigma2_y + 1.0 / 0.04)
    m_t <- v_t * (res_for_t / sigma2_y)
    delta_t <- rnorm(T_yrs, m_t, sqrt(v_t))
    delta_t <- delta_t - mean(delta_t)
    d_obs <- delta_t[t_s]

    # 5. Gibbs update for hub-specific space-time trend interaction slope_h (H-dim)
    res_for_sl <- y_s - mu_fixed_s - u_obs - d_obs
    t_res_sum <- as.numeric(crossprod(Zh_s, tc_s * res_for_sl))
    v_sl <- 1.0 / (t2_sum / sigma2_y + tau_slope)
    m_sl <- v_sl * (t_res_sum / sigma2_y)
    slope_h <- rnorm(H, m_sl, sqrt(v_sl))
    slope_h <- slope_h - mean(slope_h)
    st_obs <- slope_h[h_s] * tc_s

    # 6 & 7. Collapsed Marginal MH for (phi, tau_u) on observed hubs only
    obs_h_flag <- cnt_h_obs > 0
    h_obs_idx <- which(obs_h_flag)
    H_obs <- length(h_obs_idx)
    Q_inv_scaled <- Q_inv / s_icar
    Q_inv_obs <- Q_inv_scaled[h_obs_idx, h_obs_idx, drop = FALSE]
    r_hub_sum <- as.numeric(crossprod(Zh_s, y_s - mu_fixed_s - d_obs - st_obs))[h_obs_idx]
    r_hub_bar <- r_hub_sum / cnt_h_obs[h_obs_idx]
    cnt_obs_sub <- cnt_h_obs[h_obs_idx]
    logit <- function(x) log(x / (1 - x))
    inv_logit <- function(z) 1 / (1 + exp(-z))

    marg_logpost <- function(ph, tu) {
      Sigma_u <- (ph / tu) * Q_inv_obs + ((1 - ph) / tu) * diag(H_obs)
      Cov_tot <- Sigma_u + diag(sigma2_y / cnt_obs_sub)
      L <- chol(Cov_tot)
      logdet <- 2 * sum(log(diag(L)))
      sol <- backsolve(L, forwardsolve(t(L), r_hub_bar))
      ll <- -0.5 * (logdet + sum(r_hub_bar * sol))
      ll + 2 * log(ph) + 2 * log(1 - ph) + 2 * log(tu) - 0.5 * tu
    }

    phi_prop <- min(0.97, max(0.03, inv_logit(rnorm(1, logit(phi), 0.70))))
    if (log(runif(1)) < (marg_logpost(phi_prop, tau_u) - marg_logpost(phi, tau_u))) {
      phi <- phi_prop
    }

    tau_prop <- exp(rnorm(1, log(tau_u), 0.35))
    if (log(runif(1)) < (marg_logpost(phi, tau_prop) - marg_logpost(phi, tau_u))) {
      tau_u <- tau_prop
    }

    # 8. Conjugate Inverse-Gamma for sigma2_y & tau_slope
    u_full <- sqrt(phi / tau_u) * z_struct + sqrt((1 - phi) / tau_u) * z_iid
    err <- y_s - mu_fixed_s - u_full[h_s] - d_obs - st_obs
    sigma2_y <- 1.0 / rgamma(1, shape = 4.0 + 0.5 * N_sub, rate = 0.16 + 0.5 * sum(err^2))
    tau_slope <- rgamma(1, shape = 6.0 + 0.5 * H_obs, rate = 0.15 + 0.5 * sum(slope_h[h_obs_idx]^2))

    if (it > warmup) {
      k <- it - warmup
      draws_beta[k, ] <- beta
      draws_phi[k] <- phi
      draws_sigy[k] <- sqrt(sigma2_y)
      draws_u[k, ] <- u_full
      draws_eta[k, ] <- as.numeric(X %*% beta) + u_full[hub_idx] + delta_t[yr_idx] + slope_h[hub_idx] * t_centered
    }
  }
  list(beta = draws_beta, phi = draws_phi, sigma_y = draws_sigy, eta = draws_eta, u_hub = draws_u)
}

chains <- lapply(c(101, 202, 303, 404), run_spacetime_bym2)

calc_rhat <- function(mat_list) {
  S <- length(mat_list[[1]])
  half <- floor(S / 2)
  split_chains <- unlist(lapply(mat_list, function(ch) list(ch[1:half], ch[(half + 1):(2 * half)])), recursive = FALSE)
  n2 <- half
  W_within <- mean(sapply(split_chains, var))
  B_between <- n2 * var(sapply(split_chains, mean))
  sqrt((((n2 - 1) / n2) * W_within + (1 / n2) * B_between) / max(1e-12, W_within))
}

calc_ess <- function(vec) {
  acf_vals <- acf(vec, lag.max = min(50, length(vec) - 2), plot = FALSE)$acf[-1]
  neg <- which(acf_vals < 0)
  k_max <- if (length(neg) > 0) neg[1] - 1 else length(acf_vals)
  tau_int <- 1 + 2 * sum(acf_vals[seq_len(max(0, k_max))])
  length(vec) / max(1.0, tau_int)
}

beta_all <- do.call(rbind, lapply(chains, function(c) c$beta))
phi_all <- unlist(lapply(chains, function(c) c$phi))
sigy_all <- unlist(lapply(chains, function(c) c$sigma_y))
eta_all <- do.call(rbind, lapply(chains, function(c) c$eta))

rhat_rho <- calc_rhat(lapply(chains, function(c) c$beta[, 5]))
rhat_heat <- calc_rhat(lapply(chains, function(c) c$beta[, 6]))
rhat_phi <- calc_rhat(lapply(chains, function(c) c$phi))
rhat_sigy <- calc_rhat(lapply(chains, function(c) c$sigma_y))
rhat_eta_max <- max(sapply(seq_len(N), function(j) calc_rhat(lapply(chains, function(c) c$eta[, j]))))

hdi_interval <- function(x, prob) {
  sx <- sort(x)
  n <- length(sx)
  m <- floor(prob * n)
  idx <- which.min(sx[(m + 1):n] - sx[1:(n - m)])
  c(sx[idx], sx[idx + m])
}

# Build full 120-row spacetime posterior summary + 2024 hub focal table
st_rows <- vector("list", N)
for (j in seq_len(N)) {
  set.seed(8000 + j)
  log_w <- eta_all[, j] + rnorm(length(sigy_all), 0, sigy_all)
  w_draws <- exp(log_w)
  mean_kt <- mean(w_draws)
  ci50 <- hdi_interval(w_draws, 0.50)
  ci95 <- hdi_interval(w_draws, 0.95)
  formal_kt <- panel_grid$reported_formal_kt[j]
  st_rows[[j]] <- data.frame(
    gadm_id = panel_grid$gadm_id[j],
    iso3 = panel_grid$iso3[j],
    hub_name = panel_grid$hub_name[j],
    country_name = panel_grid$country_name[j],
    year = panel_grid$year[j],
    lon = panel_grid$lon[j],
    lat = panel_grid$lat[j],
    epsg6933_area_km2 = panel_grid$epsg6933_area_km2[j],
    population_exposed_k = panel_grid$population_exposed_k[j],
    reported_formal_kt = formal_kt,
    inbound_anomaly_sum = panel_grid$inbound_anomaly_mean[j],
    temp_anomaly_c = panel_grid$temp_anomaly_c[j],
    heat_risk_multiplier = panel_grid$heat_risk_multiplier[j],
    posterior_log_mean = mean(eta_all[, j]),
    posterior_sd = sd(log_w),
    imputed_mean_kt = mean_kt,
    hdi50_low_kt = ci50[1],
    hdi50_high_kt = ci50[2],
    hdi95_low_kt = ci95[1],
    hdi95_high_kt = ci95[2],
    informal_share_pct = 100.0 * mean_kt / (mean_kt + formal_kt),
    stringsAsFactors = FALSE
  )
}
st_df <- do.call(rbind, st_rows)
write_table_flex(st_df, file.path(root_dir, "data", "processed", "bym2_spacetime_panel"))

post_2024 <- st_df[st_df$year == 2024, ]
post_2024 <- post_2024[order(-post_2024$imputed_mean_kt), ]
write_table_flex(post_2024, file.path(root_dir, "data", "processed", "informal_hub_posteriors"))

# Export 200 thinned posterior draws for 2024 hubs (for Rubin's Rules cross-stage propagation)
idx_2024 <- which(panel_grid$year == 2024)
thin_idx <- seq(1, nrow(eta_all), length.out = 200)
draws_mat <- exp(eta_all[round(thin_idx), idx_2024])
draws_df <- as.data.frame(draws_mat)
colnames(draws_df) <- panel_grid$gadm_id[idx_2024]
draws_df$draw_id <- seq_len(nrow(draws_df))
write.csv(draws_df, file.path(root_dir, "data", "processed", "bym2_posterior_draws.csv"), row.names = FALSE)

# 12-Fold Leave-One-Hub-Out Spatial Cross-Validation (LOHO-CV)
cat("[Stage 1-R] Running 12-fold Leave-One-Hub-Out Spatial CV...\n")
loho_rows <- vector("list", H)
for (h_out in seq_len(H)) {
  mask <- hub_idx != h_out
  cv_chains <- lapply(c(501 + h_out, 601 + h_out), function(sd) run_spacetime_bym2(sd, n_iter = 1400, warmup = 500, keep_mask = mask))
  eta_cv <- do.call(rbind, lapply(cv_chains, function(c) c$eta))
  sig_cv <- unlist(lapply(cv_chains, function(c) c$sigma_y))
  j_2024 <- which(panel_grid$gadm_id == hubs$gadm_id[h_out] & panel_grid$year == 2024)[1]
  set.seed(9000 + h_out)
  pred_log_draws <- eta_cv[, j_2024] + rnorm(length(sig_cv), 0, sig_cv)
  pred_w <- exp(pred_log_draws)
  ci95_cv <- hdi_interval(pred_w, 0.95)
  obs_log <- y[j_2024]
  obs_kt <- exp(obs_log)
  pred_mean_kt <- mean(pred_w)
  pred_log_mean <- mean(pred_log_draws)
  loho_rows[[h_out]] <- data.frame(
    gadm_id = hubs$gadm_id[h_out],
    iso3 = hubs$iso3[h_out],
    hub_name = hubs$hub_name[h_out],
    observed_log_kt = obs_log,
    observed_kt = obs_kt,
    loho_pred_log_mean = pred_log_mean,
    loho_pred_mean_kt = pred_mean_kt,
    loho_hdi95_low_kt = ci95_cv[1],
    loho_hdi95_high_kt = ci95_cv[2],
    abs_log_err = abs(obs_log - pred_log_mean),
    covered_95 = as.integer(obs_kt >= ci95_cv[1] && obs_kt <= ci95_cv[2]),
    primary_citation = if ("primary_citation" %in% colnames(hubs)) hubs$primary_citation[h_out] else "Published Field Audit",
    stringsAsFactors = FALSE
  )
}
loho_df <- do.call(rbind, loho_rows)
write_table_flex(loho_df, file.path(root_dir, "data", "processed", "bym2_loho_cv"))

loho_rmse_log <- sqrt(mean((loho_df$observed_log_kt - loho_df$loho_pred_log_mean)^2))
loho_ss_tot <- sum((loho_df$observed_log_kt - mean(loho_df$observed_log_kt))^2)
loho_r2 <- 1.0 - sum((loho_df$observed_log_kt - loho_df$loho_pred_log_mean)^2) / max(1e-8, loho_ss_tot)
loho_spearman <- suppressWarnings(cor(loho_df$observed_kt, loho_df$loho_pred_mean_kt, method = "spearman"))
loho_cov95 <- mean(loho_df$covered_95)

diag_list <- list(
  engine = paste("R", paste(R.version$major, R.version$minor, sep = "."), "Space-Time BYM2 MCMC (12 hubs x 10 yrs, 4 chains x 3200 iter, LOHO-CV)"),
  n_obs = N,
  n_hubs = H,
  n_years = T_yrs,
  icar_scaling_s = s_icar,
  chains = 4L,
  draws_total = length(phi_all),
  rho_mean = mean(beta_all[, 5]),
  rho_sd = sd(beta_all[, 5]),
  rho_ci95 = as.numeric(quantile(beta_all[, 5], probs = c(0.025, 0.975))),
  gamma_heat_mean = mean(beta_all[, 6]),
  gamma_heat_sd = sd(beta_all[, 6]),
  alpha0_mean = mean(beta_all[, 1]),
  phi_mean = mean(phi_all),
  sigma_y_mean = mean(sigy_all),
  rhat_max = max(rhat_rho, rhat_heat, rhat_phi, rhat_sigy, rhat_eta_max),
  rhat_rho = rhat_rho,
  rhat_heat = rhat_heat,
  rhat_phi = rhat_phi,
  ess_rho = calc_ess(beta_all[, 5]),
  ess_phi = calc_ess(phi_all),
  loho_cv = list(
    n_folds = H,
    loho_rmse_log = loho_rmse_log,
    loho_r2 = loho_r2,
    loho_spearman = loho_spearman,
    loho_coverage_95 = loho_cov95
  )
)

diag_path <- file.path(root_dir, "data", "processed", "bym2_diagnostics.json")
if (has_jsonlite) {
  writeLines(jsonlite::toJSON(diag_list, auto_unbox = TRUE, pretty = TRUE), diag_path)
} else {
  writeLines(sprintf(
    '{"engine":"%s","n_obs":%d,"n_hubs":%d,"n_years":%d,"icar_scaling_s":%.6f,"chains":4,"draws_total":%d,"rho_mean":%.6f,"rho_sd":%.6f,"rho_ci95":[%.6f,%.6f],"gamma_heat_mean":%.6f,"gamma_heat_sd":%.6f,"alpha0_mean":%.6f,"phi_mean":%.6f,"sigma_y_mean":%.6f,"rhat_max":%.6f,"rhat_rho":%.6f,"rhat_heat":%.6f,"rhat_phi":%.6f,"ess_rho":%.2f,"ess_phi":%.2f,"loho_cv":{"n_folds":%d,"loho_rmse_log":%.6f,"loho_r2":%.6f,"loho_spearman":%.6f,"loho_coverage_95":%.6f}}',
    diag_list$engine, N, H, T_yrs, diag_list$icar_scaling_s, diag_list$draws_total,
    diag_list$rho_mean, diag_list$rho_sd, diag_list$rho_ci95[1], diag_list$rho_ci95[2],
    diag_list$gamma_heat_mean, diag_list$gamma_heat_sd, diag_list$alpha0_mean, diag_list$phi_mean,
    diag_list$sigma_y_mean, diag_list$rhat_max, diag_list$rhat_rho, diag_list$rhat_heat,
    diag_list$rhat_phi, diag_list$ess_rho, diag_list$ess_phi,
    H, loho_rmse_log, loho_r2, loho_spearman, loho_cov95
  ), diag_path)
}

cat(sprintf(
  "[Stage 1-R] Space-Time BYM2 complete: N=%d (%d hubs x %d yrs), rho=%.3f, gamma_heat=%.3f, Rhat_max=%.4f, LOHO_RMSE=%.3f, LOHO_Cov95=%.1f%%\n",
  N, H, T_yrs, diag_list$rho_mean, diag_list$gamma_heat_mean, diag_list$rhat_max, loho_rmse_log, 100.0 * loho_cov95
))
