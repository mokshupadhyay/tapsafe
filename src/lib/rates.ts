/**
 * Approximate exchange rates, only ever used to say "about X at today's rate". A card network and your bank use their own
 * rate and fees, so a converted amount can never be an exact match and TapSafe never calls it one.
 * Only a currency code is requested; nothing about the user or the photo is sent.
 */
export interface Rates {
  /** Units of each currency per 1 USD. */
  perUsd: Record<string, number>;
  /** When the rates were published, ms since epoch. */
  fetchedAt: number;
}

const KEY = "tapsafe.rates.v1";
const FRESH_MS = 12 * 3600 * 1000;
const STALE_OK_MS = 14 * 24 * 3600 * 1000;
const URL = "https://open.er-api.com/v6/latest/USD";

function read(): Rates | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as Rates;
    return r && typeof r.fetchedAt === "number" && r.perUsd && typeof r.perUsd.USD === "number" ? r : null;
  } catch {
    return null;
  }
}

/** Fresh rates if we can get them, otherwise recent saved ones (works offline), otherwise null. */
export async function getRates(now = Date.now()): Promise<Rates | null> {
  const saved = read();
  if (saved && now - saved.fetchedAt < FRESH_MS) return saved;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    const res = await fetch(URL, { signal: ctl.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { rates?: Record<string, number> };
    if (!data.rates || typeof data.rates.USD !== "number") throw new Error("bad rates");
    const fresh: Rates = { perUsd: data.rates, fetchedAt: now };
    try {
      window.localStorage.setItem(KEY, JSON.stringify(fresh));
    } catch {
      /* storage unavailable: rates last for this visit only */
    }
    return fresh;
  } catch {
    return saved && now - saved.fetchedAt < STALE_OK_MS ? saved : null;
  }
}

/** Convert minor units from one currency to another, rounded to the nearest minor unit. Null if either currency is unknown. */
export function convertMinor(minor: number, from: string, to: string, rates: Rates): number | null {
  if (from === to) return minor;
  const a = rates.perUsd[from];
  const b = rates.perUsd[to];
  if (!a || !b) return null;
  return Math.round((minor / a) * b);
}

export type CrossCurrency =
  | { kind: "no_rate" }
  | { kind: "close" | "higher" | "lower"; expectedInReadMinor: number; percent: number };

/** How far the amount on the terminal is from what was expected once both are in the terminal's currency. */
export function compareAcrossCurrencies(
  expectedMinor: number,
  expectedCurrency: string,
  readMinor: number,
  readCurrency: string,
  rates: Rates | null,
  closePercent = 5,
): CrossCurrency {
  const converted = rates ? convertMinor(expectedMinor, expectedCurrency, readCurrency, rates) : null;
  if (converted === null || converted <= 0) return { kind: "no_rate" };
  const percent = ((readMinor - converted) / converted) * 100;
  const kind = Math.abs(percent) <= closePercent ? "close" : percent > 0 ? "higher" : "lower";
  return { kind, expectedInReadMinor: converted, percent };
}
