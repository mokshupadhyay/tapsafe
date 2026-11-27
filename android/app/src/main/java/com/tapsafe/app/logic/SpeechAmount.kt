package com.tapsafe.app.logic

data class SpokenAmount(
    /** Minor units (paise, cents). */
    val minor: Long,
    /** The words were read the casual way ("one eighty" = 180), so the app reads it back so the person can correct it. */
    val casual: Boolean,
)

object SpeechAmount {
    private val ONES = mapOf(
        "zero" to 0, "one" to 1, "two" to 2, "three" to 3, "four" to 4, "five" to 5, "six" to 6, "seven" to 7, "eight" to 8,
        "nine" to 9, "ten" to 10, "eleven" to 11, "twelve" to 12, "thirteen" to 13, "fourteen" to 14, "fifteen" to 15,
        "sixteen" to 16, "seventeen" to 17, "eighteen" to 18, "nineteen" to 19,
    )
    private val TENS = mapOf(
        "twenty" to 20, "thirty" to 30, "forty" to 40, "fourty" to 40, "fifty" to 50, "sixty" to 60, "seventy" to 70,
        "eighty" to 80, "ninety" to 90,
    )
    private val SCALES = mapOf(
        "hundred" to 100L, "thousand" to 1000L, "lakh" to 100000L, "lakhs" to 100000L, "lac" to 100000L, "lacs" to 100000L,
        "crore" to 10000000L, "crores" to 10000000L,
    )

    private data class Num(val value: Long, val casual: Boolean)

    private fun tokenValue(p: String): Long? {
        if (p.isNotEmpty() && p.all { it.isDigit() }) return p.toLongOrNull()
        ONES[p]?.let { return it.toLong() }
        TENS[p]?.let { return it.toLong() }
        return null
    }

    private fun plain(a: List<Long>): Long? {
        if (a.size == 1) return a[0]
        if (a.size == 2 && a[0] >= 20 && a[0] % 10 == 0L && a[1] in 1..9) return a[0] + a[1]
        return null
    }

    /** Words or digits for a whole number, with no decimal part. */
    private fun numberFromTokens(tokens: List<String>): Num? {
        if (tokens.isEmpty()) return null
        if (tokens.any { it in SCALES }) {
            var total = 0L
            var current = 0L
            for (p in tokens) {
                val s = SCALES[p]
                if (s != null) {
                    if (s == 100L) current = (if (current == 0L) 1 else current) * 100
                    else {
                        total += (if (current == 0L) 1 else current) * s
                        current = 0
                    }
                } else {
                    current += tokenValue(p) ?: return null
                }
            }
            return Num(total + current, false)
        }
        val vals = tokens.map { tokenValue(it) ?: return null }
        plain(vals)?.let { return Num(it, false) }
        val first = vals[0]
        val rest = plain(vals.drop(1))
        // "one eighty" = 180, "six forty two" = 642
        if (rest != null && rest in 10..99 && first in 1..9) return Num(first * 100 + rest, true)
        // "twelve fifty" = 1250
        if (rest != null && first in 10..19 && rest in 20..90 && rest % 10 == 0L) return Num(first * 100 + rest, true)
        return null
    }

    /** Digits after a "point": "5" = 50 paise, "05" = 5, "50" = 50; words: "five" = 50, "five zero" = 50, "fifty" = 50. */
    private fun decimalTokens(tokens: List<String>): Long? {
        if (tokens.isEmpty()) return 0
        if (tokens.size == 1 && tokens[0].all { it.isDigit() }) {
            val d = tokens[0]
            return when (d.length) { 1 -> d.toLong() * 10; 2 -> d.toLong(); else -> null }
        }
        val singles = tokens.map { p ->
            when {
                p.length == 1 && p[0].isDigit() -> p.toLong()
                ONES[p] != null && ONES[p]!! < 10 -> ONES[p]!!.toLong()
                else -> null
            }
        }
        if (singles.all { it != null } && singles.size <= 2) {
            val a = singles[0]!!
            val b = singles.getOrNull(1)
            return if (b == null) a * 10 else a * 10 + b
        }
        val n = numberFromTokens(tokens)
        return if (n != null && n.value <= 99) n.value else null
    }

    private fun clean(s: String): List<String> =
        s.replace(Regex("\\b(rupees|paise|and|only)\\b"), " ").split(" ").filter { it.isNotEmpty() }

    /**
     * Turns what a speech recogniser heard into an amount in minor units, or null when it isn't a clear amount.
     * Handles digits ("180", "1,250", "642.50", "180 rupees 50 paise"), words ("one hundred and eighty",
     * "two thousand five hundred", "one lakh") and the casual way of saying prices ("one eighty", "twelve fifty").
     * Ambiguous input returns null, so the person is asked to say it again instead of the app guessing.
     */
    fun parse(transcript: String): SpokenAmount? {
        var t = transcript.lowercase().trim()
        if (t.isEmpty()) return null
        t = t
            .replace("₹", " rupees ")
            .replace(Regex("\\b(rs\\.?|inr|rupee|rupees|rupaye|rupaiye)\\b"), " rupees ")
            .replace(Regex("\\b(paisa|paisas|paise)\\b"), " paise ")
            .replace(Regex("(\\d),(?=\\d{2,3}\\b)"), "$1")
            .replace(Regex("(\\d)\\.(?=\\d)"), "$1 point ")
            .replace("-", " ")
            .replace(Regex("[^a-z0-9 ]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

        t = t.replace(Regex("^rupees\\s+"), "")
        val m = Regex("^(.*?)\\b(rupees|point|dot)\\b(.*)$").find(t)
        var whole = t
        var after = ""
        var via = ""
        if (m != null) {
            whole = m.groupValues[1]
            via = m.groupValues[2]
            after = m.groupValues[3]
        }
        val wholeTokens = clean(whole)
        val rupees = when {
            wholeTokens.isNotEmpty() -> numberFromTokens(wholeTokens)
            via.isNotEmpty() && clean(after).isNotEmpty() -> Num(0, false)
            else -> null
        } ?: return null

        var paise = 0L
        val afterTokens = clean(after)
        if (afterTokens.isNotEmpty()) {
            // "180 rupees 50 paise": paise are a plain number. "180 point 5 0" / "180.5": decimal digits.
            if (via == "rupees") {
                val n = numberFromTokens(afterTokens)
                if (n == null || n.value > 99) return null
                paise = n.value
            } else {
                paise = decimalTokens(afterTokens) ?: return null
            }
        }
        val minor = rupees.value * 100 + paise
        if (minor <= 0 || minor > MAX_EXPECTED_MINOR) return null
        return SpokenAmount(minor, rupees.casual)
    }
}
