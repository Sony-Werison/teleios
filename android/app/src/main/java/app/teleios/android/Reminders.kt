package app.teleios.android

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

object Reminders {
    private const val CHANNEL = "lembretes"
    private const val MIDNIGHT = "midnight"
    val ids = listOf("reading", "prayer", "sermon")

    fun nextTime(time: LocalTime, now: LocalDateTime): LocalDateTime =
        now.toLocalDate().atTime(time).let { if (it.isAfter(now)) it else it.plusDays(1) }

    fun schedule(context: Context) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val list = Store(context).reminders
        val saved = (0 until list.length()).mapNotNull { list.optJSONObject(it) }.associateBy { it.text("id") }
        val now = LocalDateTime.now()
        for (id in ids) {
            val item = saved[id]?.takeIf { it.optBoolean("on") }
            val time = item?.let { runCatching { LocalTime.parse(it.text("time")) }.getOrNull() }
            if (time == null) alarms.cancel(pending(context, id)) else set(alarms, pending(context, id), nextTime(time, now), exact = true)
        }
        // Vira o dia nos widgets.
        set(alarms, pending(context, MIDNIGHT), nextTime(LocalTime.of(0, 1), now), exact = false)
    }

    private fun set(alarms: AlarmManager, intent: PendingIntent, at: LocalDateTime, exact: Boolean) {
        val millis = at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        if (exact && (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms())) {
            alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, intent)
        } else {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, millis, intent)
        }
    }

    private fun pending(context: Context, id: String): PendingIntent = PendingIntent.getBroadcast(
        context, 0, Intent(context, AlarmReceiver::class.java).setAction(id),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    fun allowed(context: Context): Boolean = NotificationManagerCompat.from(context).areNotificationsEnabled() &&
        (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)

    data class Notice(val title: String, val text: String, val target: String, val id: String = "")

    /** O aviso de um lembrete, ou null quando não há o que avisar. */
    fun message(store: Store, id: String, today: LocalDate = LocalDate.now()): Notice? {
        val day = store.day(today)
        return when (id) {
            "reading" -> day.readings.firstOrNull { it.next != null }?.takeIf { !store.readToday(today) }
                ?.let { Notice("Leitura de hoje: ${it.title}", listOf(it.name, it.progress).filter(String::isNotEmpty).joinToString(" · "), it.target, it.id) }
            "prayer" -> day.prayers.filter { !it.done }.takeIf { it.isNotEmpty() }
                ?.let { Notice("Hora de orar", "${joinNames(it.map(Prayer::title))} (${day.prayed} de ${day.prayers.size} orados)", "prayer") }
            "sermon" -> day.sermons.filter { it.date == today.plusDays(1) }.takeIf { it.isNotEmpty() }?.let { list ->
                val first = list.first()
                Notice("${if (first.lesson) "Aula" else "Pregação"} amanhã: ${first.title}", if (list.size > 1) "E mais ${list.size - 1} na mesma data" else first.place, "sermon", first.id)
            }
            else -> null
        }
    }

    fun fire(context: Context, id: String) {
        val (title, text, target, item) = message(Store(context), id) ?: return
        if (!allowed(context)) return
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Lembretes", NotificationManager.IMPORTANCE_DEFAULT))
        manager.notify(ids.indexOf(id), NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_sprout)
            .setColor(context.getColor(R.color.sprout))
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(openIntent(context, target, item))
            .setAutoCancel(true)
            .build())
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        intent.action?.takeIf { it in Reminders.ids }?.let { Reminders.fire(context, it) }
        TeleiosWidget.updateAll(context)
        Reminders.schedule(context)
    }
}

/** Alarmes somem ao reiniciar e ao atualizar o app; hora e fuso novos mudam o horário deles. */
class SystemReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        TeleiosWidget.updateAll(context)
        Reminders.schedule(context)
    }
}
