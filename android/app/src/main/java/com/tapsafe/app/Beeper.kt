package com.tapsafe.app

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import kotlin.math.PI
import kotlin.math.sin

/** Short tones and vibration, so aiming and results can be felt and heard without looking. */
class Beeper(context: Context) {
    private val vibrator: Vibrator? =
        if (Build.VERSION.SDK_INT >= 31) (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
        else @Suppress("DEPRECATION") context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator

    private fun tone(freq: Double, ms: Int, volume: Float = 0.35f) {
        val rate = 22050
        val n = rate * ms / 1000
        val samples = ShortArray(n) { i ->
            val fade = minOf(1.0, minOf(i, n - i) / (rate * 0.01))
            (sin(2 * PI * freq * i / rate) * fade * Short.MAX_VALUE * volume).toInt().toShort()
        }
        val track = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(rate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(n * 2).setTransferMode(AudioTrack.MODE_STATIC).build()
        track.write(samples, 0, n)
        track.setNotificationMarkerPosition(n)
        track.setPlaybackPositionUpdateListener(object : AudioTrack.OnPlaybackPositionUpdateListener {
            override fun onMarkerReached(t: AudioTrack?) { t?.release() }
            override fun onPeriodicNotification(t: AudioTrack?) {}
        })
        track.play()
    }

    private fun buzz(ms: Long) {
        vibrator?.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
    }

    /** Pitch climbs from 300 Hz to 1200 Hz as aim improves; the phone also buzzes once it is nearly right. */
    fun aim(score: Double) {
        tone(300 + 900 * score, 70)
        if (score > 0.75) buzz(40)
    }

    /** "Now you can speak": played the moment the recogniser is ready, not before. */
    fun ready() { tone(990.0, 90, 0.3f) }

    fun ok() { tone(880.0, 120); buzz(60) }
    fun alert() { tone(300.0, 350, 0.45f); buzz(400) }
    fun info() { tone(660.0, 90) }
}
