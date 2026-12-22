import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { SafeInputError } from "../src/errors.mjs";
import { parseInputJson } from "../src/schema.mjs";

const FIXTURE_URL = new URL("../fixtures/synthetic-input.json", import.meta.url);

async function loadFixture() {
  return JSON.parse(await readFile(FIXTURE_URL, "utf8"));
}

test("golden synthetic fixture validates cleanly", async () => {
  const rawText = await readFile(FIXTURE_URL, "utf8");
  const parsed = parseInputJson(rawText);
  assert.equal(parsed.schemaVersion, "1.0.0");
  assert.equal(parsed.candidates.length, 4);
});

test("rejects unknown fields, missing fields, and duplicate JSON members", async () => {
  const base = await loadFixture();
  const withUnknown = { ...base, unexpectedKey: true };
  assert.throws(
    () => parseInputJson(JSON.stringify(withUnknown)),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_UNKNOWN_FIELD",
  );

  const missingPolicy = { ...base };
  delete missingPolicy.policy;
  assert.throws(
    () => parseInputJson(JSON.stringify(missingPolicy)),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_MISSING_FIELD",
  );

  assert.throws(
    () => parseInputJson('{"schemaVersion":"1.0.0","schemaVersion":"1.0.0"}'),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_DUPLICATE_JSON_MEMBER",
  );
});

test("rejects privacy violations and never echoes rejected values", async () => {
  const base = await loadFixture();

  const withNotes = { ...base, notes: "CONFIDENTIAL-PII-STRING" };
  assert.throws(
    () => parseInputJson(JSON.stringify(withNotes)),
    (err) =>
      err instanceof SafeInputError &&
      err.code === "PRIVACY_FORBIDDEN_FIELD" &&
      !err.message.includes("CONFIDENTIAL-PII-STRING"),
  );

  const badId = structuredClone(base);
  badId.workload.workloadId = "MEMPHIS-HUB-01";
  assert.throws(
    () => parseInputJson(JSON.stringify(badId)),
    (err) =>
      err instanceof SafeInputError &&
      err.code === "PRIVACY_UNAPPROVED_IDENTIFIER" &&
      !err.message.includes("MEMPHIS-HUB-01"),
  );

  const withEmail = structuredClone(base);
  withEmail.provenance.policyVersion = "user@company.com";
  assert.throws(
    () => parseInputJson(JSON.stringify(withEmail)),
    (err) =>
      err instanceof SafeInputError &&
      err.code === "PRIVACY_DIRECT_IDENTIFIER" &&
      !err.message.includes("user@company.com"),
  );

  // Prototype-chain keys must throw SafeInputError, never TypeError
  for (const protoKey of ["constructor", "toString", "valueOf"]) {
    const withProtoKey = { ...base, [protoKey]: "attempt" };
    assert.throws(
      () => parseInputJson(JSON.stringify(withProtoKey)),
      (err) => err instanceof SafeInputError && err.code === "SCHEMA_UNKNOWN_FIELD",
    );
  }

  // Hostname-shaped policyVersion strings must be rejected
  const withHostname = structuredClone(base);
  withHostname.provenance.policyVersion = "gpu01.corp.internal";
  assert.throws(
    () => parseInputJson(JSON.stringify(withHostname)),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_INVALID_VALUE",
  );

  // Valid 12-digit monthly token budgets (e.g. 500B tokens) must NOT be misflagged as tracking IDs
  const highVolume = structuredClone(base);
  highVolume.workload.offPeakBatchInputTokensMonthly = 500_000_000_000;
  assert.equal(
    parseInputJson(JSON.stringify(highVolume)).workload.offPeakBatchInputTokensMonthly,
    500_000_000_000,
  );
});

test("rejects dimensional, tariff-window, and quantization bit-width violations", async () => {
  const badWindow = await loadFixture();
  badWindow.tariffAndCloud.peakWindowHours = 400;
  badWindow.tariffAndCloud.offPeakWindowHours = 400;
  assert.throws(
    () => parseInputJson(JSON.stringify(badWindow)),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_INVALID_WINDOW_SPLIT",
  );

  const invertedTariff = await loadFixture();
  invertedTariff.tariffAndCloud.offPeakUsdPerKwh = 0.35;
  invertedTariff.tariffAndCloud.peakUsdPerKwh = 0.20;
  assert.throws(
    () => parseInputJson(JSON.stringify(invertedTariff)),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_INVALID_TARIFF_ORDER",
  );

  const badKvBits = await loadFixture();
  badKvBits.candidates[0].kvBits = 7;
  assert.throws(
    () => parseInputJson(JSON.stringify(badKvBits)),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_INVALID_VALUE",
  );

  const idleAboveActive = await loadFixture();
  idleAboveActive.candidates[0].idlePowerWatts = 500;
  idleAboveActive.candidates[0].activePowerWatts = 280;
  assert.throws(
    () => parseInputJson(JSON.stringify(idleAboveActive)),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_INVALID_POWER_ORDER",
  );

  const zeroTokens = await loadFixture();
  zeroTokens.workload.peakInteractiveInputTokensMonthly = 0;
  zeroTokens.workload.peakInteractiveOutputTokensMonthly = 0;
  zeroTokens.workload.offPeakBatchInputTokensMonthly = 0;
  zeroTokens.workload.offPeakBatchOutputTokensMonthly = 0;
  assert.throws(
    () => parseInputJson(JSON.stringify(zeroTokens)),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_ZERO_WORKLOAD",
  );
});
