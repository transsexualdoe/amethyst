package app.amethyst.player

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.os.Handler
import android.os.Looper
import androidx.core.graphics.scale
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/** The covers inside the songs, in the sizes the page wants. They are kept, because taking them out takes a moment. */
class Covers(app: Context, private val page: Page) {
    private val folder = File(app.cacheDir, "covers").apply { mkdirs() }
    private val main = Handler(Looper.getMainLooper())

    /** Not for the main thread: it waits for the page. */
    fun get(id: String, version: String, size: Int): File? {
        if (!isPlain(id) || !isPlain(version)) return null
        val kept = File(folder, "$id-$version-$size.jpg")
        if (kept.exists()) return kept
        val source = find(id) ?: return null
        val path = source.getString("path")
        val bytes = if (source.getBoolean("isInside")) inside(path) else File(path).takeIf { it.canRead() }?.readBytes()
        val picture = bytes?.let { shrink(it, size) } ?: return null
        // Another thread may want the same one at this moment.
        val temporary = File.createTempFile("cover", null, folder)
        temporary.outputStream().use { picture.compress(Bitmap.CompressFormat.JPEG, 88, it) }
        temporary.renameTo(kept)
        return kept
    }

    private fun find(id: String): JSONObject? {
        val answer = CompletableFuture<JSONObject?>()
        main.post { page.findCover(id, answer::complete) }
        return try {
            answer.get(10, TimeUnit.SECONDS)
        } catch (_: TimeoutException) {
            null
        } catch (_: ExecutionException) {
            null
        }
    }

    private fun inside(path: String): ByteArray? {
        val song = MediaMetadataRetriever()
        return try {
            song.setDataSource(path)
            song.embeddedPicture
        } catch (_: RuntimeException) {
            // What Android throws for files it does not understand.
            null
        } finally {
            song.release()
        }
    }

    private fun shrink(bytes: ByteArray, size: Int): Bitmap? {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        val shorter = minOf(options.outWidth, options.outHeight)
        if (shorter <= 0) return null
        options.inJustDecodeBounds = false
        options.inSampleSize = Integer.highestOneBit((shorter / size).coerceAtLeast(1))
        val picture = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: return null
        val ratio = size.toFloat() / minOf(picture.width, picture.height)
        if (ratio >= 1) return picture
        return picture.scale((picture.width * ratio).toInt(), (picture.height * ratio).toInt())
    }

    private fun isPlain(text: String) = text.all { it.isLetterOrDigit() }
}
