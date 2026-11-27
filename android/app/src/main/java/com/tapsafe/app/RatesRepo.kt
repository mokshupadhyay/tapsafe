package com.tapsafe.app

import android.content.Context
import com.tapsafe.app.logic.Rates
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Exchange rates are only used to say "about X at today's rate". Only a currency code is requested: nothing about the
 * person or the photo leaves the phone. Fresh for 12 hours, usable for 14 days offline.
 */
class RatesRepo(context: Context) {
    private val prefs = context.getSharedPreferences("tapsafe.rates", Context.MODE_PRIVATE)

    private fun saved(): Rates? {
        val raw = prefs.getString("v1", null) ?: return null
        return try {
            val o = JSONObject(raw)
            val r = o.getJSONObject("rates")
            val map = r.keys().asSequence().associateWith { r.getDouble(it) }
            if (map["USD"] == null) null else Rates(map, o.getLong("fetchedAt"))
        } catch (e: Exception) { null }
    }

    suspend fun get(now: Long = System.currentTimeMillis()): Rates? = withContext(Dispatchers.IO) {
        val s = saved()
        if (s != null && now - s.fetchedAt < FRESH_MS) return@withContext s
        try {
            val c = URL(URL_RATES).openConnection() as HttpURLConnection
            c.connectTimeout = 4000; c.readTimeout = 4000
            val body = c.inputStream.bufferedReader().use { it.readText() }
            val r = JSONObject(body).getJSONObject("rates")
            val map = r.keys().asSequence().associateWith { r.getDouble(it) }
            if (map["USD"] == null) throw IllegalStateException("bad rates")
            val fresh = Rates(map, now)
            prefs.edit().putString("v1", JSONObject().put("fetchedAt", now).put("rates", r).toString()).apply()
            fresh
        } catch (e: Exception) {
            if (s != null && now - s.fetchedAt < STALE_OK_MS) s else null
        }
    }

    private companion object {
        const val FRESH_MS = 12 * 3600 * 1000L
        const val STALE_OK_MS = 14 * 24 * 3600 * 1000L
        const val URL_RATES = "https://open.er-api.com/v6/latest/USD"
    }
}
