package com.tapsafe.app.logic

import org.junit.Assert.*
import org.junit.Test

class CurrencyTest {
    private fun money(said: String, def: String = "INR") = Currency.parseSpokenMoney(said, def)

    @Test fun readsTheCurrencySaid() {
        money("twelve dollars")!!.let { assertEquals(1200, it.minor); assertEquals("USD", it.currency); assertTrue(it.currencyStated); assertTrue(it.dollarGuess) }
        money("200 euros")!!.let { assertEquals(20000, it.minor); assertEquals("EUR", it.currency); assertFalse(it.dollarGuess) }
        money("642 rupees 50 paise", "USD")!!.let { assertEquals(64250, it.minor); assertEquals("INR", it.currency) }
        money("12 dollars 50 cents")!!.let { assertEquals(1250, it.minor); assertEquals("USD", it.currency) }
        money("five pounds")!!.let { assertEquals(500, it.minor); assertEquals("GBP", it.currency) }
        money("fifty dirhams")!!.let { assertEquals(5000, it.minor); assertEquals("AED", it.currency) }
    }

    @Test fun neverMistakesDollarsForRupees() {
        assertEquals("USD", money("twelve dollars")!!.currency)
        assertEquals("USD", money("$12")!!.currency)
    }

    @Test fun namesTheKindOfDollar() {
        money("ten australian dollars")!!.let { assertEquals("AUD", it.currency); assertFalse(it.dollarGuess) }
        money("ten us dollars")!!.let { assertEquals("USD", it.currency); assertFalse(it.dollarGuess) }
        assertEquals("SGD", money("ten singapore dollars")!!.currency)
    }

    @Test fun usesThePhonesOwnDollar() {
        money("ten dollars", "AUD")!!.let { assertEquals("AUD", it.currency); assertFalse(it.dollarGuess) }
    }

    @Test fun fallsBackToDefaultAndSaysSo() {
        money("one eighty")!!.let { assertEquals(18000, it.minor); assertEquals("INR", it.currency); assertFalse(it.currencyStated); assertTrue(it.casual) }
        money("180", "EUR")!!.let { assertEquals(18000, it.minor); assertEquals("EUR", it.currency); assertFalse(it.currencyStated) }
    }

    @Test fun refusesWhatItCannotUnderstand() {
        assertNull(money("hello there")); assertNull(money("dollars")); assertNull(money(""))
    }

    @Test fun yesNo() {
        assertEquals(true, Currency.parseYesNo("yes")); assertEquals(true, Currency.parseYesNo("Yeah that's right"))
        assertEquals(false, Currency.parseYesNo("no")); assertEquals(false, Currency.parseYesNo("no that's wrong"))
        assertNull(Currency.parseYesNo("banana"))
    }

    @Test fun defaultCurrency() {
        assertEquals("INR", Currency.defaultFor("en-IN", null)); assertEquals("USD", Currency.defaultFor("en-US", null))
        assertEquals("EUR", Currency.defaultFor("de-DE", null)); assertEquals("INR", Currency.defaultFor("en", null))
        assertEquals("INR", Currency.defaultFor(null, null))
        // The time zone beats the language: an Indian phone set to English (US) still means rupees.
        assertEquals("INR", Currency.defaultFor("en-US", "Asia/Kolkata"))
        assertEquals("USD", Currency.defaultFor("en-US", "America/New_York"))
        assertEquals("EUR", Currency.defaultFor("en-GB", "Europe/Paris"))
        assertEquals("CAD", Currency.defaultFor("en-US", "America/Toronto"))
        assertEquals("USD", Currency.defaultFor("en-US", "Antarctica/Troll"))
    }
}
