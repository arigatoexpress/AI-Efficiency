import assert from "node:assert/strict";
import test from "node:test";
import { evaluateEconomics } from "../src/economics.mjs";
import { SafeInputError } from "../src/errors.mjs";
import { BYTES_PER_GIB, evaluateVram } from "../src/vram.mjs";

test("computes exact GQA KV-cache bytes, weight bytes, and usable VRAM headroom", () => {
  const candidate = {
    totalVramGiB: 16,
    residentParametersBillions: 14,
    weightBitsPerParameter: 4.5,
    numLayers: 48,
    numKvHeads: 8,
    headDim: 128,
    kvBits: 8,
    runtimeOverheadGiB: 1.25,
  };
  const workload = {
    contextTokens: 16384,
    maxConcurrency: 4,
  };
  const policy = {
    requiredVramHeadroomFraction: 0.1,
  };

  const result = evaluateVram({ candidate, workload, policy });

  // 2 * 48 * 8 * 128 * (8/8) = 98,304 bytes/token
  assert.equal(result.kvBytesPerToken, 98304);
  // 98,304 * 4 * 16,384 = 6,442,450,944 bytes (exact 6.0 GiB)
  assert.equal(result.kvTotalBytes, 6442450944);
  assert.equal(result.kvTotalGiB, 6);
  // 14e9 * 4.5 / 8 = 7,875,000,000 bytes
  assert.equal(result.weightBytes, 7875000000);
  assert.equal(result.runtimeOverheadBytes, Math.ceil(1.25 * BYTES_PER_GIB));
  assert.equal(result.totalVramBytes, 16 * BYTES_PER_GIB);
  assert.equal(result.usableVramBytes, Math.floor(16 * BYTES_PER_GIB * 0.9));
  // 7.875e9 + 6.44245e9 + 1.34217e9 = 15.6596e9 > usable 15.46188e9 -> fails 10% headroom!
  assert.equal(result.vramFits, false);
  assert.ok(result.maxFeasibleContextTokensPerSlot < 16384);
  assert.ok(result.maxFeasibleContextTokensPerSlot > 14000);
});

test("KV-cache 8-bit quantization halves KV bytes compared to FP16", () => {
  const baseCandidate = {
    totalVramGiB: 24,
    residentParametersBillions: 14,
    weightBitsPerParameter: 4.5,
    numLayers: 48,
    numKvHeads: 8,
    headDim: 128,
    kvBits: 16,
    runtimeOverheadGiB: 1.25,
  };
  const workload = { contextTokens: 16384, maxConcurrency: 4 };
  const policy = { requiredVramHeadroomFraction: 0.1 };

  const fp16 = evaluateVram({ candidate: baseCandidate, workload, policy });
  const q8 = evaluateVram({
    candidate: { ...baseCandidate, kvBits: 8 },
    workload,
    policy,
  });
  const q4 = evaluateVram({
    candidate: { ...baseCandidate, kvBits: 4 },
    workload,
    policy,
  });

  assert.equal(fp16.kvTotalBytes, 2 * q8.kvTotalBytes);
  assert.equal(q8.kvTotalBytes, 2 * q4.kvTotalBytes);
  assert.equal(q8.vramFits, true);
});

test("computes exact Time-of-Use batch shift savings, per-million token rate, and cloud breakeven", () => {
  const candidate = {
    prefillTokensPerSec: 2000,
    decodeTokensPerSec: 50,
    activePowerWatts: 300,
    idlePowerWatts: 50,
    upfrontHardwareUsd: 1800,
    monthlyMaintenanceUsd: 20,
  };
  const workload = {
    peakInteractiveInputTokensMonthly: 36000000, // 36M / 2000 = 18000s = 5h
    peakInteractiveOutputTokensMonthly: 900000, // 0.9M / 50 = 18000s = 5h -> peakActiveHours = 10h
    offPeakBatchInputTokensMonthly: 144000000, // 144M / 2000 = 72000s = 20h
    offPeakBatchOutputTokensMonthly: 3600000, // 3.6M / 50 = 72000s = 20h -> offPeakActiveHours = 40h
  };
  const tariffAndCloud = {
    monthlyWindowHours: 720,
    peakWindowHours: 360,
    offPeakWindowHours: 360,
    peakUsdPerKwh: 0.25,
    offPeakUsdPerKwh: 0.10,
    powerUsageEffectiveness: 1.2,
    cloudInputUsdPerMillionTokens: 1.0,
    cloudOutputUsdPerMillionTokens: 4.0,
  };
  const policy = { amortizationMonths: 36 };

  const econ = evaluateEconomics({ candidate, workload, tariffAndCloud, policy });

  assert.equal(econ.peakActiveHours, 10);
  assert.equal(econ.offPeakActiveHours, 40);
  assert.equal(econ.capacityFits, true);

  // activeKw = 0.3 * 1.2 = 0.36 kW; idleKw = 0.05 * 1.2 = 0.06 kW; netActiveKw = 0.30 kW
  // TOU batch shift savings = 40h * (0.36 - 0.06) kW * ($0.25 - $0.10)/kWh = 40 * 0.30 * 0.15 = $1.80
  assert.ok(Math.abs(econ.touBatchShiftSavingsMonthlyUsd - 1.8) < 1e-12);

  // Cloud monthly cost: (180M * $1.00) + (4.5M * $4.00) = $180 + $18 = $198.00
  assert.ok(Math.abs(econ.cloudMonthlyUsd - 198) < 1e-12);

  // Amortized hardware: $1800 / 36 = $50/mo
  assert.equal(econ.amortizedHardwareMonthlyUsd, 50);
  assert.equal(econ.breakevenStatus, "within_amortization_horizon");
  assert.ok(econ.breakevenMonths > 0 && econ.breakevenMonths < 36);
});

