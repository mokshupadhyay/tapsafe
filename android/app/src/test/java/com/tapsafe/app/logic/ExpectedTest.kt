package com.tapsafe.app.logic

import org.junit.Assert.*
import org.junit.Test

class ExpectedTest {
    @Test fun blankIsEmpty() {
        assertEquals(ExpectedState.Empty, Expected.validate(""))
        assertEquals(ExpectedState.Empty, Expected.validate("   "))
    }

    @Test fun acceptsClearAmounts() {
        val cases = listOf(
            "180" to 18000L, "642.50" to 64250L, "₹1,250.50" to 125050L, "Rs. 450" to 45000L, "450/-" to 45000L,
            "180 rupees" to 18000L, "1,25,000" to 12500000L, "12,50" to 1250L,
        )
        for ((text, minor) in cases) assertEquals(text, ExpectedState.Ok(minor), Expected.validate(text))
    }

    @Test fun refusesAmbiguousInput() {
        for (text in listOf("18O", "one eighty", "abc", "1e3", "180 90", "--5", "₹", "1..5", "12.345.6x"))
            assertTrue(text, Expected.validate(text) is ExpectedState.Invalid)
    }

    @Test fun refusesZeroAndAbsurd() {
        for (text in listOf("0", "0.00", "99999999999")) assertTrue(text, Expected.validate(text) is ExpectedState.Invalid)
    }
}
