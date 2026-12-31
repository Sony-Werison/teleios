package app.teleios.android

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.RemoteViews
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.ceil

fun openIntent(context: Context, target: String, id: String = ""): PendingIntent {
    val intent = Intent(context, MainActivity::class.java)
        // O endereço diferencia um PendingIntent do outro; quem lê são os extras.
        .setData(Uri.fromParts("teleios-open", "$target/$id", null))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        .putExtra(MainActivity.EXTRA_TARGET, target)
        .putExtra(MainActivity.EXTRA_ID, id)
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
}

private val PORTUGUESE = Locale("pt", "BR")
private fun groupDot(group: String) = when (group) {
    "sermons" -> R.drawable.ic_dot_sermons
    "plans" -> R.drawable.ic_dot_plans
    "books" -> R.drawable.ic_dot_books
    "prayer" -> R.drawable.ic_dot_prayer
    else -> R.drawable.ic_dot_notebooks
}

/** Tamanho do widget na tela inicial, em dp. */
data class Size(val width: Int, val height: Int)

abstract class TeleiosWidget : AppWidgetProvider() {
    /** Usado quando a tela inicial não informa o tamanho. */
    abstract val usual: Size
    protected abstract fun Card.fill(day: Day, size: Size)

    fun build(context: Context, day: Day, size: Size = usual): RemoteViews = Card(context).apply { fill(day, size) }.views

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val day = Store(context).day()
        for (id in ids) update(context, manager, id, day)
        Reminders.schedule(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = update(context, manager, id, Store(context).day())

    private fun update(context: Context, manager: AppWidgetManager, id: Int, day: Day) {
        val options = manager.getAppWidgetOptions(id)
        // O sistema informa o menor e o maior lado: em pé, o widget é estreito e alto; deitado, largo e baixo.
        fun size(width: String, height: String) = Size(options.getInt(width).takeIf { it > 0 } ?: usual.width, options.getInt(height).takeIf { it > 0 } ?: usual.height)
        val portrait = build(context, day, size(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT))
        val landscape = build(context, day, size(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT))
        manager.updateAppWidget(id, RemoteViews(landscape, portrait))
    }

    companion object {
        val all = listOf(TodayWidget(), ReadingWidget(), PrayerWidget(), SermonWidget(), ShortcutsWidget(), ActionsWidget(), VerseWidget(), CalendarWidget())

        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val day = Store(context).day()
            for (widget in all) for (id in manager.getAppWidgetIds(ComponentName(context, widget.javaClass))) widget.update(context, manager, id, day)
        }
    }
}

/** Monta um widget com as peças de res/layout. */
class Card(val context: Context) {
    val views = part(R.layout.widget_card).apply { removeAllViews(R.id.rows) }
    private val scale = context.resources.configuration.fontScale.coerceAtLeast(1f)

    /** Altura em letras normais: com a fonte do aparelho maior, cabe menos. */
    fun height(size: Size) = (size.height / scale).toInt()
    /** Com título e lista, a sobra de altura fica embaixo. */
    private fun top() = views.setInt(R.id.rows, "setGravity", Gravity.TOP)

    fun part(layout: Int) = RemoteViews(context.packageName, layout)
    fun add(part: RemoteViews) = views.addView(R.id.rows, part)
    /** Quantas linhas cabem na altura que sobra; sempre ao menos uma. */
    fun fits(height: Int, row: Int = 52) = (height / (row * (1 + scale) / 2)).toInt().coerceAtLeast(1)

    private fun RemoteViews.textOrGone(view: Int, text: String) {
        setTextViewText(view, text)
        setViewVisibility(view, if (text.isEmpty()) View.GONE else View.VISIBLE)
    }

    fun header(title: String, meta: String, target: String, button: String = "", buttonTarget: String = "") = add(part(R.layout.widget_header).apply {
        top()
        setTextViewText(R.id.header_title, title)
        textOrGone(R.id.header_meta, meta)
        textOrGone(R.id.header_button, button)
        setOnClickPendingIntent(R.id.header, openIntent(context, target))
        if (button.isNotEmpty()) setOnClickPendingIntent(R.id.header_button, openIntent(context, buttonTarget))
    })

    fun row(target: String, id: String, title: String, kicker: String = "", meta: String = "", short: String = "", layout: Int = R.layout.widget_row, more: RemoteViews.() -> Unit = {}) = part(layout).apply {
        textOrGone(R.id.title, title)
        textOrGone(R.id.kicker, kicker)
        textOrGone(R.id.meta, meta)
        textOrGone(R.id.short_text, short)
        setOnClickPendingIntent(R.id.row, openIntent(context, target, id))
        more()
    }

