export function normalizeCanonicalNumber(value) {
  if (!Number.isFinite(value)) throw new RangeError("NON_FINITE_NUMBER");
  if (Number.isSafeInteger(value)) {
    return Object.is(value, -0) ? 0 : value;
  }
  const rounded = Number(value.toPrecision(15));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function compareAscii(left, right) {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function dominates(challenger, target) {
  const cCost = normalizeCanonicalNumber(challenger.totalOnSiteMonthlyUsd);
  const tCost = normalizeCanonicalNumber(target.totalOnSiteMonthlyUsd);
  const cTtft = normalizeCanonicalNumber(challenger.p95TtftMs);
  const tTtft = normalizeCanonicalNumber(target.p95TtftMs);
  const cDec = normalizeCanonicalNumber(challenger.decodeTokensPerSec);
  const tDec = normalizeCanonicalNumber(target.decodeTokensPerSec);
  const cQual = normalizeCanonicalNumber(challenger.qualityScore);
  const tQual = normalizeCanonicalNumber(target.qualityScore);

  const noWorse =
    cCost <= tCost && cTtft <= tTtft && cDec >= tDec && cQual >= tQual;
  if (!noWorse) return false;

  return cCost < tCost || cTtft < tTtft || cDec > tDec || cQual > tQual;
}

export function evaluateParetoFrontier(evaluatedCandidates) {
  const sorted = [...evaluatedCandidates].sort((left, right) =>
    compareAscii(left.candidateId, right.candidateId),
  );
  const feasibleList = sorted.filter((item) => item.feasible);

  const annotated = sorted.map((candidate) => {
    if (!candidate.feasible) {
      return {
        ...candidate,
        paretoStatus: "infeasible_excluded",
        onParetoFrontier: false,
        dominatedBy: [],
      };
    }

    const dominatedBy = feasibleList
      .filter(
        (other) =>
          other.candidateId !== candidate.candidateId && dominates(other, candidate),
      )
      .map((other) => other.candidateId)
      .sort(compareAscii);

    const onParetoFrontier = dominatedBy.length === 0;
    return {
      ...candidate,
      paretoStatus: onParetoFrontier ? "pareto_optimal" : "dominated",
      onParetoFrontier,
      dominatedBy,
    };
  });

  const feasibleCandidateIds = annotated
    .filter((item) => item.feasible)
    .map((item) => item.candidateId);
  const infeasibleCandidateIds = annotated
    .filter((item) => !item.feasible)
    .map((item) => item.candidateId);
  const paretoFrontierIds = annotated
    .filter((item) => item.onParetoFrontier)
    .map((item) => item.candidateId);

  return {
    winner: null,
    feasibleCandidateIds,
    infeasibleCandidateIds,
    paretoFrontierIds,
    candidates: annotated,
  };
}
