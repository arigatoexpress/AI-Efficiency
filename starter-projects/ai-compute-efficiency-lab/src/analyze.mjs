import { evaluateEconomics } from "./economics.mjs";
import { evaluateParetoFrontier } from "./pareto.mjs";
import { evaluateVram } from "./vram.mjs";

export function analyzeComputeEfficiency(
  input,
  { analyzerVersion = "0.1.0", dataClassification = "synthetic" } = {},
) {
  const prePareto = input.candidates.map((candidate) => {
    const vram = evaluateVram({
      candidate,
      workload: input.workload,
      policy: input.policy,
    });
    const economics = evaluateEconomics({
      candidate,
      workload: input.workload,
      tariffAndCloud: input.tariffAndCloud,
      policy: input.policy,
    });

    const constraintViolations = [];
    if (!vram.vramFits) constraintViolations.push("VRAM_HEADROOM_EXCEEDED");
    if (!economics.peakCapacityFits) {
      constraintViolations.push("PEAK_WINDOW_CAPACITY_EXCEEDED");
    }
    if (!economics.offPeakCapacityFits) {
      constraintViolations.push("OFF_PEAK_WINDOW_CAPACITY_EXCEEDED");
    }
    if (candidate.p95TtftMs > input.policy.maxP95TtftMs) {
      constraintViolations.push("TTFT_SLO_EXCEEDED");
    }
    if (candidate.decodeTokensPerSec < input.policy.minDecodeTokensPerSec) {
      constraintViolations.push("DECODE_THROUGHPUT_BELOW_SLO");
    }
    if (candidate.qualityScore < input.policy.minQualityScore) {
      constraintViolations.push("QUALITY_BELOW_FLOOR");
    }

    return {
      candidateId: candidate.candidateId,
      hardwareId: candidate.hardwareId,
      modelId: candidate.modelId,
      feasible: constraintViolations.length === 0,
      constraintViolations,
      p95TtftMs: candidate.p95TtftMs,
      decodeTokensPerSec: candidate.decodeTokensPerSec,
      qualityScore: candidate.qualityScore,
      totalOnSiteMonthlyUsd: economics.totalOnSiteMonthlyUsd,
      vram,
      economics,
    };
  });

  const pareto = evaluateParetoFrontier(prePareto);

  const totalTokensMonthly =
    input.workload.peakInteractiveInputTokensMonthly +
    input.workload.peakInteractiveOutputTokensMonthly +
    input.workload.offPeakBatchInputTokensMonthly +
    input.workload.offPeakBatchOutputTokensMonthly;

  return {
    schemaVersion: "1.0.0",
    analyzerVersion,
    provenance: {
      dataClassification,
      snapshotTime: input.provenance.snapshotTime,
      policyVersion: input.provenance.policyVersion,
      benchmarkSuiteId: input.provenance.benchmarkSuiteId,
      workloadId: input.workload.workloadId,
    },
    validation: {
      result: "passed",
      candidateCount: input.candidates.length,
      totalTokensMonthly,
      contextTokens: input.workload.contextTokens,
      maxConcurrency: input.workload.maxConcurrency,
    },
    summary: {
      winner: pareto.winner,
      feasibleCandidateIds: pareto.feasibleCandidateIds,
      infeasibleCandidateIds: pareto.infeasibleCandidateIds,
      paretoFrontierIds: pareto.paretoFrontierIds,
    },
    candidates: pareto.candidates.map((item) => ({
      candidateId: item.candidateId,
      hardwareId: item.hardwareId,
      modelId: item.modelId,
      feasible: item.feasible,
      constraintViolations: item.constraintViolations,
      paretoStatus: item.paretoStatus,
      onParetoFrontier: item.onParetoFrontier,
      dominatedBy: item.dominatedBy,
      metrics: {
        p95TtftMs: item.p95TtftMs,
        decodeTokensPerSec: item.decodeTokensPerSec,
        qualityScore: item.qualityScore,
      },
      vram: item.vram,
      economics: item.economics,
    })),
    limitations: [
      "advisory_evidence_only_no_procurement_authorization",
      "single_node_static_concurrency_envelope",
      "steady_monthly_volume_no_queueing_burst_simulation",
    ],
    methods: [
      "exact_gqa_kv_cache_and_resident_weight_vram_accounting",
      "hard_constraint_feasibility_before_multi_objective_pareto",
      "time_of_use_peak_offpeak_energy_and_cloud_breakeven",
    ],
  };
}
