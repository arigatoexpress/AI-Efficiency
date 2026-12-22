# Demo Script — AI Compute Efficiency Lab

## Before The Demo

1. Confirm the tracked `fixtures/synthetic-input.json` fixture is selected.
2. Run `node --test starter-projects/ai-compute-efficiency-lab/test/*.test.mjs` from the repo root.
3. Choose a fresh directory under ignored `output/`.
4. State clearly that the evaluator runs offline on synthetic numbers and does
   not authorize hardware purchases or real-data local deployments.

## Five-Minute Walkthrough

1. Open `fixtures/synthetic-input.json` and point out the four sections:
   workload token split (peak interactive vs. off-peak batch), Time-of-Use
   electricity and cloud rates, hard policy floors, and four candidate
   GPU/model configurations.
2. Run the CLI command to publish `analysis.json` and `brief.md`.
3. Show `SYNTH-CANDIDATE-04` first: a `27B` model with 16-bit KV cache crammed
   onto a `16 GiB` card needs `31.64 GiB` across 4 concurrent `16K` contexts, so
   hard-constraint checking excludes it (`VRAM_HEADROOM_EXCEEDED`) even though
   its sticker price looks cheap.
4. Show `SYNTH-CANDIDATE-03`: it fits on `24 GiB`, but is strictly dominated by
   both `SYNTH-CANDIDATE-01` and `SYNTH-CANDIDATE-02`.
5. Show the Pareto frontier (`SYNTH-CANDIDATE-01` and `SYNTH-CANDIDATE-02`) and
   point out `"winner": null` — the tool surfaces the exact cost/latency vs.
   quality tradeoff for a human decision rather than picking a winner.
6. Highlight `touBatchShiftSavingsMonthlyUsd` and `breakevenMonths` against the
   `$400/month` cloud baseline, then open `brief.md` to show the
   `Needs manager verification.` header and manager review questions.

## Safe Talking Points

- "Bigger models that overflow VRAM collapse in speed; exact KV-cache math
  catches that before anyone buys hardware."
- "Hard constraints like VRAM headroom, window capacity, and latency SLOs are
  never traded off against cheapness."
- "Deferring batch summarization to off-peak electricity windows lowers
  operating cost without touching interactive shift responsiveness."
- "The numbers are only as honest as the benchmark inputs — measure on your own
  tasks first, and keep a human owner in charge."

## Stop Conditions

Stop the demo if an input is not synthetic or owner-approved scrubbed aggregate
JSON, if a privacy/schema error triggers, if an output lock is present, or if
anyone attempts to enter private hostnames, IPs, or proprietary records.
