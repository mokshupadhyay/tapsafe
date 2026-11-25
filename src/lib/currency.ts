import { currencyWords, SUPPORTED_CURRENCIES } from "./currencyNames";
import { parseSpokenAmount } from "./speechAmount";

export { currencyWords, SUPPORTED_CURRENCIES };

/** Currencies TapSafe understands when spoken. Spoken names are matched longest first, so "us dollars" wins over "dollars". */
const NAMED: Array<[RegExp, string]> = [
  [/\b(u\.? ?s\.?|us|united states|american) dollars?\b|\busd\b/, "USD"],
  [/\b(australian|aussie) dollars?\b|\baud\b/, "AUD"],
  [/\bcanadian dollars?\b|\bcad\b/, "CAD"],
  [/\bsingapore dollars?\b|\bsgd\b/, "SGD"],
  [/\bnew zealand dollars?\b|\bnzd\b/, "NZD"],
  [/\bhong kong dollars?\b|\bhkd\b/, "HKD"],
  [/\bswiss francs?\b|\bchf\b/, "CHF"],
  [/\beuros?\b|\beur\b/, "EUR"],
  [/\bpounds? sterling\b|\bpounds?\b|\bquid\b|\bgbp\b/, "GBP"],
  [/\bdirhams?\b|\baed\b/, "AED"],
  [/\byen\b|\bjpy\b/, "JPY"],
  [/\bbaht\b|\bthb\b/, "THB"],
  [/\bringgit\b|\bmyr\b/, "MYR"],
  [/\brupees?\b|\brupaye\b|\brupaiye\b|\brs\b\.?|\binr\b/, "INR"],
];
const DOLLAR = /\bdollars?\b|\bbucks?\b/;
const DOLLAR_FAMILY = new Set(["USD", "AUD", "CAD", "SGD", "NZD", "HKD"]);
const SYMBOLS: Array<[string, string]> = [["₹", "INR"], ["€", "EUR"], ["£", "GBP"], ["¥", "JPY"], ["$", "$"]];

/**
 * The currency a phone most likely pays in. The time zone is the better clue: many phones in India are set to "English (US)",
 * so the language alone would wrongly assume dollars. Falls back to the language region, then to rupees (TapSafe's home market).
 * It's only a starting point: the app says which currency it assumed, and the person can change it.
 */
export function defaultCurrencyFor(locale: string | undefined, timeZone?: string): string {
  const zone = timeZone ?? "";
  const byZone: Array<[RegExp, string]> = [
    [/^Asia\/(Kolkata|Calcutta)$/, "INR"],
    [/^Asia\/Dubai$/, "AED"],
    [/^Asia\/Singapore$/, "SGD"],
    [/^Asia\/Tokyo$/, "JPY"],
    [/^Asia\/Hong_Kong$/, "HKD"],
    [/^Asia\/Bangkok$/, "THB"],
    [/^Asia\/Kuala_Lumpur$/, "MYR"],
    [/^Europe\/London$/, "GBP"],
    [/^Europe\/Zurich$/, "CHF"],
    [/^Europe\/(Paris|Berlin|Madrid|Rome|Amsterdam|Dublin|Lisbon|Vienna|Brussels|Helsinki|Athens)$/, "EUR"],
    [/^Australia\//, "AUD"],
    [/^Pacific\/Auckland$/, "NZD"],
    [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|Regina)$/, "CAD"],
    [/^America\//, "USD"],
  ];
  for (const [re, code] of byZone) if (re.test(zone)) return code;
  const region = (locale ?? "").split(/[-_]/)[1]?.toUpperCase();
  const byRegion: Record<string, string> = {
    IN: "INR", US: "USD", GB: "GBP", AU: "AUD", CA: "CAD", SG: "SGD", NZ: "NZD", HK: "HKD", AE: "AED", JP: "JPY", CH: "CHF", TH: "THB", MY: "MYR",
    DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", IE: "EUR", PT: "EUR", AT: "EUR", BE: "EUR", FI: "EUR", GR: "EUR",
  };
  return (region && byRegion[region]) || "INR";
}

export interface SpokenMoney {
  /** Minor units (paise, cents). */
  minor: number;
  currency: string;
  /** The person named the currency. False means the default was assumed. */
  currencyStated: boolean;
  /** "dollars" could be US, Australian, Canadian or Singapore dollars: the app should check which. */
  dollarGuess: boolean;
  /** The amount was said the casual way ("one eighty"), so it should be read back. */
  casual: boolean;
}

/**
 * Understands "twelve dollars", "642 rupees 50 paise", "200 euros", "one eighty" (default currency).
 * Never guesses a currency silently: when "dollars" is ambiguous it says so, and returns null if the amount isn't clear.
 */
export function parseSpokenMoney(transcript: string, defaultCurrency: string): SpokenMoney | null {
  let t = transcript.toLowerCase().trim();
  if (!t) return null;
  let currency = "";
  let plainDollar = false;
  // A symbol or a named currency is swapped for the word "rupees", which the amount parser already understands. The real
  // currency is remembered separately, so nothing downstream can mistake it for rupees.
  for (const [sym, code] of SYMBOLS) {
    if (!t.includes(sym)) continue;
    t = t.split(sym).join(" rupees ");
    if (code === "$") plainDollar = true;
    else currency = currency || code;
  }
  if (!currency && !plainDollar) {
    for (const [re, code] of NAMED) {
      if (re.test(t)) {
        currency = code;
        t = t.replace(re, " rupees ");
        break;
      }
    }
  }
  if (!currency && (plainDollar || DOLLAR.test(t))) {
    t = t.replace(DOLLAR, " rupees ");
    plainDollar = true;
  }
  let dollarGuess = false;
  if (!currency && plainDollar) {
    // Plain "dollars": use the phone's own dollar if it has one, otherwise assume US dollars and say so.
    if (DOLLAR_FAMILY.has(defaultCurrency)) currency = defaultCurrency;
    else {
      currency = "USD";
      dollarGuess = true;
    }
  }
  const stated = currency !== "";
  t = t.replace(/\b(cents?|pence|penny|fils|satang|rappen|sen)\b/g, " paise ");
  const amount = parseSpokenAmount(t);
  if (!amount) return null;
  return { minor: amount.minor, currency: currency || defaultCurrency, currencyStated: stated, dollarGuess, casual: amount.casual };
}

/** Understands "yes" / "no" (and a few spoken variants) when the app asks for confirmation. Anything else is unclear. */
export function parseYesNo(transcript: string): "yes" | "no" | null {
  const t = transcript.toLowerCase().replace(/[^a-z ]/g, " ").trim();
  if (/\b(no|nope|nah|wrong|incorrect|change|again|galat|nahi|nahin)\b/.test(t)) return "no";
  if (/\b(yes|yeah|yep|yup|correct|right|ok|okay|sahi|haan|ha)\b/.test(t)) return "yes";
  return null;
}
