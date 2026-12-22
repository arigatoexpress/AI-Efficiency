import { failInput } from "./errors.mjs";
import { assertRawPublicSafe, syntheticIdPatterns } from "./privacy.mjs";

const MAX_INPUT_BYTES = 4 * 1024 * 1024;
const VERSION = /^(?:[a-z]+-)*v\d{1,3}(?:\.\d{1,3}){0,2}$/;
const UTC_ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;
const ALLOWED_WEIGHT_BITS = new Set([2, 3, 4, 4.5, 5, 6, 8, 16]);
const ALLOWED_KV_BITS = new Set([4, 8, 16]);

function isRecord(value) {
  return value !== null && !Array.isArray(value) && typeof value === "object";
}

function closedObject(value, fields, fieldPath) {
  if (!isRecord(value)) failInput("SCHEMA_INVALID_TYPE", fieldPath);
  const keys = Object.keys(value);
  if (keys.some((key) => !fields.includes(key))) {
    failInput("SCHEMA_UNKNOWN_FIELD", fieldPath);
  }
  if (fields.some((field) => !Object.hasOwn(value, field))) {
    failInput("SCHEMA_MISSING_FIELD", fieldPath);
  }
}

function boundedArray(value, minimum, maximum, fieldPath) {
  if (!Array.isArray(value)) failInput("SCHEMA_INVALID_TYPE", fieldPath);
  if (value.length < minimum) failInput("SCHEMA_MISSING_FIELD", fieldPath);
  if (value.length > maximum) failInput("SCHEMA_INPUT_SCOPE_EXCEEDED", fieldPath);
}

function safeInteger(value, minimum, maximum, fieldPath) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    failInput("SCHEMA_INVALID_NUMBER", fieldPath);
  }
}

function finiteNumber(value, minimum, maximum, fieldPath, { strictMin = false } = {}) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    (strictMin ? value <= minimum : value < minimum) ||
    value > maximum
  ) {
    failInput("SCHEMA_INVALID_NUMBER", fieldPath);
  }
}

function safeVersion(value, fieldPath) {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > 64 ||
    !VERSION.test(value)
  ) {
    failInput("SCHEMA_INVALID_VALUE", fieldPath);
  }
}

function assertUtcTimestamp(value, fieldPath) {
  if (typeof value !== "string") failInput("SCHEMA_INVALID_VALUE", fieldPath);
  const match = UTC_ISO.exec(value);
  if (!match) failInput("SCHEMA_INVALID_TIMESTAMP", fieldPath);
  const [, y, m, d, hh, mm, ss] = match.map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d ||
    parsed.getUTCHours() !== hh ||
    parsed.getUTCMinutes() !== mm ||
    parsed.getUTCSeconds() !== ss
  ) {
    failInput("SCHEMA_INVALID_TIMESTAMP", fieldPath);
  }
}

function syntheticId(value, kind, fieldPath) {
  if (typeof value !== "string" || !syntheticIdPatterns[kind].test(value)) {
    failInput("PRIVACY_UNAPPROVED_IDENTIFIER", fieldPath);
  }
}

function rejectDuplicateJsonMembers(text) {
  let index = 0;

  const skipWhitespace = () => {
    while (/\s/.test(text[index] ?? "")) index += 1;
  };

  const parseString = () => {
    const start = index;
    index += 1;
    while (index < text.length) {
      if (text[index] === "\\") {
        index += text[index + 1] === "u" ? 6 : 2;
      } else if (text[index] === '"') {
        index += 1;
        return JSON.parse(text.slice(start, index));
      } else {
        index += 1;
      }
    }
    throw new SyntaxError("unterminated JSON string");
  };

  const parseValue = () => {
    skipWhitespace();
    if (text[index] === "{") {
      parseObject();
    } else if (text[index] === "[") {
      parseArray();
    } else if (text[index] === '"') {
      parseString();
    } else {
      const start = index;
      while (index < text.length && !/[\s,}\]]/.test(text[index])) index += 1;
      if (index === start) throw new SyntaxError("invalid JSON value");
    }
  };

  const parseObject = () => {
    index += 1;
    const memberNames = new Set();
    skipWhitespace();
    if (text[index] === "}") {
      index += 1;
      return;
    }
    while (index < text.length) {
      skipWhitespace();
      if (text[index] !== '"') throw new SyntaxError("invalid JSON member");
      const memberName = parseString();
      if (memberNames.has(memberName)) {
        failInput("SCHEMA_DUPLICATE_JSON_MEMBER");
      }
      memberNames.add(memberName);
      skipWhitespace();
      if (text[index] !== ":") throw new SyntaxError("missing JSON colon");
      index += 1;
      parseValue();
      skipWhitespace();
      if (text[index] === "}") {
        index += 1;
        return;
      }
      if (text[index] !== ",") throw new SyntaxError("invalid JSON object");
      index += 1;
    }
    throw new SyntaxError("unterminated JSON object");
  };

  const parseArray = () => {
    index += 1;
    skipWhitespace();
    if (text[index] === "]") {
      index += 1;
      return;
    }
    while (index < text.length) {
      parseValue();
      skipWhitespace();
      if (text[index] === "]") {
        index += 1;
        return;
      }
      if (text[index] !== ",") throw new SyntaxError("invalid JSON array");
      index += 1;
    }
    throw new SyntaxError("unterminated JSON array");
  };

  parseValue();
  skipWhitespace();
  if (index !== text.length) throw new SyntaxError("trailing JSON text");
}

