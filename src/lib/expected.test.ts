import { describe, expect, it } from "vitest";
import { validateExpected } from "./expected";
import { parseSpokenAmount } from "./speechAmount";

describe("validateExpected (typed amount)", () => {
  it("treats blank as empty, not as an error", () => {
    expect(validateExpected("")).toEqual({ kind: "empty" });
    expect(validateExpected("   ")).toEqual({ kind: "empty" });
  });
  it.each([
    ["180", 18000],
    ["642.50", 64250],
    ["₹1,250.50", 125050],
    ["Rs. 450", 45000],
    ["450/-", 45000],
    ["180 rupees", 18000],
    ["1,25,000", 12500000],
    ["12,50", 1250],
  ])("accepts %s", (text, minor) => {
    expect(validateExpected(text)).toEqual({ kind: "ok", minor });
  });
  it.each(["18O", "one eighty", "abc", "1e3", "180 90", "--5", "₹", "1..5", "12.345.6x"])("rejects %s instead of guessing", (text) => {
    expect(validateExpected(text).kind).toBe("invalid");
  });
  it("rejects zero and absurd amounts", () => {
    expect(validateExpected("0").kind).toBe("invalid");
    expect(validateExpected("0.00").kind).toBe("invalid");
    expect(validateExpected("99999999999").kind).toBe("invalid");
  });
});

describe("parseSpokenAmount", () => {
  it.each([
    ["180", 18000, false],
    ["180 rupees", 18000, false],
    ["rupees 180", 18000, false],
    ["₹180", 18000, false],
    ["Rs. 450", 45000, false],
    ["1,250", 125000, false],
    ["642.50", 64250, false],
    ["180.5", 18050, false],
    ["180 rupees 50 paise", 18050, false],
    ["180 rupees and 5 paise", 18005, false],
    ["180 point five zero", 18050, false],
    ["point five", 50, false],
    ["one hundred and eighty", 18000, false],
    ["one hundred eighty rupees", 18000, false],
    ["two thousand five hundred", 250000, false],
    ["one lakh", 10000000, false],
    ["two lakh fifty thousand", 25000000, false],
    ["hundred rupees", 10000, false],
    ["forty two", 4200, false],
    ["eighty", 8000, false],
    ["one eighty", 18000, true],
    ["two fifty", 25000, true],
    ["six forty two", 64200, true],
    ["twelve fifty", 125000, true],
    ["six hundred forty two rupees fifty paise", 64250, false],
  ])("%s", (said, minor, casual) => {
    expect(parseSpokenAmount(said)).toEqual({ minor, casual });
  });
  it.each(["", "hello", "um", "rupees", "zero", "one two three four", "twenty thirty", "five one", "180 rupees 150 paise", "99999999999999", "no", "maybe fifty"])(
    "refuses %j rather than guessing",
    (said) => {
      expect(parseSpokenAmount(said)).toBeNull();
    },
  );
});
