package com.tapsafe.app.logic

enum class Tone { OK, ALERT, INFO }

data class Outcome(
    val tone: Tone,
    val headline: String,
    val detail: String,
    val spoken: String,
    /** The terminal disagreed with the expected amount, so a dispute note makes sense. */
    val canDispute: Boolean = false,
)

data class Expectation(val minor: Long?, val currency: String)

data class Subject(
    val minor: Long,
    val currency: String,
    val screenType: String,
    val where: String = "",
    val disagreement: String = "",
    /** A person read the amount out loud; the camera did not see it. */
    val viaHelper: Boolean = false,
)

/** Turns a reading into what the person hears. Same wording and the same rules as the website. */
object Outcomes {
    private fun label(code: String) = CurrencyNames.words(code).label
    private fun titleCase(s: String) = s.lowercase().split(" ").joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }

    fun describe(reading: TerminalReading, expected: Expectation, rates: Rates?): Outcome {
        val amt = Amount.parse(reading.amountText)
        val where = if (reading.merchant.isNotEmpty()) " at ${titleCase(reading.merchant)}" else ""
        if (!reading.readable || amt == null) {
            return Outcome(
                Tone.ALERT, "Couldn't read the amount",
                "Don't tap yet. Keep fingers off the screen, tilt the phone away from lights and hold it about 20 cm from the screen, then try again.",
                "I couldn't read the amount. Don't tap yet. Keep fingers off the screen, tilt the phone away from lights and try again.",
            )
        }
        // A terminal that shows no currency is assumed to charge in the currency the person expects.
        val currency = reading.currency.ifEmpty { amt.currency }.ifEmpty { expected.currency }
        return outcomeFor(Subject(amt.minor, currency, reading.screenType, where), expected, rates)
    }

    fun outcomeFor(s: Subject, expected: Expectation, rates: Rates?): Outcome {
        val minor = s.minor; val currency = s.currency; val where = s.where; val disagreement = s.disagreement
        val said = Amount.spoken(minor, currency)
        val shown = Amount.format(minor, currency)
        val helper = if (s.viaHelper) " This was read out by a person, not checked by the camera." else ""

        when (s.screenType) {
            "declined" -> return Outcome(
                Tone.ALERT, "Declined: $shown", "The terminal says the payment was declined$where. Don't tap again until the cashier explains.$disagreement",
                "The terminal says the payment was declined$where. Don't tap again. Ask the cashier what happened.",
            )
            "approved" -> {
                // Already paid: never "safe to tap". But if the amount isn't what was expected, that is the one thing worth saying loudly.
                val wrong = expected.minor != null && currency == expected.currency && expected.minor != minor
                return if (wrong) Outcome(
                    Tone.ALERT, "Approved for $shown, you expected ${Amount.format(expected.minor!!, currency)}",
                    "The terminal says approved for $shown$where, which is not the ${Amount.format(expected.minor, currency)} you expected. The payment has already gone through. Ask the cashier about it now.$disagreement",
                    "The terminal says approved for $said$where. That is not what you expected, which was ${Amount.spoken(expected.minor, currency)}. The payment has already gone through. Ask the cashier about it now.",
                    canDispute = true,
                ) else Outcome(
                    Tone.INFO, "Approved: $shown", "The terminal says the payment of $shown$where was approved. It has already gone through.$disagreement",
                    "The terminal says approved for $said$where. The payment has already gone through.",
                )
            }
            "refund" -> return Outcome(Tone.INFO, "Refund screen: $shown", "This is a refund$where, not a payment.$disagreement", "This is a refund screen for $said$where.")
            "tip_prompt" -> return Outcome(
                Tone.INFO, "Tip prompt on $shown", "The terminal is asking whether to add a tip to $shown$where.$disagreement",
                "The terminal is asking for a tip on $said$where. Choose no tip or tell the cashier.",
            )
            "currency_choice" -> {
                val text = "The terminal is asking which currency to pay in. Choose the shop's own currency. Paying in your home currency often adds a hidden markup."
                return Outcome(Tone.INFO, "Terminal asks which currency to pay in", "$text It shows $shown$where.$disagreement", "$text It shows $said.")
            }
        }

        // Same currency (or no amount expected): an exact comparison, to the paisa.
        if (expected.minor == null || currency == expected.currency) {
            when (Amount.compare(expected.minor, minor)) {
                Verdict.MATCH -> return Outcome(
                    Tone.OK, "Matches: $shown", "The terminal shows $shown$where. Safe to tap.$helper$disagreement", "Matches. $said$where. Safe to tap.$helper",
                )
                Verdict.MISMATCH -> {
                    val exp = Amount.format(expected.minor!!, currency)
                    val who = if (s.viaHelper) "You were told" else "The terminal shows"
                    return Outcome(
                        Tone.ALERT, "Stop: shows $shown, you expected $exp",
                        "Don't tap. $who $shown$where, not $exp. Ask the cashier to correct it.$helper$disagreement",
                        "Stop. Don't tap. $who $said. You expected ${Amount.spoken(expected.minor, currency)}.$helper",
                        canDispute = true,
                    )
                }
                else -> return Outcome(Tone.INFO, "Terminal shows $shown", "Amount$where: $shown.$helper$disagreement", "The terminal shows $said$where.$helper")
            }
        }

        // Different currencies can never match exactly (your bank's rate and fees differ), so say what it is "about" and never "safe".
        val expSaid = Amount.spoken(expected.minor, expected.currency)
        val expShown = Amount.format(expected.minor, expected.currency)
        val cmp = RatesLogic.compare(expected.minor, expected.currency, minor, currency, rates)
        val head = "The terminal charges in ${label(currency)}: $said$where. You expected $expSaid."
        if (cmp !is CrossCurrency.Compared) {
            return Outcome(
                Tone.ALERT, "Different currency: $shown, you expected $expShown",
                "$head I can't check today's exchange rate right now, so I can't tell whether it's fair. Don't tap until you've checked.$helper$disagreement",
                "Stop. $head I can't check today's exchange rate right now, so I can't tell if it's fair. Don't tap until you've checked.$helper",
            )
        }
        val about = Amount.spoken(cmp.expectedInReadMinor, currency)
        val pct = Math.abs(Math.round(cmp.percent))
        return when (cmp.kind) {
            CrossCurrency.Kind.CLOSE -> Outcome(
                Tone.INFO, "About right: $shown (≈ $expShown)",
                "$head That is about $about at today's rate, so it's close. Your bank's rate and fees can add a little. Make sure you really want to pay in ${label(currency)}.$helper$disagreement",
                "$head That's about $about at today's rate, so it's close. Your bank's rate and fees can add a little. Make sure you want to pay in ${label(currency)}.$helper",
            )
            CrossCurrency.Kind.LOWER -> Outcome(
                Tone.INFO, "Lower than expected: $shown",
                "$head At today's rate that would be about $about, so this is $pct percent less.$helper$disagreement",
                "$head At today's rate that would be about $about, so this is $pct percent less.$helper",
            )
            CrossCurrency.Kind.HIGHER -> Outcome(
                Tone.ALERT, "Stop: $shown is $pct% above $expShown",
                "$head At today's rate that would be about $about, so this is $pct percent more. If the terminal offered a choice of currency, choose the shop's own currency.$helper$disagreement",
                "Stop. $head At today's rate that would be about $about, so this is $pct percent more. If the terminal offered a choice of currency, choose the shop's own currency.$helper",
                canDispute = true,
            )
        }
    }
}
