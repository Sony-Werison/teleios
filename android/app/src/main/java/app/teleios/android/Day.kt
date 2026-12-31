package app.teleios.android

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.temporal.ChronoUnit

fun JSONObject.text(name: String): String = if (isNull(name)) "" else optString(name)
fun JSONArray?.objects(): List<JSONObject> = (0 until (this?.length() ?: 0)).mapNotNull { this!!.optJSONObject(it) }
private fun JSONArray?.strings(): List<String> = (0 until (this?.length() ?: 0)).map { this!!.optString(it) }.filter { it.isNotBlank() }

data class Chapter(val key: String, val label: String)

/** Um plano da Bíblia ou a meta de um livro. `justRead` é o capítulo marcado no widget que o app ainda não gravou. */
data class Reading(
    val id: String, val book: Boolean, val name: String, val next: Chapter?, val read: Int, val total: Int,
    val pace: String, val canMark: Boolean, val justRead: Chapter?
) {
    val title get() = next?.label ?: name
    val percent get() = if (total > 0) (read * 100 / total).coerceAtMost(100) else 0
    val progress get() = if (total > 0) "$read de $total" else ""
    val target get() = if (book) "book" else "read"
}

data class Prayer(val ids: List<String>, val title: String, val detail: String, val done: Boolean)
data class Sermon(val id: String, val title: String, val place: String, val lesson: Boolean, val date: LocalDate, val countdown: String)
data class Shortcut(val id: String, val type: String, val kicker: String, val title: String, val meta: String)
/** `kind` é o nome do tipo de data; `group`, a cor. */
data class Event(val id: String, val group: String, val kind: String, val title: String, val detail: String, val date: LocalDate, val countdown: String, val planned: Boolean, val late: Boolean)
data class Verse(val text: String, val ref: String, val version: String)

/** Junta o último resumo enviado pela página com o que foi marcado nos widgets depois dele. */
class Day(data: JSONObject?, marks: List<JSONObject> = emptyList(), val today: LocalDate = LocalDate.now()) {
    // O resumo da versão 1.0 não traz o que estes widgets mostram; vale como se o app ainda não tivesse sido aberto.
    private val data = data?.takeIf { it.optInt("version") >= 2 }
    val open = this.data != null
    private val readMarks = marks.filter { it.text("type") == "read" }
    private val prayMarks = marks.filter { it.text("type") == "pray" }
    val markedReadToday = readMarks.any { it.text("date") == today.toString() }

    val readings: List<Reading> = this.data?.optJSONArray("readings").objects().mapNotNull { item ->
        val all = item.optJSONArray("next").objects().map { Chapter(it.text("key"), it.text("label")) }
        val mine = readMarks.filter { it.text("id") == item.text("id") }.map { it.text("key") }
        val (marked, left) = all.partition { it.key in mine }
        val read = item.optInt("read") + marked.size
        val total = item.optInt("total")
        if (total in 1..read && marked.isEmpty()) return@mapNotNull null
        Reading(
            item.text("id"), item.text("kind") == "book", item.text("title"), left.firstOrNull(), read, total,
            item.text("pace"), item.optBoolean("canMark") && left.isNotEmpty(), marked.lastOrNull()
        )
    }

    private val prayer = this.data?.optJSONObject("prayer")
    val prayers: List<Prayer> = prayer?.optJSONObject("days")?.optJSONArray(today.toString()).objects().map { item ->
        val ids = item.optJSONArray("ids").strings()
        // Uma lista de um dia que ainda não começou não conta o que já foi orado antes dele.
        val mark = prayMarks.lastOrNull { it.text("date") == today.toString() && it.optJSONArray("ids").strings() == ids }
        Prayer(ids, item.text("title"), item.text("detail"), mark?.optBoolean("on") ?: item.optBoolean("done"))
    }
    val prayed get() = prayers.count { it.done }
    /** Por que a lista de hoje está vazia. */
    val prayerHint: String
        get() = when {
            prayer == null -> "Abra o Téleios"
            prayer.optBoolean("empty") -> "Comece sua lista de oração"
            prayer.optBoolean("choose") -> "Escolha por quem orar hoje"
            prayer.optJSONObject("days")?.has(today.toString()) != true -> "Veja sua lista de hoje"
            else -> "Ninguém na lista de hoje"
        }

    /** Dias seguidos de oração, contando o que foi marcado nos widgets. */
    val streak: Int
        get() {
            var days = prayer?.optInt("streak") ?: 0
            var last = runCatching { LocalDate.parse(prayer?.text("last")) }.getOrNull()
            for (date in prayMarks.filter { it.optBoolean("on") }.map { LocalDate.parse(it.text("date")) }.distinct().sorted()) {
                if (last != null && !date.isAfter(last)) continue
                days = if (last == date.minusDays(1)) days + 1 else 1
                last = date
            }
            return if (last == null || last.isBefore(today.minusDays(1))) 0 else days
        }

    val sermons: List<Sermon> = this.data?.optJSONArray("sermons").objects().mapNotNull { item ->
        val date = runCatching { LocalDate.parse(item.text("date")) }.getOrNull()?.takeIf { !it.isBefore(today) } ?: return@mapNotNull null
        Sermon(item.text("id"), item.text("title"), item.text("place"), item.optBoolean("lesson"), date, countdown(date))
    }

    private val calendar = this.data?.optJSONObject("calendar")
    /** Falso quando a pessoa desligou todos os tipos de data. */
    val calendarOn = calendar?.optBoolean("on") == true
    val events: List<Event> = calendar?.optJSONArray("events").objects().mapNotNull { item ->
        val date = runCatching { LocalDate.parse(item.text("date")) }.getOrNull() ?: return@mapNotNull null
        val done = item.optBoolean("done")
        Event(item.text("id"), item.text("group"), item.text("kind"), item.text("title"), item.text("detail"), date, countdown(date),
            item.optBoolean("planned") && !done, item.optBoolean("deadline") && !done && date.isBefore(today))
    }
    val upcoming get() = events.filter { it.planned && !it.date.isBefore(today) }

    private fun countdown(date: LocalDate): String = when (val days = ChronoUnit.DAYS.between(today, date)) {
        0L -> "Hoje"
        1L -> "Amanhã"
        else -> "Em $days dias"
    }

    val shortcuts: List<Shortcut> = this.data?.optJSONArray("shortcuts").objects().map { Shortcut(it.text("id"), it.text("type"), it.text("kicker"), it.text("title"), it.text("meta")) }

    val verse: Verse? = this.data?.optJSONObject("verses")?.optJSONObject(today.toString())?.let { Verse(it.text("text"), it.text("ref"), it.text("version")) }
}

/** "Ana, Bruno e mais 2"; nomes longos aparecem em menor número, para a contagem caber na linha. */
fun joinNames(names: List<String>): String = when {
    names.size <= 1 -> names.joinToString()
    names.take(2).sumOf { it.length } > 24 -> names.first() + " e mais ${names.size - 1}"
    names.size == 2 || names.size == 3 && names.sumOf { it.length } <= 24 -> names.dropLast(1).joinToString() + " e " + names.last()
    else -> names.take(2).joinToString() + " e mais ${names.size - 2}"
}
