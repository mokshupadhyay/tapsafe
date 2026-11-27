package com.tapsafe.app.logic

enum class FrameVerdict { OK, DARK, GLARE, BLURRY }

data class FrameQuality(val brightness: Double, val sharpness: Double, val saturated: Double, val verdict: FrameVerdict)

/**
 * Cheap checks on a camera frame, so a blind person hears "too dark" or "hold steady" instead of getting a failed read.
 * Deliberately conservative: only clearly bad frames are flagged, and the app still tries a read after a few prompts.
 * Thresholds were calibrated on sample terminal images (sharp ≈ 1200, blurred ≈ 250 at 160x120); not yet tuned on a phone.
 */
object Quality {
    const val DARK_BELOW = 35.0
    const val GLARE_ABOVE = 225.0
    const val GLARE_SATURATED = 0.5
    const val BLURRY_BELOW = 60.0
    /** A dark frame is only "too dark" when even its brightest part is dim: a small lit screen on a dark counter is not a dark room. */
    const val DARK_PEAK_BELOW = 90

    val GUIDANCE: Map<FrameVerdict, String> = mapOf(
        FrameVerdict.DARK to "It's too dark. Move to a brighter spot or turn on the light.",
        FrameVerdict.GLARE to "There's glare. Tilt the phone a little so the light doesn't bounce off the screen.",
        FrameVerdict.BLURRY to "The picture is blurry. Hold the phone steady, about 20 centimetres from the terminal screen.",
    )

    fun assess(gray: IntArray, width: Int, height: Int): FrameQuality {
        val n = width * height
        if (n == 0 || gray.size < n) return FrameQuality(0.0, 0.0, 0.0, FrameVerdict.DARK)
        var sum = 0L
        var sat = 0
        val hist = IntArray(256)
        for (i in 0 until n) {
            val v = gray[i].coerceIn(0, 255)
            sum += v; hist[v]++
            if (v >= 250) sat++
        }
        val brightness = sum.toDouble() / n
        // The brightness the top 0.3% of pixels reach: enough to catch a small lit screen, not fooled by a stray speck.
        var peak = 255
        var acc = 0
        for (v in 255 downTo 0) {
            acc += hist[v]
            if (acc >= n * 0.003) { peak = v; break }
        }
        val saturated = sat.toDouble() / n
        // Variance of the 4-neighbour Laplacian: high when edges are crisp, low when blurred or flat.
        var lapSum = 0.0; var lapSq = 0.0; var count = 0
        for (y in 1 until height - 1) for (x in 1 until width - 1) {
            val i = y * width + x
            val l = (gray[i - 1] + gray[i + 1] + gray[i - width] + gray[i + width] - 4 * gray[i]).toDouble()
            lapSum += l; lapSq += l * l; count++
        }
        val mean = if (count > 0) lapSum / count else 0.0
        val sharpness = if (count > 0) lapSq / count - mean * mean else 0.0
        val verdict = when {
            brightness < DARK_BELOW && peak < DARK_PEAK_BELOW -> FrameVerdict.DARK
            brightness > GLARE_ABOVE && saturated > GLARE_SATURATED -> FrameVerdict.GLARE
            sharpness < BLURRY_BELOW -> FrameVerdict.BLURRY
            else -> FrameVerdict.OK
        }
        return FrameQuality(brightness, sharpness, saturated, verdict)
    }
}
