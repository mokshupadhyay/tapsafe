import { describe, expect, it } from "vitest";
import { defaultCurrencyFor, parseSpokenMoney, parseYesNo } from "./currency";

describe("parseSpokenMoney", () => {
  it("reads the currency that was said", () => {
    expect(parseSpokenMoney("twelve dollars", "INR")).toMatchObject({ minor: 1200, currency: "USD", currencyStated: true, dollarGuess: true });
    expect(parseSpokenMoney("200 euros", "INR")).toMatchObject({ minor: 20000, currency: "EUR", dollarGuess: false });
    expect(parseSpokenMoney("642 rupees 50 paise", "USD")).toMatchObject({ minor: 64250, currency: "INR" });
    expect(parseSpokenMoney("12 dollars 50 cents", "INR")).toMatchObject({ minor: 1250, currency: "USD" });
    expect(parseSpokenMoney("five pounds", "INR")).toMatchObject({ minor: 500, currency: "GBP" });
    expect(parseSpokenMoney("fifty dirhams", "INR")).toMatchObject({ minor: 5000, currency: "AED" });
  });
  it("never mistakes dollars for rupees", () => {
    expect(parseSpokenMoney("twelve dollars", "INR")?.currency).toBe("USD");
    expect(parseSpokenMoney("$12", "INR")?.currency).toBe("USD");
  });
  it("names the kind of dollar when it is said", () => {
    expect(parseSpokenMoney("ten australian dollars", "INR")).toMatchObject({ currency: "AUD", dollarGuess: false });
    expect(parseSpokenMoney("ten us dollars", "INR")).toMatchObject({ currency: "USD", dollarGuess: false });
    expect(parseSpokenMoney("ten singapore dollars", "INR")).toMatchObject({ currency: "SGD" });
  });
  it("uses the phone's own dollar for plain 'dollars' without guessing", () => {
    expect(parseSpokenMoney("ten dollars", "AUD")).toMatchObject({ currency: "AUD", dollarGuess: false });
  });
  it("falls back to the default currency when none is said, and says so", () => {
    expect(parseSpokenMoney("one eighty", "INR")).toMatchObject({ minor: 18000, currency: "INR", currencyStated: false, casual: true });
    expect(parseSpokenMoney("180", "EUR")).toMatchObject({ minor: 18000, currency: "EUR", currencyStated: false });
  });
  it("refuses what it cannot understand", () => {
    expect(parseSpokenMoney("hello there", "INR")).toBeNull();
    expect(parseSpokenMoney("dollars", "INR")).toBeNull();
    expect(parseSpokenMoney("", "INR")).toBeNull();
  });
});

describe("parseYesNo", () => {
  it("understands answers and refuses unclear ones", () => {
    expect(parseYesNo("yes")).toBe("yes");
    expect(parseYesNo("Yeah that's right")).toBe("yes");
    expect(parseYesNo("no")).toBe("no");
    expect(parseYesNo("no that's wrong")).toBe("no");
    expect(parseYesNo("banana")).toBeNull();
  });
});

describe("defaultCurrencyFor", () => {
  it("follows the phone's region and defaults to rupees", () => {
    expect(defaultCurrencyFor("en-IN")).toBe("INR");
    expect(defaultCurrencyFor("en-US")).toBe("USD");
    expect(defaultCurrencyFor("de-DE")).toBe("EUR");
    expect(defaultCurrencyFor("en")).toBe("INR");
    expect(defaultCurrencyFor(undefined)).toBe("INR");
  });
  it("trusts the time zone over the language: an Indian phone set to English (US) still means rupees", () => {
    expect(defaultCurrencyFor("en-US", "Asia/Kolkata")).toBe("INR");
    expect(defaultCurrencyFor("en-US", "America/New_York")).toBe("USD");
    expect(defaultCurrencyFor("en-GB", "Europe/Paris")).toBe("EUR");
    expect(defaultCurrencyFor("en-US", "America/Toronto")).toBe("CAD");
    expect(defaultCurrencyFor("en-US", "Antarctica/Troll")).toBe("USD");
  });
});
