package com.kinema.app

import android.os.SystemClock
import android.util.Log
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.HttpDataSource
import java.io.IOException
import java.io.InterruptedIOException

/** Between two questions to a share that does not answer. */
private const val ASK_AGAIN_MS = 1_000L

/**
 * How long a playing film waits for a network drive that has gone quiet: a
 * router starting again, Wi-Fi lost for a moment, a NAS waking its disks.
 */
private const val SHARE_WAIT_MS = 60_000L

/**
 * The film's source, with patience for a share that drops out mid-film.
 *
 * Media3 by itself gives up after three tries, about 3 s, and the film was over
 * though the drive was back moments later. Its own setting for more tries
 * (LoadErrorHandlingPolicy) is not enough: when opening fails just after a skip,
 * Media3 1.11 goes on from where the *last* load was, reads everything between
 * and decodes its way to the skip. So the waiting is done here, inside the
 * opening, and Media3 never hears of it.
 *
 * `waits` says whether to be patient at all: a film that never started says so
 * at once. So does one the drive answers about (gone, not allowed).
 */
@UnstableApi
class ShareSource(
  private val inner: DataSource,
  private val patience: Patience,
) : DataSource by inner {

  /** One film's patience, whichever of its sources needs it. */
  class Patience(private val waits: () -> Boolean, private val quiet: () -> Unit) {
    /** When the share stopped answering; 0 while it answers. */
    @Volatile private var since = 0L

    fun answered() {
      since = 0
    }

    /** Waits a moment, to be asked again; or false, when it has been long enough. */
    fun more(error: IOException): Boolean {
      val code = (error as? HttpDataSource.InvalidResponseCodeException)?.responseCode
      if (!waits() || code == 403 || code == 404 || code == 416) return false
      val now = SystemClock.elapsedRealtime()
      if (since == 0L) {
        since = now
        Log.w("Kinema", "media3: the share stopped answering; asking again for ${SHARE_WAIT_MS / 1000} s")
      }
      if (now - since > SHARE_WAIT_MS) return false
      quiet()
      try {
        Thread.sleep(ASK_AGAIN_MS)
      } catch (e: InterruptedException) {
        // A skip or the film closed: Media3 has no use for this load any more.
        Thread.currentThread().interrupt()
        throw InterruptedIOException()
      }
      return true
    }
  }

  override fun open(dataSpec: DataSpec): Long {
    while (true) {
      try {
        val length = inner.open(dataSpec)
        patience.answered()
        return length
      } catch (e: IOException) {
        runCatching { inner.close() }
        if (!patience.more(e)) throw e
      }
    }
  }

  // Java's default method, which `by` does not pass on.
  override fun getResponseHeaders(): Map<String, List<String>> = inner.responseHeaders
}
