package com.tapsafe.app.logic

import org.junit.Assert.*
import org.junit.Test

class OutcomeTest {
    private val rates = Rates(mapOf("USD" to 1.0, "INR" to 90.0, "EUR" to 0.9), 0)
    private fun sale(minor: Long, cur: String, type: String = "sale") = Subject(minor, cur, type)

    @Test fun exactMatchIsSafe() {
        val o = Outcomes.outcomeFor(sale(18000, "INR"), Expectation(18000, "INR"), rates)
        assertEquals(Tone.OK, o.tone); assertTrue(o.spoken.startsWith("Matches. 180 rupees")); assertTrue(o.spoken.contains("Safe to tap"))
    }

    @Test fun anyDifferenceIsStop() {
        for (read in listOf(18001L, 180000L, 118000L)) {
            val o = Outcomes.outcomeFor(sale(read, "INR"), Expectation(18000, "INR"), rates)
            assertEquals("$read", Tone.ALERT, o.tone); assertTrue(o.spoken.startsWith("Stop. Don't tap."))
        }
    }

    @Test fun otherCurrencyIsNeverSafeAndNeverMatches() {
        val o = Outcomes.outcomeFor(sale(1200, "USD"), Expectation(108000, "INR"), rates)
        assertFalse(o.spoken.contains("Safe to tap")); assertFalse(o.spoken.startsWith("Matches"))
        assertTrue(o.spoken.contains("US dollars"))
        val high = Outcomes.outcomeFor(sale(18000, "USD"), Expectation(18000, "INR"), rates)
        assertEquals(Tone.ALERT, high.tone); assertTrue(high.spoken.startsWith("Stop."))
    }

    @Test fun noRateMeansDontTap() {
        val o = Outcomes.outcomeFor(sale(1200, "USD"), Expectation(108000, "INR"), null)
        assertEquals(Tone.ALERT, o.tone); assertTrue(o.spoken.contains("Don't tap"))
    }

    @Test fun declinedAndApprovedAreNeverSafeToTap() {
        val d = Outcomes.outcomeFor(sale(45000, "INR", "declined"), Expectation(45000, "INR"), rates)
        assertEquals(Tone.ALERT, d.tone); assertTrue(d.spoken.contains("declined")); assertFalse(d.spoken.contains("Safe to tap"))
        val a = Outcomes.outcomeFor(sale(18000, "INR", "approved"), Expectation(18000, "INR"), rates)
        assertEquals(Tone.INFO, a.tone); assertTrue(a.spoken.contains("already gone through")); assertFalse(a.spoken.contains("Safe to tap"))
        val wrong = Outcomes.outcomeFor(sale(180000, "INR", "approved"), Expectation(18000, "INR"), rates)
        assertEquals(Tone.ALERT, wrong.tone); assertTrue(wrong.spoken.contains("not what you expected"))
    }

    @Test fun refundTipAndCurrencyChoiceAreNeutral() {
        for (t in listOf("refund", "tip_prompt", "currency_choice")) {
            val o = Outcomes.outcomeFor(sale(29900, "INR", t), Expectation(29900, "INR"), rates)
            assertEquals(t, Tone.INFO, o.tone); assertFalse(t, o.spoken.contains("Safe to tap"))
        }
    }

    @Test fun readByAPersonIsLabelled() {
        val o = Outcomes.outcomeFor(Subject(18000, "INR", "sale", viaHelper = true), Expectation(18000, "INR"), rates)
        assertTrue(o.spoken.contains("read out by a person"))
    }

    @Test fun unreadableNeverSaysSafe() {
        val o = Outcomes.describe(TerminalReading(false, "", "", "", "other", 0.0), Expectation(18000, "INR"), rates)
        assertEquals(Tone.ALERT, o.tone); assertTrue(o.spoken.contains("Don't tap yet"))
    }
}
