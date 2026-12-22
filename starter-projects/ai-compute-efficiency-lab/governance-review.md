# Governance Review — AI Compute Efficiency Lab

This review covers the offline synthetic-first VRAM, Time-of-Use (TOU)
inference economics, and Pareto frontier evaluator. It does not authorize
hardware procurement, cloud contract changes, live telemetry connections, or
real-data on-site AI deployment.

## Data And Privacy

| Question | Answer |
| --- | --- |
| What is tracked? | Reviewed synthetic sizing fixture (`synthetic-input.json`) and byte-deterministic golden output (`expected-analysis.json`). |
| What is ignored? | `output/`, `local-input/`, and temporary `.tmp`/`.lock` siblings. |
| Does data leave the machine? | No. Runtime source imports zero network, child-process, environment, clock, random, or AI-SDK modules (enforced by automated test). |
| Can scrubbed input be used? | Only owner-approved aggregate benchmark numbers mapped to the closed schema and opaque `SYNTH-` identifiers. |
| What remains prohibited? | Real hostnames, IP addresses, facility identifiers, employee/customer data, tracking numbers, credentials, and unstructured free-text notes. |

## Decision Boundary

The evaluator computes deterministic sizing, cost, and Pareto-dominance
evidence. It must not:

- pick a forced single winner across multi-objective tradeoffs (`winner` is always `null`);
- convert hard VRAM, window-capacity, latency, or quality constraints into soft penalties;
- initiate procurement, cloud provisioning, job scheduling, or runtime configuration changes; or
- treat local execution capability as governance approval for real operational data.

## Integrity Controls

- Closed-schema parsing rejects unknown fields and duplicate JSON members before
  analytics run.
- Raw input passes `assertRawPublicSafe` before schema or math execution;
  `SafeInputError` emits allowlisted error codes and field paths without echoing
  rejected values or filesystem paths.
- Additive token volumes and monthly cost components are aggregated before
  deriving `onSiteUsdPerMillionTokens` and `cloudBlendedUsdPerMillionTokens`.
- Binary memory units (`GiB = 1024^3 bytes`) and power/time units (`Watts`,
  `kWh`, `hours`, `months`) are explicit and dimensionally consistent.
- Atomic CLI publication uses an exclusive `.lock` file and private `.tmp`
  directory rename, never overwriting existing outputs.

## Approval Checklist

- [ ] Inputs are synthetic or owner-approved scrubbed aggregate benchmarks.
- [ ] Zero private hostnames, IPs, facility codes, or personal identifiers appear.
- [ ] Every infeasible candidate remains visible with exact `constraintViolations`.
- [ ] `summary.winner` is `null` and `brief.md` carries `Needs manager verification.`.
- [ ] Focused unit tests and repo-wide CI checks pass.
- [ ] A named human owner reviews all assumptions before sharing.

## Status

Governance-reviewable offline evaluator with golden and adversarial unit tests.
Procurement, live telemetry, and production deployment remain out of scope.
