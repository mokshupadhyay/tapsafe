import { parseAmount } from "./amount";

/** Largest amount we accept as an "expected" amount: ₹1 crore, in paise. Anything above is almost certainly a typo or a bad voice read. */
export const MAX_EXPECTED_MINOR = 10_000_000 * 100;

export type ExpectedState =
  | { kind: "empty" }
  | { kind: "ok"; minor: number }
  | { kind: "invalid"; message: string };

/**
 * Strict check for the amount the *user* types or says. Unlike parseAmount (which is lenient on purpose,
 * because it reads text off a terminal), this refuses anything ambiguous: "18O" must not silently become 18.
 */
export function validateExpected(text: string): ExpectedState {
  const raw = text.trim();
  if (!raw) return { kind: "empty" };
  const t = raw.replace(/₹|\brs\.?|\binr\b|\brupees?\b|\/-/gi, "").trim();
  if (!t) return { kind: "invalid", message: "I couldn't find a number in that. Type or say an amount like 180 or 642.50." };
  if (/[^\d.,]/.test(t)) {
    return { kind: "invalid", message: `"${raw}" isn't a clear amount. Use only digits, like 180 or 642.50.` };
  }
  // Strict shape: 180, 642.50, 1,250.50, 1,25,000, 12,50. Stray or doubled separators ("1..5", "1.250") are refused.
  if (!/^(\d+|\d{1,3}(,\d{2,3})+)([.,]\d{1,2})?$/.test(t)) {
    return { kind: "invalid", message: `"${raw}" isn't a clear amount. Use digits like 180 or 642.50.` };
  }
  const parsed = parseAmount(t);
  if (!parsed) return { kind: "invalid", message: `"${raw}" isn't a clear amount. Use only digits, like 180 or 642.50.` };
  if (parsed.minor <= 0) return { kind: "invalid", message: "The amount must be more than zero." };
  if (parsed.minor > MAX_EXPECTED_MINOR) return { kind: "invalid", message: "That amount is too large. Check it and try again." };
  return { kind: "ok", minor: parsed.minor };
}
