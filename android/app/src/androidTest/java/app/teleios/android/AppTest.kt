package app.teleios.android

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.os.Environment
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.View.MeasureSpec
import android.widget.FrameLayout
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class AppTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context: Context = instrumentation.targetContext
    private val automation = instrumentation.uiAutomation
    private var scenario: ActivityScenario<MainActivity>? = null

    @Before fun clean() {
        automation.grantRuntimePermission(context.packageName, "android.permission.POST_NOTIFICATIONS")
        context.getSystemService(NotificationManager::class.java).cancelAll()
    }

    @After fun close() { scenario?.close() }

    private fun open(target: String? = null, id: String = "") {
        val intent = Intent(context, MainActivity::class.java)
        if (target != null) intent.putExtra(MainActivity.EXTRA_TARGET, target).putExtra(MainActivity.EXTRA_ID, id)
        scenario = ActivityScenario.launch(intent)
        waitFor("biblioteca aberta") { js("!document.body.matches('.auth-pending,.auth-required') && !document.getElementById('app-splash')") == "true" }
    }

    private fun js(code: String): String {
        var result = ""
        val done = CountDownLatch(1)
        scenario!!.onActivity { it.web.evaluateJavascript(code) { value -> result = value; done.countDown() } }
        assertTrue("resposta da página", done.await(10, TimeUnit.SECONDS))
        return result
    }

    private fun waitFor(what: String, seconds: Int = 40, check: () -> Boolean) {
        val end = SystemClock.uptimeMillis() + seconds * 1000
        while (SystemClock.uptimeMillis() < end) { if (runCatching(check).getOrDefault(false)) return; SystemClock.sleep(150) }
        shot("falha")
        throw AssertionError("Não aconteceu: $what. Página: " + runCatching { js("document.body?.className + ' | ' + document.body?.innerText.slice(0,300)") }.getOrNull())
    }

    private fun save(name: String, bitmap: Bitmap) {
        val folder = File(context.getExternalFilesDir(null), "shots").apply { mkdirs() }
        File(folder, "$name.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun shot(name: String): Bitmap {
        instrumentation.waitForIdleSync()
        return automation.takeScreenshot().copy(Bitmap.Config.ARGB_8888, false).also { save(name, it) }
    }

    @Test fun aberturaComSomEResumo() {
        Store(context).saveSnapshot(null)
        open()
        waitFor("som da abertura sem toque") { js("localStorage.getItem('teleios-startup-sound-last')") == "\"played\"" }
        waitFor("resumo do dia") { Store(context).snapshot != null }
        val day = Day(Store(context).snapshot)
        assertEquals("Mateus 13", day.reading.title)
        assertEquals(4, day.prayerPending)
        assertEquals("Amanhã", day.sermon.short)
        shot("inicio")
    }

    @Test fun toqueNoWidgetAbreOLugarCerto() {
        open("prayer")
        waitFor("oração") { js("document.body.classList.contains('prayer-open')") == "true" }
        shot("oracao")
        context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(MainActivity.EXTRA_TARGET, "sermon").putExtra(MainActivity.EXTRA_ID, "s1"))
        waitFor("sermão") { js("document.body.classList.contains('sermon-editor-mode')") == "true" }
        SystemClock.sleep(2000)
        assertEquals("não reabre a oração", "false", js("document.body.classList.contains('prayer-open')"))
    }

    // Eventos de caneta como os do aparelho, inclusive as ações próprias da Samsung.
    private fun pen(action: Int, x: Float, y: Float, down: Long, buttons: Int = 0, pressure: Float = 0.5f) {
        val properties = arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = MotionEvent.TOOL_TYPE_STYLUS })
        val coords = arrayOf(MotionEvent.PointerCoords().apply { this.x = x; this.y = y; this.pressure = pressure; size = 0.1f })
        val event = MotionEvent.obtain(down, SystemClock.uptimeMillis(), action, 1, properties, coords, 0, buttons, 1f, 1f, 0, 0, InputDevice.SOURCE_STYLUS or InputDevice.SOURCE_TOUCHSCREEN, 0)
        scenario!!.onActivity { it.dispatchTouchEvent(event) }
    }

    private fun stroke(from: Float, to: Float, y: Float, buttons: Int = 0, samsung: Boolean = false, during: () -> Unit = {}) {
        val start = SystemClock.uptimeMillis()
        pen(if (samsung) 211 else MotionEvent.ACTION_DOWN, from, y, start, buttons)
        for (step in 1..30) {
            SystemClock.sleep(12)
            pen(if (samsung) 213 else MotionEvent.ACTION_MOVE, from + (to - from) * step / 30, y, start, buttons)
            if (step == 20) during()
        }
        pen(if (samsung) 212 else MotionEvent.ACTION_UP, to, y, start, buttons, 0f)
        SystemClock.sleep(700)
    }

    @Test fun canetaEscreveEOBotaoApaga() {
        open()
        js("[...document.querySelectorAll('#home-screen [data-home-card=\"books\"], #home-screen .home-dock-item')].find(n=>/Estante|Livros/.test(n.textContent)).click()")
        waitFor("livro") { js("!!document.querySelector('[data-bs-open-book=\"b1\"]')") == "true" }
        js("document.querySelector('[data-bs-open-book=\"b1\"]').click()")
        waitFor("campo") { js("!!document.querySelector('[data-field-key=\"theme\"][data-bs-field-mode=\"handwriting\"]')") == "true" }
        js("document.querySelector('[data-field-key=\"theme\"][data-bs-field-mode=\"handwriting\"]').click()")
        waitFor("folha") { js("!!document.querySelector('[data-bs-inline-hw=\"theme\"] canvas')") == "true" }
        js("document.querySelector('[data-bs-inline-hw=\"theme\"] canvas').scrollIntoView({block:'center'})")
        SystemClock.sleep(800)
        val box = JSONObject(JSONArray("[" + js("(()=>{const r=document.querySelector('[data-bs-inline-hw=\"theme\"] canvas').getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top,w:r.width,h:r.height,v:innerWidth})})()") + "]").getString(0))
        var scale = 1f; var left = 0; var top = 0
        scenario!!.onActivity { scale = it.web.width / box.getDouble("v").toFloat(); val at = IntArray(2); it.web.getLocationInWindow(at); left = at[0]; top = at[1] }
        fun x(css: Double) = left + ((box.getDouble("x") + css) * scale).toFloat()
        val y = top + ((box.getDouble("y") + 40) * scale).toFloat()
        val end = minOf(260.0, box.getDouble("w") - 20)
        val count = "JSON.parse(localStorage.getItem('canvas-biblico-bookshelf-v1'))[0].summary.themeHandwriting?.strokes.length || 0"

        var ink = 0
        stroke(x(30.0), x(end), y) {
            scenario!!.onActivity { ink = it.ink.drawnFrames }
            shot("traco-no-meio")
        }
        assertEquals("escreveu", "1", js(count))
        assertTrue("a ponta apareceu na camada rápida", ink > 0)
        // Com o traço pronto, a camada rápida já saiu e o desenho da página fica no mesmo lugar.
        val image = shot("traco")
        val middle = x(30.0 + (end - 30) / 3).toInt()
        val dark = (-6..6).minOf { Color.luminance(image.getPixel(middle, y.toInt() + it)) }
        assertTrue("traço no lugar da caneta ($dark)", dark < 0.2f)

        stroke(x(60.0), x(end - 40), y, buttons = MotionEvent.BUTTON_STYLUS_PRIMARY)
        assertEquals("botão apaga", "0", js(count))
        stroke(x(30.0), x(end), y)
        assertEquals("volta a escrever", "1", js(count))
        stroke(x(60.0), x(end - 40), y, samsung = true)
        assertEquals("botão da Samsung apaga", "0", js(count))
        shot("apagado")
    }

    private fun sample(today: LocalDate, read: Int = 12, date: LocalDate = today) = JSONObject("""{"date":"$date","chaptersRead":$read,
        "plan":{"id":"p1","title":"Evangelhos","next":"Mateus 13","read":12,"total":89,"pct":13},
        "prayer":{"done":1,"total":5,"names":["Ana","Bruno","Clara","Davi"]},
        "sermons":[{"id":"s1","title":"A graça que ensina","date":"${today.plusDays(1)}","lesson":false,"meta":"amanhã · Igreja Exemplo"}]}""")

    @Test fun lembretesSoQuandoHaOQueAvisar() {
        val today = LocalDate.now()
        val store = Store(context)
        store.saveSnapshot(null)
        assertNull(Reminders.message(store, "reading"))
        store.saveSnapshot(sample(today))
        assertEquals("Leitura de hoje: Mateus 13", Reminders.message(store, "reading")!!.first)
        assertEquals("Ana, Bruno e mais 2 (1 de 5 orados)", Reminders.message(store, "prayer")!!.second)
        assertEquals("Pregação amanhã: A graça que ensina", Reminders.message(store, "sermon")!!.first)
        assertNull("nada marcado para depois de amanhã", Reminders.message(store, "sermon", today.plusDays(1)))
        assertNotNull("sem abrir o app no dia seguinte, a leitura continua valendo", Reminders.message(store, "reading", today.plusDays(1)))
        store.saveSnapshot(sample(today, read = 13))
        assertNull("já leu hoje", Reminders.message(store, "reading"))
        val now = LocalDateTime.of(2026, 1, 1, 8, 0)
        assertEquals(2, Reminders.nextTime(LocalTime.of(7, 0), now).dayOfMonth)
        assertEquals(1, Reminders.nextTime(LocalTime.of(9, 0), now).dayOfMonth)
    }

    @Test fun alarmeMostraANotificacao() {
        val store = Store(context)
        store.saveSnapshot(null)
        store.saveSnapshot(sample(LocalDate.now()))
        store.reminders = JSONArray("""[{"id":"prayer","on":true,"time":"${LocalTime.now().plusMinutes(1).toString().take(5)}"}]""")
        Reminders.schedule(context)
        val manager = context.getSystemService(NotificationManager::class.java)
        waitFor("notificação na hora marcada", 75) { manager.activeNotifications.any { it.notification.extras.getString("android.title") == "Hora de orar" } }
        automation.executeShellCommand("cmd statusbar expand-notifications").close()
        SystemClock.sleep(5000)
        shot("notificacao")
        automation.executeShellCommand("cmd statusbar collapse").close()
        store.reminders = JSONArray()
        Reminders.schedule(context)
    }

    @Test fun widgetsDesenham() {
        val density = context.resources.displayMetrics.density
        fun draw(name: String, widget: TeleiosWidget, data: JSONObject?, width: Int, height: Int, night: Boolean) {
            val themed = context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply {
                uiMode = (uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK.inv()) or if (night) android.content.res.Configuration.UI_MODE_NIGHT_YES else android.content.res.Configuration.UI_MODE_NIGHT_NO
            })
            instrumentation.runOnMainSync {
                val view: View = widget.build(themed, Day(data)).apply(themed, FrameLayout(themed))
                val w = (width * density).toInt(); val h = (height * density).toInt()
                view.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
                view.layout(0, 0, w, h)
                save(name, Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).also { view.draw(android.graphics.Canvas(it)) })
            }
        }
        val data = sample(LocalDate.now())
        for (night in listOf(false, true)) {
            val suffix = if (night) "escuro" else "claro"
            draw("widget-hoje-$suffix", TodayWidget(), data, 330, 190, night)
            draw("widget-leitura-$suffix", ReadingWidget(), data, 240, 110, night)
            draw("widget-oracao-$suffix", PrayerWidget(), data, 240, 110, night)
            draw("widget-pregacao-$suffix", SermonWidget(), data, 240, 110, night)
        }
        draw("widget-vazio", TodayWidget(), null, 330, 190, false)
    }

    @Test fun baixaArquivoGeradoPelaPagina() {
        open()
        val name = "teleios-teste-${System.currentTimeMillis()}.json"
        js("(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['{\"ok\":\"ação\"}'],{type:'application/json'}));a.download='$name';a.click()})()")
        val file = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), name)
        waitFor("arquivo em Downloads", 15) { file.exists() && file.readText() == "{\"ok\":\"ação\"}" }
    }
}
