package com.tapsafe.app

import android.graphics.Bitmap
import android.graphics.Matrix
import android.os.SystemClock
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import com.tapsafe.app.logic.Aim
import com.tapsafe.app.logic.AimLogic
import com.tapsafe.app.logic.FrameQuality
import com.tapsafe.app.logic.Quality
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull

/** What the camera sees right now: where the content sits and how good the picture is. */
data class FrameInfo(val aim: Aim, val quality: FrameQuality, val at: Long)

/**
 * Looks at live camera frames. About three times a second it measures aiming and picture quality from a small greyscale
 * copy; when a read is wanted it hands over one full upright frame, scaled for the model.
 */
class FrameAnalyzer : ImageAnalysis.Analyzer {
    @Volatile var latest: FrameInfo? = null
        private set
    @Volatile private var wanted: CompletableDeferred<Bitmap>? = null
    private var lastMeasured = 0L

    fun reset() { latest = null; wanted?.cancel(); wanted = null }

    /** One upright, scaled frame, or null if the camera isn't delivering. */
    suspend fun capture(): Bitmap? {
        val d = CompletableDeferred<Bitmap>()
        wanted = d
        return withTimeoutOrNull(3000) { d.await() }.also { if (it == null) wanted = null }
    }

    override fun analyze(image: ImageProxy) {
        try {
            val want = wanted
            if (want != null) {
                wanted = null
                try { want.complete(upright(image)) } catch (e: Exception) { want.cancel() }
            }
            val now = SystemClock.elapsedRealtime()
            if (now - lastMeasured >= 330) {
                lastMeasured = now
                val (gray, w, h) = smallGray(image)
                latest = FrameInfo(AimLogic.analyze(gray, w, h), Quality.assess(gray, w, h), now)
            }
        } finally {
            image.close()
        }
    }

    private fun upright(image: ImageProxy): Bitmap {
        var bmp = image.toBitmap()
        val rot = image.imageInfo.rotationDegrees
        if (rot != 0) bmp = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(rot.toFloat()) }, true)
        return scaleDown(bmp, MAX_EDGE)
    }

    /** About 160 pixels on the long side of the upright frame, from the Y (brightness) plane. */
    private fun smallGray(image: ImageProxy): Triple<IntArray, Int, Int> {
        val plane = image.planes[0]
        val buf = plane.buffer
        val rowStride = plane.rowStride
        val pixelStride = plane.pixelStride
        val w = image.width
        val h = image.height
        val step = maxOf(1, maxOf(w, h) / 160)
        val sw = w / step
        val sh = h / step
        val src = IntArray(sw * sh)
        for (y in 0 until sh) for (x in 0 until sw) src[y * sw + x] = buf.get((y * step) * rowStride + (x * step) * pixelStride).toInt() and 0xFF
        return when (image.imageInfo.rotationDegrees) {
            90 -> Triple(IntArray(sw * sh).also { o -> for (y in 0 until sh) for (x in 0 until sw) o[x * sh + (sh - 1 - y)] = src[y * sw + x] }, sh, sw)
            180 -> Triple(IntArray(sw * sh).also { o -> for (y in 0 until sh) for (x in 0 until sw) o[(sh - 1 - y) * sw + (sw - 1 - x)] = src[y * sw + x] }, sw, sh)
            270 -> Triple(IntArray(sw * sh).also { o -> for (y in 0 until sh) for (x in 0 until sw) o[(sw - 1 - x) * sh + y] = src[y * sw + x] }, sh, sw)
            else -> Triple(src, sw, sh)
        }
    }

    companion object {
        /** Big enough to read small digits, small enough to upload quickly. */
        const val MAX_EDGE = 1280

        fun scaleDown(b: Bitmap, maxEdge: Int): Bitmap {
            val m = maxOf(b.width, b.height)
            if (m <= maxEdge) return b
            val f = maxEdge.toFloat() / m
            return Bitmap.createScaledBitmap(b, (b.width * f).toInt(), (b.height * f).toInt(), true)
        }
    }
}
