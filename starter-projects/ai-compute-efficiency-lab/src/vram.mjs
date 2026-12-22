import { failInput } from "./errors.mjs";

export const BYTES_PER_GIB = 1024 ** 3;

function assertSafeByteInteger(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    failInput("SCHEMA_INPUT_SCOPE_EXCEEDED", "candidates");
  }
  return value;
}

export function evaluateVram({ candidate, workload, policy }) {
  const totalVramBytes = assertSafeByteInteger(
    Math.round(candidate.totalVramGiB * BYTES_PER_GIB),
  );
  const usableVramBytes = assertSafeByteInteger(
    Math.floor(totalVramBytes * (1 - policy.requiredVramHeadroomFraction)),
  );
  const weightBytes = assertSafeByteInteger(
    Math.ceil(
      candidate.residentParametersBillions *
        1e9 *
        (candidate.weightBitsPerParameter / 8),
    ),
  );
  const kvBytesPerToken = assertSafeByteInteger(
    2 *
      candidate.numLayers *
      candidate.numKvHeads *
      candidate.headDim *
      (candidate.kvBits / 8),
  );
  const bytesPerConcurrentStep = assertSafeByteInteger(
    kvBytesPerToken * workload.maxConcurrency,
  );
  const kvTotalBytes = assertSafeByteInteger(
    bytesPerConcurrentStep * workload.contextTokens,
  );
  const runtimeOverheadBytes = assertSafeByteInteger(
    Math.ceil(candidate.runtimeOverheadGiB * BYTES_PER_GIB),
  );

  const totalFootprintBytes = assertSafeByteInteger(
    weightBytes + kvTotalBytes + runtimeOverheadBytes,
  );
  const headroomBytes = totalVramBytes - totalFootprintBytes;
  const usableSlackBytes = usableVramBytes - totalFootprintBytes;
  if (!Number.isSafeInteger(headroomBytes) || !Number.isSafeInteger(usableSlackBytes)) {
    failInput("SCHEMA_INPUT_SCOPE_EXCEEDED", "candidates");
  }
  const vramFits = totalFootprintBytes <= usableVramBytes;

  const availableKvBytes = Math.max(
    0,
    usableVramBytes - weightBytes - runtimeOverheadBytes,
  );
  const maxFeasibleContextTokensPerSlot = Math.floor(
    availableKvBytes / bytesPerConcurrentStep,
  );

  return {
    totalVramBytes,
    usableVramBytes,
    weightBytes,
    kvBytesPerToken,
    kvTotalBytes,
    kvTotalGiB: kvTotalBytes / BYTES_PER_GIB,
    runtimeOverheadBytes,
    totalFootprintBytes,
    totalFootprintGiB: totalFootprintBytes / BYTES_PER_GIB,
    headroomBytes,
    usableSlackBytes,
    vramFits,
    maxFeasibleContextTokensPerSlot,
  };
}
