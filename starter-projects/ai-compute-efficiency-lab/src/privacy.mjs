import { failInput } from "./errors.mjs";

const FORBIDDEN_FIELDS = new Set([
  "address",
  "comment",
  "comments",
  "coordinate",
  "coordinates",
  "customerid",
  "customername",
  "driverid",
  "drivername",
  "email",
  "employeeid",
  "employeename",
  "freetext",
  "hostname",
  "ipaddress",
  "latitude",
  "longitude",
  "manifest",
  "manifestid",
  "note",
  "notes",
  "phone",
  "postalcode",
  "recipientid",
  "recipientname",
  "sourcesystem",
  "sourcesystemid",
  "ssn",
  "streetaddress",
  "tracking",
  "trackingid",
  "trackingnumber",
  "zipcode",
]);

const DIRECT_IDENTIFIER =
  /@|[\u0000-\u001f\u007f]|(?:\+?\d{1,3}[ .-]?)?(?:\(\d{2,4}\)|\d{2,4})[ .-]?\d{3,4}[ .-]?\d{4}\b|\b\d{1,6}\s+(?:[\p{L}\d]+\s+){0,4}(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|highway|hwy)\b/iu;
const TRACKING_SHAPED = /^\d{12,22}$/;
const PRECISE_COORDINATE = /^\s*-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}\s*$/;
const PERSON_NAME_SHAPED = /^[\p{Lu}][\p{L}'-]{1,30}\s+[\p{Lu}][\p{L}'-]{1,30}$/u;
const IPV4_LITERAL = /^\s*(?:\d{1,3}\.){3}\d{1,3}\s*$/;
const IPV6_LITERAL = /^\s*(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}\s*$/i;
const SENSITIVE_IDENTIFIER_SHAPED =
  /^(?:address|customer|employee|manifest|route|source[_-]?system|tracking)[_-]?[a-z0-9_-]+$/i;

const SYNTHETIC_ID_PATTERNS = Object.freeze(
  Object.assign(Object.create(null), {
    benchmarkSuiteId: /^SYNTH-BENCH-\d{1,6}$/,
    workloadId: /^SYNTH-WORKLOAD-\d{1,6}$/,
    candidateId: /^SYNTH-CANDIDATE-\d{1,6}$/,
    hardwareId: /^SYNTH-GPU-\d{1,6}$/,
    modelId: /^SYNTH-MODEL-\d{1,6}$/,
  }),
);

function isObject(value) {
  return value !== null && typeof value === "object";
}

function isForbiddenField(field) {
  const normalized = field.toLowerCase().replace(/[_\-\s]/g, "");
  return FORBIDDEN_FIELDS.has(normalized) || /(?:note|notes|comment|comments)$/.test(normalized);
}

function inspect(value) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (
      DIRECT_IDENTIFIER.test(value) ||
      TRACKING_SHAPED.test(trimmed) ||
      PRECISE_COORDINATE.test(value) ||
      PERSON_NAME_SHAPED.test(trimmed) ||
      IPV4_LITERAL.test(trimmed) ||
      IPV6_LITERAL.test(trimmed) ||
      SENSITIVE_IDENTIFIER_SHAPED.test(trimmed)
    ) {
      failInput("PRIVACY_DIRECT_IDENTIFIER");
    }
    return;
  }

  if (!isObject(value)) return;
  if (Array.isArray(value)) {
    for (const member of value) inspect(member);
    return;
  }

  for (const [field, member] of Object.entries(value)) {
    if (isForbiddenField(field)) failInput("PRIVACY_FORBIDDEN_FIELD");
    const namespace = Object.hasOwn(SYNTHETIC_ID_PATTERNS, field)
      ? SYNTHETIC_ID_PATTERNS[field]
      : undefined;
    if (
      namespace !== undefined &&
      (typeof member !== "string" || !namespace.test(member))
    ) {
      failInput("PRIVACY_UNAPPROVED_IDENTIFIER");
    }
    inspect(member);
  }
}

export function assertRawPublicSafe(value) {
  inspect(value);
}

export const syntheticIdPatterns = SYNTHETIC_ID_PATTERNS;
