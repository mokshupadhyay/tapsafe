/** Spoken names for the currencies TapSafe understands. Kept apart from the parsers so amount.ts can use it without a cycle. */
export const NAMES: Record<string, { major: string; minor: string; label: string }> = {
  INR: { major: "rupees", minor: "paise", label: "Indian rupees" },
  USD: { major: "US dollars", minor: "cents", label: "US dollars" },
  AUD: { major: "Australian dollars", minor: "cents", label: "Australian dollars" },
  CAD: { major: "Canadian dollars", minor: "cents", label: "Canadian dollars" },
  SGD: { major: "Singapore dollars", minor: "cents", label: "Singapore dollars" },
  NZD: { major: "New Zealand dollars", minor: "cents", label: "New Zealand dollars" },
  HKD: { major: "Hong Kong dollars", minor: "cents", label: "Hong Kong dollars" },
  EUR: { major: "euros", minor: "cents", label: "euros" },
  GBP: { major: "pounds", minor: "pence", label: "British pounds" },
  AED: { major: "dirhams", minor: "fils", label: "UAE dirhams" },
  JPY: { major: "yen", minor: "sen", label: "Japanese yen" },
  CHF: { major: "Swiss francs", minor: "rappen", label: "Swiss francs" },
  THB: { major: "baht", minor: "satang", label: "Thai baht" },
  MYR: { major: "ringgit", minor: "sen", label: "Malaysian ringgit" },
};

export const SUPPORTED_CURRENCIES = Object.keys(NAMES);

export function currencyWords(code: string): { major: string; minor: string; label: string } {
  return NAMES[code] ?? { major: code, minor: "hundredths", label: code };
}

