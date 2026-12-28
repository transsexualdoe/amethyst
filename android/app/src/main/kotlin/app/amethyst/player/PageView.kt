package app.amethyst.player

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.WebView

/**
 * Shows the page. WebView freezes a page that has been out of sight for five
 * minutes, but it has to choose the next song then too. So the page may sleep
 * while a song plays, and is told for a moment that it can be seen when it is needed.
 */
class PageView(context: Context) : WebView(context) {
    private val main = Handler(Looper.getMainLooper())
    private var windowVisibility = VISIBLE
    private var isKeptAwake = false
    private val nap = Runnable { rest() }

    fun wake() {
        if (!isKeptAwake) {
            isKeptAwake = true
            if (windowVisibility != VISIBLE) super.onWindowVisibilityChanged(VISIBLE)
        }
        main.removeCallbacks(nap)
        main.postDelayed(nap, AWAKE_MS)
    }

    private fun rest() {
        isKeptAwake = false
        if (windowVisibility != VISIBLE) super.onWindowVisibilityChanged(windowVisibility)
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        windowVisibility = visibility
        super.onWindowVisibilityChanged(if (isKeptAwake) VISIBLE else visibility)
    }

    override fun destroy() {
        main.removeCallbacks(nap)
        super.destroy()
    }

    private companion object {
        const val AWAKE_MS = 15_000L
    }
}
