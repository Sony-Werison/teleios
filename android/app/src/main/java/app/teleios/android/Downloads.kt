package app.teleios.android

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.provider.MediaStore
import android.util.Base64
import android.widget.Toast
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/** Recebe em partes o arquivo gerado pela página e grava em Downloads. */
class Downloads(private val context: Context) {
    private val worker = Executors.newSingleThreadExecutor()
    private var current = ""

    fun receive(message: JSONObject) = worker.execute {
        val file = File(context.cacheDir, "download.part")
        val error = runCatching {
            val id = message.text("id")
            if (id != current) { current = id; file.delete() }
            file.appendBytes(Base64.decode(message.text("data"), Base64.DEFAULT))
            if (!message.optBoolean("last")) return@execute
            save(file, message.text("name").replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "-").trimStart('.').ifEmpty { "teleios" }, message.text("mime"))
        }.exceptionOrNull()
        current = ""
        file.delete()
        notify(error)
    }

    private fun notify(error: Throwable?) = Handler(context.mainLooper).post {
        Toast.makeText(context, if (error == null) "Salvo em Downloads." else "Não foi possível salvar o arquivo.", Toast.LENGTH_LONG).show()
    }

    private fun save(file: File, name: String, mime: String) {
        val resolver = context.contentResolver
        if (Build.VERSION.SDK_INT < 29) {
            val folder = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS).apply { mkdirs() }
            file.copyTo(File(folder, name), overwrite = true)
            return
        }
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            if (mime.isNotEmpty()) put(MediaStore.Downloads.MIME_TYPE, mime)
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = checkNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values))
        checkNotNull(resolver.openOutputStream(uri)).use { output -> file.inputStream().use { it.copyTo(output) } }
        resolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
    }
}
