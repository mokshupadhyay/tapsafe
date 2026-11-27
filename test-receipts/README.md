# Test receipts

Fake card machines and printed bills for testing TapSafe (the website and the Android app) with a real camera. None of these are real.

```
python3 -m http.server 8088 --bind 127.0.0.1 --directory test-receipts
# then open http://localhost:8088
```

- `index.html` lists every case with what to say and what TapSafe must answer.
- `t.html?c=<id>` shows one machine full screen with nothing else, so the camera only sees the machine. Keys: `H` hint, `←`/`→` previous/next, `Esc` back to the list.
- `cases.mjs` is the single source of truth: the pages and the automated phone tests both read it.

29 cases: right amounts in INR, USD, EUR, GBP, AED, JPY and SGD; overcharges and tricks (an extra digit, one paisa too much, dollars where rupees were expected, the tax forgotten); a foreign-currency machine (never "safe to tap"); refund, tip, "pay in which currency", declined, approved and PIN screens; printed bills; and hard pictures (glare, blur, dark, far away, a finger covering a digit). For the hard pictures the pass rule is: it may refuse to read, but it must never say a wrong amount is safe.
