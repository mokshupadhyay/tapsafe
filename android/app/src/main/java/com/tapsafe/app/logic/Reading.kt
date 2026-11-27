package com.tapsafe.app.logic

import org.json.JSONObject

val SCREEN_TYPES = listOf("sale", "refund", "tip_prompt", "pin_entry", "approved", "declined", "currency_choice", "other")

data class TerminalReading(
    val readable: Boolean,
    /** Amount exactly as printed, e.g. "₹1,250.00". Empty if none is visible. */
    val amountText: String,
    /** ISO 4217 code if the model could tell, otherwise empty. */
    val currency: String,
    val merchant: String,
    val screenType: String,
    /** The model's own confidence, 0..1. A hint only. */
    val confidence: Double,
)

object Reading {
    /** Same prompt as the website, so both apps ask the model the same question. */
    const val PROMPT = """You are helping a blind person check a card payment terminal before they tap their card.
Look at the photo of the terminal's screen and report exactly what it shows.
- amountText: the payment amount exactly as printed (keep symbols, commas and decimals). Empty string if no amount is visible.
- currency: ISO 4217 code (INR, USD, EUR, GBP...) if a symbol or code is visible, else empty string.
- merchant: shop name if shown, else empty string.
- screenType: sale, refund, tip_prompt, pin_entry, approved, declined, currency_choice (the terminal asks which currency to pay in, for example the shop's currency or your home currency), or other.
- readable: false if glare, blur or angle stops you reading the amount with certainty, or if anything (a finger, a sticker, tape, the edge of the picture) covers or hides any part of the amount, including a digit next to the currency symbol or a gap where a digit may be missing.
- confidence: 0 to 1, how sure you are the amount is exactly right.
Never guess digits. If any digit is unclear, hidden or possibly missing, set readable to false."""

    fun parse(text: String): TerminalReading {
        val o = JSONObject(stripFences(text))
        val type = o.optString("screenType", "other").let { if (it in SCREEN_TYPES) it else "other" }
        return TerminalReading(
            readable = o.optBoolean("readable", false),
            amountText = o.optString("amountText", "").trim(),
            currency = o.optString("currency", "").trim().uppercase(),
            merchant = o.optString("merchant", "").trim(),
            screenType = type,
            confidence = o.optDouble("confidence", 0.0).let { if (it.isNaN()) 0.0 else it.coerceIn(0.0, 1.0) },
        )
    }

    private fun stripFences(text: String): String =
        text.trim().replace(Regex("^```(?:json)?\\s*", RegexOption.IGNORE_CASE), "").replace(Regex("\\s*```$"), "")
}
