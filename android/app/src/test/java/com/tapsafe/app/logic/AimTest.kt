package com.tapsafe.app.logic

import org.junit.Assert.*
import org.junit.Test

class AimTest {
    private val w = 160
    private val h = 120

    /** A flat grey frame with a block of high-detail "text" (alternating stripes) at the given pixel rectangle. */
    private fun frame(x0: Int = 0, y0: Int = 0, x1: Int = 0, y1: Int = 0): IntArray {
        val g = IntArray(w * h) { 120 }
        for (y in y0 until y1) for (x in x0 until x1) g[y * w + x] = if ((x + y) % 4 < 2) 20 else 235
        return g
    }
    private fun advice(a: IntArray) = AimLogic.advise(AimLogic.analyze(a, w, h))

    @Test fun blankWallFindsNothing() {
        val a = AimLogic.analyze(frame(), w, h)
        assertFalse(a.found); assertEquals(AimAdvice.NONE, AimLogic.advise(a))
    }

    @Test fun readyWhenFullyInView() {
        val a = AimLogic.analyze(frame(40, 30, 120, 90), w, h)
        assertTrue(a.found); assertEquals(0.5, a.cx, 0.1)
        assertEquals(AimAdvice.READY, AimLogic.advise(a)); assertTrue(AimLogic.score(a) > 0.7)
    }

    @Test fun movesTowardTheCutOffSide() {
        assertEquals(AimAdvice.LEFT, advice(frame(0, 30, 70, 90)))
        assertEquals(AimAdvice.RIGHT, advice(frame(90, 30, 160, 90)))
        assertEquals(AimAdvice.UP, advice(frame(40, 0, 120, 50)))
        assertEquals(AimAdvice.DOWN, advice(frame(40, 70, 120, 120)))
    }

    @Test fun closerWhenSmallBackWhenFull() {
        assertEquals(AimAdvice.CLOSER, advice(frame(70, 50, 100, 70)))
        assertEquals(AimAdvice.BACK, advice(frame(0, 0, 160, 120)))
    }

    @Test fun centredScoresHigher() {
        val centred = AimLogic.score(AimLogic.analyze(frame(40, 30, 120, 90), w, h))
        val off = AimLogic.score(AimLogic.analyze(frame(0, 0, 60, 50), w, h))
        assertTrue(centred > off)
    }
}
