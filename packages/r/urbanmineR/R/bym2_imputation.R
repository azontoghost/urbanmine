#' Compute Riebler et al. (2016) ICAR variance scaling factor s_ICAR
compute_icar_scaling <- function(W) {
  Q <- diag(rowSums(W)) - W
  eig <- eigen(Q, symmetric = TRUE)
  pos <- eig$values > 1e-8
  Q_inv <- eig$vectors[, pos] %*% diag(1 / eig$values[pos]) %*% t(eig$vectors[, pos])
  exp(mean(log(diag(Q_inv))))
}

#' Exact Polar-Average Additive Structural Decomposition Analysis (SDA)
compute_polar_sda <- function(e0, e1, L0, L1, y0, y1) {
  F0 <- e0 * L0 * y0
  F1 <- e1 * L1 * y1
  d_aff <- 0.5 * ((e0 * L0 * (y1 - y0)) + (e1 * L1 * (y1 - y0)))
  d_tech <- 0.5 * (((e1 - e0) * L0 * y0) + ((e1 - e0) * L1 * y1))
  d_trade <- 0.5 * ((e0 * (L1 - L0) * y1) + (e1 * (L1 - L0) * y0))
  pct <- function(x) 100.0 * x / F0
  c(affluence_pp = pct(d_aff), technology_pp = pct(d_tech), trade_shift_pp = pct(d_trade), total_growth_pp = pct(F1 - F0))
}
