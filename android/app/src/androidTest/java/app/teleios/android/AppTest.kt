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
        var sound = ""
        runCatching { waitFor("som", 25) { sound = js("localStorage.getItem('teleios-startup-sound-last')"); sound == "\"played\"" } }
        assertEquals("som da abertura sem toque", "\"played\"", sound)
        waitFor("resumo do dia") { Store(context).snapshot != null }
        val day = Store(context).day()
        assertEquals("Mateus 13", day.readings.first().title)
        assertEquals(4, day.prayers.count { !it.done })
        assertEquals("Amanhã", day.sermons.first().countdown)
        assertTrue("versículo do dia", day.verse!!.text.isNotEmpty())
        assertTrue("atalhos", day.shortcuts.isNotEmpty())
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

    /** Marca nos widgets com o app fechado; ao abrir, a página grava na conta e o app esquece as marcas. */
    @Test fun marcasDoWidgetChegamNaPagina() {
        val store = Store(context)
        store.saveSnapshot(null)
        open()
        waitFor("resumo do dia") { store.snapshot != null }
        val reading = store.day().readings.first()
        val prayer = store.day().prayers.first { !it.done }
        scenario!!.close()
        MarkReceiver.read(context, reading).send()
        MarkReceiver.pray(context, prayer).send()
        waitFor("marcas guardadas", 10) { store.marks.size == 2 }
        assertEquals("Mateus 14", store.day().readings.first().title)
        assertTrue(store.day().prayers.first { it.ids == prayer.ids }.done)
        open()
        waitFor("a página confirma") { store.marks.isEmpty() }
        assertEquals("true", js("JSON.parse(localStorage.getItem('canvas-biblico-reading-plans-v1'))[0].completed.includes('Mt:13')"))
        assertEquals("true", js("JSON.parse(localStorage.getItem('canvas-biblico-prayer-items-v1')).some(item=>item.id==='${prayer.ids.first()}'&&item.cycleDone)"))
        waitFor("resumo novo") { store.day().readings.first().title == "Mateus 14" }
    }

    private fun sample(today: LocalDate, read: Int = 12, date: LocalDate = today) = JSONObject("""{"version":2,"date":"$date","chaptersRead":$read,
        "readings":[{"id":"p1","kind":"plan","title":"Evangelhos","read":12,"total":89,"pace":"2 caps./dia (39 dias)","canMark":true,"next":[{"key":"Mt:13","label":"Mateus 13"},{"key":"Mt:14","label":"Mateus 14"}]},
            {"id":"b1","kind":"book","title":"O peregrino","read":4,"total":12,"pace":"um capítulo a cada 2 dias","canMark":true,"next":[{"key":"5","label":"Capítulo 5"}]}],
        "prayer":{"streak":6,"last":"${date.minusDays(1)}","days":{"$date":[
            {"ids":["i1"],"title":"Ana","detail":"Entrevista de emprego · Saúde da mãe","done":false},{"ids":["i2"],"title":"Bruno","detail":"","done":true},
            {"ids":["i3"],"title":"Clara","detail":"Casamento em março","done":false},{"ids":["i4"],"title":"Davi","detail":"","done":false},{"ids":["r5"],"title":"Liderança","detail":"Igreja","done":false}]}},
        "sermons":[{"id":"s1","title":"A graça que ensina","date":"${today.plusDays(1)}","lesson":false,"place":"Igreja Exemplo"},{"id":"s2","title":"Tiago: fé e obras","date":"${today.plusDays(4)}","lesson":true,"place":"Escola bíblica"}],
        "shortcuts":[{"id":"auto:recent-passage","type":"passage","kicker":"Última passagem","title":"Romanos 8","meta":"NVI"},{"id":"auto:recent-sermon","type":"sermon","kicker":"Último sermão","title":"A graça que ensina","meta":""},
            {"id":"auto:recent-notebook","type":"notebook","kicker":"Última anotação","title":"Efésios 2","meta":""},{"id":"auto:recent-book","type":"book","kicker":"Último livro","title":"O peregrino","meta":""}],
        "calendar":{"on":true,"events":[{"id":"answered:r9","group":"prayer","kind":"Oração respondida","date":"${today.minusDays(3)}","title":"Viagem do Otávio","detail":"","done":false,"planned":false,"deadline":false},
            {"id":"due:r8","group":"prayer","kind":"Prazo de oração","date":"${today.minusDays(2)}","title":"Prova da Clara","detail":"","done":false,"planned":true,"deadline":true},
            {"id":"goal:b1","group":"books","kind":"Meta de leitura","date":"$today","title":"O peregrino","detail":"4 de 12 capítulos","done":false,"planned":true,"deadline":true},
            {"id":"sermon:s1","group":"sermons","kind":"Pregação","date":"${today.plusDays(1)}","title":"A graça que ensina","detail":"Igreja Exemplo","done":false,"planned":true,"deadline":false},
            {"id":"lesson:s2","group":"sermons","kind":"Aula","date":"${today.plusDays(4)}","title":"Tiago: fé e obras","detail":"Escola bíblica","done":false,"planned":true,"deadline":false},
            {"id":"plan:p1","group":"plans","kind":"Prazo do plano","date":"${today.plusDays(9)}","title":"Evangelhos","detail":"12 de 89 capítulos","done":false,"planned":true,"deadline":true}]},
        "verses":{"$today":{"text":"Lâmpada para os meus pés é a tua palavra e luz, para o meu caminho.","ref":"Salmos 119.105","version":""}}}""")

    @Test fun marcasContamSemAbrirOApp() {
        val today = LocalDate.now()
        val store = Store(context)
        store.saveSnapshot(null)
        store.saveSnapshot(sample(today))
        assertEquals(6, store.day().streak)
        store.markRead("p1", false, "Mt:13")
        store.markRead("p1", false, "Mt:13")
        assertEquals("tocar duas vezes conta uma", 1, store.marks.size)
        assertEquals(listOf("Mateus 14", 13, "Mateus 13"), store.day().readings.first().let { listOf(it.title, it.read, it.justRead!!.label) })
        assertTrue(store.readToday())
        store.markPrayer(listOf("i1"), true)
        assertEquals(7, store.day().streak)
        assertEquals(2, store.day().prayed)
        store.markPrayer(listOf("i1"), false)
        assertEquals(1, store.day().prayed)
        store.markPrayer(listOf("i2"), false)
        assertEquals("desmarca o que já estava orado", 0, store.day().prayed)
        store.undoRead("p1", "Mt:13")
        assertEquals("Mateus 13", store.day().readings.first().title)
        assertEquals("a sequência acaba sem orar", 0, store.day(today.plusDays(2)).streak)
        store.saveSnapshot(null)
        assertTrue("sair da conta apaga as marcas", store.marks.isEmpty())
    }

    @Test fun lembretesSoQuandoHaOQueAvisar() {
        val today = LocalDate.now()
        val store = Store(context)
        store.saveSnapshot(null)
        assertNull(Reminders.message(store, "reading"))
        store.saveSnapshot(sample(today))
        assertEquals("Leitura de hoje: Mateus 13", Reminders.message(store, "reading")!!.title)
        assertEquals("Ana, Clara e mais 2 (1 de 5 orados)", Reminders.message(store, "prayer")!!.text)
        assertEquals("Pregação amanhã: A graça que ensina", Reminders.message(store, "sermon")!!.title)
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
        fun draw(name: String, widget: TeleiosWidget, day: Day, size: Size = widget.usual, night: Boolean = false) {
            val themed = context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply {
                uiMode = (uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK.inv()) or if (night) android.content.res.Configuration.UI_MODE_NIGHT_YES else android.content.res.Configuration.UI_MODE_NIGHT_NO
            })
            instrumentation.runOnMainSync {
                val view: View = widget.build(themed, day, size).apply(themed, FrameLayout(themed))
                val w = (size.width * density).toInt(); val h = (size.height * density).toInt()
                view.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
                view.layout(0, 0, w, h)
                save(name, Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).also { view.draw(android.graphics.Canvas(it)) })
            }
        }
        val day = Day(sample(LocalDate.now()))
        val names = listOf("hoje", "leitura", "oracao", "pregacoes", "atalhos", "acoes", "versiculo", "calendario")
        TeleiosWidget.all.zip(names).forEach { (widget, name) ->
            draw("widget-$name-claro", widget, day)
            draw("widget-$name-escuro", widget, day, night = true)
            draw("widget-$name-pequeno", widget, day, Size(160, 74))
            draw("widget-$name-grande", widget, day, Size(400, 340))
            draw("widget-$name-vazio", widget, Day(null))
        }
    }

    @Test fun baixaArquivoGeradoPelaPagina() {
        open()
        val name = "teleios-teste-${System.currentTimeMillis()}.json"
        js("(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['{\"ok\":\"ação\"}'],{type:'application/json'}));a.download='$name';a.click()})()")
        val file = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), name)
        waitFor("arquivo em Downloads", 15) { file.exists() && file.readText() == "{\"ok\":\"ação\"}" }
    }
}