    fun RemoteViews.icon(icon: Int) {
        setImageViewResource(R.id.icon, icon)
        setViewVisibility(R.id.icon, View.VISIBLE)
    }

    fun RemoteViews.markButton(reading: Reading) {
        setImageViewResource(R.id.check, R.drawable.ic_mark_read)
        setViewVisibility(R.id.check, if (reading.canMark) View.VISIBLE else View.GONE)
        if (!reading.canMark) return
        setContentDescription(R.id.check, "Marcar ${reading.title} como lido")
        setOnClickPendingIntent(R.id.check, MarkReceiver.read(context, reading))
    }

    fun readingRow(reading: Reading) = row(reading.target, reading.id, reading.title,
        meta = listOf(reading.name.takeIf { reading.next != null }, reading.progress).filterNot { it.isNullOrEmpty() }.joinToString(" · ")) { markButton(reading) }

    fun prayerRow(prayer: Prayer) = row("prayer", "", prayer.title, meta = prayer.detail) {
        setImageViewResource(R.id.check, if (prayer.done) R.drawable.ic_check_on else R.drawable.ic_check_off)
        setViewVisibility(R.id.check, View.VISIBLE)
        setContentDescription(R.id.check, if (prayer.done) "${prayer.title}: orado. Desmarcar" else "Marcar ${prayer.title} como orado")
        setOnClickPendingIntent(R.id.check, MarkReceiver.pray(context, prayer))
    }

    private fun RemoteViews.date(date: LocalDate) {
        setTextViewText(R.id.date_day, date.dayOfMonth.toString())
        setTextViewText(R.id.date_month, date.month.getDisplayName(TextStyle.SHORT, PORTUGUESE).trimEnd('.'))
        setViewVisibility(R.id.date, View.VISIBLE)
    }

    fun eventRow(event: Event, kicker: String = "", short: Boolean = false) = row("event", event.id, event.title, kicker,
        listOf(event.countdown, event.kind, event.detail).filter { it.isNotEmpty() }.joinToString(" · ")) {
        if (short) return@row
        date(event.date)
        setImageViewResource(R.id.dot, groupDot(event.group))
        setViewVisibility(R.id.dot, View.VISIBLE)
    }

    fun sermonRow(sermon: Sermon, kicker: Boolean = false) = row("sermon", sermon.id, sermon.title,
        kicker = if (kicker) if (sermon.lesson) "Próxima aula" else "Próxima pregação" else "",
        meta = listOf(sermon.countdown, "Aula".takeIf { sermon.lesson && !kicker }, sermon.place).filterNot { it.isNullOrEmpty() }.joinToString(" · ")) {
        date(sermon.date)
    }

    fun message(title: String, meta: String, target: String, kicker: String = "") = add(row(target, "", title, kicker, meta))
    fun closed(kicker: String) = message("Abra o Téleios", "Entre na sua conta para ver aqui", "home", kicker)
}

class TodayWidget : TeleiosWidget() {
    override val usual = Size(330, 180)
    override fun Card.fill(day: Day, size: Size) {
        if (!day.open) return closed("Hoje")
        val reading = day.readings.firstOrNull()
        val waiting = day.prayers.filter { !it.done }
        val sermon = day.sermons.firstOrNull()
        val rows = listOf(
            if (reading == null) row("plans", "", "Crie um plano de leitura", "Leitura")
            else row(reading.target, reading.id, reading.title, if (reading.next == null) "Leitura" else "Leitura · ${reading.name}") { markButton(reading) },
            when {
                day.prayers.isEmpty() -> row("prayer", "", day.prayerHint, "Oração")
                waiting.isEmpty() -> row("prayer", "", "Tudo orado hoje", "Oração", short = "${day.prayed}/${day.prayers.size}")
                else -> row("pray-now", "", joinNames(waiting.map(Prayer::title)), "Oração", short = "${day.prayed}/${day.prayers.size}")
            },
            if (sermon == null) row("sermons", "", "Nenhuma data marcada", "Próxima pregação")
            else row("sermon", sermon.id, sermon.title, if (sermon.lesson) "Próxima aula" else "Próxima pregação", short = sermon.countdown)
        ).take(fits(size.height - 8, 46))
        rows.forEachIndexed { index, row ->
            if (index > 0) add(part(R.layout.widget_line))
            add(part(R.layout.widget_slot).apply { addView(R.id.slot, row) })
        }
    }
}

