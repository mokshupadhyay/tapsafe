package com.tapsafe.app

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** What the recogniser heard, best guess first. */
data class Heard(val transcripts: List<String>)

/** A failure with a sentence that is safe to read out to the person. */
class VoiceException(message: String, val permission: Boolean = false) : Exception(message)

/** Listens once through Android's speech recogniser (on the device when the language pack is installed). */
class Voice(private val context: Context) {
    val available: Boolean get() = SpeechRecognizer.isRecognitionAvailable(context)

    suspend fun listen(timeoutMs: Long = 9000, onReady: () -> Unit = {}): Heard = withContext(Dispatchers.Main) {
        suspendCancellableCoroutine { cont ->
            val handler = Handler(Looper.getMainLooper())
            val rec = SpeechRecognizer.createSpeechRecognizer(context)
            var finished = false
            lateinit var timer: Runnable
            fun finish(block: () -> Unit) {
                if (finished) return
                finished = true
                handler.removeCallbacks(timer)
                runCatching { rec.destroy() }
                block()
            }
            timer = Runnable { runCatching { rec.cancel() }; finish { cont.resumeWithException(VoiceException(NO_SPEECH)) } }
            rec.setRecognitionListener(object : RecognitionListener {
                override fun onResults(results: Bundle?) {
                    val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty().filter { it.isNotBlank() }
                    finish { if (list.isEmpty()) cont.resumeWithException(VoiceException(NO_SPEECH)) else cont.resume(Heard(list)) }
                }
                override fun onError(error: Int) {
                    android.util.Log.i("TapSafe", "RECOGNIZER onError code=$error")
                    finish { cont.resumeWithException(errorFor(error)) }
                }
                // The recogniser is only really listening from here. Marking this moment (with a beep) means the first word is never lost.
                override fun onReadyForSpeech(params: Bundle?) { onReady() }
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onPartialResults(partialResults: Bundle?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            cont.invokeOnCancellation { handler.post { runCatching { rec.cancel() }; runCatching { rec.destroy() } } }
            handler.postDelayed(timer, timeoutMs)
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            try { rec.startListening(intent) } catch (e: Exception) { finish { cont.resumeWithException(VoiceException("Voice didn't start.")) } }
        }
    }

    private fun errorFor(code: Int): VoiceException = when (code) {
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> VoiceException(NO_SPEECH)
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> VoiceException("The microphone isn't allowed for TapSafe.", permission = true)
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> VoiceException("Voice needs an internet connection here.")
        SpeechRecognizer.ERROR_AUDIO -> VoiceException("I couldn't use the microphone.")
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> VoiceException("Voice is busy. Try again in a moment.")
        else -> VoiceException("Voice didn't work.")
    }

    companion object {
        const val NO_SPEECH = "I didn't hear anything."
    }
}
