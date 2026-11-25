import { defaultCurrencyFor, SUPPORTED_CURRENCIES } from "./currency";

const KEY = "tapsafe.settings.v1";

export interface Settings {
  /** Speak results with the browser voice. Turn off if you use a screen reader, which already reads the result. */
  voice: boolean;
  /** Send unclear photos to the cloud without asking. */
  alwaysCloud: boolean;
  /** Currency assumed for a plain number such as "180", and when none is said. */
  defaultCurrency: string;
}

export function guessDefaultCurrency(): string {
  let zone: string | undefined;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    zone = undefined;
  }
  return defaultCurrencyFor(typeof navigator === "undefined" ? undefined : navigator.language, zone);
}

export const DEFAULT_SETTINGS: Settings = { voice: true, alwaysCloud: false, defaultCurrency: guessDefaultCurrency() };

/** Never throws: private browsing or blocked storage just means the defaults apply. */
export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const p = JSON.parse(raw) as Partial<Settings>;
    return {
      voice: typeof p.voice === "boolean" ? p.voice : DEFAULT_SETTINGS.voice, alwaysCloud: p.alwaysCloud === true,
      defaultCurrency: typeof p.defaultCurrency === "string" && SUPPORTED_CURRENCIES.includes(p.defaultCurrency) ? p.defaultCurrency : DEFAULT_SETTINGS.defaultCurrency,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings last for this visit only */
  }
}
