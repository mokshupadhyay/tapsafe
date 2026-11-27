package com.tapsafe.app.logic

import org.junit.Assert.*
import org.junit.Test

class RatesTest {
    private val rates = Rates(mapOf("USD" to 1.0, "INR" to 90.0, "EUR" to 0.9), 0)

    @Test fun convertsThroughUsd() {
        assertEquals(108000L, RatesLogic.convert(1200, "USD", "INR", rates))
        assertEquals(100L, RatesLogic.convert(9000, "INR", "USD", rates))
        assertEquals(500L, RatesLogic.convert(500, "INR", "INR", rates))
        assertNull(RatesLogic.convert(100, "USD", "XXX", rates))
    }

    @Test fun comparesAcrossCurrencies() {
        assertEquals(CrossCurrency.Kind.CLOSE, (RatesLogic.compare(1200, "USD", 109000, "INR", rates) as CrossCurrency.Compared).kind)
        val higher = RatesLogic.compare(1200, "USD", 120000, "INR", rates) as CrossCurrency.Compared
        assertEquals(CrossCurrency.Kind.HIGHER, higher.kind); assertEquals(11L, Math.round(higher.percent))
        assertEquals(CrossCurrency.Kind.LOWER, (RatesLogic.compare(1200, "USD", 90000, "INR", rates) as CrossCurrency.Compared).kind)
        assertSame(CrossCurrency.NoRate, RatesLogic.compare(1200, "USD", 108000, "INR", null))
        assertSame(CrossCurrency.NoRate, RatesLogic.compare(1200, "USD", 108000, "XXX", rates))
    }
}