class ReadingWidget : TeleiosWidget() {
    override val usual = Size(330, 100)
    override fun Card.fill(day: Day, size: Size) {
        if (!day.open) return closed("Leitura")
        val first = day.readings.firstOrNull() ?: return message("Nenhuma leitura em andamento", "Crie um plano ou uma meta de livro", "plans", "Leitura")
        add(part(R.layout.widget_reading).apply {
            val height = height(size)
            setTextViewText(R.id.kicker, if (first.next == null) "Leitura" else first.name)
            setTextViewText(R.id.title, first.title)
            val undo = first.justRead
            val meta = if (first.next == null && undo != null) "Concluído" else listOf(first.progress, first.pace).filter { it.isNotEmpty() }.joinToString(" · ")
            setTextViewText(R.id.meta, meta)
            setViewVisibility(R.id.meta, if (undo == null && meta.isNotEmpty() && height >= 76) View.VISIBLE else View.GONE)
            setViewVisibility(R.id.kicker, if (undo == null || height >= 92) View.VISIBLE else View.GONE)
            if (size.width < 220) setTextViewTextSize(R.id.title, TypedValue.COMPLEX_UNIT_SP, 16f)
            setViewVisibility(R.id.undo, if (undo == null) View.GONE else View.VISIBLE)
            if (undo != null) {
                setTextViewText(R.id.undo, "${undo.label} lido · Desfazer")
                setOnClickPendingIntent(R.id.undo, MarkReceiver.undoRead(context, first.id, undo.key))
            }
            setProgressBar(R.id.progress, 100, first.percent, false)
            setViewVisibility(R.id.progress, if (first.total > 0 && height >= if (undo == null) 92 else 112) View.VISIBLE else View.GONE)
            setOnClickPendingIntent(R.id.reading, openIntent(context, first.target, first.id))
            markButton(first)
        })
        val left = size.height - 8 - 100
        if (left >= 52) for (reading in day.readings.drop(1).take(fits(left))) {
            add(part(R.layout.widget_line))
            add(readingRow(reading))
        }
    }
}

class PrayerWidget : TeleiosWidget() {
    override val usual = Size(330, 280)
    override fun Card.fill(day: Day, size: Size) {
        if (!day.open) return closed("Oração")
        if (day.prayers.isEmpty()) return message(day.prayerHint, "Toque para abrir a oração", "prayer", "Oração")
        val done = day.prayed == day.prayers.size
        val streak = day.streak.takeIf { it > 1 }?.let { "$it dias seguidos" }
        val count = if (done) "Tudo orado hoje" else "${day.prayed} de ${day.prayers.size} orados"
        if (size.height < 120) {
            val waiting = day.prayers.filter { !it.done }.ifEmpty { day.prayers }
            return add(row(if (done) "prayer" else "pray-now", "", joinNames(waiting.map(Prayer::title)), "Oração", listOfNotNull(count, streak).joinToString(" · ")))
        }
        header("Oração", listOfNotNull(count, streak).joinToString(" · "), "prayer", if (done) "" else "Orar agora", "pray-now")
        // Quem falta orar vem primeiro quando nem todos cabem.
        val room = fits(size.height - 8 - 54)
        val people = if (day.prayers.size <= room) day.prayers else day.prayers.sortedBy { it.done }
        val shown = people.take(if (people.size > room && room > 1) room - 1 else room)
        for (prayer in shown) add(prayerRow(prayer))
        if (shown.size < people.size && room > 1) add(row("prayer", "", "", meta = "Mais ${people.size - shown.size} na lista de hoje"))
    }
}

class SermonWidget : TeleiosWidget() {
    override val usual = Size(330, 180)
    override fun Card.fill(day: Day, size: Size) {
        if (!day.open) return closed("Próximas pregações")
        if (day.sermons.isEmpty()) return message("Nenhuma data marcada", "Defina a data em um sermão ou aula", "sermons", "Próximas pregações")
        if (size.height < 120) return add(sermonRow(day.sermons.first(), kicker = true))
        header(if (day.sermons.any { it.lesson }) "Próximas pregações e aulas" else "Próximas pregações", "", "sermons")
        for (sermon in day.sermons.take(fits(size.height - 8 - 54))) add(sermonRow(sermon))
    }
}

class ShortcutsWidget : TeleiosWidget() {
    override val usual = Size(330, 180)
    private val icons = mapOf("sermon" to R.drawable.ic_w_sermon, "passage" to R.drawable.ic_w_bible, "plan" to R.drawable.ic_w_plan, "book" to R.drawable.ic_w_book, "notebook" to R.drawable.ic_w_notebook, "chapter" to R.drawable.ic_w_notebook, "prayer" to R.drawable.ic_w_prayer)

