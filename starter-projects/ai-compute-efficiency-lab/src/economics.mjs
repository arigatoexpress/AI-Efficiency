const SECONDS_PER_HOUR = 3600;
const TOKENS_PER_MILLION = 1_000_000;
const WATTS_PER_KILOWATT = 1000;

export function evaluateEconomics({ candidate, workload, tariffAndCloud, policy }) {
  const peakPrefillHours =
    workload.peakInteractiveInputTokensMonthly /
    candidate.prefillTokensPerSec /
    SECONDS_PER_HOUR;
  const peakDecodeHours =
    workload.peakInteractiveOutputTokensMonthly /
    candidate.decodeTokensPerSec /
    SECONDS_PER_HOUR;
  const peakActiveHours = peakPrefillHours + peakDecodeHours;

  const offPeakPrefillHours =
    workload.offPeakBatchInputTokensMonthly /
    candidate.prefillTokensPerSec /
    SECONDS_PER_HOUR;
  const offPeakDecodeHours =
    workload.offPeakBatchOutputTokensMonthly /
    candidate.decodeTokensPerSec /
    SECONDS_PER_HOUR;
  const offPeakActiveHours = offPeakPrefillHours + offPeakDecodeHours;

  const peakCapacityFits = peakActiveHours <= tariffAndCloud.peakWindowHours;
  const offPeakCapacityFits = offPeakActiveHours <= tariffAndCloud.offPeakWindowHours;
  const capacityFits = peakCapacityFits && offPeakCapacityFits;
  const allPeakCounterfactualFitsPeakWindow =
    peakActiveHours + offPeakActiveHours <= tariffAndCloud.peakWindowHours;

  const peakIdleHours = Math.max(0, tariffAndCloud.peakWindowHours - peakActiveHours);
  const offPeakIdleHours = Math.max(
    0,
    tariffAndCloud.offPeakWindowHours - offPeakActiveHours,
  );

  const activeKw =
    (candidate.activePowerWatts * tariffAndCloud.powerUsageEffectiveness) /
    WATTS_PER_KILOWATT;
  const idleKw =
    (candidate.idlePowerWatts * tariffAndCloud.powerUsageEffectiveness) /
    WATTS_PER_KILOWATT;

  const peakEnergyKwh = peakActiveHours * activeKw + peakIdleHours * idleKw;
  const offPeakEnergyKwh = offPeakActiveHours * activeKw + offPeakIdleHours * idleKw;
  const totalEnergyKwh = peakEnergyKwh + offPeakEnergyKwh;

  const peakElectricityUsd = peakEnergyKwh * tariffAndCloud.peakUsdPerKwh;
  const offPeakElectricityUsd = offPeakEnergyKwh * tariffAndCloud.offPeakUsdPerKwh;
  const touElectricityMonthlyUsd = peakElectricityUsd + offPeakElectricityUsd;

  const touBatchShiftSavingsMonthlyUsd =
    offPeakActiveHours *
    (activeKw - idleKw) *
    (tariffAndCloud.peakUsdPerKwh - tariffAndCloud.offPeakUsdPerKwh);

  const amortizedHardwareMonthlyUsd =
    candidate.upfrontHardwareUsd / policy.amortizationMonths;
  const operatingMonthlyUsd =
    touElectricityMonthlyUsd + candidate.monthlyMaintenanceUsd;
  const totalOnSiteMonthlyUsd =
    operatingMonthlyUsd + amortizedHardwareMonthlyUsd;

  const totalInputTokensMonthly =
    workload.peakInteractiveInputTokensMonthly +
    workload.offPeakBatchInputTokensMonthly;
  const totalOutputTokensMonthly =
    workload.peakInteractiveOutputTokensMonthly +
    workload.offPeakBatchOutputTokensMonthly;
  const totalTokensMonthly = totalInputTokensMonthly + totalOutputTokensMonthly;
  const totalMillionTokens = totalTokensMonthly / TOKENS_PER_MILLION;

  const onSiteUsdPerMillionTokens = totalOnSiteMonthlyUsd / totalMillionTokens;
  const cloudMonthlyUsd =
    (totalInputTokensMonthly / TOKENS_PER_MILLION) *
      tariffAndCloud.cloudInputUsdPerMillionTokens +
    (totalOutputTokensMonthly / TOKENS_PER_MILLION) *
      tariffAndCloud.cloudOutputUsdPerMillionTokens;
  const cloudBlendedUsdPerMillionTokens = cloudMonthlyUsd / totalMillionTokens;

  const netMonthlySavingsVsCloudUsd = cloudMonthlyUsd - totalOnSiteMonthlyUsd;
  const monthlyOperatingMarginVsCloudUsd = cloudMonthlyUsd - operatingMonthlyUsd;

  let breakevenMonths = null;
  let breakevenStatus = "operating_cost_exceeds_cloud";
  if (candidate.upfrontHardwareUsd === 0) {
    if (operatingMonthlyUsd <= cloudMonthlyUsd) {
      breakevenMonths = 0;
      breakevenStatus = "immediate_payback";
    }
  } else if (monthlyOperatingMarginVsCloudUsd > 0) {
    breakevenMonths =
      candidate.upfrontHardwareUsd / monthlyOperatingMarginVsCloudUsd;
    breakevenStatus =
      breakevenMonths <= policy.amortizationMonths
        ? "within_amortization_horizon"
        : "beyond_amortization_horizon";
  } else if (monthlyOperatingMarginVsCloudUsd === 0) {
    breakevenStatus = "no_operating_savings_vs_cloud";
  }

  return {
    peakActiveHours,
    offPeakActiveHours,
    peakCapacityFits,
    offPeakCapacityFits,
    capacityFits,
    allPeakCounterfactualFitsPeakWindow,
    totalEnergyKwh,
    touElectricityMonthlyUsd,
    touBatchShiftSavingsMonthlyUsd,
    amortizedHardwareMonthlyUsd,
    operatingMonthlyUsd,
    totalOnSiteMonthlyUsd,
    onSiteUsdPerMillionTokens,
    cloudMonthlyUsd,
    cloudBlendedUsdPerMillionTokens,
    netMonthlySavingsVsCloudUsd,
    breakevenMonths,
    breakevenStatus,
  };
}
