package com.tapsafe.app.logic

data class SpokenMoney(
    val minor: Long,
    val currency: String,
    /** The person named the currency. False means the default was assumed. */
    val currencyStated: Boolean,
    /** "dollars" could be US, Australian, Canadian or Singapore dollars: the app should check which. */
    val dollarGuess: Boolean,
    /** The amount was said the casual way ("one eighty"), so it should be read back. */
    val casual: Boolean,
)

object Currency {
    private val NAMED: List<Pair<Regex, String>> = listOf(
        Regex("\\b(u\\.? ?s\\.?|us|united states|american) dollars?\\b|\\busd\\b") to "USD",
        Regex("\\b(australian|aussie) dollars?\\b|\\baud\\b") to "AUD",
        Regex("\\bcanadian dollars?\\b|\\bcad\\b") to "CAD",
        Regex("\\bsingapore dollars?\\b|\\bsgd\\b") to "SGD",
        Regex("\\bnew zealand dollars?\\b|\\bnzd\\b") to "NZD",
        Regex("\\bhong kong dollars?\\b|\\bhkd\\b") to "HKD",
        Regex("\\bswiss francs?\\b|\\bchf\\b") to "CHF",
        Regex("\\beuros?\\b|\\beur\\b") to "EUR",
        Regex("\\bpounds? sterling\\b|\\bpounds?\\b|\\bquid\\b|\\bgbp\\b") to "GBP",
        Regex("\\bdirhams?\\b|\\baed\\b") to "AED",
        Regex("\\byen\\b|\\bjpy\\b") to "JPY",
        Regex("\\bbaht\\b|\\bthb\\b") to "THB",
        Regex("\\bringgit\\b|\\bmyr\\b") to "MYR",
        Regex("\\brupees?\\b|\\brupaye\\b|\\brupaiye\\b|\\brs\\b\\.?|\\binr\\b") to "INR",
    )
    private val DOLLAR = Regex("\\bdollars?\\b|\\bbucks?\\b")
    private val DOLLAR_FAMILY = setOf("USD", "AUD", "CAD", "SGD", "NZD", "HKD")
    private val SYMBOLS = listOf("₹" to "INR", "€" to "EUR", "£" to "GBP", "¥" to "JPY", "$" to "$")

    /**
     * The currency a phone most likely pays in. The time zone is the better clue: many phones in India are set to
     * "English (US)", so language alone would wrongly assume dollars. Falls back to the language region, then rupees.
     * Only a starting point: the app says which currency it assumed, and the person can change it.
     */
    fun defaultFor(languageTag: String?, timeZone: String?): String {
        val zone = timeZone ?: ""
        val byZone = listOf(
            Regex("^Asia/(Kolkata|Calcutta)$") to "INR",
            Regex("^Asia/Dubai$") to "AED",
            Regex("^Asia/Singapore$") to "SGD",
            Regex("^Asia/Tokyo$") to "JPY",
            Regex("^Asia/Hong_Kong$") to "HKD",
            Regex("^Asia/Bangkok$") to "THB",
            Regex("^Asia/Kuala_Lumpur$") to "MYR",
            Regex("^Europe/London$") to "GBP",
            Regex("^Europe/Zurich$") to "CHF",
            Regex("^Europe/(Paris|Berlin|Madrid|Rome|Amsterdam|Dublin|Lisbon|Vienna|Brussels|Helsinki|Athens)$") to "EUR",
            Regex("^Australia/") to "AUD",
            Regex("^Pacific/Auckland$") to "NZD",
            Regex("^America/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|Regina)$") to "CAD",
            Regex("^America/") to "USD",
        )
        for ((re, code) in byZone) if (re.containsMatchIn(zone)) return code
        val region = (languageTag ?: "").split('-', '_').getOrNull(1)?.uppercase()
        val byRegion = mapOf(
            "IN" to "INR", "US" to "USD", "GB" to "GBP", "AU" to "AUD", "CA" to "CAD", "SG" to "SGD", "NZ" to "NZD",
            "HK" to "HKD", "AE" to "AED", "JP" to "JPY", "CH" to "CHF", "TH" to "THB", "MY" to "MYR",
            "DE" to "EUR", "FR" to "EUR", "ES" to "EUR", "IT" to "EUR", "NL" to "EUR", "IE" to "EUR", "PT" to "EUR",
            "AT" to "EUR", "BE" to "EUR", "FI" to "EUR", "GR" to "EUR",
        )
        return (region?.let { byRegion[it] }) ?: "INR"
    }

    /**
     * Understands "twelve dollars", "642 rupees 50 paise", "200 euros", "one eighty" (default currency).
     * Never guesses a currency silently: when "dollars" is ambiguous it says so, and returns null if the amount isn't clear.
     */
    fun parseSpokenMoney(transcript: String, defaultCurrency: String): SpokenMoney? {
        var t = transcript.lowercase().trim()
        if (t.isEmpty()) return null
        var currency = ""
        var plainDollar = false
        // A symbol or named currency is swapped for the word "rupees", which the amount parser understands. The real
        // currency is remembered separately, so nothing downstream can mistake it for rupees.
        for ((sym, code) in SYMBOLS) {
            if (!t.contains(sym)) continue
            t = t.split(sym).joinToString(" rupees ")
            if (code == "$") plainDollar = true else if (currency.isEmpty()) currency = code
        }
        if (currency.isEmpty() && !plainDollar) {
            for ((re, code) in NAMED) {
                if (re.containsMatchIn(t)) {
                    currency = code
                    t = re.replaceFirst(t, " rupees ")
                    break
                }
            }
        }
        if (currency.isEmpty() && (plainDollar || DOLLAR.containsMatchIn(t))) {
            t = DOLLAR.replace(t, " rupees ")
            plainDollar = true
        }
        var dollarGuess = false
        if (currency.isEmpty() && plainDollar) {
            // Plain "dollars": use the phone's own dollar if it has one, otherwise assume US dollars and say so.
            if (defaultCurrency in DOLLAR_FAMILY) currency = defaultCurrency
            else {
                currency = "USD"
                dollarGuess = true
            }
        }
        val stated = currency.isNotEmpty()
        t = t.replace(Regex("\\b(cents?|pence|penny|fils|satang|rappen|sen)\\b"), " paise ")
        val amount = SpeechAmount.parse(t) ?: return null
        return SpokenMoney(amount.minor, currency.ifEmpty { defaultCurrency }, stated, dollarGuess, amount.casual)
    }

    /** Understands "yes" / "no" and a few spoken variants. Anything else is unclear. */
    fun parseYesNo(transcript: String): Boolean? {
        val t = transcript.lowercase().replace(Regex("[^a-z ]"), " ").trim()
        if (Regex("\\b(no|nope|nah|wrong|incorrect|change|again|galat|nahi|nahin)\\b").containsMatchIn(t)) return false
        if (Regex("\\b(yes|yeah|yep|yup|correct|right|ok|okay|sahi|haan|ha)\\b").containsMatchIn(t)) return true
        return null
    }
}
