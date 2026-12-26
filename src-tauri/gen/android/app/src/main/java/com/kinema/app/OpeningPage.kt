package com.kinema.app

import android.app.AlertDialog
import android.os.Handler
import android.os.Looper
import android.webkit.WebView

/**
 * A renderer can stay alive and never run another line of starting.ts (#86).
 * In that case neither its timers nor PageGone can help. Ask from Android,
 * without going through Skrin's IPC. Nothing here restarts by itself.
 *
 * A start is over when the page has taken its start screen away, not when there
 * is something to see: "Skrin is starting…" is a picture too, and a start can
 * hang with it up. Normally the page confirms its first picture
 * (Media3Plugin.onScreen) and ends this before the first check. All calls are
 * on the UI thread.
 */
class OpeningPage(private val activity: MainActivity, private val view: WebView) {
  private val main = Handler(Looper.getMainLooper())
  private var stopped = false
  private var dialog: AlertDialog? = null
  /** What the page last said of a start under way, and for how long it has said the same. */
  private var standing = ""
  private var stoodMs = 0L

  init {
    main.postDelayed({ checkPage() }, FIRST_LOOK_MS)
  }

  fun stop() {
    stopped = true
    main.removeCallbacksAndMessages(null)
    dialog?.dismiss()
    dialog = null
  }

  private fun inFront() = view.isShown && activity.hasWindowFocus() &&
    !activity.isFinishing && !activity.isDestroyed

  private fun checkPage() {
    if (stopped) return
    if (!inFront()) {
      main.postDelayed({ checkPage() }, FIRST_LOOK_MS)
      return
    }
    val timeout = Runnable { offerRestart("no reply from the page in 15 s") }
    main.postDelayed(timeout, 15_000L)
    view.evaluateJavascript(HOW_FAR) { said ->
      main.removeCallbacks(timeout)
      if (stopped) return@evaluateJavascript
      // A film is on a surface of its own, behind a page with nothing on it.
      if (said == "\"film\"") activity.pageShown()
      // A live page can still be invisible. Ask Android twice, giving the
      // compositor a chance to paint again in between.
      else checkPicture(false, said ?: "")
    }
  }

  private fun checkPicture(again: Boolean, said: String) {
    if (stopped) return
    StartNote.picture(activity) { picture ->
      if (stopped) return@picture
      // What Android could not tell ("not told", or before Android 8) is not blank.
      if (picture == null || BLANK.none { picture.startsWith(it) }) {
        if (said == "\"up\"") activity.pageShown() else stillStarting(said)
      } else if (again) {
        offerRestart("page answered but the window stayed blank: $picture")
      } else {
        view.invalidate()
        main.postDelayed({ checkPicture(true, said) }, 15_000L)
      }
    }
  }

  /** Words on the screen and no first view: slow as long as answers come, hung when none does. */
  private fun stillStarting(said: String) {
    if (said != standing) {
      standing = said
      stoodMs = 0
    } else {
      stoodMs += LOOK_AGAIN_MS
    }
    if (stoodMs < STANDS_STILL_MS) {
      main.postDelayed({ checkPage() }, LOOK_AGAIN_MS)
      return
    }
    stoodMs = 0
    offerRestart("still starting, and no answer came for ${STANDS_STILL_MS / 1000} s")
  }

  private fun offerRestart(why: String) {
    if (stopped || dialog != null) return
    if (!inFront()) {
      main.postDelayed({ checkPage() }, FIRST_LOOK_MS)
      return
    }
    StartNote.trouble(activity, why)
    dialog = AlertDialog.Builder(activity)
      .setTitle("Skrin is taking longer than usual")
      .setMessage("If nothing more happens, you can restart Skrin here. Your library and progress will be kept.")
      .setPositiveButton("Restart Skrin") { _, _ -> PageGone.restart(activity) }
      .setNegativeButton("Keep waiting", null)
      .setOnDismissListener {
        dialog = null
        if (!stopped) main.postDelayed({ checkPage() }, 60_000L)
      }
      .show()
  }

  private companion object {
    /** StartNote.picture's words for a window with nothing to see. */
    val BLANK = listOf("one colour", "nothing drawn", "no window")

    const val FIRST_LOOK_MS = 20_000L
    const val LOOK_AGAIN_MS = 10_000L

    /**
     * No answer to anything the first view waits for, this long: hung. By then
     * the page has asked a lost question again five times (askAgain.ts, after 2,
     * 6, 14, 30 and 62 s) and Home's lists twice (Browse.tsx, 15 and 60 s), so a
     * start that can mend itself has. Counted only while Skrin is in front.
     */
    const val STANDS_STILL_MS = 90_000L

    /**
     * Where the start is, in fixed words and a count, never the page's text or
     * library data. `none`: not Skrin's page yet, or none of its scripts has run.
     */
    const val HOW_FAR = "(function(){" +
      "if(document.querySelector('.player'))return 'film';" +
      "var s=document.getElementById('starting');" +
      "if(document.getElementById('too-old'))return 'up';" +
      "if(s)return 'starting '+(s.getAttribute('data-heard')||0);" +
      "return document.querySelector('#root > *')?'up':'none'})()"
  }
}