test("flags window capacity overflow and never-breaks-even cloud comparison honestly", () => {
  const slowCandidate = {
    prefillTokensPerSec: 100,
    decodeTokensPerSec: 5,
    activePowerWatts: 800,
    idlePowerWatts: 200,
    upfrontHardwareUsd: 25000,
    monthlyMaintenanceUsd: 500,
  };
  const workload = {
    peakInteractiveInputTokensMonthly: 5000000,
    peakInteractiveOutputTokensMonthly: 10000000, // 10M / 5 = 2,000,000s = 555.56h > 360h peak window!
    offPeakBatchInputTokensMonthly: 1000000,
    offPeakBatchOutputTokensMonthly: 1000000,
  };
  const tariffAndCloud = {
    monthlyWindowHours: 720,
    peakWindowHours: 360,
    offPeakWindowHours: 360,
    peakUsdPerKwh: 0.25,
    offPeakUsdPerKwh: 0.10,
    powerUsageEffectiveness: 1.2,
    cloudInputUsdPerMillionTokens: 0.15,
    cloudOutputUsdPerMillionTokens: 0.60,
  };
  const policy = { amortizationMonths: 36 };

  const econ = evaluateEconomics({
    candidate: slowCandidate,
    workload,
    tariffAndCloud,
    policy,
  });

  assert.equal(econ.peakCapacityFits, false);
  assert.equal(econ.capacityFits, false);
  assert.equal(econ.allPeakCounterfactualFitsPeakWindow, false);
  assert.equal(econ.breakevenMonths, null);
  assert.equal(econ.breakevenStatus, "operating_cost_exceeds_cloud");
});

test("fails closed if extreme KV dimensions exceed IEEE-754 MAX_SAFE_INTEGER bytes and distinguishes zero operating savings", () => {
  assert.throws(
    () =>
      evaluateVram({
        candidate: {
          totalVramGiB: 2048,
          residentParametersBillions: 100,
          weightBitsPerParameter: 16,
          numLayers: 512,
          numKvHeads: 256,
          headDim: 1024,
          kvBits: 16,
          runtimeOverheadGiB: 4,
        },
        workload: {
          contextTokens: 1_048_576,
          maxConcurrency: 1024,
        },
        policy: { requiredVramHeadroomFraction: 0.1 },
      }),
    (err) => err instanceof SafeInputError && err.code === "SCHEMA_INPUT_SCOPE_EXCEEDED",
  );

  const exactTieEcon = evaluateEconomics({
    candidate: {
      prefillTokensPerSec: 1000,
      decodeTokensPerSec: 1000,
      activePowerWatts: 100,
      idlePowerWatts: 0,
      upfrontHardwareUsd: 1000,
      monthlyMaintenanceUsd: 10,
    },
    workload: {
      peakInteractiveInputTokensMonthly: 0,
      peakInteractiveOutputTokensMonthly: 0,
      offPeakBatchInputTokensMonthly: 3_600_000, // 1h active -> 0.1 kWh * $0.10 = $0.01? Set maintenance=10, energy=0
      offPeakBatchOutputTokensMonthly: 0,
    },
    tariffAndCloud: {
      monthlyWindowHours: 720,
      peakWindowHours: 360,
      offPeakWindowHours: 360,
      peakUsdPerKwh: 0.20,
      offPeakUsdPerKwh: 0.10,
      powerUsageEffectiveness: 1.0,
      // 3.6M input tokens: operating = 1h * 0.1kW * $0.10 + $9.99 = $10.00; cloud = 3.6 * ($10 / 3.6)
      cloudInputUsdPerMillionTokens: 10.01 / 3.6,
      cloudOutputUsdPerMillionTokens: 1.0,
    },
    policy: { amortizationMonths: 36 },
  });
  assert.equal(exactTieEcon.breakevenMonths, null);
  assert.equal(exactTieEcon.breakevenStatus, "no_operating_savings_vs_cloud");
});