export function parseInputJson(rawText) {
  if (typeof rawText !== "string" || Buffer.byteLength(rawText, "utf8") > MAX_INPUT_BYTES) {
    failInput("SCHEMA_INPUT_SCOPE_EXCEEDED", "input");
  }
  let parsed;
  try {
    rejectDuplicateJsonMembers(rawText);
    parsed = JSON.parse(rawText);
  } catch (error) {
    if (error?.name === "SafeInputError") throw error;
    failInput("SCHEMA_INVALID_JSON", "input");
  }

  assertRawPublicSafe(parsed);

  closedObject(
    parsed,
    ["schemaVersion", "provenance", "workload", "tariffAndCloud", "policy", "candidates"],
    "input",
  );
  if (parsed.schemaVersion !== "1.0.0") {
    failInput("SCHEMA_INVALID_VALUE", "input");
  }

  closedObject(
    parsed.provenance,
    ["snapshotTime", "policyVersion", "benchmarkSuiteId"],
    "provenance",
  );
  assertUtcTimestamp(parsed.provenance.snapshotTime, "provenance");
  safeVersion(parsed.provenance.policyVersion, "provenance");
  syntheticId(parsed.provenance.benchmarkSuiteId, "benchmarkSuiteId", "provenance");

  closedObject(
    parsed.workload,
    [
      "workloadId",
      "contextTokens",
      "maxConcurrency",
      "peakInteractiveInputTokensMonthly",
      "peakInteractiveOutputTokensMonthly",
      "offPeakBatchInputTokensMonthly",
      "offPeakBatchOutputTokensMonthly",
    ],
    "workload",
  );
  syntheticId(parsed.workload.workloadId, "workloadId", "workload");
  safeInteger(parsed.workload.contextTokens, 256, 1_048_576, "workload");
  safeInteger(parsed.workload.maxConcurrency, 1, 1024, "workload");
  safeInteger(parsed.workload.peakInteractiveInputTokensMonthly, 0, 1_000_000_000_000, "workload");
  safeInteger(parsed.workload.peakInteractiveOutputTokensMonthly, 0, 1_000_000_000_000, "workload");
  safeInteger(parsed.workload.offPeakBatchInputTokensMonthly, 0, 1_000_000_000_000, "workload");
  safeInteger(parsed.workload.offPeakBatchOutputTokensMonthly, 0, 1_000_000_000_000, "workload");

  const totalTokens =
    parsed.workload.peakInteractiveInputTokensMonthly +
    parsed.workload.peakInteractiveOutputTokensMonthly +
    parsed.workload.offPeakBatchInputTokensMonthly +
    parsed.workload.offPeakBatchOutputTokensMonthly;
  if (totalTokens <= 0) {
    failInput("SCHEMA_ZERO_WORKLOAD", "workload");
  }

  closedObject(
    parsed.tariffAndCloud,
    [
      "monthlyWindowHours",
      "peakWindowHours",
      "offPeakWindowHours",
      "peakUsdPerKwh",
      "offPeakUsdPerKwh",
      "powerUsageEffectiveness",
      "cloudInputUsdPerMillionTokens",
      "cloudOutputUsdPerMillionTokens",
    ],
    "tariffAndCloud",
  );
  safeInteger(parsed.tariffAndCloud.monthlyWindowHours, 2, 744, "tariffAndCloud");
  safeInteger(parsed.tariffAndCloud.peakWindowHours, 1, 743, "tariffAndCloud");
  safeInteger(parsed.tariffAndCloud.offPeakWindowHours, 1, 743, "tariffAndCloud");
  if (
    parsed.tariffAndCloud.peakWindowHours + parsed.tariffAndCloud.offPeakWindowHours !==
    parsed.tariffAndCloud.monthlyWindowHours
  ) {
    failInput("SCHEMA_INVALID_WINDOW_SPLIT", "tariffAndCloud");
  }
  finiteNumber(parsed.tariffAndCloud.peakUsdPerKwh, 0, 5.0, "tariffAndCloud", { strictMin: true });
  finiteNumber(parsed.tariffAndCloud.offPeakUsdPerKwh, 0, 5.0, "tariffAndCloud", {
    strictMin: true,
  });
  if (parsed.tariffAndCloud.offPeakUsdPerKwh > parsed.tariffAndCloud.peakUsdPerKwh) {
    failInput("SCHEMA_INVALID_TARIFF_ORDER", "tariffAndCloud");
  }
  finiteNumber(parsed.tariffAndCloud.powerUsageEffectiveness, 1.0, 3.0, "tariffAndCloud");
  finiteNumber(parsed.tariffAndCloud.cloudInputUsdPerMillionTokens, 0, 500, "tariffAndCloud", {
    strictMin: true,
  });
  finiteNumber(parsed.tariffAndCloud.cloudOutputUsdPerMillionTokens, 0, 500, "tariffAndCloud", {
    strictMin: true,
  });

  closedObject(
    parsed.policy,
    [
      "requiredVramHeadroomFraction",
      "maxP95TtftMs",
      "minDecodeTokensPerSec",
      "minQualityScore",
      "amortizationMonths",
    ],
    "policy",
  );
  finiteNumber(parsed.policy.requiredVramHeadroomFraction, 0.0, 0.5, "policy");
  finiteNumber(parsed.policy.maxP95TtftMs, 0, 60_000, "policy", { strictMin: true });
  finiteNumber(parsed.policy.minDecodeTokensPerSec, 0, 100_000, "policy", { strictMin: true });
  finiteNumber(parsed.policy.minQualityScore, 0.0, 1.0, "policy");
  safeInteger(parsed.policy.amortizationMonths, 1, 120, "policy");

  boundedArray(parsed.candidates, 1, 32, "candidates");
  const candidateIds = new Set();
  for (const candidate of parsed.candidates) {
    closedObject(
      candidate,
      [
        "candidateId",
        "hardwareId",
        "modelId",
        "totalVramGiB",
        "residentParametersBillions",
        "weightBitsPerParameter",
        "numLayers",
        "numKvHeads",
        "headDim",
        "kvBits",
        "runtimeOverheadGiB",
        "prefillTokensPerSec",
        "decodeTokensPerSec",
        "p95TtftMs",
        "qualityScore",
        "activePowerWatts",
        "idlePowerWatts",
        "upfrontHardwareUsd",
        "monthlyMaintenanceUsd",
      ],
      "candidates",
    );
    syntheticId(candidate.candidateId, "candidateId", "candidates");
    syntheticId(candidate.hardwareId, "hardwareId", "candidates");
    syntheticId(candidate.modelId, "modelId", "candidates");
    if (candidateIds.has(candidate.candidateId)) {
      failInput("SCHEMA_DUPLICATE_IDENTIFIER", "candidates");
    }
    candidateIds.add(candidate.candidateId);

    finiteNumber(candidate.totalVramGiB, 0, 2048, "candidates", { strictMin: true });
    finiteNumber(candidate.residentParametersBillions, 0, 2000, "candidates", { strictMin: true });
    if (!ALLOWED_WEIGHT_BITS.has(candidate.weightBitsPerParameter)) {
      failInput("SCHEMA_INVALID_VALUE", "candidates");
    }
    safeInteger(candidate.numLayers, 1, 512, "candidates");
    safeInteger(candidate.numKvHeads, 1, 256, "candidates");
    safeInteger(candidate.headDim, 16, 1024, "candidates");
    if (!ALLOWED_KV_BITS.has(candidate.kvBits)) {
      failInput("SCHEMA_INVALID_VALUE", "candidates");
    }
    finiteNumber(candidate.runtimeOverheadGiB, 0, 128, "candidates");
    finiteNumber(candidate.prefillTokensPerSec, 0, 10_000_000, "candidates", { strictMin: true });
    finiteNumber(candidate.decodeTokensPerSec, 0, 1_000_000, "candidates", { strictMin: true });
    finiteNumber(candidate.p95TtftMs, 0, 120_000, "candidates", { strictMin: true });
    finiteNumber(candidate.qualityScore, 0.0, 1.0, "candidates");
    finiteNumber(candidate.activePowerWatts, 0, 20_000, "candidates", { strictMin: true });
    finiteNumber(candidate.idlePowerWatts, 0, 20_000, "candidates");
    if (candidate.idlePowerWatts > candidate.activePowerWatts) {
      failInput("SCHEMA_INVALID_POWER_ORDER", "candidates");
    }
    finiteNumber(candidate.upfrontHardwareUsd, 0, 10_000_000, "candidates");
    finiteNumber(candidate.monthlyMaintenanceUsd, 0, 1_000_000, "candidates");
  }

  return parsed;
}
