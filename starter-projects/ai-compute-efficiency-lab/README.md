# AI Compute Efficiency Lab

> Part of the [AI Efficiency Hub](../../README.md). Offline deterministic evaluator · reviewed synthetic or approved scrubbed aggregate sizing inputs only · advisory evidence only, no procurement or deployment authorization.

This is a prototype. It is not approved for production use. Use synthetic or
approved non-sensitive data only. A human owner must review all outputs before
they are shared or acted on.

## What This Is

AI Compute Efficiency Lab is a dependency-free Node.js command-line sizing and
economics evaluator that pairs with the [Private, On-Site AI guide](../../docs/local-and-private-ai.md).
Given a synthetic or scrubbed workload profile, electricity Time-of-Use (TOU)
tariffs, cloud token pricing, and candidate hardware/model pairs, it computes:

1. **Exact VRAM and KV-cache footprint** — resident weight bytes plus
   grouped-query attention (GQA) key-value (KV) cache bytes across concurrent
   context slots and runtime overhead, checked against required VRAM headroom.
2. **Peak vs. off-peak Time-of-Use (TOU) inference economics** — active and
   idle energy draw adjusted by power usage effectiveness (PUE), monthly
   savings from shifting deferrable batch tokens to off-peak hours, total
   cost per million tokens, and hardware payback months against cloud API rates.
3. **Hard-constraint feasibility and multi-objective Pareto frontier** — checks
   VRAM headroom, peak/off-peak window capacity, time-to-first-token (TTFT)
   service-level objectives (SLOs), decode throughput floors, and benchmark
   quality floors first, then identifies non-dominated feasible candidates
   without forcing a single winner (`winner: null`).

A successful run atomically publishes canonical `analysis.json` and `brief.md`.
It makes no network or model calls.

## Who It Helps

- **FEC supervisors and managers** testing whether a steady, high-volume AI
  workload could realistically fit on owned hardware before proposing a pilot.
- **Technical leads** checking whether a quantized model and KV-cache setting
  actually fit in graphics memory (VRAM) at target concurrency without swapping.
- **Governance and finance reviewers** auditing hardware breakeven assumptions
  and capacity limits on transparent, reproducible math.

## When To Use It

- When comparing cloud pay-per-token pricing against candidate on-site GPU
  configurations on measured benchmark numbers.
- When sizing context windows, concurrency, and KV-cache quantization (`4`-bit,
  `8`-bit, or `16`-bit) before running a local pilot.
- When estimating the electricity savings of deferring non-urgent batch jobs to
  off-peak utility windows.

## Do Not Use It For

- Authorizing hardware purchases, cloud commitments, or production deployments.
- Justifying real FedEx data on a local machine without formal IT, security,
  and governance sign-off.
- Treating brochure specifications as measured throughput or quality; always
  populate candidates from benchmark runs on your own representative tasks.

## Safe Data Rules

- Use the tracked `fixtures/synthetic-input.json` or locally prepared,
  owner-approved scrubbed aggregate sizing inputs under ignored `local-input/`.
- Write disposable CLI outputs under ignored `output/` only.
- All entity identifiers must use closed `SYNTH-` numeric namespaces
  (`SYNTH-WORKLOAD-01`, `SYNTH-CANDIDATE-01`, `SYNTH-GPU-01`, `SYNTH-MODEL-01`,
  `SYNTH-BENCH-01`).
- Never include real hostnames, IP addresses, facility names, employee or
  customer identifiers, tracking numbers, credentials, or free-text notes.
  Schemas fail closed and errors never echo rejected values or local paths.

## How To Start

Requirements: Node.js 22 and a local checkout. Zero packages to install.

```bash
# 1. Run the golden and adversarial verification suite
node --test starter-projects/ai-compute-efficiency-lab/test/*.test.mjs

# 2. Publish an offline synthetic evaluation
node starter-projects/ai-compute-efficiency-lab/src/cli.mjs \
  --input starter-projects/ai-compute-efficiency-lab/fixtures/synthetic-input.json \
  --output-dir starter-projects/ai-compute-efficiency-lab/output/demo-run \
  --data-classification synthetic
```

The output directory must not already exist. Success prints
`OK ai-compute-efficiency-analysis: synthetic output written` and creates
`analysis.json` and `brief.md`.

## Example Prompts Or Workflows

1. Run the CLI on `fixtures/synthetic-input.json` and inspect `summary`:
   - `SYNTH-CANDIDATE-01` (`14B` 4-bit weights, 8-bit KV on `16 GiB`) and
     `SYNTH-CANDIDATE-02` (`27B` 4-bit weights, 8-bit KV on `24 GiB`) form the
     feasible **Pareto frontier** (trading off `$0.49` vs. `$0.76` per million
     tokens against `0.84` vs. `0.91` benchmark quality).
   - `SYNTH-CANDIDATE-03` fits in `24 GiB` but is **dominated** on cost,
     latency, throughput, and quality.
   - `SYNTH-CANDIDATE-04` (`27B` with 16-bit KV on `16 GiB`) requires
     `31.64 GiB` and is **excluded as infeasible** (`VRAM_HEADROOM_EXCEEDED`).
2. Pair the resulting `brief.md` with the three decision questions in
   [Private, On-Site AI](../../docs/local-and-private-ai.md) and the
   [pilot program template](../../docs/pilot-program-template.md).

## Known Limitations And Stop Instructions

- Models steady monthly token volumes and static concurrency ceilings; it does
  not simulate burst queueing or multi-node tensor parallelism.
- Stop immediately if an output directory or `.lock` file already exists (verify
  no concurrent run is active before removing a stale lock), or if anyone asks
  to load unapproved internal telemetry or real infrastructure identifiers.

## Review And Approval

Aligned with the [AI Efficiency Constitution](../../.specify/memory/constitution.md),
the [project review checklist](../../docs/governance/project-review-checklist.md),
and [governance-review.md](governance-review.md). Every output carries
`Needs manager verification.` and requires human owner sign-off before action.

## Status

Offline, synthetic-first sizing and economics evaluator. Not approved for
production procurement, live telemetry ingestion, or automated capacity changes.
