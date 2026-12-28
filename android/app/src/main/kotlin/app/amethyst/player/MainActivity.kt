package app.amethyst.player

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/** The window. What is in it is a page, which goes on without the window while music plays. */
class MainActivity : ComponentActivity() {
    private lateinit var frame: FrameLayout
    private var page: Page? = null
    private var onAnswer: ((Boolean) -> Unit)? = null

    private val permission = registerForActivityResult(RequestPermission()) { isGranted ->
        onAnswer?.invoke(isGranted)
        onAnswer = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        super.onCreate(savedInstanceState)
        frame = FrameLayout(this)
        setContentView(frame)
        if (!isWebViewNewEnough()) return showOldWebView()

        showPage()
        ViewCompat.setOnApplyWindowInsetsListener(frame) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            // The page draws under the bars, but ends above the keyboard.
            frame.setPadding(bars.left, 0, bars.right, keyboard)
            page?.setInsets(bars.top, if (keyboard > 0) 0 else bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        onBackPressedDispatcher.addCallback(this) {
            // The music goes on, as it does with the home button.
            page?.goBack { hasGoneBack -> if (!hasGoneBack) moveTaskToBack(true) }
        }
    }

    override fun onStop() {
        super.onStop()
        page?.save()
    }

    override fun onDestroy() {
        page?.detach(this)
        super.onDestroy()
    }

    /** Also when the page before it crashed. */
    fun showPage() {
        val next = Page.get(applicationContext)
        page = next
        next.attach(this, frame)
        ViewCompat.requestApplyInsets(frame)
    }

    /** Asks for the listener's music, unless they allowed it already. */
    fun askForMusic(answer: (Boolean) -> Unit) {
        val name =
            if (Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO
            else Manifest.permission.READ_EXTERNAL_STORAGE
        if (checkSelfPermission(name) == PackageManager.PERMISSION_GRANTED) return answer(true)
        onAnswer?.invoke(false)
        onAnswer = answer
        permission.launch(name)
    }

    private fun isWebViewNewEnough(): Boolean {
        val version = WebView.getCurrentWebViewPackage()?.versionName ?: return false
        return (version.substringBefore('.').toIntOrNull() ?: 0) >= OLDEST_WEBVIEW
    }

    private fun showOldWebView() {
        val text = TextView(this).apply {
            setText(R.string.old_webview)
            setTextColor(Color.WHITE)
            textSize = 16f
            gravity = Gravity.CENTER
            val space = (32 * resources.displayMetrics.density).toInt()
            setPadding(space, space, space, space)
        }
        frame.addView(text, MATCH_PARENT, MATCH_PARENT)
    }

    private companion object {
        /** The same as `target` in `vite.android.config.ts`. */
        const val OLDEST_WEBVIEW = 120
    }
}