    override fun Card.fill(day: Day, size: Size) {
        if (!day.open) return closed("Meus atalhos")
        if (day.shortcuts.isEmpty()) return message("Nada para abrir ainda", "O que você abrir no Téleios aparece aqui", "home", "Meus atalhos")
        val columns = if (size.width >= 280 && day.shortcuts.size > fits(size.height - 8, 56)) 2 else 1
        val rows = day.shortcuts.chunked(columns).take(fits(size.height - 8, 56))
        for (row in rows) add(part(R.layout.widget_grid).apply {
            for (item in row) addView(R.id.grid, row("shortcut", item.id, item.title, item.kicker, layout = R.layout.widget_cell) { icon(icons[item.type] ?: R.drawable.ic_w_action) })
            if (row.size < columns && rows.size > 1) addView(R.id.grid, part(R.layout.widget_grid_space))
        })
    }
}

class ActionsWidget : TeleiosWidget() {
    override val usual = Size(330, 90)
    private val actions = listOf(
        Triple("search", "Buscar", R.drawable.ic_w_search), Triple("journal", "Diário", R.drawable.ic_w_journal), Triple("new-prayer", "Motivo", R.drawable.ic_w_plus),
        Triple("new-sermon", "Sermão", R.drawable.ic_w_sermon), Triple("bible", "Bíblia", R.drawable.ic_w_bible),
        Triple("notebooks", "Cadernos", R.drawable.ic_w_notebook), Triple("new-lesson", "Aula", R.drawable.ic_w_lesson), Triple("books", "Estante", R.drawable.ic_w_book),
        Triple("plans", "Planos", R.drawable.ic_w_plan), Triple("pray-now", "Orar agora", R.drawable.ic_w_prayer)
    )

    override fun Card.fill(day: Day, size: Size) {
        val columns = ((size.width - 8) / 64).coerceIn(2, 5)
        val rows = fits(size.height - 8, 76).coerceAtMost(actions.size / columns)
        for (row in actions.take(rows * columns).chunked(columns)) add(part(R.layout.widget_grid).apply {
            for ((target, label, icon) in row) addView(R.id.grid, part(R.layout.widget_action).apply {
                setImageViewResource(R.id.icon, icon)
                setTextViewText(R.id.title, label)
                setOnClickPendingIntent(R.id.action, openIntent(context, target))
            })
        })
    }
}

class VerseWidget : TeleiosWidget() {
    override val usual = Size(330, 150)
    override fun Card.fill(day: Day, size: Size) {
        if (!day.open) return closed("Versículo do dia")
        val verse = day.verse ?: return message("Versículo do dia", "Abra o Téleios para receber os próximos", "home")
        val scale = context.resources.configuration.fontScale
        // A maior letra em que o versículo inteiro cabe.
        fun lines(letter: Int) = ((size.height - 8 - 16 - 24 * scale) / (letter * scale * 1.32f)).toInt().coerceAtLeast(1)
        val letter = (22 downTo 13).firstOrNull { ceil(verse.text.length * it * scale * 0.5f / (size.width - 40)) < lines(it) } ?: 13
        add(part(R.layout.widget_verse).apply {
            setTextViewText(R.id.title, "“${verse.text}”")
            setTextViewTextSize(R.id.title, TypedValue.COMPLEX_UNIT_SP, letter.toFloat())
            setInt(R.id.title, "setMaxLines", lines(letter))
            setTextViewText(R.id.meta, listOf(verse.ref, verse.version).filter { it.isNotEmpty() }.joinToString(" · "))
            setOnClickPendingIntent(R.id.verse, openIntent(context, "verse", verse.ref))
        })
    }
}

/** O mês com um ponto por tipo de data e as próximas datas; mostra o mesmo que a tela Calendário. */
class CalendarWidget : TeleiosWidget() {
    override val usual = Size(330, 340)
    private val header = 54
    private fun gridHeight(weeks: Int) = 22 + weeks * 34

