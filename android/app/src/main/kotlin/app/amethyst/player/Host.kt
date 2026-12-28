package app.amethyst.player

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.webkit.JavaScriptReplyProxy
import org.json.JSONObject
import java.io.IOException
import java.util.Locale
import java.util.concurrent.Executors

/** Does what the page asks for. The page's side of it is in `src/android/host.ts`. */
class Host(private val app: Context, private val page: Page) {
    private val main = Handler(Looper.getMainLooper())
    private val workers = Executors.newFixedThreadPool(4)
    private val storage = Storage(app)
    private val web = Web()
    private val playback = Playback.get(app)
    private var reply: JavaScriptReplyProxy? = null

    /** Messages come on the main thread. */
    fun receive(text: String, reply: JavaScriptReplyProxy) {
        this.reply = reply
        val message = JSONObject(text)
        val id = message.getInt("id")
        val method = message.getString("method")
        val params = message.getJSONObject("params")
        when (method.substringBefore('.')) {
            "fs", "http" -> workers.execute {
                val answer = answerTo(id) { onWorker(method, params) }
                main.post { send(answer) }
            }
            "music" -> findFolders(id)
            else -> send(answerTo(id) { onMain(method, params) })
        }
    }

    fun emit(event: String, value: Any) = send(JSONObject().put("event", event).put("value", value))

    private fun onWorker(method: String, params: JSONObject): Any? = when (method) {
        "fs.list" -> storage.list(params.getString("path"))
        "fs.stat" -> storage.stat(params.getString("path"))
        "fs.read" -> storage.read(params.getString("path"))
        "fs.write" -> storage.write(params.getString("path"), params.getString("text"))
        "fs.rename" -> storage.rename(params.getString("from"), params.getString("to"))
        "fs.remove" -> storage.remove(params.getString("path"))
        "http.fetch" -> web.fetch(params.getString("url"), params.getString("method"), params.getJSONObject("headers"))
        else -> throw IllegalArgumentException("Android does not know “$method”.")
    }

    private fun onMain(method: String, params: JSONObject): Any? = when (method) {
        "app.info" -> {
            // Before the page draws anything.
            page.sendInsets()
            JSONObject()
                .put("version", BuildConfig.VERSION_NAME)
                .put("data", app.filesDir.path)
                .put("country", Locale.getDefault().country)
        }
        "app.open" -> open(Intent(Intent.ACTION_VIEW, Uri.parse(params.getString("url"))))
        "app.permissions" -> open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", app.packageName, null)))
        "player.load" -> playback.load(params.getInt("seq"), params.getString("path"), params.getDouble("position"))
        "player.play" -> playback.play(params.getInt("seq"))
        "player.pause" -> playback.pause(params.getInt("seq"))
        "player.seek" -> playback.seek(params.getInt("seq"), params.getDouble("position"))
        "player.unload" -> playback.unload(params.getInt("seq"))
        "player.describe" -> playback.describe(params)
        else -> throw IllegalArgumentException("Android does not know “$method”.")
    }

    private fun findFolders(id: Int) {
        val activity = page.activity ?: return send(answerTo(id) { null })
        activity.askForMusic { isAllowed ->
            workers.execute {
                val answer = answerTo(id) { if (isAllowed) storage.musicFolders() else null }
                main.post { send(answer) }
            }
        }
    }

    private fun open(intent: Intent) {
        try {
            app.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: ActivityNotFoundException) {
            throw IOException("No app on this phone can open that.")
        }
    }

    private fun answerTo(id: Int, work: () -> Any?): JSONObject {
        val answer = JSONObject().put("id", id)
        return try {
            val value = work()
            answer.put("value", if (value == null || value == Unit) JSONObject.NULL else value)
        } catch (error: Exception) {
            answer.put("error", JSONObject().put("message", error.message ?: error.toString()).put("code", Storage.codeOf(error)))
        }
    }

    private fun send(message: JSONObject) {
        reply?.postMessage(message.toString())
    }
}
