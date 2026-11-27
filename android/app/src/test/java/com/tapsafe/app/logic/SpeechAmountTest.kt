package com.tapsafe.app.logic

import org.junit.Assert.*
import org.junit.Test

class SpeechAmountTest {
    @Test fun understandsSpokenAmounts() {
        val cases = listOf(
            Triple("180", 18000L, false), Triple("180 rupees", 18000L, false), Triple("rupees 180", 18000L, false),
            Triple("₹180", 18000L, false), Triple("Rs. 450", 45000L, false), Triple("1,250", 125000L, false),
            Triple("642.50", 64250L, false), Triple("180.5", 18050L, false), Triple("180 rupees 50 paise", 18050L, false),
            Triple("180 rupees and 5 paise", 18005L, false), Triple("180 point five zero", 18050L, false),
            Triple("point five", 50L, false), Triple("one hundred and eighty", 18000L, false),
            Triple("one hundred eighty rupees", 18000L, false), Triple("two thousand five hundred", 250000L, false),
            Triple("one lakh", 10000000L, false), Triple("two lakh fifty thousand", 25000000L, false),
            Triple("hundred rupees", 10000L, false), Triple("forty two", 4200L, false), Triple("eighty", 8000L, false),
            Triple("one eighty", 18000L, true), Triple("two fifty", 25000L, true), Triple("six forty two", 64200L, true),
            Triple("twelve fifty", 125000L, true), Triple("six hundred forty two rupees fifty paise", 64250L, false),
        )
        for ((said, minor, casual) in cases) assertEquals(said, SpokenAmount(minor, casual), SpeechAmount.parse(said))
    }

    @Test fun refusesRatherThanGuessing() {
        for (said in listOf("", "hello", "um", "rupees", "zero", "one two three four", "twenty thirty", "five one",
            "180 rupees 150 paise", "99999999999999", "no", "maybe fifty"))
            assertNull("\"$said\"", SpeechAmount.parse(said))
    }
}
