package app.amethyst.player

import org.json.JSONObject
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/** Asks the sites that know songs. A page may not do that itself, unless they allow it. */
class Web {
    fun fetch(address: String, method: String, headers: JSONObject): JSONObject {
        if (method != "GET" && method != "HEAD") throw IOException("Only questions can be sent.")
        var url = URL(address)
        repeat(MAX_REDIRECTS) {
            if (url.protocol != "https" || HOSTS.none { url.host == it || url.host.endsWith(".$it") }) {
                throw IOException("“${url.host}” is not one of the sites that know songs.")
            }
            val connection = url.openConnection() as HttpURLConnection
            try {
                connection.requestMethod = method
                connection.instanceFollowRedirects = false
                connection.connectTimeout = TIMEOUT_MS
                connection.readTimeout = TIMEOUT_MS
                for (name in headers.keys()) connection.setRequestProperty(name, headers.getString(name))
                val status = connection.responseCode
                val next = connection.getHeaderField("Location")
                if (status in 300..399 && next != null) {
                    url = URL(url, next).secure()
                } else {
                    val body = if (status < 400) connection.inputStream else connection.errorStream
                    return JSONObject().put("status", status).put("text", body?.use(::textOf).orEmpty())
                }
            } finally {
                connection.disconnect()
            }
        }
        throw IOException("“$address” leads round in circles.")
    }

    private fun URL.secure() = if (protocol == "http") URL("https", host, file) else this

    private fun textOf(body: InputStream): String {
        val bytes = body.readNBytesOrLess(MAX_ANSWER + 1)
        if (bytes.size > MAX_ANSWER) throw IOException("The answer is too long.")
        return bytes.toString(Charsets.UTF_8)
    }

    /** `InputStream.readNBytes` is only there from Android 13 on. */
    private fun InputStream.readNBytesOrLess(limit: Int): ByteArray {
        val result = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(16 * 1024)
        while (result.size() < limit) {
            val count = read(buffer, 0, minOf(buffer.size, limit - result.size()))
            if (count == -1) break
            result.write(buffer, 0, count)
        }
        return result.toByteArray()
    }

    private companion object {
        val HOSTS = listOf("itunes.apple.com", "soundcloud.com", "musicbrainz.org", "coverartarchive.org", "archive.org")
        const val MAX_REDIRECTS = 5
        const val TIMEOUT_MS = 15_000
        const val MAX_ANSWER = 8 * 1024 * 1024
    }
}
