package com.tapsafe.app

import android.content.Context
import android.util.Log
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlinx.coroutines.CompletableDeferred
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/** Text to speech. Everything TapSafe says goes through here, so it can be waited on and never overlaps itself. */
class Speaker(context: Context) {
    private var ready = false
    private val pending = ArrayDeque<Pair<String, String>>()
    private val waiters = ConcurrentHashMap<String, CompletableDeferred<Unit>>()
    private val ids = AtomicInteger()
    @Volatile var speaking = false
        private set
    private val tts: TextToSpeech = TextToSpeech(context.applicationContext) { status ->
        Log.i("TapSafe", "TTS init status=$status engine=${tts.defaultEngine}")
        if (status == TextToSpeech.SUCCESS) {
            val t = tts
            val r = t.setLanguage(Locale("en", "IN"))
            Log.i("TapSafe", "TTS en-IN result=$r")
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) Log.i("TapSafe", "TTS en-US result=${t.setLanguage(Locale.US)}")
            ready = true
            synchronized(pending) { while (pending.isNotEmpty()) pending.removeFirst().let { (id, text) -> start(id, text) } }
        }
    }

    init {
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) { speaking = true; Log.i("TapSafe", "TTS start $utteranceId") }
            override fun onDone(utteranceId: String?) { speaking = false; Log.i("TapSafe", "TTS done $utteranceId"); waiters.remove(utteranceId)?.complete(Unit) }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) { speaking = false; Log.e("TapSafe", "TTS ERROR $utteranceId"); waiters.remove(utteranceId)?.complete(Unit) }
            override fun onError(utteranceId: String?, errorCode: Int) { speaking = false; Log.e("TapSafe", "TTS ERROR $utteranceId code=$errorCode"); waiters.remove(utteranceId)?.complete(Unit) }
            override fun onStop(utteranceId: String?, interrupted: Boolean) { speaking = false; waiters.remove(utteranceId)?.complete(Unit) }
        })
    }

    private fun start(id: String, text: String) {
        val r = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
        if (r != TextToSpeech.SUCCESS) Log.e("TapSafe", "TTS speak() returned $r for $id")
    }

    /** Speaks now, replacing whatever is being said. */
    fun say(text: String) {
        val id = "u${ids.incrementAndGet()}"
        waiters.values.forEach { it.complete(Unit) }
        waiters.clear()
        if (ready) start(id, text) else synchronized(pending) { pending.clear(); pending.addLast(id to text) }
    }

    /** Speaks and returns when finished, so a question is never listened for while it is still being asked. */
    suspend fun sayAndWait(text: String) {
        val id = "u${ids.incrementAndGet()}"
        val done = CompletableDeferred<Unit>()
        waiters[id] = done
        if (ready) start(id, text) else synchronized(pending) { pending.addLast(id to text) }
        done.await()
    }

    fun stop() { tts.stop(); speaking = false }
    fun shutdown() { tts.stop(); tts.shutdown() }
}
