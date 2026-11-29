/** Integer paise. Never use floating point for authoritative money math. */

const MONEY_RE = /^-?\d+(\.\d*)?$/;
const RATE_RE = /^\d+(\.\d*)?$/;

export function parseMoney(input: string): bigint {
  const raw = input.trim().replace(/₹/g, "").replace(/,/g, "").replace(/\s/g, "");
  if (!MONEY_RE.test(raw)) throw new Error("Enter a valid amount");
  const neg = raw.startsWith("-");
  const [whole, frac = ""] = raw.replace("-", "").split(".");
  const digits = (frac + "000").slice(0, 3);
  let paise = BigInt(whole || "0") * 100n + BigInt(digits.slice(0, 2) || "0");
  if (BigInt(digits[2] ?? "0") >= 5n) paise += 1n;
  return neg ? -paise : paise;
}

export function parsePositiveMoney(input: string): bigint {
  const paise = parseMoney(input);
  if (paise <= 0n) throw new Error("Amount must be greater than zero");
  if (paise > 10_000_000_000_000n) throw new Error("Amount is too large");
  return paise;
}

/** Percent with 4 decimal places, scaled by 10_000. 1% => 10000n. Max 100%. */
export function parseRate(input: string): bigint {
  const raw = input.trim().replace("%", "").replace(/\s/g, "");
  if (!RATE_RE.test(raw)) throw new Error("Enter a valid commission rate");
  const [whole, frac = ""] = raw.split(".");
  const digits = (frac + "00000").slice(0, 5);
  let scaled = BigInt(whole || "0") * 10000n + BigInt(digits.slice(0, 4) || "0");
  if (BigInt(digits[4] ?? "0") >= 5n) scaled += 1n;
  if (scaled > 1_000_000n) throw new Error("Commission rate cannot exceed 100%");
  return scaled;
}

/** ROUND_HALF_UP to the nearest paise. */
export function commissionPaise(principal: bigint, rateScaled: bigint): bigint {
  if (principal < 0n || rateScaled < 0n) throw new Error("Commission inputs must be positive");
  return divRoundHalfUp(principal * rateScaled, 1_000_000n);
}

export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new Error("Invalid divisor");
  const neg = numerator < 0n;
  const abs = neg ? -numerator : numerator;
  const rounded = (abs + denominator / 2n) / denominator;
  return neg ? -rounded : rounded;
}

export function formatPaise(paise: bigint): string {
  const neg = paise < 0n;
  const abs = neg ? -paise : paise;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${whole.toString()}.${frac}`;
}

export function formatRate(rateScaled: bigint): string {
  const neg = rateScaled < 0n;
  const abs = neg ? -rateScaled : rateScaled;
  const whole = abs / 10000n;
  const frac = (abs % 10000n).toString().padStart(4, "0");
  return `${neg ? "-" : ""}${whole.toString()}.${frac}`;
}

/** Display only. Values are already rounded to paise. */
export function formatInr(amount: string | bigint): string {
  const paise = typeof amount === "bigint" ? amount : parseMoney(amount);
  const neg = paise < 0n;
  const abs = neg ? -paise : paise;
  const whole = (abs / 100n).toString();
  const frac = (abs % 100n).toString().padStart(2, "0");
  const grouped = groupIndian(whole);
  return `${neg ? "-" : ""}₹${grouped}.${frac}`;
}

function groupIndian(whole: string): string {
  if (whole.length <= 3) return whole;
  const head = whole.slice(0, whole.length - 3);
  const tail = whole.slice(-3);
  return `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${tail}`;
}

export function normalizeMobile(input: string): string {
  const digits = input.replace(/\D/g, "");
  const trimmed =
    digits.length === 12 && digits.startsWith("91")
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;
  if (trimmed.length < 10 || trimmed.length > 15) throw new Error("Enter a valid mobile number");
  return trimmed;
}
