package com.kinema.app

import android.app.Activity
import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import java.io.File

/**
 * Test builds only: holds Android's main thread at a start, as a device too busy
 * to answer does (#86). `android-bench.sh check slowstart` writes the milliseconds
 * into `hold-start.txt`, which is used once.
 *
 * Right after `onCreate`: Skrin's own thread runs by then and asks this one for the
 * web engine's version, and this one answers only from its loop, after the hold.
 * A provider, because Android makes those by itself, so the app needs no line
 * about this one.
 */
class HeldStart : ContentProvider(), Application.ActivityLifecycleCallbacks {
  override fun onCreate(): Boolean {
    (context?.applicationContext as? Application)?.registerActivityLifecycleCallbacks(this)
    return true
  }

  /** Android 10 and later. */
  override fun onActivityPostCreated(activity: Activity, state: Bundle?) {
    val asked = File(activity.dataDir, "hold-start.txt")
    val ms = runCatching { asked.readText().trim().toLong() }.getOrNull() ?: return
    asked.delete()
    StartNote.step(activity, "test: main thread held for $ms ms")
    SystemClock.sleep(ms)
    StartNote.step(activity, "test: main thread let go")
  }

  override fun onActivityCreated(activity: Activity, state: Bundle?) {}
  override fun onActivityStarted(activity: Activity) {}
  override fun onActivityResumed(activity: Activity) {}
  override fun onActivityPaused(activity: Activity) {}
  override fun onActivityStopped(activity: Activity) {}
  override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}
  override fun onActivityDestroyed(activity: Activity) {}

  override fun query(u: Uri, p: Array<String>?, s: String?, a: Array<String>?, o: String?) = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, s: String?, a: Array<String>?) = 0
  override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<String>?) = 0
}
