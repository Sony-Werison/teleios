package app.teleios.android

import org.json.JSONObject
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** Uma linha dos widgets: o texto e o que abrir ao tocar. */
data class Line(val title: String, val meta: String, val short: String = "", val percent: Int? = null, val target: String, val id: String = "")

fun JSONObject.text(name: String): String = if (isNull(name)) "" else optString(name)

/** Lê o resumo do dia. A data dele pode ser antiga, se o app não foi aberto hoje. */
class Day(private val data: JSONObject?, private val today: LocalDate = LocalDate.now()) {
    private val fresh = data?.text("date") == today.toString()

    val reading: Line
        get() {
            if (data == null) return closed("plans")
            val plan = data.optJSONObject("plan") ?: return Line("Nenhum plano em andamento", "Toque para criar um", target = "plans")
            val percent = plan.optInt("pct")
            return Line(
                plan.text("next").ifEmpty { plan.text("title") },
                "${plan.text("title")} · ${plan.optInt("read")} de ${plan.optInt("total")}",
                "$percent%", percent, "read", plan.text("id")
            )
        }

    val prayerPending: Int
        get() = data?.optJSONObject("prayer")?.let { it.optInt("total") - if (fresh) it.optInt("done") else 0 } ?: 0

    val prayer: Line
        get() {
            val prayer = data?.optJSONObject("prayer") ?: return closed("prayer")
            val total = prayer.optInt("total")
            val done = prayer.optInt("done")
            if (total == 0) return Line("Nenhum motivo na lista", "Toque para adicionar", target = "prayer")
            // A lista é sorteada a cada dia dentro do app.
            if (!fresh) return Line("Sua lista de hoje", "Toque para ver e orar", target = "prayer")
            if (done >= total) return Line("Tudo orado hoje", "$done de $total", "$done/$total", 100, "prayer")
            return Line(names().ifEmpty { "Sua lista de hoje" }, "$done de $total orados", "$done/$total", done * 100 / total, "prayer")
        }

    private fun names(): String {
        val list = data?.optJSONObject("prayer")?.optJSONArray("names") ?: return ""
        val names = (0 until list.length()).map { list.optString(it) }.filter { it.isNotBlank() }
        return when {
            names.size <= 1 -> names.joinToString()
            names.size <= 3 -> names.dropLast(1).joinToString() + " e " + names.last()
            else -> names.take(2).joinToString() + " e mais ${names.size - 2}"
        }
    }

    val sermon: Line
        get() {
            if (data == null) return closed("sermons")
            val next = sermons().firstOrNull() ?: return Line("Nenhuma pregação marcada", "Defina a data em um sermão", target = "sermons")
            return Line(next.text("title"), next.text("meta"), countdown(LocalDate.parse(next.text("date"))), target = "sermon", id = next.text("id"))
        }

    val sermonKicker: String
        get() = if (sermons().firstOrNull()?.optBoolean("lesson") == true) "Próxima aula" else "Próxima pregação"

    fun sermonsOn(date: LocalDate): List<JSONObject> = sermons().filter { it.text("date") == date.toString() }

    private fun sermons(): List<JSONObject> {
        val list = data?.optJSONArray("sermons") ?: return emptyList()
        return (0 until list.length()).mapNotNull { list.optJSONObject(it) }.filter { item ->
            runCatching { !LocalDate.parse(item.text("date")).isBefore(today) }.getOrDefault(false)
        }
    }

    private fun countdown(date: LocalDate): String = when (val days = ChronoUnit.DAYS.between(today, date)) {
        0L -> "Hoje"
        1L -> "Amanhã"
        else -> "Em $days dias"
    }

    private fun closed(target: String) = Line("Abra o Téleios", "Entre na sua conta para ver aqui", target = target)
}
