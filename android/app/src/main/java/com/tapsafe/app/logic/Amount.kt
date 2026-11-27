package com.tapsafe.app.logic

import java.text.NumberFormat
import java.util.Currency
import java.util.Locale

data class ParsedAmount(val minor: Long, val currency: String)

enum class Verdict { MATCH, MISMATCH, NO_EXPECTED, UNREADABLE }

/** Largest amount accepted as an "expected" amount: 1 crore, in minor units. Above that is almost certainly a typo. */
const val MAX_EXPECTED_MINOR: Long = 10_000_000L * 100

object Amount {
    private val SYMBOLS = linkedMapOf("₹" to "INR", "$" to "USD", "€" to "EUR", "£" to "GBP", "¥" to "JPY")

    /**
     * Turns a printed amount into minor units (paise/cents) so comparisons are exact.
     * Handles "₹1,250.00", "1.250,00 €", "12,50", "Rs. 450", "450". Null if it isn't a clean amount.
     */
    fun parse(text: String): ParsedAmount? {
        if (text.isEmpty()) return null
        var currency = ""
        for ((sym, code) in SYMBOLS) if (text.contains(sym)) currency = code
        if (Regex("\\b(rs\\.?|inr)\\b", RegexOption.IGNORE_CASE).containsMatchIn(text)) currency = "INR"
        Regex("\\b(USD|EUR|GBP|JPY|AUD|CAD|SGD|AED)\\b", RegexOption.IGNORE_CASE).find(text)?.let { currency = it.groupValues[1].uppercase() }

        val numeric = text.replace(Regex("[^\\d.,]"), "")
        if (!numeric.any { it.isDigit() }) return null

        val sepIndex = maxOf(numeric.lastIndexOf('.'), numeric.lastIndexOf(','))
        var whole = numeric
        var fraction = ""
        // A separator followed by exactly 1-2 digits is a decimal point; otherwise it is a thousands separator.
        if (sepIndex != -1 && Regex("^\\d{1,2}$").matches(numeric.substring(sepIndex + 1))) {
            whole = numeric.substring(0, sepIndex)
            fraction = numeric.substring(sepIndex + 1)
        }
        whole = whole.replace(Regex("[.,]"), "")
        if (!Regex("^\\d+$").matches(whole.ifEmpty { "0" })) return null
        val wholeValue = whole.ifEmpty { "0" }.toLongOrNull() ?: return null
        if (wholeValue > Long.MAX_VALUE / 200) return null
        val minor = wholeValue * 100 + fraction.padEnd(2, '0').ifEmpty { "0" }.toLong()
        return ParsedAmount(minor, currency)
    }

    fun format(minor: Long, currency: String): String {
        val value = minor / 100.0
        return try {
            val f = NumberFormat.getCurrencyInstance(Locale.forLanguageTag("en-IN"))
            f.currency = Currency.getInstance(currency.ifEmpty { "INR" })
            f.format(value)
        } catch (e: Exception) {
            String.format(Locale.US, "%.2f", value)
        }
    }

    /** Words a speech synthesiser reads clearly, e.g. "1,250 rupees and 50 paise". */
    fun spoken(minor: Long, currency: String): String {
        val whole = minor / 100
        val frac = (minor % 100).toInt()
        val words = CurrencyNames.words(currency.ifEmpty { "INR" })
        val wholeText = "${NumberFormat.getIntegerInstance(Locale.forLanguageTag("en-IN")).format(whole)} ${if (whole == 1L) singular(words.major) else words.major}"
        return if (frac != 0) "$wholeText and $frac ${if (frac == 1) singular(words.minor) else words.minor}" else wholeText
    }

    private val SAME_IN_SINGULAR = setOf("yen", "baht", "ringgit", "pence", "fils", "satang", "rappen", "sen", "paise")

    /** "1 euro", not "1 euros". Names that don't change keep their form. */
    private fun singular(name: String): String {
        val last = name.substringAfterLast(' ')
        return if (last in SAME_IN_SINGULAR || !name.endsWith("s")) name else name.dropLast(1)
    }

    fun compare(expectedMinor: Long?, readMinor: Long?): Verdict = when {
        readMinor == null -> Verdict.UNREADABLE
        expectedMinor == null -> Verdict.NO_EXPECTED
        expectedMinor == readMinor -> Verdict.MATCH
        else -> Verdict.MISMATCH
    }
}

sealed class ExpectedState {
    object Empty : ExpectedState()
    data class Ok(val minor: Long) : ExpectedState()
    data class Invalid(val message: String) : ExpectedState()
}

object Expected {
    /**
     * Strict check for the amount the user types or says. Unlike Amount.parse (lenient on purpose, since it reads text
     * off a terminal) this refuses anything ambiguous: "18O" must not silently become 18.
     */
    fun validate(text: String): ExpectedState {
        val raw = text.trim()
        if (raw.isEmpty()) return ExpectedState.Empty
        val t = raw.replace(Regex("₹|\\brs\\.?|\\binr\\b|\\brupees?\\b|/-", RegexOption.IGNORE_CASE), "").trim()
        if (t.isEmpty()) return ExpectedState.Invalid("I couldn't find a number in that. Type or say an amount like 180 or 642.50.")
        if (Regex("[^\\d.,]").containsMatchIn(t)) return ExpectedState.Invalid("\"$raw\" isn't a clear amount. Use only digits, like 180 or 642.50.")
        if (!Regex("^(\\d+|\\d{1,3}(,\\d{2,3})+)([.,]\\d{1,2})?$").matches(t)) {
            return ExpectedState.Invalid("\"$raw\" isn't a clear amount. Use digits like 180 or 642.50.")
        }
        val parsed = Amount.parse(t) ?: return ExpectedState.Invalid("\"$raw\" isn't a clear amount. Use only digits, like 180 or 642.50.")
        if (parsed.minor <= 0) return ExpectedState.Invalid("The amount must be more than zero.")
        if (parsed.minor > MAX_EXPECTED_MINOR) return ExpectedState.Invalid("That amount is too large. Check it and try again.")
        return ExpectedState.Ok(parsed.minor)
    }
}
