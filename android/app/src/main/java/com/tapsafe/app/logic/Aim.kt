package com.tapsafe.app.logic

import kotlin.math.abs
import kotlin.math.hypot

/**
 * Aiming help for someone who cannot see the camera preview. Finds where readable content (a terminal's text and keypad)
 * sits in the frame and turns that into a short spoken instruction, plus a score that drives a rising beep.
 * Same method as the website: a grid of edge-detail cells, which works for light and dark screens alike.
 * Thresholds were tuned on synthetic images, not on a real terminal.
 */
data class Aim(
    val found: Boolean,
    val cx: Double = 0.5,
    val cy: Double = 0.5,
    val width: Double = 0.0,
    val height: Double = 0.0,
    val left: Boolean = false,
    val right: Boolean = false,
    val top: Boolean = false,
    val bottom: Boolean = false,
)

enum class AimAdvice { NONE, AIM, LEFT, RIGHT, UP, DOWN, CLOSER, BACK, READY }

object AimLogic {
    val SPOKEN: Map<AimAdvice, String> = mapOf(
        AimAdvice.NONE to "I can't see a screen yet. Point the phone at the terminal.",
        AimAdvice.AIM to "Point the phone at the terminal.",
        AimAdvice.LEFT to "Move the phone a little to the left.",
        AimAdvice.RIGHT to "Move the phone a little to the right.",
        AimAdvice.UP to "Tilt the phone up a little.",
        AimAdvice.DOWN to "Tilt the phone down a little.",
        AimAdvice.CLOSER to "Move a little closer.",
        AimAdvice.BACK to "Move the phone back a little.",
    )

    private const val CELL = 10
    private const val MIN_ENERGY = 5f
    private const val REL_ENERGY = 0.3f

    /** Greyscale pixels (0..255) in row-major order. */
    fun analyze(gray: IntArray, width: Int, height: Int): Aim {
        val empty = Aim(found = false)
        val gw = width / CELL
        val gh = height / CELL
        if (gw < 3 || gh < 3 || gray.size < width * height) return empty
        val energy = FloatArray(gw * gh)
        var max = 0f
        for (gy in 0 until gh) for (gx in 0 until gw) {
            var sum = 0
            for (y in gy * CELL until (gy + 1) * CELL) for (x in gx * CELL until (gx + 1) * CELL) {
                val i = y * width + x
                val dx = if (x + 1 < width) abs(gray[i + 1] - gray[i]) else 0
                val dy = if (y + 1 < height) abs(gray[i + width] - gray[i]) else 0
                sum += dx + dy
            }
            val e = sum / (CELL * CELL).toFloat()
            energy[gy * gw + gx] = e
            if (e > max) max = e
        }
        if (max < MIN_ENERGY) return empty
        val threshold = maxOf(MIN_ENERGY, max * REL_ENERGY)
        var minX = gw; var maxX = -1; var minY = gh; var maxY = -1
        var count = 0; var sx = 0.0; var sy = 0.0
        for (gy in 0 until gh) for (gx in 0 until gw) {
            if (energy[gy * gw + gx] >= threshold) {
                count++; sx += gx + 0.5; sy += gy + 0.5
                if (gx < minX) minX = gx
                if (gx > maxX) maxX = gx
                if (gy < minY) minY = gy
                if (gy > maxY) maxY = gy
            }
        }
        // A couple of stray cells (a sticker, a speck of dust) are not a terminal.
        if (count < 4) return empty
        return Aim(
            found = true,
            cx = sx / count / gw, cy = sy / count / gh,
            width = (maxX - minX + 1).toDouble() / gw, height = (maxY - minY + 1).toDouble() / gh,
            left = minX == 0, right = maxX == gw - 1, top = minY == 0, bottom = maxY == gh - 1,
        )
    }

    /** What to tell the person. Directions are for moving the phone. "ready" means big enough and fully in view to try a read. */
    fun advise(a: Aim): AimAdvice {
        if (!a.found) return AimAdvice.NONE
        val edges = listOf(a.left, a.right, a.top, a.bottom).count { it }
        if (edges >= 3 || a.width > 0.97) return AimAdvice.BACK
        if (a.left && !a.right) return AimAdvice.LEFT
        if (a.right && !a.left) return AimAdvice.RIGHT
        if (a.top && !a.bottom) return AimAdvice.UP
        if (a.bottom && !a.top) return AimAdvice.DOWN
        if (a.width < 0.3 && a.height < 0.3) return AimAdvice.CLOSER
        return AimAdvice.READY
    }

    /** 0 (far from centred / too small) to 1 (centred and a good size). Drives the beep pitch. */
    fun score(a: Aim): Double {
        if (!a.found) return 0.0
        val off = hypot(a.cx - 0.5, a.cy - 0.5)
        val centred = maxOf(0.0, 1 - off * 2.2)
        val size = minOf(1.0, maxOf(a.width, a.height) / 0.5)
        val cutOff = if (listOf(a.left, a.right, a.top, a.bottom).any { it }) 0.6 else 1.0
        return (centred * (0.4 + 0.6 * size) * cutOff).coerceIn(0.0, 1.0)
    }
}
