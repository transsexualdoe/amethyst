package app.amethyst.player

import android.content.Context
import android.os.Environment
import android.provider.MediaStore.Audio.Media
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.AccessDeniedException
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING

/** Files: the listener's music, which is only read, and the app's own data. */
class Storage(private val app: Context) {
    private val own = app.filesDir.canonicalFile

    /** What is in a folder. Of the listener's files, Android only shows music. */
    fun list(path: String): JSONArray {
        val files = File(path).listFiles() ?: throw IOException("“$path” cannot be read.")
        val added = datesAdded(path)
        return JSONArray(
            files.map { file ->
                val isFolder = file.isDirectory
                val entry = JSONObject().put("name", file.name).put("isFolder", isFolder)
                if (isFolder) entry else entry.putFacts(file, added[file.path] ?: 0)
            },
        )
    }

    fun stat(path: String): JSONObject {
        val file = File(path)
        if (!file.exists()) throw FileNotFoundException("“$path” is not there.")
        return JSONObject().putFacts(file, 0)
    }

    fun read(path: String): String = ownFile(path).readText()

    /** Answers once the text is safely on disk. */
    fun write(path: String, text: String) = FileOutputStream(ownFile(path)).use {
        it.write(text.toByteArray())
        it.fd.sync()
    }

    fun rename(from: String, to: String) {
        Files.move(ownFile(from).toPath(), ownFile(to).toPath(), REPLACE_EXISTING, ATOMIC_MOVE)
    }

    fun remove(path: String) {
        ownFile(path).delete()
    }

    /** The folders at the top of the phone's memory, and of a card, that have music somewhere in them. */
    fun musicFolders(): JSONArray {
        val songs = sortedMapOf<String, Int>()
        val columns = arrayOf(Media.DATA)
        app.contentResolver.query(Media.EXTERNAL_CONTENT_URI, columns, "${Media.IS_MUSIC} != 0", null, null)?.use {
            while (it.moveToNext()) {
                val folder = topFolder(it.getString(0) ?: continue) ?: continue
                songs[folder] = (songs[folder] ?: 0) + 1
            }
        }
        return JSONArray(
            songs.map { (path, count) ->
                val isCard = !path.startsWith(Environment.getExternalStorageDirectory().path)
                val name = File(path).name + if (isCard) " (memory card)" else ""
                JSONObject().put("path", path).put("name", name).put("songs", count)
            },
        )
    }

    /** `/storage/emulated/0/Music` for all that is in it. Voice messages and the like of other apps are left out. */
    private fun topFolder(path: String): String? {
        val root = VOLUME.find(path)?.value ?: return null
        val name = path.substring(root.length).substringBefore('/', "")
        return if (name.isEmpty() || name in NOT_MUSIC) null else root + name
    }

    /** When Android first saw the songs in a folder. Copied files can keep an older date. */
    private fun datesAdded(folder: String): Map<String, Long> {
        val dates = HashMap<String, Long>()
        val columns = arrayOf(Media.DATA, Media.DATE_ADDED)
        val inside = folder.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        val query = "${Media.DATA} LIKE ? ESCAPE '\\' AND ${Media.DATA} NOT LIKE ? ESCAPE '\\'"
        app.contentResolver.query(Media.EXTERNAL_CONTENT_URI, columns, query, arrayOf("$inside/%", "$inside/%/%"), null)?.use {
            while (it.moveToNext()) dates[it.getString(0)] = it.getLong(1) * 1_000
        }
        return dates
    }

    private fun ownFile(path: String): File {
        val file = File(path).canonicalFile
        if (!file.startsWith(own)) throw IOException("“$path” is not the app’s own.")
        return file
    }

    private fun JSONObject.putFacts(file: File, addedMs: Long) =
        put("size", file.length()).put("mtimeMs", file.lastModified()).put("addedMs", addedMs)

    companion object {
        private val VOLUME = Regex("^/storage/(emulated/\\d+|[^/]+)/")
        private val NOT_MUSIC = setOf("Android", "Alarms", "Notifications", "Ringtones", "Recordings")

        /** The code Node.js gives the same error. */
        fun codeOf(error: Exception): String = when (error) {
            is FileNotFoundException, is NoSuchFileException -> "ENOENT"
            is AccessDeniedException, is SecurityException -> "EACCES"
            else -> "EIO"
        }
    }
}
