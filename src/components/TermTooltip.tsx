import React, { useId, useState } from 'react';
import { HelpCircle } from 'lucide-react';

export type GlossaryKey =
  | 'beta'
  | 'eta'
  | 'omega'
  | 'kappa'
  | 'lambda'
  | 'anomaly'
  | 'rhat'
  | 'phi'
  | 'att'
  | 'mbar'
  | 'rhoSdm'
  | 'gammaSfa';

const GLOSSARY: Record<GlossaryKey, { title: string; body: string }> = {
  beta: {
    title: 'Weibull Shape (βᵢ)',
    body: 'Controls how tightly product failures cluster around the typical lifespan. Higher values mean sharper synchronized obsolescence waves.',
  },
  eta: {
    title: 'Characteristic Lifespan (ηᵢ)',
    body: 'Median-scale service life in years before electronics enter discard streams. Right-to-Repair policies raise ηᵢ.',
  },
  omega: {
    title: 'Supply-Risk Criticality Weight (ωₘ)',
    body: 'EU Critical Raw Materials supply-risk multiplier prioritizing strategic minerals such as lithium, cobalt, and neodymium.',
  },
  kappa: {
    title: 'Toxin Containment Rate (κₕ,ₖ)',
    body: 'Share of hazardous substance safely captured in channel k (96–99% in certified plants vs. 11–24% in informal burning/acid baths).',
  },
  lambda: {
    title: 'Shadow Damage Cost (λₕ)',
    body: 'Externalized social, neurological, and ecological damage cost per kilogram of uncaptured hazardous material leaked.',
  },
  anomaly: {
    title: 'Leakage Anomaly Index (Aₒ→d,ₜ)',
    body: 'Standardized upper-tail trade surplus above the Graph Attention Network gravity expectation, measured in residual standard deviations (σ).',
  },
  rhat: {
    title: 'Gelman–Rubin Convergence (R̂)',
    body: 'Compares between-chain and within-chain MCMC variance across 4 chains. Values below 1.05 indicate converged posterior draws.',
  },
  phi: {
    title: 'BYM2 Spatial Mixing (φ)',
    body: 'Proportion of latent informal hub variance explained by structured spatial proximity (ICAR) versus unstructured site heterogeneity.',
  },
  att: {
    title: 'Group-Time ATT(g, t)',
    body: 'Callaway & Sant’Anna average treatment effect on the treated cohort g at calendar year t relative to pre-adoption baseline g − 1.',
  },
  mbar: {
    title: 'HonestDiD Breakdown (M̄*)',
    body: 'Maximum post-treatment parallel-trend violation relative to pre-treatment slope before the 95% confidence interval crosses zero.',
  },
  rhoSdm: {
    title: 'Spatial Lag Spillover (ρ)',
    body: 'Spatial Durbin parameter capturing how neighboring countries’ waste-toxicity intensity spills over across trade and border proximity.',
  },
  gammaSfa: {
    title: 'Frontier Inefficiency Share (γ)',
    body: 'Share of stochastic frontier variance attributable to municipal technical inefficiency rather than random noise.',
  },
};

export const TermTooltip: React.FC<{ term: GlossaryKey }> = ({ term }) => {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  const entry = GLOSSARY[term];

  return (
    <span className="relative inline-flex items-center align-middle ml-1">
      <button
        type="button"
        aria-label={`Explain ${entry.title}`}
        aria-describedby={open ? tipId : undefined}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
        className="text-[#78716c] dark:text-[#a8a29e] hover:text-[#c81e1e] dark:hover:text-[#ef4444] focus:outline-none cursor-pointer"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <span
          id={tipId}
          role="tooltip"
          className="z-40 absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-64 p-2.5 rounded-md shadow-lg border border-[#cfc8be] dark:border-[#3a3a3a] bg-[#faf8f4] dark:bg-[#1e1e1e] text-[#18181b] dark:text-[#f3f1ed] text-[11px] leading-relaxed text-left pointer-events-none"
        >
          <span className="block font-semibold text-[#9a7332] dark:text-[#d6a95c] mb-0.5">
            {entry.title}
          </span>
          {entry.body}
        </span>
      )}
    </span>
  );
};
