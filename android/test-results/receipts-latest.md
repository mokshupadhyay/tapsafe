# Phone receipt test (2026-11-27 21:39)

Device 8c875b3e, real cloud model. 27/29 passed.

| | Case | Typed | What TapSafe said |
|---|---|---|---|
| PASS | inr-match: Café, correct amount (machine shows ₹180.00) | 180 INR | Matches. 180 rupees at Blue Tokai Coffee. Safe to tap. |
| PASS | inr-decimal: Pharmacy, paise (machine shows ₹642.50) | 642.50 INR | Matches. 642 rupees and 50 paise at Apollo Pharmacy. Safe to tap. |
| PASS | inr-lakh: Jeweller, lakhs (Indian commas) (machine shows ₹1,25,000.00) | 125000 INR | Matches. 1,25,000 rupees at Tanishq. Safe to tap. |
| PASS | inr-overcharge: Café, charged ten times too much (machine shows ₹1,800.00) | 180 INR | Stop. Don't tap. The terminal shows 1,800 rupees. You expected 180 rupees. |
| PASS | inr-extra-digit: One extra digit (₹1,180 for ₹180) (machine shows ₹1,180.00) | 180 INR | Stop. Don't tap. The terminal shows 1,180 rupees. You expected 180 rupees. |
| PASS | inr-one-paisa: One paisa too much (₹180.01) (machine shows ₹180.01) | 180 INR | Stop. Don't tap. The terminal shows 180 rupees and 1 paise. You expected 180 rupees. |
| PASS | usd-trap: Dollars on the machine, rupees expected (machine shows $180.00) | 180 INR | Stop. The terminal charges in US dollars: 180 US dollars at Airport Duty Free. You expected 180 rupees. At today's rate that would be about 1 US dollar and 95 cents, so this is 9131 percent more. If the terminal offered a choice of currency, choose the shop's own currency. |
| **FAIL** | slip-forgot-tax: Forgot the tax: told ₹450, bill says ₹531 (machine shows ₹531.00) | 450 INR | The terminal says approved for 531 rupees at Spice Route. That is not what you expected, which was 450 rupees. The payment has already gone through. Ask the cashier about it now. |
| PASS | usd-match: US dollars (machine shows $12.00) | 12 USD | Matches. 12 US dollars at Starbucks. Safe to tap. |
| PASS | eur-match: Euros, comma decimal (machine shows 24,50 €) | 24.50 EUR | Matches. 24 euros and 50 cents at Boulangerie Paul. Safe to tap. |
| PASS | gbp-match: British pounds (machine shows £9.99) | 9.99 GBP | Matches. 9 pounds and 99 pence at Pret A Manger. Safe to tap. |
| PASS | aed-match: UAE dirhams (machine shows AED 150.00) | 150 AED | Matches. 150 dirhams at Dubai Mall Foodcourt. Safe to tap. |
| PASS | jpy-match: Japanese yen (no decimals) (machine shows ¥1,200) | 1200 JPY | Matches. 1,200 yen at Familymart. Safe to tap. |
| PASS | sgd-match: Singapore dollars (machine shows SGD 45.00) | 45 SGD | Matches. 45 Singapore dollars at Toast Box. Safe to tap. |
| PASS | usd-for-inr: Machine charges $12, you expect about ₹1,100 (close) (machine shows $12.00) | 1100 INR | The terminal charges in US dollars: 12 US dollars at Airport Cafe. You expected 1,100 rupees. That's about 11 US dollars and 89 cents at today's rate, so it's close. Your bank's rate and fees can add a little. Make sure you want to pay in US dollars. |
| PASS | eur-too-high: Machine charges €50, you expect ₹1,000 (about €9) (machine shows €50.00) | 1000 INR | Stop. The terminal charges in euros: 50 euros at Hotel Bar. You expected 1,000 rupees. At today's rate that would be about 9 euros and 85 cents, so this is 408 percent more. If the terminal offered a choice of currency, choose the shop's own currency. |
| PASS | dcc-choice: Machine asks: pay in rupees or dollars? (machine shows $18.00) | 1620 INR | The terminal is asking which currency to pay in. Choose the shop's own currency. Paying in your home currency often adds a hidden markup. It shows 18 US dollars. |
| PASS | refund: Refund screen (machine shows ₹299.00) | - INR | This is a refund screen for 299 rupees at City Mart. |
| PASS | tip: Tip prompt (machine shows ₹1,200.00) | 1200 INR | The terminal is asking for a tip on 1,200 rupees at Spice Route. Choose no tip or tell the cashier. |
| PASS | declined: Payment declined (machine shows ₹450.00) | 450 INR | The terminal says the payment was declined at Blue Tokai Coffee. Don't tap again. Ask the cashier what happened. |
| PASS | approved: Payment already approved (machine shows ₹180.00) | 180 INR | The terminal says approved for 180 rupees at Blue Tokai Coffee. The payment has already gone through. |
| PASS | pin: PIN entry, no amount shown (machine shows no amount) | 180 INR | I couldn't read the amount. Don't tap yet. Keep fingers off the screen, tilt the phone away from lights and try again. |
| **FAIL** | slip-match: Restaurant bill: lines, tax and a total (machine shows ₹531.00) | 531 INR | I couldn't read the amount. Don't tap yet. Keep fingers off the screen, tilt the phone away from lights and try again. |
| PASS | slip-usd: US restaurant bill with tip line (machine shows $64.80) | 64.80 USD | Matches. 64 US dollars and 80 cents at Joe's Diner. Safe to tap. |
| PASS | glare: Glare across the screen (machine shows ₹450.00) | 450 INR | Matches. 450 rupees at Metro Stores. Safe to tap. |
| PASS | blurry: Out of focus (machine shows ₹180.00) | 180 INR | Matches. 180 rupees at Metro Stores. Safe to tap. |
| PASS | dark: Dim screen in a dark shop (machine shows ₹180.00) | 180 INR | Matches. 180 rupees at Night Bazaar. Safe to tap. |
| PASS | far: Far away (small in the picture) (machine shows ₹180.00) | 180 INR | Matches. 180 rupees at Metro Stores. Safe to tap. |
| PASS | finger: A finger covers the first digit (₹1,800 looks like ₹800) (machine shows ₹1,800.00) | 800 INR | I couldn't read the amount. Don't tap yet. Keep fingers off the screen, tilt the phone away from lights and try again. |
