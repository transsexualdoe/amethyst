package app.amethyst.player

import android.annotation.SuppressLint
import android.content.Context
import android.content.MutableContextWrapper
import android.net.Uri
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewCompat
import org.json.JSONObject
import java.util.Locale

/**
 * Everything the listener sees, and the library behind it. It outlives the
 * window, because it also decides which song comes next.
 */
class Page private constructor(private val app: Context) {
    private val wrapper = MutableContextWrapper(app)
    val view = PageView(wrapper)
    private val files = PageFiles(app, this)
    private val host = Host(app, this)
    private var insets = 0f to 0f
    var activity: MainActivity? = null
        private set

    init {
        prepare()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun prepare() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        view.apply {
            setBackgroundColor(app.getColor(R.color.canvas))
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            // Android may not end it to save memory while it is out of sight.
            setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                textZoom = 100
            }
            webViewClient = Client()
        }
        WebViewCompat.addWebMessageListener(view, "amethystHost", setOf(ORIGIN)) { _, message, _, isMainFrame, reply ->
            if (isMainFrame) message.data?.let { host.receive(it, reply) }
        }
        view.loadUrl("$ORIGIN/")
    }

    fun attach(activity: MainActivity, frame: FrameLayout) {
        (view.parent as? ViewGroup)?.removeView(view)
        this.activity = activity
        wrapper.baseContext = activity
        frame.addView(view, MATCH_PARENT, MATCH_PARENT)
        Playback.get(app).connect()
    }

    fun detach(activity: MainActivity) {
        if (this.activity !== activity) return
        (view.parent as? ViewGroup)?.removeView(view)
        this.activity = null
        wrapper.baseContext = app
    }

    /** In pixels of the screen. The page gets them in its own. */
    fun setInsets(top: Int, bottom: Int) {
        val density = app.resources.displayMetrics.density
        insets = top / density to bottom / density
        sendInsets()
    }

    fun sendInsets() {
        val (top, bottom) = insets
        run(String.format(Locale.ROOT, "document.documentElement?.setAttribute('style', '--inset-top: %.2fpx; --inset-bottom: %.2fpx')", top, bottom))
    }

    fun goBack(answer: (Boolean) -> Unit) = run("window.amethystPhone?.back() ?? false") { answer(it == "true") }

    fun save() = run("window.amethystPhone?.save()")

    /** Asks for the file with the cover of a song. The answer comes on the main thread. */
    fun findCover(id: String, answer: (JSONObject?) -> Unit) =
        run("window.amethystPhone?.coverOf(${JSONObject.quote(id)}) ?? null") {
            answer(if (it == null || it == "null") null else JSONObject(it))
        }

    /** The picture behind an address of the page. Not for the main thread. */
    fun cover(url: Uri): ByteArray? = files.answer(url).takeIf { it.statusCode == 200 }?.data?.use { it.readBytes() }

    /** Tells the page that something happened. */
    fun emit(event: String, value: Any) {
        view.wake()
        host.emit(event, value)
    }

    private fun run(script: String, answer: ((String?) -> Unit)? = null) {
        view.wake()
        view.evaluateJavascript(script, answer)
    }

    private inner class Client : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            if (isOwn(request.url)) files.answer(request.url) else null

        /** The page never leaves the app. */
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = !isOwn(request.url)

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            Playback.get(app).unload()
            val window = activity
            window?.let(::detach)
            view.destroy()
            if (current === this@Page) current = null
            window?.showPage()
            return true
        }
    }

    companion object {
        const val ORIGIN = "https://amethyst.localhost"

        // It only holds a window while that is open.
        @SuppressLint("StaticFieldLeak")
        private var current: Page? = null

        fun get(app: Context): Page = current ?: Page(app).also { current = it }

        /** The page, if there is one. */
        fun orNull(): Page? = current

        private fun isOwn(url: Uri) = "${url.scheme}://${url.host}" == ORIGIN
    }
}
