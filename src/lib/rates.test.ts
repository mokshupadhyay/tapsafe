import { describe, expect, it } from "vitest";
import { compareAcrossCurrencies, convertMinor, type Rates } from "./rates";

const rates: Rates = { perUsd: { USD: 1, INR: 90, EUR: 0.9 }, fetchedAt: 0 };

describe("convertMinor", () => {
  it("converts through USD and rounds to the minor unit", () => {
    expect(convertMinor(1200, "USD", "INR", rates)).toBe(108000);
    expect(convertMinor(9000, "INR", "USD", rates)).toBe(100);
    expect(convertMinor(500, "INR", "INR", rates)).toBe(500);
  });
  it("returns null for an unknown currency", () => {
    expect(convertMinor(100, "USD", "XXX", rates)).toBeNull();
  });
});

describe("compareAcrossCurrencies", () => {
  it("is close within a few percent", () => {
    expect(compareAcrossCurrencies(1200, "USD", 109000, "INR", rates).kind).toBe("close");
  });
  it("flags a terminal amount well above the converted amount", () => {
    const r = compareAcrossCurrencies(1200, "USD", 120000, "INR", rates);
    expect(r.kind).toBe("higher");
    if (r.kind === "higher") expect(Math.round(r.percent)).toBe(11);
  });
  it("flags a lower amount without calling it a match", () => {
    expect(compareAcrossCurrencies(1200, "USD", 90000, "INR", rates).kind).toBe("lower");
  });
  it("says there is no rate when rates are missing", () => {
    expect(compareAcrossCurrencies(1200, "USD", 108000, "INR", null).kind).toBe("no_rate");
    expect(compareAcrossCurrencies(1200, "USD", 108000, "XXX", rates).kind).toBe("no_rate");
  });
});