    override fun Card.fill(day: Day, size: Size) {
        if (!day.open) return closed("Calendário")
        if (!day.calendarOn) return message("Seu calendário está vazio", "Escolha no Téleios o que aparece nele", "calendar", "Calendário")
        val upcoming = day.upcoming
        val late = day.events.count { it.late }
        val lateText = when (late) { 0 -> ""; 1 -> "1 prazo vencido"; else -> "$late prazos vencidos" }
        if (size.height < 120) {
            val next = upcoming.firstOrNull() ?: return message("Nenhuma data marcada", lateText, "calendar", "Calendário")
            return add(eventRow(next, "Calendário", short = size.width < 220))
        }
        val first = day.today.withDayOfMonth(1)
        val start = first.minusDays((first.dayOfWeek.value % 7).toLong())
        val weeks = ceil((first.dayOfWeek.value % 7 + first.lengthOfMonth()) / 7f).toInt()
        val left = height(size) - 8 - header - gridHeight(weeks)
        val showMonth = size.width >= 230 && left >= 0
        header(if (showMonth) first.month.getDisplayName(TextStyle.FULL_STANDALONE, PORTUGUESE).replaceFirstChar { it.uppercase() } else "Próximas datas", lateText, "calendar")
        if (!showMonth) return agenda(upcoming, size.height - 8 - header, R.id.rows, views)
        // Em um widget largo, as próximas datas ficam ao lado do mês; nos outros, embaixo, se sobrar espaço.
        if (size.width >= 500) return add(part(R.layout.widget_split).apply {
            month(this, R.id.left, day, start, weeks, first)
            agenda(upcoming, size.height - 8 - header, R.id.right, this)
        })
        month(views, R.id.rows, day, start, weeks, first)
        if (left >= 56) agenda(upcoming, left, R.id.rows, views)
    }

    private fun Card.agenda(upcoming: List<Event>, height: Int, into: Int, parent: RemoteViews) {
        if (upcoming.isEmpty()) return parent.addView(into, row("calendar", "", "", meta = "Nenhuma data marcada daqui para a frente"))
        for (event in upcoming.take(fits(height))) parent.addView(into, eventRow(event))
    }

    private fun Card.month(parent: RemoteViews, into: Int, day: Day, start: LocalDate, weeks: Int, first: LocalDate) {
        val dots = day.events.groupBy { it.date }.mapValues { (_, events) -> events.map { it.group }.distinct().take(4) }
        parent.addView(into, part(R.layout.widget_weekdays))
        for (week in 0 until weeks) parent.addView(into, part(R.layout.widget_grid).apply {
            for (weekday in 0..6) {
                val date = start.plusDays(week * 7L + weekday)
                val today = date == day.today
                addView(R.id.grid, part(if (today) R.layout.widget_day_today else R.layout.widget_day).apply {
                    setTextViewText(R.id.title, date.dayOfMonth.toString())
                    if (date.month != first.month) setTextColor(R.id.title, context.getColor(R.color.faint))
                    val mine = dots[date].orEmpty()
                    for (group in mine) addView(R.id.dots, part(R.layout.widget_day_dot).apply { setImageViewResource(R.id.dot, groupDot(group)) })
                    val spoken = "${date.dayOfMonth} de ${date.month.getDisplayName(TextStyle.FULL, PORTUGUESE)}"
                    setContentDescription(R.id.day, listOfNotNull("Hoje,".takeIf { today }, spoken, "com datas marcadas".takeIf { mine.isNotEmpty() }).joinToString(" "))
                    setOnClickPendingIntent(R.id.day, openIntent(context, "calendar", date.toString()))
                })
            }
        })
    }
}

/** Marca leitura e oração sem abrir o app. A página grava na conta quando estiver aberta. */
class MarkReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val store = Store(context)
        val id = intent.getStringExtra("id").orEmpty()
        val key = intent.getStringExtra("key").orEmpty()
        when (intent.action) {
            READ -> store.markRead(id, intent.getBooleanExtra("book", false), key)
            UNDO -> store.undoRead(id, key)
            PRAY -> store.markPrayer(intent.getStringArrayExtra("ids").orEmpty().toList(), intent.getBooleanExtra("on", true))
        }
        TeleiosWidget.updateAll(context)
        MainActivity.live.get()?.sendMarksSoon()
    }

    companion object {
        private const val READ = "read"
        private const val UNDO = "undo"
        private const val PRAY = "pray"

        private fun pending(context: Context, action: String, id: String, fill: Intent.() -> Unit): PendingIntent = PendingIntent.getBroadcast(
            context, 0, Intent(context, MarkReceiver::class.java).setAction(action).setData(Uri.fromParts("teleios-mark", id, null)).apply(fill),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        fun read(context: Context, reading: Reading) = pending(context, READ, reading.id + "/" + reading.next!!.key) { putExtra("id", reading.id).putExtra("book", reading.book).putExtra("key", reading.next.key) }
        fun undoRead(context: Context, id: String, key: String) = pending(context, UNDO, "$id/$key") { putExtra("id", id).putExtra("key", key) }
        fun pray(context: Context, prayer: Prayer) = pending(context, PRAY, prayer.ids.joinToString("/")) { putExtra("ids", prayer.ids.toTypedArray()).putExtra("on", !prayer.done) }
    }
}
