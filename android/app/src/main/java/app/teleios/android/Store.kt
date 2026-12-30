package app.teleios.android

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

/** O que a página contou por último e as escolhas deste aparelho. */
class Store(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("teleios", Context.MODE_PRIVATE)

    val snapshot: JSONObject?
        get() = prefs.getString("snapshot", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

    fun saveSnapshot(next: JSONObject?) {
        val edit = prefs.edit()
        if (next == null) {
            edit.remove("snapshot").remove("baseline").remove("baselineDate")
        } else {
            // O total de capítulos no começo do dia mostra depois se a pessoa já leu hoje.
            val date = next.optString("date")
            if (prefs.getString("baselineDate", null) != date) {
                edit.putInt("baseline", snapshot?.optInt("chaptersRead") ?: next.optInt("chaptersRead"))
                edit.putString("baselineDate", date)
            }
            edit.putString("snapshot", next.toString())
        }
        edit.apply()
    }

    fun readToday(today: LocalDate = LocalDate.now()): Boolean =
        prefs.getString("baselineDate", null) == today.toString() &&
            (snapshot?.optInt("chaptersRead") ?: 0) > prefs.getInt("baseline", 0)

    var reminders: JSONArray
        get() = runCatching { JSONArray(prefs.getString("reminders", "[]")) }.getOrDefault(JSONArray())
        set(value) = prefs.edit().putString("reminders", value.toString()).apply()

    var dark: Boolean
        get() = prefs.getBoolean("dark", false)
        set(value) = prefs.edit().putBoolean("dark", value).apply()
}
