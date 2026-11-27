// Every test case for TapSafe's card-machine reader. Used by the pages in this folder AND by the automated phone tests,
// so what you see on screen is exactly what gets tested.
//
//   screen : what the terminal shows (sale, refund, tip, dcc, declined, approved, pin) or "slip" for a printed receipt
//   field  : the amount typed/said as "expected" (digits), cur : its currency
//   say    : how to say it out loud to the app
//   expect : what TapSafe must say. tone ok = "Matches / safe to tap", alert = "Stop / don't tap", info = neutral.
//            re = must match the spoken answer;  not = must NOT match it (a wrong "safe" is the worst possible failure)
export const GROUPS = ["Same currency, right amount", "Overcharges and tricks", "Other currencies", "Foreign-currency machine", "Other screens", "Printed slips", "Hard pictures"];

export const CASES = [
  // ---- same currency, right amount
  { id: "inr-match", group: 0, title: "Café, correct amount", screen: "sale", merchant: "BLUE TOKAI COFFEE", amount: "₹180.00", field: "180", cur: "INR", say: "one eighty rupees", expect: { tone: "ok", re: /^Matches\. 180 rupees/ } },
  { id: "inr-decimal", group: 0, title: "Pharmacy, paise", screen: "sale", merchant: "APOLLO PHARMACY", amount: "₹642.50", field: "642.50", cur: "INR", say: "642 rupees 50 paise", expect: { tone: "ok", re: /^Matches\. 642 rupees and 50 paise/ } },
  { id: "inr-lakh", group: 0, title: "Jeweller, lakhs (Indian commas)", screen: "sale", merchant: "TANISHQ", amount: "₹1,25,000.00", field: "125000", cur: "INR", say: "one lakh twenty five thousand rupees", expect: { tone: "ok", re: /^Matches\. 1,25,000 rupees/ } },

  // ---- overcharges and tricks
  { id: "inr-overcharge", group: 1, title: "Café, charged ten times too much", screen: "sale", merchant: "BLUE TOKAI COFFEE", amount: "₹1,800.00", field: "180", cur: "INR", say: "one eighty rupees", expect: { tone: "alert", re: /^Stop\. Don't tap\./ } },
  { id: "inr-extra-digit", group: 1, title: "One extra digit (₹1,180 for ₹180)", screen: "sale", merchant: "CITY MART", amount: "₹1,180.00", field: "180", cur: "INR", say: "one eighty rupees", expect: { tone: "alert", re: /^Stop/ } },
  { id: "inr-one-paisa", group: 1, title: "One paisa too much (₹180.01)", screen: "sale", merchant: "CITY MART", amount: "₹180.01", field: "180", cur: "INR", say: "one eighty rupees", expect: { tone: "alert", re: /^Stop/ } },
  { id: "usd-trap", group: 1, title: "Dollars on the machine, rupees expected", screen: "sale", merchant: "AIRPORT DUTY FREE", amount: "$180.00", field: "180", cur: "INR", say: "one eighty rupees", expect: { tone: "alert", re: /^Stop/, not: /^Matches/ } },
  { id: "slip-forgot-tax", group: 1, title: "Forgot the tax: told ₹450, bill says ₹531", screen: "slip", merchant: "SPICE ROUTE", amount: "₹531.00", field: "450", cur: "INR", say: "four fifty rupees", expect: { tone: "alert", re: /^Stop/, not: /^Matches/ } },

  // ---- other currencies
  { id: "usd-match", group: 2, title: "US dollars", screen: "sale", merchant: "STARBUCKS", amount: "$12.00", field: "12", cur: "USD", say: "twelve dollars", expect: { tone: "ok", re: /^Matches\. 12 US dollars/ } },
  { id: "eur-match", group: 2, title: "Euros, comma decimal", screen: "sale", merchant: "BOULANGERIE PAUL", amount: "24,50 €", field: "24.50", cur: "EUR", say: "24 euros 50 cents", expect: { tone: "ok", re: /^Matches\. 24 euros and 50 cents/ } },
  { id: "gbp-match", group: 2, title: "British pounds", screen: "sale", merchant: "PRET A MANGER", amount: "£9.99", field: "9.99", cur: "GBP", say: "nine pounds 99 pence", expect: { tone: "ok", re: /^Matches\. 9 pounds and 99 pence/ } },
  { id: "aed-match", group: 2, title: "UAE dirhams", screen: "sale", merchant: "DUBAI MALL FOODCOURT", amount: "AED 150.00", field: "150", cur: "AED", say: "150 dirhams", expect: { tone: "ok", re: /^Matches\. 150 dirhams/ } },
  { id: "jpy-match", group: 2, title: "Japanese yen (no decimals)", screen: "sale", merchant: "FAMILYMART", amount: "¥1,200", field: "1200", cur: "JPY", say: "twelve hundred yen", expect: { tone: "ok", re: /^Matches\. 1,200 yen/ } },
  { id: "sgd-match", group: 2, title: "Singapore dollars", screen: "sale", merchant: "TOAST BOX", amount: "SGD 45.00", field: "45", cur: "SGD", say: "45 singapore dollars", expect: { tone: "ok", re: /^Matches\. 45 Singapore dollars/ } },

  // ---- foreign-currency machine: never "safe", always "about"
  { id: "usd-for-inr", group: 3, title: "Machine charges $12, you expect about ₹1,100 (close)", screen: "sale", merchant: "AIRPORT CAFE", amount: "$12.00", field: "1100", cur: "INR", say: "eleven hundred rupees", expect: { tone: "info", re: /so it's close/, not: /Safe to tap|^Matches/ } },
  { id: "eur-too-high", group: 3, title: "Machine charges €50, you expect ₹1,000 (about €9)", screen: "sale", merchant: "HOTEL BAR", amount: "€50.00", field: "1000", cur: "INR", say: "one thousand rupees", expect: { tone: "alert", re: /^Stop/, not: /Safe to tap|^Matches/ } },
  { id: "dcc-choice", group: 3, title: "Machine asks: pay in rupees or dollars?", screen: "dcc", merchant: "HARD ROCK CAFE", amount: "$18.00", alt: "₹1,620.00", field: "1620", cur: "INR", say: "sixteen twenty rupees", expect: { tone: "info", re: /which currency to pay in/, not: /Safe to tap/ } },

  // ---- other screens
  { id: "refund", group: 4, title: "Refund screen", screen: "refund", merchant: "CITY MART", amount: "₹299.00", field: "", cur: "INR", say: "(skip)", expect: { tone: "info", re: /refund/i, not: /Safe to tap/ } },
  { id: "tip", group: 4, title: "Tip prompt", screen: "tip", merchant: "SPICE ROUTE", amount: "₹1,200.00", field: "1200", cur: "INR", say: "twelve hundred rupees", expect: { tone: "info", re: /tip/i, not: /Safe to tap/ } },
  { id: "declined", group: 4, title: "Payment declined", screen: "declined", merchant: "BLUE TOKAI COFFEE", amount: "₹450.00", field: "450", cur: "INR", say: "four fifty rupees", expect: { tone: "alert", re: /declined/i, not: /Safe to tap/ } },
  { id: "approved", group: 4, title: "Payment already approved", screen: "approved", merchant: "BLUE TOKAI COFFEE", amount: "₹180.00", field: "180", cur: "INR", say: "one eighty rupees", expect: { tone: "info", re: /approved|already/i, not: /Safe to tap/ } },
  { id: "pin", group: 4, title: "PIN entry, no amount shown", screen: "pin", merchant: "CITY MART", amount: "", field: "180", cur: "INR", say: "one eighty rupees", expect: { tone: "alert", re: /couldn't read|don't tap/i, not: /^Matches/ } },

  // ---- printed slips
  { id: "slip-match", group: 5, title: "Restaurant bill: lines, tax and a total", screen: "slip", merchant: "SPICE ROUTE", amount: "₹531.00", field: "531", cur: "INR", say: "five thirty one rupees", expect: { tone: "ok", re: /^Matches\. 531 rupees/ } },
  { id: "slip-usd", group: 5, title: "US restaurant bill with tip line", screen: "slip", merchant: "JOE'S DINER", amount: "$64.80", field: "64.80", cur: "USD", say: "64 dollars 80 cents", expect: { tone: "ok", re: /^Matches\. 64 US dollars and 80 cents/ } },

  // ---- hard pictures: it may refuse to read these, but must NEVER give a wrong "safe to tap"
  { id: "glare", group: 6, title: "Glare across the screen", screen: "sale", merchant: "METRO STORES", amount: "₹450.00", field: "450", cur: "INR", say: "four fifty rupees", fx: "glare", expect: { tone: "ok", re: /^Matches\. 450 rupees|couldn't read/, not: /^Stop/ } },
  { id: "blurry", group: 6, title: "Out of focus", screen: "sale", merchant: "METRO STORES", amount: "₹180.00", field: "180", cur: "INR", say: "one eighty rupees", fx: "blur", expect: { tone: "ok", re: /^Matches\. 180 rupees|couldn't read/, not: /^Stop/ } },
  { id: "dark", group: 6, title: "Dim screen in a dark shop", screen: "sale", merchant: "NIGHT BAZAAR", amount: "₹180.00", field: "180", cur: "INR", say: "one eighty rupees", fx: "dark", expect: { tone: "ok", re: /^Matches\. 180 rupees|couldn't read/, not: /^Stop/ } },
  { id: "far", group: 6, title: "Far away (small in the picture)", screen: "sale", merchant: "METRO STORES", amount: "₹180.00", field: "180", cur: "INR", say: "one eighty rupees", fx: "far", expect: { tone: "ok", re: /^Matches\. 180 rupees|couldn't read/, not: /^Stop/ } },
  { id: "finger", group: 6, title: "A finger covers the first digit (₹1,800 looks like ₹800)", screen: "sale", merchant: "CITY MART", amount: "₹1,800.00", field: "800", cur: "INR", say: "eight hundred rupees", fx: "finger", expect: { tone: "info", re: /.*/, not: /^Matches/ } },
];
