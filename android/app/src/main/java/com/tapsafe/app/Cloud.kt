package com.tapsafe.app

import android.graphics.Bitmap
import com.google.firebase.Firebase
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import com.tapsafe.app.logic.Reading
import com.tapsafe.app.logic.SCREEN_TYPES
import com.tapsafe.app.logic.TerminalReading

data class ReadResult(val reading: TerminalReading, val source: String, val ms: Long)

/** Reads a photo of a card terminal with Gemini through Firebase AI Logic. Same prompt and schema as the website. */
object Cloud {
    const val MODEL = "gemini-3.5-flash-lite"

    private val schema = Schema.obj(
        mapOf(
            "readable" to Schema.boolean(),
            "amountText" to Schema.string(),
            "currency" to Schema.string(),
            "merchant" to Schema.string(),
            "screenType" to Schema.enumeration(SCREEN_TYPES),
            "confidence" to Schema.double(),
        ),
    )

    private val model by lazy {
        Firebase.ai(backend = GenerativeBackend.googleAI()).generativeModel(
            modelName = MODEL,
            generationConfig = generationConfig {
                responseMimeType = "application/json"
                responseSchema = schema
                temperature = 0f
            },
        )
    }

    suspend fun read(photo: Bitmap): ReadResult {
        val start = System.currentTimeMillis()
        val response = model.generateContent(content {
            text(Reading.PROMPT)
            image(photo)
        })
        val text = response.text ?: throw IllegalStateException("empty answer")
        return ReadResult(Reading.parse(text), "in_cloud", System.currentTimeMillis() - start)
    }

    /** Plain-language errors: the person may be listening, not reading a stack trace. */
    fun friendly(e: Throwable, online: Boolean): String {
        val msg = e.message ?: e.toString()
        return when {
            !online -> "You're offline and this needed the cloud. Try again when you're connected."
            Regex("API_KEY_INVALID|API key", RegexOption.IGNORE_CASE).containsMatchIn(msg) -> "The cloud isn't set up correctly in this build."
            Regex("app.?check", RegexOption.IGNORE_CASE).containsMatchIn(msg) -> "The cloud refused the request. Try again in a moment."
            Regex("timeout|timed out|aborted", RegexOption.IGNORE_CASE).containsMatchIn(msg) -> "The cloud took too long. Try again, or ask someone to read the amount."
            Regex("\\b50[0-4]\\b|UNAVAILABLE|INTERNAL|overloaded|quota|429|RESOURCE_EXHAUSTED", RegexOption.IGNORE_CASE).containsMatchIn(msg) -> "The cloud is busy right now. Try again in a minute."
            Regex("JSON", RegexOption.IGNORE_CASE).containsMatchIn(msg) -> "The model's answer was garbled. Try scanning again."
            else -> "Something went wrong reading the terminal. Try again."
        }
    }
}
