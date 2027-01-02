package app.teleios.android

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.Settings
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.lang.ref.WeakReference

class MainActivity : ComponentActivity() {
    private val base: Uri = Uri.parse(BuildConfig.BASE_URL)
    private val origin = "${base.scheme}://${base.encodedAuthority}"
    private lateinit var root: FrameLayout
    private lateinit var errorView: View
    lateinit var web: WebView
        private set
    lateinit var ink: InkOverlayView
        private set
    private val store by lazy { Store(this) }
    private val downloads by lazy { Downloads(this) }

    private var page: JavaScriptReplyProxy? = null
    private var pageReady = false
    private var pendingOpen: JSONObject? = null
    private var pendingAuth: String? = null
    private var penErasing = false
    private var fullscreen: View? = null
    private var fullscreenDone: WebChromeClient.CustomViewCallback? = null
    private var chosen: ValueCallback<Array<Uri>>? = null

    private val chooseFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        val clip = data?.clipData
        val uris = when {
            result.resultCode != RESULT_OK -> null
            clip != null -> Array(clip.itemCount) { clip.getItemAt(it).uri }
            else -> data?.data?.let { arrayOf(it) }
        }
        chosen?.onReceiveValue(uris)
        chosen = null
    }
    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { sendState() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        root = FrameLayout(this)
        ink = InkOverlayView(this)
        errorView = layoutInflater.inflate(R.layout.offline, root, false).apply {
            visibility = View.GONE
            findViewById<View>(R.id.retry).setOnClickListener { visibility = View.GONE; web.reload() }
        }
        applyTheme(store.dark)
        setContentView(root)
        if (!createWeb()) return
        // A página ocupa a área entre as barras do sistema e sobe com o teclado.
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val space = if (fullscreen != null) androidx.core.graphics.Insets.NONE
            else insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            view.setPadding(space.left, space.top, space.right, space.bottom)
            WindowInsetsCompat.CONSUMED
        }
        onBackPressedDispatcher.addCallback(this) {
            when {
                fullscreen != null -> leaveFullscreen()
                web.canGoBack() -> web.goBack()
                else -> moveTaskToBack(true)
            }
        }
        live = WeakReference(this)
        readIntent(intent)
        web.loadUrl(BuildConfig.BASE_URL)
        createShortcuts()
        Reminders.schedule(this)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        readIntent(intent)
        // As marcas vão antes, para o widget abrir já no capítulo certo.
        sendMarks()
        flush()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
        // A pessoa pode ter voltado das configurações de notificação.
        if (pageReady) { sendState(); sendMarks() }
    }

    override fun onDestroy() {
        if (live.get() === this) live.clear()
        pageReady = false
        root.removeAllViews()
        web.destroy()
        super.onDestroy()
    }

    private fun readIntent(intent: Intent) {
        val data = intent.data
        if (data?.scheme == "teleios" && data.host == "auth") pendingAuth = "?" + data.encodedQuery.orEmpty()
        intent.getStringExtra(EXTRA_TARGET)?.let { pendingOpen = JSONObject().put("target", it).put("id", intent.getStringExtra(EXTRA_ID).orEmpty()) }
        // Ao recriar a tela, o mesmo pedido não pode valer de novo.
        intent.removeExtra(EXTRA_TARGET)
        intent.data = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWeb(): Boolean {
        web = WebView(this)
        root.addView(web, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        root.addView(ink, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        root.addView(errorView)
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            Toast.makeText(this, "Atualize o Android System WebView e o Chrome para usar o Téleios.", Toast.LENGTH_LONG).show()
            finish()
            return false
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web.setBackgroundColor(Color.TRANSPARENT)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            // O som da abertura toca junto com o broto, sem esperar um toque.
            mediaPlaybackRequiresUserGesture = false
            setSupportMultipleWindows(true)
            textZoom = 100
            allowFileAccess = false
            allowContentAccess = false
            userAgentString += " TeleiosAndroid/${BuildConfig.VERSION_NAME}"
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)
        WebViewCompat.addWebMessageListener(web, "TeleiosAndroid", setOf(origin)) { _, message, _, isMainFrame, reply ->
            if (!isMainFrame) return@addWebMessageListener
            page = reply
            runCatching { JSONObject(message.data.orEmpty()) }.getOrNull()?.let(::receive)
        }
        WebViewCompat.addDocumentStartJavaScript(web, assets.open("shim.js").bufferedReader().use { it.readText() }, setOf(origin))
        web.webViewClient = Client()
        web.webChromeClient = Chrome()
        return true
    }

    // --- Conversa com a página (android-app.js e shim.js) ---

    private fun send(type: String, data: JSONObject = JSONObject()) {
        page?.let { runCatching { it.postMessage(data.put("type", type).toString()) } }
    }

    private fun receive(message: JSONObject) {
        when (message.text("type")) {
            "auth-ready" -> { authReady = true; flush() }
            "auth" -> openAuth(message.text("url"))
            "ready" -> { pageReady = true; sendState(); sendMarks(); flush() }
            "marks-done" -> {
                val ids = message.optJSONArray("ids")
                store.forgetMarks((0 until (ids?.length() ?: 0)).map { ids!!.optString(it) }.toSet())
                TeleiosWidget.updateAll(this)
            }
            "opened" -> if (pendingOpen?.text("target") == message.text("target")) pendingOpen = null
            "snapshot" -> { store.saveSnapshot(message.optJSONObject("snapshot")); TeleiosWidget.updateAll(this) }
            "reminders" -> {
                store.reminders = message.optJSONArray("reminders") ?: JSONArray()
                Reminders.schedule(this)
                val list = store.reminders
                val any = (0 until list.length()).any { list.optJSONObject(it)?.optBoolean("on") == true }
                if (any && !Reminders.allowed(this) && Build.VERSION.SDK_INT >= 33) askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS) else sendState()
            }
            "notification-settings" -> start(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            "ink" -> ink.setStyle(message)
            "theme" -> { store.dark = message.optBoolean("dark"); applyTheme(store.dark) }
            "keep-awake" -> if (message.optBoolean("on")) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            "share" -> start(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, message.text("title")).putExtra(Intent.EXTRA_TEXT, message.text("text")), null))
            "print" -> message.text("title").ifEmpty { "Téleios" }.let { getSystemService(PrintManager::class.java).print(it, web.createPrintDocumentAdapter(it), PrintAttributes.Builder().build()) }
            "download" -> downloads.receive(message)
            "download-failed" -> Toast.makeText(this, "Não foi possível salvar o arquivo.", Toast.LENGTH_LONG).show()
        }
    }

    private var authReady = false

    private fun flush() {
        if (authReady) pendingAuth?.let { send("auth", JSONObject().put("search", it)); pendingAuth = null }
        // O pedido só é esquecido quando a página confirma ("opened"), porque ela pode recarregar no meio.
        if (pageReady) pendingOpen?.let { send("open", JSONObject(it.toString())) }
    }

    /** O que foi marcado nos widgets; a página confirma com "marks-done". */
    fun sendMarks() {
        if (pageReady && store.marks.isNotEmpty()) send("marks", JSONObject().put("marks", JSONArray(store.marks)))
    }

    private val marksLater = Runnable { sendMarks() }

    /** Espera um pouco: até lá, dá para desfazer no próprio widget. */
    fun sendMarksSoon() {
        root.removeCallbacks(marksLater)
        root.postDelayed(marksLater, 20_000)
    }

    private fun sendState() = send("state", JSONObject().put("reminders", store.reminders).put("notifications", Reminders.allowed(this)).put("version", BuildConfig.VERSION_NAME))

    /** O Google só aceita login em um navegador de verdade. */
    private fun openAuth(url: String) {
        val uri = Uri.parse(url)
        if (uri.scheme != "https" || uri.host?.endsWith(".supabase.co") != true) return
        openTab(uri)
    }

    private fun openTab(uri: Uri) {
        try { CustomTabsIntent.Builder().build().launchUrl(this, uri) } catch (_: ActivityNotFoundException) { start(Intent(Intent.ACTION_VIEW, uri)) }
    }

    private fun openExternal(uri: Uri) {
        when (uri.scheme) {
            "https", "http" -> start(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE))
            "mailto", "tel", "sms", "geo", "market", "whatsapp" -> start(Intent(Intent.ACTION_VIEW, uri))
        }
    }

    private fun start(intent: Intent) {
        try { startActivity(intent) } catch (_: ActivityNotFoundException) { Toast.makeText(this, "Nenhum app deste aparelho abre isso.", Toast.LENGTH_SHORT).show() }
    }

    // --- S Pen ---

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (!PenInput.isPen(event)) return super.dispatchTouchEvent(event)
        val plain = PenInput.plain(event)
        val erase = PenInput.wantsEraser(event)
        val start = plain.actionMasked == MotionEvent.ACTION_DOWN
        // O aviso sai antes do toque; se chegar um instante depois, a página troca o começo do traço por borracha.
        setPenErasing(erase, repeat = start && erase)
        if (start) web.requestUnbufferedDispatch(plain)
        val local = MotionEvent.obtain(plain).apply { offsetLocation(-root.paddingLeft.toFloat(), -root.paddingTop.toFloat()) }
        ink.onPen(local, erase)
        local.recycle()
        return super.dispatchTouchEvent(plain).also { if (plain !== event) plain.recycle() }
    }

    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
        if (PenInput.isPen(event) && event.actionMasked in HOVER) setPenErasing(event.actionMasked != MotionEvent.ACTION_HOVER_EXIT && PenInput.wantsEraser(event))
        return super.dispatchGenericMotionEvent(event)
    }

    private fun setPenErasing(on: Boolean, repeat: Boolean = false) {
        if (on == penErasing && !repeat) return
        penErasing = on
        send("pen", JSONObject().put("erase", on))
    }

    // --- Aparência ---

    private fun applyTheme(dark: Boolean) {
        val color = if (dark) 0xFF191919.toInt() else 0xFFF5F6F3.toInt()
        window.setBackgroundDrawable(ColorDrawable(color))
        root.setBackgroundColor(color)
        errorView.setBackgroundColor(color)
        WindowCompat.getInsetsController(window, root).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    private fun createShortcuts() {
        val icon = IconCompat.createWithResource(this, R.mipmap.ic_launcher)
        val list = listOf(Triple("read", "Continuar a leitura", "plans"), Triple("prayer", "Orar agora", "pray-now"), Triple("new-sermon", "Novo sermão", "new-sermon"))
        runCatching {
            ShortcutManagerCompat.setDynamicShortcuts(this, list.map { (id, label, target) ->
                ShortcutInfoCompat.Builder(this, id).setShortLabel(label).setIcon(icon)
                    .setIntent(Intent(this, MainActivity::class.java).setAction(Intent.ACTION_VIEW).putExtra(EXTRA_TARGET, target)).build()
            })
        }
    }

    private fun leaveFullscreen() {
        val view = fullscreen ?: return
        fullscreen = null
        root.removeView(view)
        web.visibility = View.VISIBLE
        WindowCompat.getInsetsController(window, root).show(WindowInsetsCompat.Type.systemBars())
        ViewCompat.requestApplyInsets(root)
        fullscreenDone?.onCustomViewHidden()
        fullscreenDone = null
    }

    private inner class Client : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            if (isBlockedHost(request.url.host)) {
                return WebResourceResponse("text/plain", "UTF-8", 204, "No Content", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
            return super.shouldInterceptRequest(view, request)
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (!request.isForMainFrame) return isBlockedHost(request.url.host)
            val url = request.url
            if ("${url.scheme}://${url.encodedAuthority}" == origin && url.path.orEmpty().startsWith(base.path.orEmpty())) return false
            openExternal(url)
            return true
        }

        override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
            pageReady = false
            authReady = false
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) errorView.visibility = View.VISIBLE
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate()
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, result: Message): Boolean {
            if (!isUserGesture) return false
            // Links que abririam outra janela vão para o navegador.
            val probe = WebView(view.context)
            probe.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(child: WebView, request: WebResourceRequest): Boolean {
                    openExternal(request.url)
                    child.post { child.destroy() }
                    return true
                }
            }
            (result.obj as WebView.WebViewTransport).webView = probe
            result.sendToTarget()
            return true
        }

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            chosen?.onReceiveValue(null)
            chosen = callback
            val types = params.acceptTypes.orEmpty().filter { it.isNotBlank() }
            val intent = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(if (types.isNotEmpty() && types.all { it.startsWith("image/") }) "image/*" else "*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
            return try { chooseFile.launch(intent); true } catch (_: ActivityNotFoundException) { chosen = null; false }
        }

        override fun onShowCustomView(view: View, callback: CustomViewCallback) {
            leaveFullscreen()
            fullscreen = view
            fullscreenDone = callback
            root.addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            web.visibility = View.INVISIBLE
            WindowCompat.getInsetsController(window, root).apply {
                systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                hide(WindowInsetsCompat.Type.systemBars())
            }
            ViewCompat.requestApplyInsets(root)
        }

        override fun onHideCustomView() = leaveFullscreen()
    }

    companion object {
        /** O app aberto em segundo plano grava na hora o que for marcado nos widgets. */
        var live = WeakReference<MainActivity>(null)
            private set
        const val EXTRA_TARGET = "target"
        const val EXTRA_ID = "id"
        private val HOVER = setOf(MotionEvent.ACTION_HOVER_ENTER, MotionEvent.ACTION_HOVER_MOVE, MotionEvent.ACTION_HOVER_EXIT)
        private val BLOCKED_HOSTS = setOf(
            "googlesyndication.com",
            "doubleclick.net",
            "googleadservices.com",
            "adservice.google.com",
            "2mdn.net",
            "google-analytics.com",
            "googletagmanager.com",
            "scorecardresearch.com",
        )

        private fun isBlockedHost(host: String?): Boolean {
            val h = host ?: return false
            return BLOCKED_HOSTS.any { h.equals(it, ignoreCase = true) || h.endsWith(".$it", ignoreCase = true) }
        }
    }
}
