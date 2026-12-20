"""Dynamic Weibull stock-flow obsolescence convolution and mass conservation."""

from __future__ import annotations

import numpy as np


def weibull_pdf(tau: np.ndarray, beta: float, eta: float) -> np.ndarray:
    """Two-parameter Weibull obsolescence PDF f(tau; beta, eta) for tau >= 0."""
    out = np.zeros_like(tau, dtype=float)
    pos = tau > 0
    ratio = tau[pos] / eta
    out[pos] = (beta / eta) * (ratio ** (beta - 1.0)) * np.exp(-(ratio ** beta))
    return out


def simulate_weibull_stock_flow(
    inflows: np.ndarray, beta: float, eta: float
) -> tuple[np.ndarray, np.ndarray]:
    """Compute discrete obsolescence waste W(t) and mass-conserving stock S(t)."""
    n = len(inflows)
    ages = np.arange(0, n, dtype=float)
    kernel = weibull_pdf(ages, beta, eta)
    waste = np.zeros(n, dtype=float)
    stock = np.zeros(n, dtype=float)

    for t in range(n):
        w = float(np.dot(inflows[:t], kernel[1 : t + 1][::-1])) if t > 0 else 0.0
        prev_s = stock[t - 1] if t > 0 else 0.0
        w = min(w, prev_s + inflows[t])
        waste[t] = w
        stock[t] = prev_s + inflows[t] - w

    return waste, stock
