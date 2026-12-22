import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { analyzeComputeEfficiency } from "../src/analyze.mjs";
import { evaluateParetoFrontier } from "../src/pareto.mjs";
import { parseInputJson } from "../src/schema.mjs";

const FIXTURE_URL = new URL("../fixtures/synthetic-input.json", import.meta.url);

test("excludes infeasible candidates from Pareto frontier and never forces a single winner", () => {
  const evaluated = [
    {
      candidateId: "SYNTH-CANDIDATE-01",
      feasible: true,
      constraintViolations: [],
      totalOnSiteMonthlyUsd: 110,
      p95TtftMs: 400,
      decodeTokensPerSec: 60,
      qualityScore: 0.85,
    },
    {
      candidateId: "SYNTH-CANDIDATE-02",
      feasible: true,
      constraintViolations: [],
      totalOnSiteMonthlyUsd: 150,
      p95TtftMs: 480,
      decodeTokensPerSec: 48,
      qualityScore: 0.92,
    },
    {
      candidateId: "SYNTH-CANDIDATE-03",
      feasible: true,
      constraintViolations: [],
      totalOnSiteMonthlyUsd: 160,
      p95TtftMs: 520,
      decodeTokensPerSec: 45,
      qualityScore: 0.84,
    },
    {
      candidateId: "SYNTH-CANDIDATE-04",
      feasible: false,
      constraintViolations: ["VRAM_HEADROOM_EXCEEDED"],
      totalOnSiteMonthlyUsd: 50,
      p95TtftMs: 200,
      decodeTokensPerSec: 120,
      qualityScore: 0.99,
    },
  ];

  const pareto = evaluateParetoFrontier(evaluated);
  const byId = Object.fromEntries(pareto.candidates.map((item) => [item.candidateId, item]));

  // Candidate 04 is cheaper/faster/higher-quality on paper, MUST be excluded as infeasible!
  assert.equal(byId["SYNTH-CANDIDATE-04"].paretoStatus, "infeasible_excluded");
  assert.equal(byId["SYNTH-CANDIDATE-04"].onParetoFrontier, false);

  // Candidate 01 (cheaper/faster) and Candidate 02 (higher quality) form the Pareto frontier
  assert.deepEqual(pareto.paretoFrontierIds, ["SYNTH-CANDIDATE-01", "SYNTH-CANDIDATE-02"]);

  // Candidate 03 is strictly dominated by BOTH Candidate 01 and Candidate 02
  assert.equal(byId["SYNTH-CANDIDATE-03"].paretoStatus, "dominated");
  assert.deepEqual(byId["SYNTH-CANDIDATE-03"].dominatedBy, [
    "SYNTH-CANDIDATE-01",
    "SYNTH-CANDIDATE-02",
  ]);
  assert.equal(pareto.winner, null);
});

test("preserves identical tied feasible candidates symmetrically on the Pareto frontier", () => {
  const tied = [
    {
      candidateId: "SYNTH-CANDIDATE-01",
      feasible: true,
      constraintViolations: [],
      totalOnSiteMonthlyUsd: 100,
      p95TtftMs: 400,
      decodeTokensPerSec: 50,
      qualityScore: 0.88,
    },
    {
      candidateId: "SYNTH-CANDIDATE-02",
      feasible: true,
      constraintViolations: [],
      totalOnSiteMonthlyUsd: 100,
      p95TtftMs: 400,
      decodeTokensPerSec: 50,
      qualityScore: 0.88,
    },
  ];
  const pareto = evaluateParetoFrontier(tied);
  assert.deepEqual(pareto.paretoFrontierIds, ["SYNTH-CANDIDATE-01", "SYNTH-CANDIDATE-02"]);
});

test("end-to-end synthetic fixture analysis separates feasible frontier, dominated, and VRAM-infeasible candidates", async () => {
  const input = parseInputJson(await readFile(FIXTURE_URL, "utf8"));
  const analysis = analyzeComputeEfficiency(input);
  assert.equal(analysis.summary.winner, null);
  assert.ok(analysis.summary.infeasibleCandidateIds.includes("SYNTH-CANDIDATE-04"));
  assert.ok(analysis.summary.paretoFrontierIds.includes("SYNTH-CANDIDATE-02"));
  assert.ok(!analysis.summary.paretoFrontierIds.includes("SYNTH-CANDIDATE-03"));
});
