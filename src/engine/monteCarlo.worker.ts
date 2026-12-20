import { runMonteCarloValuation } from './simulations';
import { MineralBreakdownRow, MonteCarloSummary } from './types';

export interface MonteCarloWorkerRequest {
  requestId: number;
  mineralBreakdown: MineralBreakdownRow[];
  toxicityDamageMUsd: number;
  seed: number;
  draws: number;
}

export interface MonteCarloWorkerResponse {
  requestId: number;
  summary: MonteCarloSummary;
}

self.onmessage = (event: MessageEvent<MonteCarloWorkerRequest>) => {
  const { requestId, mineralBreakdown, toxicityDamageMUsd, seed, draws } = event.data;
  const summary = runMonteCarloValuation(mineralBreakdown, toxicityDamageMUsd, seed, draws);
  const reply: MonteCarloWorkerResponse = { requestId, summary };
  self.postMessage(reply);
};
