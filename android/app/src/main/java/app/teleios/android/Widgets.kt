package app.teleios.android

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews

fun openIntent(context: Context, target: String, id: String = ""): PendingIntent {
    val intent = Intent(context, MainActivity::class.java)
        // O endereço diferencia um PendingIntent do outro; quem lê são os extras.
        .setData(Uri.fromParts("teleios-open", "$target/$id", null))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        .putExtra(MainActivity.EXTRA_TARGET, target)
        .putExtra(MainActivity.EXTRA_ID, id)
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
}

abstract class TeleiosWidget : AppWidgetProvider() {
    abstract fun build(context: Context, day: Day): RemoteViews

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val views = build(context, Day(Store(context).snapshot))
        for (id in ids) manager.updateAppWidget(id, views)
        Reminders.schedule(context)
    }

    protected fun single(context: Context, kicker: String, line: Line) = RemoteViews(context.packageName, R.layout.widget_single).apply {
        setTextViewText(R.id.kicker, listOf(kicker, line.short.takeIf { line.percent == null }.orEmpty()).filter { it.isNotEmpty() }.joinToString(" · "))
        setTextViewText(R.id.title, line.title)
        setTextViewText(R.id.meta, line.meta)
        setViewVisibility(R.id.progress, if (line.percent == null) View.GONE else View.VISIBLE)
        setProgressBar(R.id.progress, 100, line.percent ?: 0, false)
        setOnClickPendingIntent(R.id.card, openIntent(context, line.target, line.id))
    }

    companion object {
        private val all = listOf(TodayWidget(), ReadingWidget(), PrayerWidget(), SermonWidget())

        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val day = Day(Store(context).snapshot)
            for (widget in all) {
                val name = ComponentName(context, widget.javaClass)
                if (manager.getAppWidgetIds(name).isNotEmpty()) manager.updateAppWidget(name, widget.build(context, day))
            }
        }
    }
}

class TodayWidget : TeleiosWidget() {
    override fun build(context: Context, day: Day) = RemoteViews(context.packageName, R.layout.widget_today).apply {
        fun row(card: Int, kicker: Int, title: Int, short: Int, label: String, line: Line) {
            setTextViewText(kicker, label)
            setTextViewText(title, line.title)
            setTextViewText(short, line.short)
            setOnClickPendingIntent(card, openIntent(context, line.target, line.id))
        }
        row(R.id.reading, R.id.reading_kicker, R.id.reading_title, R.id.reading_short, "Leitura", day.reading)
        row(R.id.prayer, R.id.prayer_kicker, R.id.prayer_title, R.id.prayer_short, "Oração", day.prayer)
        row(R.id.sermon, R.id.sermon_kicker, R.id.sermon_title, R.id.sermon_short, day.sermonKicker, day.sermon)
    }
}

class ReadingWidget : TeleiosWidget() {
    override fun build(context: Context, day: Day) = single(context, "Leitura", day.reading)
}

class PrayerWidget : TeleiosWidget() {
    override fun build(context: Context, day: Day) = single(context, "Oração", day.prayer)
}

class SermonWidget : TeleiosWidget() {
    override fun build(context: Context, day: Day) = single(context, day.sermonKicker, day.sermon)
}
