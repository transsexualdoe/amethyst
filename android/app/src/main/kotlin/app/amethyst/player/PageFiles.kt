package app.amethyst.player

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream
import java.io.RandomAccessFile

/** Answers what the page loads from its own address. Called on threads of the WebView. */
class PageFiles(private val app: Context, page: Page) {
    private val covers = Covers(app, page)

    fun answer(url: Uri): WebResourceResponse {
        val path = url.path ?: "/"
        return try {
            when {
                path.startsWith("/files/cover/") -> cover(url)
                path == "/native/file" -> part(url)
                else -> asset(if (path == "/") "/index.html" else path)
            }
        } catch (_: IOException) {
            response(404, "text/plain", ByteArrayInputStream(ByteArray(0)))
        }
    }

    private fun asset(path: String): WebResourceResponse {
        val type = TYPES[path.substringAfterLast('.')] ?: "application/octet-stream"
        return response(200, type, app.assets.open("www$path"))
    }

    private fun cover(url: Uri): WebResourceResponse {
        val id = url.lastPathSegment ?: throw FileNotFoundException()
        val size = url.getQueryParameter("size")?.toIntOrNull() ?: 320
        val version = url.getQueryParameter("v").orEmpty()
        val picture = covers.get(id, version, size) ?: throw FileNotFoundException()
        // The address changes with the picture.
        return response(200, "image/jpeg", picture.inputStream(), "max-age=31536000, immutable")
    }

    /** A part of a song, to read its tags. */
    private fun part(url: Uri): WebResourceResponse {
        val file = File(url.getQueryParameter("path") ?: throw FileNotFoundException())
        val start = url.getQueryParameter("start")?.toLongOrNull() ?: 0
        val end = url.getQueryParameter("end")?.toLongOrNull() ?: 0
        val bytes = RandomAccessFile(file, "r").use {
            val length = (minOf(end, it.length()) - start).coerceIn(0, MAX_PART)
            ByteArray(length.toInt()).also { bytes ->
                it.seek(start)
                it.readFully(bytes)
            }
        }
        return response(200, "application/octet-stream", bytes.inputStream())
    }

    private fun response(status: Int, type: String, body: InputStream, cache: String = "no-cache"): WebResourceResponse {
        val encoding = if (type.startsWith("text/")) "utf-8" else null
        val headers = mapOf("Cache-Control" to cache, "X-Content-Type-Options" to "nosniff")
        return WebResourceResponse(type, encoding, status, if (status == 200) "OK" else "Not Found", headers, body)
    }

    private companion object {
        const val MAX_PART = 32L * 1024 * 1024
        val TYPES = mapOf(
            "html" to "text/html",
            "js" to "text/javascript",
            "css" to "text/css",
            "svg" to "image/svg+xml",
            "png" to "image/png",
            "woff2" to "font/woff2",
        )
    }
}
