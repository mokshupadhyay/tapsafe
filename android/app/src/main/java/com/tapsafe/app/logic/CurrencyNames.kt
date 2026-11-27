package com.tapsafe.app.logic

/** Spoken names for the currencies TapSafe understands. Same table as the website. */
data class CurrencyWords(val major: String, val minor: String, val label: String)

object CurrencyNames {
    val NAMES: Map<String, CurrencyWords> = linkedMapOf(
        "INR" to CurrencyWords("rupees", "paise", "Indian rupees"),
        "USD" to CurrencyWords("US dollars", "cents", "US dollars"),
        "AUD" to CurrencyWords("Australian dollars", "cents", "Australian dollars"),
        "CAD" to CurrencyWords("Canadian dollars", "cents", "Canadian dollars"),
        "SGD" to CurrencyWords("Singapore dollars", "cents", "Singapore dollars"),
        "NZD" to CurrencyWords("New Zealand dollars", "cents", "New Zealand dollars"),
        "HKD" to CurrencyWords("Hong Kong dollars", "cents", "Hong Kong dollars"),
        "EUR" to CurrencyWords("euros", "cents", "euros"),
        "GBP" to CurrencyWords("pounds", "pence", "British pounds"),
        "AED" to CurrencyWords("dirhams", "fils", "UAE dirhams"),
        "JPY" to CurrencyWords("yen", "sen", "Japanese yen"),
        "CHF" to CurrencyWords("Swiss francs", "rappen", "Swiss francs"),
        "THB" to CurrencyWords("baht", "satang", "Thai baht"),
        "MYR" to CurrencyWords("ringgit", "sen", "Malaysian ringgit"),
    )
    val SUPPORTED: List<String> = NAMES.keys.toList()

    fun words(code: String): CurrencyWords = NAMES[code] ?: CurrencyWords(code, "hundredths", code)
}
