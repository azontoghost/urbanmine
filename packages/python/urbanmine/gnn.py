"""Transboundary e-waste leakage anomaly index calculation."""

from __future__ import annotations

import numpy as np


def compute_leakage_anomaly_index(
    observed_tonnes: np.ndarray,
    expected_tonnes: np.ndarray,
    residual_sigma: np.ndarray | float,
) -> np.ndarray:
    """Standardized upper-tail residual A_{o->d, t} = max(0, (ln(X+1)-ln(X_hat+1))/sigma)."""
    num = np.log1p(np.maximum(0.0, observed_tonnes)) - np.log1p(np.maximum(0.0, expected_tonnes))
    return np.maximum(0.0, num / np.maximum(1e-6, residual_sigma))
