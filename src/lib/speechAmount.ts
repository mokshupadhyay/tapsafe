import { MAX_EXPECTED_MINOR } from "./expected";

const ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000, crore: 10000000, crores: 10000000 };

export interface SpokenAmount {
  /** Paise. */
  minor: number;
  /** True when the words were read the casual way ("one eighty" = 180). The app reads it back so the user can correct it. */
  casual: boolean;
}

interface Num {
  value: number;
  casual: boolean;
}

function tokenValue(p: string): number | null {
  if (/^\d+$/.test(p)) return Number(p);
  if (p in ONES) return ONES[p];
  if (p in TENS) return TENS[p];
  return null;
}

/** Words or digits for a whole number, with no decimal part. */
function numberFromTokens(tokens: string[]): Num | null {
  if (tokens.length === 0) return null;
  if (tokens.some((p) => p in SCALES)) {
    let total = 0;
    let current = 0;
    for (const p of tokens) {
      if (p in SCALES) {
        const s = SCALES[p];
        if (s === 100) current = (current || 1) * 100;
        else {
          total += (current || 1) * s;
          current = 0;
        }
      } else {
        const v = tokenValue(p);
        if (v === null) return null;
        current += v;
      }
    }
    return { value: total + current, casual: false };
  }
  const vals: number[] = [];
  for (const p of tokens) {
    const v = tokenValue(p);
    if (v === null) return null;
    vals.push(v);
  }
  const plain = (a: number[]): number | null => {
    if (a.length === 1) return a[0];
    if (a.length === 2 && a[0] >= 20 && a[0] % 10 === 0 && a[1] >= 1 && a[1] <= 9) return a[0] + a[1];
    return null;
  };
  const whole = plain(vals);
  if (whole !== null) return { value: whole, casual: false };
  const first = vals[0];
  const rest = plain(vals.slice(1));
  // "one eighty" = 180, "six forty two" = 642
  if (rest !== null && rest >= 10 && rest <= 99 && first >= 1 && first <= 9) return { value: first * 100 + rest, casual: true };
  // "twelve fifty" = 1250
  if (rest !== null && first >= 10 && first <= 19 && rest >= 20 && rest <= 90 && rest % 10 === 0) return { value: first * 100 + rest, casual: true };
  return null;
}

/** Digits after a "point": "5" = 50 paise, "05" = 5, "50" = 50; words: "five" = 50, "five zero" = 50, "fifty" = 50. */
function decimalTokens(tokens: string[]): number | null {
  if (tokens.length === 0) return 0;
  if (tokens.length === 1 && /^\d+$/.test(tokens[0])) {
    const d = tokens[0];
    return d.length === 1 ? Number(d) * 10 : d.length === 2 ? Number(d) : null;
  }
  const singles = tokens.map((p) => (/^\d$/.test(p) ? Number(p) : p in ONES && ONES[p] < 10 ? ONES[p] : null));
  if (singles.every((v) => v !== null) && singles.length <= 2) {
    const [a, b] = singles as number[];
    return b === undefined ? a * 10 : a * 10 + b;
  }
  const n = numberFromTokens(tokens);
  return n && n.value <= 99 ? n.value : null;
}

/**
 * Turns what a speech recogniser heard into an amount in paise, or null when it isn't a clear amount.
 * Handles digits ("180", "1,250", "642.50", "180 rupees 50 paise"), words ("one hundred and eighty",
 * "two thousand five hundred", "one lakh") and the casual Indian way of saying prices ("one eighty", "twelve fifty").
 * Ambiguous input returns null, so the user is asked to say it again instead of the app guessing.
 */
export function parseSpokenAmount(transcript: string): SpokenAmount | null {
  let t = transcript.toLowerCase().trim();
  if (!t) return null;
  t = t
    .replace(/₹/g, " rupees ")
    .replace(/\b(rs\.?|inr|rupee|rupees|rupaye|rupaiye)\b/g, " rupees ")
    .replace(/\b(paisa|paisas|paise)\b/g, " paise ")
    .replace(/(\d),(?=\d{2,3}\b)/g, "$1")
    .replace(/(\d)\.(?=\d)/g, "$1 point ")
    .replace(/-/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  t = t.replace(/^rupees\s+/, "");
  const m = t.match(/^(.*?)\b(rupees|point|dot)\b(.*)$/);
  let whole = t;
  let after = "";
  let via = "";
  if (m) {
    whole = m[1];
    via = m[2];
    after = m[3];
  }
  const clean = (s: string) =>
    s.replace(/\b(rupees|paise|and|only)\b/g, " ").split(" ").filter(Boolean);

  const wholeTokens = clean(whole);
  const rupees = wholeTokens.length ? numberFromTokens(wholeTokens) : via && clean(after).length ? { value: 0, casual: false } : null;
  if (!rupees) return null;

  let paise = 0;
  const afterTokens = clean(after);
  if (afterTokens.length) {
    // "180 rupees 50 paise": paise are a plain number. "180 point 5 0" / "180.5": decimal digits.
    if (via === "rupees") {
      const n = numberFromTokens(afterTokens);
      if (!n || n.value > 99) return null;
      paise = n.value;
    } else {
      const d = decimalTokens(afterTokens);
      if (d === null) return null;
      paise = d;
    }
  }
  const minor = rupees.value * 100 + paise;
  if (!Number.isFinite(minor) || minor <= 0 || minor > MAX_EXPECTED_MINOR) return null;
  return { minor, casual: rupees.casual };
}
