package com.tapsafe.app

import android.Manifest
import android.app.Application
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.util.Log
import android.view.accessibility.AccessibilityManager
import androidx.camera.core.Camera
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.tapsafe.app.logic.*
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import java.util.TimeZone

private const val MAX_AUTO_MISSES = 3
private const val MAX_AIM_PROMPTS = 6
private const val AIM_TIMEOUT_MS = 75_000L

/**
 * One scan, designed to be used without looking or touching: the app speaks first, asks for the amount and currency by
 * voice, guides the camera by voice and beeps, reads the terminal, and answers. Every question can be answered by voice.
 * Buttons exist for a sighted helper and as a fallback when the microphone or camera is not allowed.
 */
class ScanViewModel(app: Application) : AndroidViewModel(app) {
    val speaker = Speaker(app)
    private val beeper = Beeper(app)
    private val voice = Voice(app)
    private val ratesRepo = RatesRepo(app)
    val analyzer = FrameAnalyzer()
    private val prefs = app.getSharedPreferences("tapsafe", Context.MODE_PRIVATE)

    var expectedText by mutableStateOf("")
    var expectedCurrency by mutableStateOf(Currency.defaultFor(Locale.getDefault().toLanguageTag(), TimeZone.getDefault().id))
    /** The line shown on screen; everything spoken is also here, for a sighted helper. */
    var status by mutableStateOf("Starting. TapSafe will ask how much you expect to pay.")
    var outcome by mutableStateOf<Outcome?>(null)
    var cameraOn by mutableStateOf(false)
    var busy by mutableStateOf(false)
    var listening by mutableStateOf(false)
    var running by mutableStateOf(false)
    var helpNeeded by mutableStateOf(false)
    var torchSupported by mutableStateOf(false)
    var torchOn by mutableStateOf(false)
    var cloudConsent by mutableStateOf(prefs.getBoolean("cloudOk", false))
        private set
    /** Shown only when consent could not be asked by voice. */
    var needConsentButtons by mutableStateOf(false)
        private set

    private var rates: Rates? = null
    private var camera: Camera? = null
    private var flow: Job? = null
    private var consentAnswer: CompletableDeferred<Boolean>? = null
    private var lastSpoken = ""
    private var launched = false
    /** Set by the activity: asks Android for permissions and returns which were granted. */
    var requestPermissions: suspend (List<String>) -> Map<String, Boolean> = { emptyMap() }

    init {
        viewModelScope.launch { rates = ratesRepo.get() }
    }

    private fun granted(p: String) = ContextCompat.checkSelfPermission(getApplication(), p) == PackageManager.PERMISSION_GRANTED
    private fun talkBackOn(): Boolean =
        (getApplication<Application>().getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager).isTouchExplorationEnabled

