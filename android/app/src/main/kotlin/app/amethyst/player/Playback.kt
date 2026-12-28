package app.amethyst.player

import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingSimpleBasePlayer
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/**
 * Plays one song at a time. The page decides which, and hears of every change;
 * its side of it is in `src/android/native-audio.ts`.
 */
@OptIn(UnstableApi::class)
class Playback private constructor(private val app: Context) {
    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private var controller: ListenableFuture<MediaController>? = null
    /** The number of the page's last wish. */
    private var seq = 0
    private var descriptions = 0
    /** The page describes a song before it plays it. */
    private var details = MediaMetadata.EMPTY

    private val player = ExoPlayer.Builder(app)
        // Some songs do not say where in the file a second is, which makes seeking in them a guess.
        .setMediaSourceFactory(DefaultMediaSourceFactory(app, DefaultExtractorsFactory().setConstantBitrateSeekingEnabled(true)))
        .setAudioAttributes(
            AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),
            /* handleAudioFocus = */ true,
        )
        .setHandleAudioBecomingNoisy(true)
        .setWakeMode(C.WAKE_MODE_LOCAL)
        .build()

    /** For the lock screen, headsets and cars. They see one song, but have buttons for the next and the previous one. */
    val sessionPlayer: Player = SessionPlayer()

    /** Between two songs nothing plays, and the phone could fall asleep before the page has chosen the next. */
    private val betweenSongs = app.getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Amethyst:BetweenSongs")
        .apply { setReferenceCounted(false) }

    init {
        player.addListener(object : Player.Listener {
            override fun onEvents(player: Player, events: Player.Events) {
                if (player.playbackState == Player.STATE_ENDED || player.playerError != null) betweenSongs.acquire(BETWEEN_SONGS_MS)
                tell()
            }
        })
    }

    /** Starts the service that shows the controls and keeps the app running. */
    fun connect() {
        if (controller != null) return
        val service = SessionToken(app, ComponentName(app, PlaybackService::class.java))
        controller = MediaController.Builder(app, service).buildAsync()
    }

    fun disconnect() {
        controller?.let(MediaController::releaseFuture)
        controller = null
    }

    fun load(seq: Int, path: String, position: Double) = wish(seq) {
        connect()
        player.setMediaItem(MediaItem.Builder().setUri(Uri.fromFile(File(path))).setMediaMetadata(details).build(), toMs(position))
        player.prepare()
        player.play()
    }

    fun play(seq: Int) = wish(seq) {
        connect()
        player.play()
    }

    fun pause(seq: Int) = wish(seq) { player.pause() }

    fun seek(seq: Int, position: Double) = wish(seq) { player.seekTo(toMs(position)) }

    fun unload(seq: Int = this.seq) = wish(seq) {
        player.stop()
        player.clearMediaItems()
    }

    /** What the lock screen shows of the song that plays. */
    fun describe(song: JSONObject) {
        descriptions += 1
        val description = descriptions
        val details = MediaMetadata.Builder()
            .setTitle(song.getString("title"))
            .setArtist(song.getString("artist"))
            .setAlbumTitle(song.getString("album"))
            .setIsPlayable(true)
            .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
        val cover = song.optString("cover")
        if (!cover.startsWith("/")) {
            if (cover.isNotEmpty()) details.setArtworkUri(Uri.parse(cover))
            show(details.build())
            return
        }
        show(details.build())
        val pages = Page.orNull() ?: return
        worker.execute {
            val bytes = pages.cover(Uri.parse(cover)) ?: return@execute
            main.post {
                // Another song may play by now.
                if (description == descriptions) show(details.setArtworkData(bytes, MediaMetadata.PICTURE_TYPE_FRONT_COVER).build())
            }
        }
    }

    private fun show(details: MediaMetadata) {
        this.details = details
        val item = player.currentMediaItem ?: return
        player.replaceMediaItem(0, item.buildUpon().setMediaMetadata(details).build())
    }

    private inline fun wish(seq: Int, work: () -> Unit) {
        this.seq = seq
        work()
        // Also when nothing changed: the page waits for an answer to this wish.
        tell()
    }

    private fun tell() {
        val phase = when {
            player.playerError != null -> "failed"
            player.mediaItemCount == 0 -> "empty"
            player.playbackState == Player.STATE_READY -> "ready"
            player.playbackState == Player.STATE_ENDED -> "ended"
            else -> "loading"
        }
        // Something more important, such as a call, can keep it quiet for a while.
        val isWanted = player.playWhenReady && player.playbackSuppressionReason == Player.PLAYBACK_SUPPRESSION_REASON_NONE
        val duration = player.duration
        val state = JSONObject()
            .put("seq", seq)
            .put("phase", phase)
            .put("isWanted", isWanted)
            .put("position", player.currentPosition / 1_000.0)
            .put("duration", if (duration == C.TIME_UNSET) 0 else duration / 1_000.0)
        Page.orNull()?.emit("player.state", state)
    }

    private fun toMs(seconds: Double) = (seconds * 1_000).toLong()

    private inner class SessionPlayer : ForwardingSimpleBasePlayer(player) {
        override fun getState(): State {
            val state = super.getState()
            if (state.timeline.isEmpty) return state
            val commands = state.availableCommands.buildUpon().addAll(*SKIPS.keys.toIntArray()).build()
            return state.buildUpon().setAvailableCommands(commands).build()
        }

        override fun handleSeek(mediaItemIndex: Int, positionMs: Long, seekCommand: Int): ListenableFuture<*> {
            val skip = SKIPS[seekCommand] ?: return super.handleSeek(mediaItemIndex, positionMs, seekCommand)
            Page.orNull()?.emit("player.skip", skip)
            return Futures.immediateVoidFuture()
        }
    }

    companion object {
        private const val BETWEEN_SONGS_MS = 15_000L
        private val SKIPS = mapOf(
            Player.COMMAND_SEEK_TO_NEXT to "next",
            Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM to "next",
            Player.COMMAND_SEEK_TO_PREVIOUS to "previous",
            Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM to "previous",
        )

        // It holds the app, not a window.
        @SuppressLint("StaticFieldLeak")
        private var current: Playback? = null

        fun get(app: Context): Playback = current ?: Playback(app).also { current = it }
    }
}
