import { normalizeCanonicalNumber } from "./pareto.mjs";

function canonicalValue(value) {
  if (typeof value === "number") return normalizeCanonicalNumber(value);
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
        .map((key) => [key, canonicalValue(value[key])]),
    );
  }
  return value;
}

function inline(value) {
  return JSON.stringify(canonicalValue(value));
}

export function stableJson(value) {
  return `${JSON.stringify(canonicalValue(value), null, 2)}\n`;
}

export function renderMarkdown(analysis) {
  const lines = [
    "# AI Compute Efficiency Lab Brief",
    "",
    "Needs manager verification.",
    "",
    "## Snapshot and Scope",
    "",
    `- Provenance: \`${inline(analysis.provenance)}\``,
    `- Validation: \`${inline(analysis.validation)}\``,
    "",
    "## Pareto Frontier and Feasibility Summary",
    "",
    `- Summary: \`${inline(analysis.summary)}\``,
    "",
    "## Candidate Evidence",
    "",
    ...analysis.candidates.map((candidate) => `- \`${inline(candidate)}\``),
    "",
    "## Limitations",
    "",
    `- \`${inline(analysis.limitations)}\``,
    "",
    "## Methods",
    "",
    `- \`${inline(analysis.methods)}\``,
    "",
    "## Manager Review Questions",
    "",
    "- Do the benchmarked throughput, power draw, and quality numbers come from our actual target workload?",
    "- Who owns hardware maintenance, security patching, and governance approval before any on-site pilot?",
    "- Which Pareto-optimal tradeoff between lower cost/latency and higher model quality matches the use case?",
    "",
  ];
  return lines.join("\n");
}
