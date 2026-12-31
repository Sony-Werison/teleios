package app.teleios.android

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.util.UUID

/** O que a página contou por último e as escolhas deste aparelho. */
class Store(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("teleios", Context.MODE_PRIVATE)

    val snapshot: JSONObject?
        get() = prefs.getString("snapshot", null)?.let { runCatching { JSONObject(it) }.getOrNull() }

    fun saveSnapshot(next: JSONObject?) {
        val edit = prefs.edit()
        if (next == null) {
            edit.remove("snapshot").remove("baseline").remove("baselineDate").remove("marks")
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

    /** O que foi marcado nos widgets e a página ainda não gravou na conta. */
    val marks: List<JSONObject>
        get() = runCatching { JSONArray(prefs.getString("marks", "[]")) }.getOrNull().objects()

    private fun saveMarks(list: List<JSONObject>) = prefs.edit().putString("marks", JSONArray(list).toString()).apply()

    private fun mark(type: String, now: Long) = JSONObject().put("uid", UUID.randomUUID().toString()).put("type", type).put("at", now).put("date", LocalDate.now().toString())

    fun markRead(id: String, book: Boolean, key: String, now: Long = System.currentTimeMillis()) {
        if (marks.any { it.text("type") == "read" && it.text("id") == id && it.text("key") == key }) return
        saveMarks(marks + mark("read", now).put("id", id).put("kind", if (book) "book" else "plan").put("key", key))
    }

    fun undoRead(id: String, key: String) = saveMarks(marks.filterNot { it.text("type") == "read" && it.text("id") == id && it.text("key") == key })

    fun markPrayer(ids: List<String>, on: Boolean, now: Long = System.currentTimeMillis()) {
        val list = JSONArray(ids)
        val next = mark("pray", now).put("ids", list).put("on", on)
        saveMarks(marks.filterNot { it.text("type") == "pray" && it.text("date") == next.text("date") && it.optJSONArray("ids").toString() == list.toString() } + next)
    }

    fun forgetMarks(uids: Set<String>) = saveMarks(marks.filterNot { it.text("uid") in uids })

    fun day(today: LocalDate = LocalDate.now()) = Day(snapshot, marks, today)

    fun readToday(today: LocalDate = LocalDate.now()): Boolean =
        day(today).markedReadToday || prefs.getString("baselineDate", null) == today.toString() &&
            (snapshot?.optInt("chaptersRead") ?: 0) > prefs.getInt("baseline", 0)

    var reminders: JSONArray
        get() = runCatching { JSONArray(prefs.getString("reminders", "[]")) }.getOrDefault(JSONArray())
        set(value) = prefs.edit().putString("reminders", value.toString()).apply()

    var dark: Boolean
        get() = prefs.getBoolean("dark", false)
        set(value) = prefs.edit().putBoolean("dark", value).apply()
}
