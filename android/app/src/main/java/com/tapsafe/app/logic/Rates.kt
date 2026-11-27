package com.tapsafe.app.logic

import kotlin.math.abs
import kotlin.math.roundToLong

/**
 * Approximate exchange rates, only ever used to say "about X at today's rate". A card network and a bank use their own
 * rate and fees, so a converted amount can never be an exact match and TapSafe never calls it one.
 */
data class Rates(
    /** Units of each currency per 1 USD. */
    val perUsd: Map<String, Double>,
    /** When the rates were fetched, ms since epoch. */
    val fetchedAt: Long,
)

sealed class CrossCurrency {
    object NoRate : CrossCurrency()
    data class Compared(val kind: Kind, val expectedInReadMinor: Long, val percent: Double) : CrossCurrency()
    enum class Kind { CLOSE, HIGHER, LOWER }
}

object RatesLogic {
    /** Convert minor units from one currency to another, rounded to the nearest minor unit. Null if either is unknown. */
    fun convert(minor: Long, from: String, to: String, rates: Rates): Long? {
        if (from == to) return minor
        val a = rates.perUsd[from] ?: return null
        val b = rates.perUsd[to] ?: return null
        if (a == 0.0 || b == 0.0) return null
        return ((minor / a) * b).roundToLong()
    }

    /** How far the amount on the terminal is from what was expected once both are in the terminal's currency. */
    fun compare(
        expectedMinor: Long, expectedCurrency: String, readMinor: Long, readCurrency: String,
        rates: Rates?, closePercent: Double = 5.0,
    ): CrossCurrency {
        val converted = rates?.let { convert(expectedMinor, expectedCurrency, readCurrency, it) }
        if (converted == null || converted <= 0) return CrossCurrency.NoRate
        val percent = (readMinor - converted).toDouble() / converted * 100
        val kind = when {
            abs(percent) <= closePercent -> CrossCurrency.Kind.CLOSE
            percent > 0 -> CrossCurrency.Kind.HIGHER
            else -> CrossCurrency.Kind.LOWER
        }
        return CrossCurrency.Compared(kind, converted, percent)
    }
}