    private fun online(): Boolean {
        val cm = getApplication<Application>().getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        return cm.getNetworkCapabilities(cm.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
    }

    /** Says it, shows it, and returns when it has been said, so a question is never listened for while still being asked. */
    private suspend fun say(text: String) {
        status = text
        lastSpoken = text
        Log.i("TapSafe", "SAY: $text")
        speaker.sayAndWait(text)
    }

    private fun toField(minor: Long) = if (minor % 100 == 0L) (minor / 100).toString() else String.format(Locale.US, "%.2f", minor / 100.0)

    // =============== entry points ===============

    /** Called when the app opens: no touch needed. */
    fun autoStart() {
        if (launched) return
        launched = true
        startGuided()
    }

    /** The Start button, or "again": ask the amount by voice (unless one was already typed), then guide the camera. */
    fun startGuided() = runFlow { guided() }

    fun stopEverything() {
        flow?.cancel(); flow = null
        stopCamera()
        speaker.stop()
        listening = false; busy = false; running = false; needConsentButtons = false
        consentAnswer?.complete(false); consentAnswer = null
        status = "Stopped. Press Start when you're ready."
    }

    /** The person left the app: stop talking and listening, and release the camera. */
    fun pause() {
        if (running || cameraOn) stopEverything()
        launched = true
    }

    private fun runFlow(block: suspend () -> Unit) {
        flow?.cancel()
        stopCamera()
        running = true
        flow = viewModelScope.launch {
            try { block() } finally { running = false; listening = false }
        }
    }

    // =============== the guided flow ===============

    private suspend fun guided() {
        outcome = null; helpNeeded = false; needConsentButtons = false
        // With TalkBack on, it announces the app's name when it opens. Let it finish so the two voices don't overlap.
        delay(if (talkBackOn()) 1800 else 500)
        beeper.info()

        val needMic = !granted(Manifest.permission.RECORD_AUDIO)
        val needCam = !granted(Manifest.permission.CAMERA)
        if (needMic || needCam) {
            say("TapSafe needs your microphone to hear you, and your camera to see the card machine. Android will ask next. Choose Allow.")
            requestPermissions(buildList { if (needMic) add(Manifest.permission.RECORD_AUDIO); if (needCam) add(Manifest.permission.CAMERA) })
        }
        val voiceOk = granted(Manifest.permission.RECORD_AUDIO) && voice.available
        val cameraOk = granted(Manifest.permission.CAMERA)

        if (!cloudConsent && !askConsent(voiceOk)) {
            helperFlow("Okay, nothing will be sent.")
            return
        }

        val typed = Expected.validate(expectedText)
        when {
            typed is ExpectedState.Ok -> say("You expect ${Amount.spoken(typed.minor, expectedCurrency)}.")
            typed is ExpectedState.Invalid -> say("${typed.message} Clear it, or I'll ask you instead.").also { expectedText = "" }
        }
        if (Expected.validate(expectedText) !is ExpectedState.Ok) {
            if (voiceOk) askAmountByVoice()
            else say("Voice isn't available, so I'll just read the card machine. To check an amount, type it and press Start.")
        }

        if (!cameraOk) { helperFlow("The camera isn't allowed."); return }
        say("Now point the phone at the card machine's screen.")
        analyzer.reset()
        cameraOn = true
        cameraLoop()
    }

    /** Asks for the cloud once. Voice if it works, otherwise buttons. */
    private suspend fun askConsent(voiceOk: Boolean): Boolean {
        val prompt = "To read the card machine, TapSafe sends a photo of its screen to Google's cloud. Nothing else is sent. Say yes to allow, or no."
        if (voiceOk) {
            val answer = askYesNo(prompt)
            if (answer != null) return recordConsent(answer)
        }
        needConsentButtons = true
        val d = CompletableDeferred<Boolean>().also { consentAnswer = it }
        if (!voiceOk) say("To read the card machine, TapSafe sends a photo of its screen to Google's cloud. Press Yes to allow, or No.")
        val answer = d.await()
        needConsentButtons = false
        return recordConsent(answer)
    }

    private fun recordConsent(yes: Boolean): Boolean {
        if (yes) { cloudConsent = true; prefs.edit().putBoolean("cloudOk", true).apply() }
        return yes
    }

    fun answerConsent(yes: Boolean) { consentAnswer?.complete(yes) }

    /** Speaks a question, then listens for yes or no. Two tries; null when still unclear. */
    private suspend fun askYesNo(question: String): Boolean? {
        say(question)
        repeat(2) { attempt ->
            val heard = listenOnce() ?: run { if (attempt == 0) say("Say yes or no.") ; return@repeat }
            for (t in heard) Currency.parseYesNo(t)?.let { return it }
            if (attempt == 0) say("Sorry, say yes or no.")
        }
        return null
    }

    /** Listens once with a beep to mark the moment. Null if nothing usable was heard (the reason has been spoken for real failures). */
    private suspend fun listenOnce(timeoutMs: Long = 9000): List<String>? {
        listening = true
        status = "Listening…"
        return try {
            voice.listen(timeoutMs) {
                Log.i("TapSafe", "LISTENING")
                beeper.ready()
            }.transcripts.also { Log.i("TapSafe", "HEARD: $it") }
        } catch (e: VoiceException) {
            Log.i("TapSafe", "VOICE ERROR: ${e.message}")
            if (e.message != Voice.NO_SPEECH) say(e.message ?: "Voice didn't work.")
            null
        } finally {
            listening = false
        }
    }

    private enum class AmountResult { SET, UNSURE, SKIP, RETRY }

    private suspend fun askAmountByVoice() {
        say("How much do you expect to pay? Say the amount and the currency, or say skip.")
        for (attempt in 0 until 3) {
            when (askAmountOnce()) {
                AmountResult.SKIP, AmountResult.SET -> return
                AmountResult.UNSURE -> {
                    // A guessed currency or casual wording could change the answer, so confirm it once by voice.
                    val ok = askYesNo("Is that right? Say yes or no.")
                    if (ok != false) return // yes, or no clear answer: carry on, the amount was read out and can be changed
                    say("Okay, say the amount again.")
                }
                AmountResult.RETRY -> {
                    if (attempt == 2) { say("I couldn't catch an amount, so I'll just read the card machine."); return }
                    delay(600)
                }
            }
        }
    }

    private suspend fun askAmountOnce(): AmountResult {
        val heard = listenOnce() ?: run {
            say("I didn't hear an amount. Say it like one eighty, or 12 dollars, or 642 rupees 50 paise.")
            return AmountResult.RETRY
        }
        if (heard.any { Regex("\\b(skip|no amount|don'?t know|not sure|nothing)\\b", RegexOption.IGNORE_CASE).containsMatchIn(it) }) {
            say("Okay, no amount. I'll just read the card machine.")
            return AmountResult.SKIP
        }
        val parsed = heard.firstNotNullOfOrNull { Currency.parseSpokenMoney(it, expectedCurrency) }
        if (parsed == null) {
            say("I heard \"${heard[0]}\", but I couldn't turn that into an amount. Try again, like one eighty, or 12 dollars, or 642 rupees 50 paise.")
            return AmountResult.RETRY
        }
        expectedText = toField(parsed.minor)
        expectedCurrency = parsed.currency
        beeper.ok()
        val notes = buildList {
            if (parsed.dollarGuess) add("I assumed US dollars. If that's wrong, say the country, like Australian dollars.")
            else if (!parsed.currencyStated) add("I assumed ${CurrencyNames.words(parsed.currency).label}.")
        }.joinToString(" ")
        say("You expect ${Amount.spoken(parsed.minor, parsed.currency)}. $notes".trim())
        return if (parsed.dollarGuess || parsed.casual) AmountResult.UNSURE else AmountResult.SET
    }

    // =============== camera ===============

    fun onCamera(c: Camera) {
        camera = c
        torchSupported = c.cameraInfo.hasFlashUnit()
    }

    fun stopCamera() {
        cameraOn = false
        camera = null
        torchSupported = false; torchOn = false
        analyzer.reset()
    }

    fun setTorch(on: Boolean) {
        val c = camera ?: return
        if (!c.cameraInfo.hasFlashUnit()) return
        c.cameraControl.enableTorch(on)
        torchOn = on
    }

    /** Guides the aim by voice and beeps, then reads. Returns when a result was given or help was asked for. */
    private suspend fun cameraLoop() {
        var prompts = 0; var misses = 0; var readyStreak = 0
        var lastText = ""; var lastAt = 0L; var torchTried = false
        val started = System.currentTimeMillis()
        suspend fun guide(text: String) {
            val now = System.currentTimeMillis()
            // The same instruction is only repeated every few seconds, so a still phone isn't nagged.
            if (text == lastText && now - lastAt < 6000) return
            lastText = text; lastAt = now; prompts++
            status = text; lastSpoken = text
            speaker.say(text)
        }
        delay(900)
        while (currentCoroutineContext().isActive) {
            if (busy) { delay(500); continue }
            val f = analyzer.latest
            if (f == null) { delay(300); continue }
            if (System.currentTimeMillis() - started > AIM_TIMEOUT_MS) { helperFlow("I haven't been able to read the card machine."); return }
            val q = f.quality
            val guiding = prompts < MAX_AIM_PROMPTS

            if (q.verdict == FrameVerdict.DARK) {
                // Someone who can't see can't find the light button, so switch the light on for them when the phone has one.
                if (!torchTried && torchSupported && !torchOn) { torchTried = true; setTorch(true); delay(1200); continue }
                if (!guiding) { helperFlow("It's still too dark to read."); return }
                guide(Quality.GUIDANCE.getValue(FrameVerdict.DARK)); delay(2600); continue
            }
            if (q.verdict == FrameVerdict.GLARE && guiding) { guide(Quality.GUIDANCE.getValue(FrameVerdict.GLARE)); delay(2600); continue }

            val advice = AimLogic.advise(f.aim)
            if (!speaker.speaking) beeper.aim(AimLogic.score(f.aim))
            if (advice != AimAdvice.READY && guiding) {
                readyStreak = 0
                guide(AimLogic.SPOKEN.getValue(advice))
                delay(if (speaker.speaking) 2200 else 900); continue
            }
            if (q.verdict == FrameVerdict.BLURRY && guiding) { readyStreak = 0; guide("The picture is blurry. Hold the phone still."); delay(1800); continue }
            // In view and sharp: wait for one more steady frame, then read.
            if (guiding && ++readyStreak < 2) { if (readyStreak == 1) guide("Hold still."); delay(500); continue }
            if (!guiding && prompts >= MAX_AIM_PROMPTS && misses == 0) { status = "I'll try reading it now."; speaker.say(status) }

            val photo = analyzer.capture()
            if (photo == null) { delay(500); continue }
            when (readPhoto(photo, auto = true)) {
                ScanStatus.UNREADABLE -> {
                    misses++; readyStreak = 0
                    if (misses >= MAX_AUTO_MISSES) { helperFlow("I still can't read the amount."); return }
                    prompts = maxOf(0, prompts - 3) // give the aiming guidance another turn
                    guide(if (misses == 1) "I couldn't read it. Keep the phone steady and I'll try again." else "Still looking. Try moving a little closer, or tilt the phone to avoid glare.")
                    delay(1500)
                }
                else -> return // read, or failed loudly: the rest was handled
            }
        }
    }

    // =============== reading and answering ===============

    private enum class ScanStatus { READ, UNREADABLE, ERROR }

    /** Reads one photo in the cloud and tells the person the result. [auto] means the camera loop is calling, so a blurry frame is retried quietly. */
    private suspend fun readPhoto(photo: Bitmap, auto: Boolean = false): ScanStatus {
        val exp = currentExpectation()
        busy = true
        beeper.info()
        if (!auto) { status = "Reading the photo."; speaker.say(status) }
        val result = try {
            withContext(Dispatchers.IO) { Cloud.read(photo) }
        } catch (e: Exception) {
            busy = false
            stopCamera()
            // Never imply the amount is fine when it could not be read: say so, then ask a person to read it out.
            helperFlow("Don't tap yet. ${Cloud.friendly(e, online())}")
            return ScanStatus.ERROR
        }
        busy = false
        val readable = result.reading.readable && Amount.parse(result.reading.amountText) != null
        if (auto && !readable) return ScanStatus.UNREADABLE
        stopCamera()
        finishWith(Outcomes.describe(result.reading, exp, rates))
        return ScanStatus.READ
    }

    private fun currentExpectation(): Expectation = when (val s = Expected.validate(expectedText)) {
        is ExpectedState.Ok -> Expectation(s.minor, expectedCurrency)
        else -> Expectation(null, expectedCurrency)
    }

    /** Shows and speaks the answer, then listens once for "again" or "repeat". */
    private suspend fun finishWith(o: Outcome) {
        outcome = o
        helpNeeded = false
        Log.i("TapSafe", "OUTCOME ${o.tone}: ${o.spoken}")
        when (o.tone) { Tone.OK -> beeper.ok(); Tone.ALERT -> beeper.alert(); Tone.INFO -> beeper.info() }
        say(o.spoken)
        commands()
    }

    /** After an answer: "again" checks another amount, "repeat" says it again, "stop" ends. Nothing heard means rest. */
    private suspend fun commands() {
        if (!granted(Manifest.permission.RECORD_AUDIO) || !voice.available) return
        repeat(3) {
            say("To check again, say again. To hear that once more, say repeat.")
            val heard = listenOnce(7000) ?: return
            val text = heard.joinToString(" ").lowercase()
            when {
                Regex("\\b(again|another|next|new|scan|start)\\b").containsMatchIn(text) -> { expectedText = ""; guided(); return }
                Regex("\\b(repeat|once more|say that|what)\\b").containsMatchIn(text) -> outcome?.let { say(it.spoken) }
                Regex("\\b(stop|done|exit|quit|bye|thanks|thank you)\\b").containsMatchIn(text) -> { say("Okay. Stay safe."); return }
                else -> {}
            }
        }
    }

    // =============== when the camera can't read it: a person reads it aloud ===============

    /** A person nearby reads the terminal out loud; TapSafe understands what they say and checks it against the expected amount. */
    fun helperReads() = runFlow { helperFlow("") }

    private suspend fun helperFlow(why: String) {
        stopCamera()
        helpNeeded = true
        val canHear = granted(Manifest.permission.RECORD_AUDIO) && voice.available
        if (!canHear) {
            say("$why Ask someone nearby to read the amount to you. I can't listen right now, so you can also press Pick a photo.".trim())
            return
        }
        say("$why Ask someone nearby to read the amount on the card machine out loud. I'll listen after the beep.".trim())
        for (attempt in 0 until 2) {
            val heard = listenOnce(12000)
            val parsed = heard?.firstNotNullOfOrNull { Currency.parseSpokenMoney(it, expectedCurrency) }
            if (parsed != null) {
                val exp = currentExpectation()
                val o = Outcomes.outcomeFor(
                    Subject(parsed.minor, if (parsed.currencyStated) parsed.currency else expectedCurrency, "sale", viaHelper = true),
                    exp, rates,
                )
                finishWith(o)
                return
            }
            if (attempt == 0) say(if (heard == null) "I didn't hear an amount. Ask them to say just the amount, like one eighty rupees." else "I couldn't turn that into an amount. Ask them to say just the amount, like one eighty rupees.")
        }
        say("I couldn't get an amount. Don't tap yet. You can say again to try once more, or press Pick a photo.")
        commands()
    }

    // =============== a photo someone else took ===============

    fun readPicked(photo: Bitmap) {
        if (busy) return
        runFlow {
            if (!cloudConsent && !askConsent(granted(Manifest.permission.RECORD_AUDIO) && voice.available)) { say("Okay, nothing was sent."); return@runFlow }
            readPhoto(FrameAnalyzer.scaleDown(photo, FrameAnalyzer.MAX_EDGE))
        }
    }

    /** Debug builds only (see MainActivity): read a photo with an expected amount, with cloud consent already given. */
    fun testRead(photo: Bitmap, expected: String, currency: String?) {
        cloudConsent = true
        expectedText = expected
        if (currency != null) expectedCurrency = currency
        outcome = null
        launched = true
        runFlow { readPhoto(FrameAnalyzer.scaleDown(photo, FrameAnalyzer.MAX_EDGE)) }
    }

    /** Debug builds only: go straight to "someone is reading it to me" with an expected amount. */
    fun testHelper(expected: String, currency: String?) {
        cloudConsent = true
        expectedText = expected
        if (currency != null) expectedCurrency = currency
        outcome = null
        launched = true
        helperReads()
    }

    override fun onCleared() {
        stopEverything()
        speaker.shutdown()
    }
}
