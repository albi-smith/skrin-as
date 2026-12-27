package com.kinema.app

import android.util.Log

/**
 * What Android's side of Skrin has to say, in Skrin's own log as well as Android's.
 *
 * Android's log is out of a user's reach, and other apps push our lines out of
 * it within minutes. So "could not play", "the decoder is in use" or "the page's
 * process ended" were never in the log people sent. `app.log` has them now, in
 * their place among the page's own lines (applog.rs).
 */
object Say {
  fun i(tag: String, what: String) { Log.i(tag, what); keep("info", what) }
  fun w(tag: String, what: String) { Log.w(tag, what); keep("warn", what) }
  fun e(tag: String, what: String) { Log.e(tag, what); keep("error", what) }

  /** A fault nothing caught: its place goes into the log, then Android ends Skrin as before. */
  fun lastWords() {
    val before = Thread.getDefaultUncaughtExceptionHandler()
    if (before is LastWords) return
    Thread.setDefaultUncaughtExceptionHandler(LastWords(before))
  }

  private class LastWords(val before: Thread.UncaughtExceptionHandler?) : Thread.UncaughtExceptionHandler {
    override fun uncaughtException(thread: Thread, fault: Throwable) {
      keep("error", "Android's side ended Skrin, in thread '${thread.name}': ${Log.getStackTraceString(fault)}")
      before?.uncaughtException(thread, fault)
    }
  }

  private fun keep(level: String, what: String) {
    try {
      write(level, what)
    } catch (_: UnsatisfiedLinkError) {
      // Before Skrin's own code is loaded there is no log to write in.
    }
  }

  @JvmStatic private external fun write(level: String, what: String)
}
