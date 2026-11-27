package com.tapsafe.app.logic

import org.junit.Assert.*
import org.junit.Test

class AmountTest {
    @Test fun parsePrintedAmounts() {
        val cases = listOf(
            Triple("₹180.00", 18000L, "INR"), Triple("₹1,800.00", 180000L, "INR"), Triple("Rs. 450", 45000L, "INR"),
            Triple("1,250", 125000L, ""), Triple("12,50 €", 1250L, "EUR"), Triple("1.250,00 EUR", 125000L, "EUR"),
            Triple("$4.5", 450L, "USD"), Triple("642.50", 64250L, ""),
        )
        for ((text, minor, cur) in cases) assertEquals(text, ParsedAmount(minor, cur), Amount.parse(text))
    }

    @Test fun rejectsTextWithNoDigits() {
        assertNull(Amount.parse("TAP CARD"))
        assertNull(Amount.parse(""))
    }

    @Test fun compareIsExact() {
        assertEquals(Verdict.MATCH, Amount.compare(18000, 18000))
        assertEquals(Verdict.MISMATCH, Amount.compare(18000, 18001))
        assertEquals(Verdict.MISMATCH, Amount.compare(18000, 180000))
        assertEquals(Verdict.NO_EXPECTED, Amount.compare(null, 18000))
        assertEquals(Verdict.UNREADABLE, Amount.compare(18000, null))
    }

    @Test fun spokenAmounts() {
        assertEquals("642 rupees and 50 paise", Amount.spoken(64250, "INR"))
        assertEquals("1,800 rupees", Amount.spoken(180000, "INR"))
        assertEquals("12 US dollars", Amount.spoken(1200, "USD"))
        // One of something is singular
        assertEquals("1 euro", Amount.spoken(100, "EUR"))
        assertEquals("1 rupee and 1 paise", Amount.spoken(101, "INR"))
        assertEquals("1 US dollar and 1 cent", Amount.spoken(101, "USD"))
        assertEquals("1 yen", Amount.spoken(100, "JPY"))
        assertEquals("2 euros and 1 cent", Amount.spoken(201, "EUR"))
    }

    @Test fun readingParsesFencedJsonAndClamps() {
        val r = Reading.parse("```json\n{\"readable\":true,\"amountText\":\" ₹180.00 \",\"currency\":\"inr\",\"merchant\":\"Cafe\",\"screenType\":\"weird\",\"confidence\":3}\n```")
        assertEquals(TerminalReading(true, "₹180.00", "INR", "Cafe", "other", 1.0), r)
    }
}
