package com.tuxunguess.android

// 0.10.78 emergency crash-entry split. Device 0.10.77 showed no
// safe page at all: the safe page lived inside MainActivity and
// rendered with Compose, so a crash in MainActivity class
// loading/verification, in the Compose runtime, or in provider
// init before any activity (androidx FileProvider joined the
// manifest in 0.10.71 and initialises before every activity)
// killed the safe page along with the normal UI -- the record
// was written but unreachable. This file is the whole startup
// surface and uses ONLY framework classes: no Compose, no
// androidx, and BootActivity never references the MainActivity
// class (it forwards by class-name string), so none of that
// machinery loads until the user has seen the safe page and
// chosen to enter.

import android.app.Activity
import android.app.Application
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.database.MatrixCursor
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.io.File

object CrashLog {
    private const val VERSION_LABEL = "1.10.33" // 1.10.30 was stuck at 0.10.106: crash records carried a long-stale version; patch_native_1130 re-syncs from tools/version.txt each pack
    private val installed = java.util.concurrent.atomic.AtomicBoolean(false)
    // 0.10.77 concurrent crashes shared one tmp file; 0.10.79
    // ReentrantLock so the handler can tryLock with a deadline:
    // synchronized waited forever if another thread held the lock
    // while this one crashed, and prev/kill never ran
    private val writeLock = java.util.concurrent.locks.ReentrantLock()

    fun install(context: Context) {
        if (!installed.compareAndSet(false, true)) return
        try {
            // 0.10.78 do not touch filesDir at install time: install
            // runs in attachBaseContext, and if resolving the dir
            // threw there the handler never landed at all. Keep the
            // context and resolve the dir inside the handler.
            val app = context.applicationContext ?: context
            val prev = Thread.getDefaultUncaughtExceptionHandler()
            Thread.setDefaultUncaughtExceptionHandler { thread, e ->
                val locked = try {
                    writeLock.tryLock(1500, java.util.concurrent.TimeUnit.MILLISECONDS)
                } catch (_: Throwable) { false }
                if (locked) {
                  try {
                    try {
                        val sw = java.io.StringWriter()
                        e.printStackTrace(java.io.PrintWriter(sw))
                        writeRecord(
                            app,
                            java.time.Instant.now().toString() +
                                " v" + VERSION_LABEL + " thread=" + thread.name + "\n" +
                                sw.toString().take(12000),
                        )
                    } catch (_: Throwable) {
                        // 0.10.78 only Exception was caught before: an
                        // Error (OOM while formatting the stack) lost
                        // the record entirely. Last resort: a minimal
                        // record with just the exception line.
                        try {
                            writeRecord(
                                app,
                                "v" + VERSION_LABEL + " thread=" + thread.name + "\n" +
                                    e.javaClass.name + ": " + (e.message ?: ""),
                            )
                        } catch (_: Throwable) { }
                    }
                  } finally { writeLock.unlock() }
                }
                // Record is fsynced above, before this point.
                // Hand over to the system handler, then kill
                // unconditionally: a prev handler that returns
                // (or throws) must not leave a half-dead process
                // with no safe page on next launch.
                if (prev != null) {
                    try { prev.uncaughtException(thread, e) } catch (_: Throwable) { }
                }
                android.os.Process.killProcess(android.os.Process.myPid())
            }
        } catch (_: Throwable) { installed.set(false) }
    }

    // 0.10.76 atomic record: tmp + fsync + rename, keep the
    // earliest unseen record (a second crash must not overwrite
    // one the user has not seen yet).
    // 0.10.80 returns whether a record is on disk afterwards
    // (already-kept unseen record counts): the sentinel path
    // must not delete its marker when the synthetic record
    // never landed. The unseen guard covers crash.txt.tmp too:
    // a kill between tmp fsync and rename left the only record
    // in tmp, and the next crash (receiver process, synthetic)
    // overwrote it with a newer, lesser root cause.
    private fun writeRecord(context: Context, text: String): Boolean {
        val dir = context.filesDir
        val target = File(dir, "crash.txt")
        val tmp = File(dir, "crash.txt.tmp")
        // 0.10.79 a blank/whitespace crash.txt (half-written) used
        // to block every later record on length alone; only a real
        // unseen record is kept, blank is deleted and rewritten
        for (f in listOf(target, tmp)) {
            if (f.exists() && f.length() > 0L) {
                // 0.10.81 a guard read that throws (IO error on the
                // unseen record) used to abort the whole write:
                // the new crash was lost and the old one stayed
                // unreadable. Unreadable counts as unseen: keep
                // the earliest record, never overwrite blind.
                val existing = try { readBounded(f) } catch (_: Throwable) { return true }
                if (existing != null) return true
                f.delete()
            }
        }
        try {
            java.io.FileOutputStream(tmp).use { out ->
                out.write(text.toByteArray(Charsets.UTF_8))
                out.fd.sync() // survive the kill that follows
            }
            if (!tmp.renameTo(target)) {
                target.delete()
                if (!tmp.renameTo(target)) {
                    tmp.copyTo(target, overwrite = true)
                    tmp.delete()
                }
            }
        } catch (_: Throwable) {
            // 0.10.81 tmp path failed outright (disk full, tmp is
            // a directory, rename+copy both refused): a crash
            // after the sentinel cleared left no record at all
            // and the next launch looked clean. Last resort:
            // write crash.txt directly, still fsynced.
            try {
                java.io.FileOutputStream(target).use { out ->
                    out.write(text.toByteArray(Charsets.UTF_8))
                    out.fd.sync()
                }
            } catch (_: Throwable) { }
        }
        return try {
            readBounded(target) != null || readBounded(tmp) != null
        } catch (_: Throwable) { false }
    }

    // Peek WITHOUT deleting: killing the app on the safe page
    // must not lose the record; it is cleared only when the user
    // actually enters (normal or safe mode).
    private fun readBounded(f: File): String? {
        if (!f.exists() || f.length() == 0L) return null
        // 0.10.77 bounded read: a corrupted oversized record
        // must not OOM the safe page into a crash loop
        val buf = CharArray(12000)
        val n = f.bufferedReader().use { it.read(buf) }
        if (n <= 0) return null
        val text = String(buf, 0, n)
        return if (text.isBlank()) null else text
    }

    fun peekPending(context: Context): String? {
        // 0.10.78 a kill between tmp fsync and rename left only
        // crash.txt.tmp and peek read that as "no crash"; a blank
        // crash.txt is deleted so it cannot mask the tmp record
        // or sit there being read as null forever.
        for (name in listOf("crash.txt", "crash.txt.tmp")) {
            try {
                val f = File(context.filesDir, name)
                val text = readBounded(f)
                if (text != null) return text
                if (f.exists()) f.delete() // blank/empty: not a record
            } catch (_: Throwable) { }
        }
        return null
    }

    // Synthetic record for a startup failure caught in-process
    // (startNormal throwing before setContent) -- same atomic
    // write as the uncaught handler, no need to die first.
    fun recordSynthetic(context: Context, e: Throwable) {
        try {
            writeLock.lock()
            try {
                writeRecord(
                    context,
                    java.time.Instant.now().toString() + " v" + VERSION_LABEL +
                        " thread=" + Thread.currentThread().name + "\n" +
                        e.stackTraceToString().take(12000),
                )
            } finally { writeLock.unlock() }
        } catch (_: Throwable) { }
    }

    // Launch sentinel: BootActivity plants it right before
    // forwarding to MainActivity; MainActivity clears it on
    // first resume. If it is still there next launch and no
    // Java crash record exists, the previous launch died where
    // the handler cannot see (native crash / ANR / system kill)
    // -- or predates the handler entirely. Synthesize an honest
    // record so the safe page still appears. Planted at the
    // Boot->Main handoff, so receiver-only processes never
    // false-positive it.
    fun beginLaunch(context: Context) {
        try {
            // 0.10.79 fsync: writeText alone could sit in page cache
            // and vanish on power loss / hard kill, exactly the
            // deaths the sentinel exists to catch
            java.io.FileOutputStream(File(context.filesDir, "launch-pending.txt")).use { out ->
                out.write(
                    (java.time.Instant.now().toString() + " v" + VERSION_LABEL)
                        .toByteArray(Charsets.UTF_8),
                )
                out.fd.sync()
            }
        } catch (_: Throwable) { }
    }

    fun clearLaunch(context: Context) {
        try { File(context.filesDir, "launch-pending.txt").delete() }
        catch (_: Throwable) { }
    }

    // 0.10.81 Boot stale-page self-close needs to tell "record
    // consumed, marker cleared by Main resume" apart from
    // "synthetic write failed, marker kept for retry"
    fun launchPending(context: Context): Boolean = try {
        val marker = File(context.filesDir, "launch-pending.txt")
        marker.exists() && marker.length() > 0L
    } catch (_: Throwable) { false }

    fun checkLaunchSentinel(context: Context): String? {
        val marker = File(context.filesDir, "launch-pending.txt")
        val planted = try {
            // 0.10.79 bounded read: readText on a corrupted oversized
            // marker could OOM Boot itself before the safe page
            if (!marker.exists() || marker.length() == 0L) null
            else {
                val buf = CharArray(200)
                val n = marker.bufferedReader().use { it.read(buf) }
                if (n <= 0) null else String(buf, 0, n).takeIf { it.isNotBlank() }
            }
        } catch (_: Throwable) { null }
        if (planted == null) {
            // 0.10.81 killed between archive rename and pending
            // delete in clearPending: the user already chose to
            // enter, yet the same record re-opened the safe page
            // next launch. Pending identical to the archive is
            // consumed (a real new crash carries a new
            // timestamp); drop it and launch normally.
            val pending0 = peekPending(context)
            if (pending0 != null && pending0 == peekLast(context)) {
                try {
                    File(context.filesDir, "crash.txt").delete()
                    File(context.filesDir, "crash.txt.tmp").delete()
                } catch (_: Throwable) { }
                return null
            }
            return pending0
        }
        val pending = peekPending(context)
        if (pending != null) {
            try { marker.delete() } catch (_: Throwable) { }
            return pending
        }
        // 0.10.80 the marker used to be deleted BEFORE the
        // synthetic record was written: a failed write (disk
        // full) lost both, no safe page this launch and no
        // synthesis next launch. Return the synthetic text
        // either way so this launch still lands on the safe
        // page; delete the marker only once a record is on
        // disk, otherwise keep it and retry next launch.
        val synthetic = planted + "\n上次启动没走完就结束了，Java 层没有抓到崩溃堆栈" +
            "（可能是 native 崩溃、卡死被系统杀，或记录功能上线前的旧崩溃）。" +
            "存档和成绩没有丢，可以先正常重试；再闪退就用安全模式进入，" +
            "并把这份日志复制发给我看。"
        var landed = false
        try {
            writeLock.lock()
            try {
                landed = writeRecord(context, synthetic)
            } finally { writeLock.unlock() }
        } catch (_: Throwable) { }
        if (landed) {
            try { marker.delete() } catch (_: Throwable) { }
            return peekPending(context) ?: synthetic
        }
        return synthetic
    }

    // Last entered record, archived on clearPending so the
    // About page can show/clear it any time instead of the
    // record vanishing the moment the user enters.
    fun peekLast(context: Context): String? = try {
        readBounded(File(context.filesDir, "crash-last.txt"))
    } catch (_: Throwable) { null }

    fun clearAll(context: Context) {
        // 0.10.82 same lock as the crash handler's write: clearing
        // while a crash record lands could archive/delete the
        // brand-new record sight unseen
        writeLock.lock()
        try { clearAllLocked(context) } finally { writeLock.unlock() }
    }
    private fun clearAllLocked(context: Context) {
        clearPendingLocked(context)
        try {
            // 0.10.80 explicit clear from About: even if the
            // archive step kept the pending record (see
            // clearPending), the user's clear wins outright
            File(context.filesDir, "crash.txt").delete()
            File(context.filesDir, "crash.txt.tmp").delete()
            File(context.filesDir, "crash-last.txt").delete()
            File(context.filesDir, "crash-last.txt.tmp").delete()
            File(context.filesDir, "launch-pending.txt").delete()
        } catch (_: Throwable) { }
    }

    fun clearPending(context: Context) {
        writeLock.lock() // 0.10.82 see clearAll
        try { clearPendingLocked(context) } finally { writeLock.unlock() }
    }
    private fun clearPendingLocked(context: Context) {
        try {
            // Archive instead of deleting outright: About page
            // keeps the last crash viewable/clearable any time.
            val pending = File(context.filesDir, "crash.txt")
            // 0.10.79 archive whichever file peek would have shown:
            // a tmp-only record (killed before rename) was deleted
            // unarchived, so About showed nothing after entering
            val source = listOf(pending, File(context.filesDir, "crash.txt.tmp"))
                .firstOrNull { readBounded(it) != null }
            if (source != null) {
                // 0.10.80 archive atomically (tmp + fsync +
                // rename): copyTo straight onto crash-last.txt
                // left a truncated archive when killed mid-copy,
                // and a swallowed copy failure still deleted the
                // pending record below -- the log was simply
                // gone. Archive first; only a landed archive
                // lets the pending record go, otherwise it stays
                // and the safe page returns next launch.
                val text = readBounded(source) ?: return
                val last = File(context.filesDir, "crash-last.txt")
                val lastTmp = File(context.filesDir, "crash-last.txt.tmp")
                java.io.FileOutputStream(lastTmp).use { out ->
                    out.write(text.toByteArray(Charsets.UTF_8))
                    out.fd.sync()
                }
                if (!lastTmp.renameTo(last)) {
                    last.delete()
                    if (!lastTmp.renameTo(last)) {
                        lastTmp.delete()
                        return // keep pending: log must not vanish
                    }
                }
            }
            pending.delete()
            File(context.filesDir, "crash.txt.tmp").delete()
        } catch (_: Throwable) { }
    }
}

class TuxunGuessApp : Application() {
    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(base)
        CrashLog.install(this) // before providers/activity
    }
}

// 0.10.78 own minimal export provider replacing androidx
// FileProvider in the manifest: a manifest provider initialises
// before any activity on every launch, so its class loading is
// on the launch-crash path. This one is framework-only, serves
// read-only files from cache/export, and refuses path escapes.
class ExportProvider : ContentProvider() {
    override fun onCreate(): Boolean = true

    private fun fileFor(uri: Uri): File? {
        val ctx = context ?: return null
        val name = uri.lastPathSegment ?: return null
        if (name.isEmpty() || name.contains('/') || name.contains('\\')) return null
        val dir = File(ctx.cacheDir, "export")
        val f = File(dir, name)
        return try {
            if (f.canonicalPath.startsWith(dir.canonicalPath + File.separator)) f else null
        } catch (_: Throwable) { null }
    }

    override fun query(
        uri: Uri, projection: Array<out String>?, selection: String?,
        selectionArgs: Array<out String>?, sortOrder: String?,
    ): Cursor? {
        val f = fileFor(uri) ?: return null
        if (!f.exists()) return null // 0.10.79 no fake row for a gone file
        val cursor = MatrixCursor(
            arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
        )
        cursor.addRow(arrayOf<Any>(f.name, f.length()))
        return cursor
    }

    override fun getType(uri: Uri): String =
        when (uri.lastPathSegment?.substringAfterLast('.', "")?.lowercase()) {
            "csv" -> "text/csv"
            "json" -> "application/json"
            "txt" -> "text/plain"
            else -> "application/octet-stream"
        }

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor? {
        // 0.10.79 some share targets open text as "rt"; any write
        // or append mode is still refused
        if (mode != "r" && mode != "rt") throw SecurityException("read-only")
        val f = fileFor(uri) ?: throw java.io.FileNotFoundException(uri.toString())
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0
    override fun update(
        uri: Uri, values: ContentValues?, selection: String?,
        selectionArgs: Array<out String>?,
    ): Int = 0

    companion object {
        fun uriFor(fileName: String): Uri = Uri.Builder()
            .scheme("content")
            .authority("com.tuxunguess.android.fileprovider")
            .appendPath("export")
            .appendPath(fileName)
            .build()
    }
}

// Framework-only launcher: no record -> forward straight to
// MainActivity (by name, never loading its class here); record
// pending -> safe page first, in plain framework views.
class BootActivity : Activity() {
    private var entered = false // 0.10.79 double-tap stacked two MainActivity
    private var shownCrash: String? = null // 0.10.81 stale safe page under Main
    private var shownPendingAtCreate = false // 0.10.81 self-close only for a real pending record
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CrashLog.install(this)
        // Sentinel first: a previous launch that never reached
        // MainActivity resume synthesizes a record here.
        // 0.10.81 a throw here (filesDir/IO) used to escape
        // onCreate: the handler kept the unseen record, every
        // relaunch threw the same way, safe page never rendered.
        val crash = try {
            CrashLog.checkLaunchSentinel(this)
        } catch (e: Throwable) {
            "启动检查失败：" + e.javaClass.name + ": " + (e.message ?: "") +
                "\n存档和成绩没有丢，可以先正常重试；再闪退就用安全模式进入。"
        }
        if (crash == null) {
            enter(safe = false)
            return
        }
        shownCrash = crash
        shownPendingAtCreate = CrashLog.peekPending(this) != null
        try {
            setContentView(safeView(crash))
        } catch (_: Throwable) {
            // 0.10.81 safe-page render itself failing looped the
            // same way; a minimal framework fallback still lets
            // the user enter (safe mode if even that fails)
            try {
                setContentView(fallbackSafeView(crash))
            } catch (_: Throwable) {
                enter(safe = true)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        // 0.10.81 a second Boot (notification/launcher) entered
        // Main above this older safe page: coming back to it
        // showed the already-consumed record and entering again
        // stacked another Main -- the app could not be exited
        // by Back. Record consumed + sentinel cleared by Main
        // resume means this page is stale: close it. A kept
        // sentinel (synthetic write failed) must not self-close.
        if (!entered && shownCrash != null && shownPendingAtCreate &&
            CrashLog.peekPending(this) == null &&
            !CrashLog.launchPending(this)
        ) {
            finish()
        }
    }

    // 0.10.81 minimal fallback if the full safe view throws:
    // same two entries, truncated selectable log, nothing fancy
    private fun fallbackSafeView(crash: String): ScrollView {
        val pad = dp(16)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            setBackgroundColor(Color.rgb(20, 24, 28))
        }
        fun button(label: String, onClick: () -> Unit): Button =
            Button(this).apply {
                text = label
                isAllCaps = false
                minHeight = dp(52)
                setOnClickListener { onClick() }
            }
        root.addView(TextView(this).apply {
            text = "上次闪退了"
            textSize = 24f
            setTextColor(Color.WHITE)
        })
        root.addView(button("正常重试") { enter(safe = false) })
        root.addView(button("安全模式进入（关高刷/动态色/预加载）") { enter(safe = true) })
        root.addView(TextView(this).apply {
            text = crash.take(4000)
            textSize = 11f
            setTextColor(Color.rgb(210, 216, 222))
            typeface = android.graphics.Typeface.MONOSPACE
            setTextIsSelectable(true)
        })
        return ScrollView(this).apply {
            setBackgroundColor(Color.rgb(20, 24, 28))
            addView(root)
        }
    }

    private fun enter(safe: Boolean) {
        if (entered) return
        entered = true
        // The user has seen the record and chosen to enter (or
        // there was none): clear now so a crash during MainActivity
        // startup writes a fresh record instead of hitting the
        // unseen-record guard.
        CrashLog.clearPending(this)
        CrashLog.beginLaunch(this) // cleared by MainActivity on first resume
        val intent = Intent()
            .setClassName(packageName, "com.tuxunguess.android.MainActivity")
            .putExtra("safe_mode", safe)
            // 0.10.81 re-entry (launcher/notification) while Main
            // already lives in the task stacked a second
            // MainActivity with its own webs/pools; clear back
            // to the existing one and deliver onNewIntent
            .addFlags(
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP,
            )
        try {
            startActivity(intent)
        } catch (e: Throwable) {
            // 0.10.82 entered was already true and the record
            // already cleared: a throwing startActivity bricked
            // every button on the safe page. Reset and say so.
            entered = false
            try {
                // 0.10.84 the fallback replaced the whole safe page
                // with just the enter error: the original crash log
                // (already archived by clearPending) vanished from
                // view exactly when the user needed to copy it
                setContentView(
                    fallbackSafeView(
                        "进入失败：" + e.javaClass.name + ": " +
                            (e.message ?: "") + "\n可以再点一次重试。" +
                            (shownCrash?.let { "\n\n上次闪退日志：\n" + it } ?: ""),
                    ),
                )
            } catch (_: Throwable) { }
            return
        }
        finish()
    }

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun safeView(crash: String): ScrollView {
        val pad = dp(16)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            setBackgroundColor(Color.rgb(20, 24, 28))
        }
        fun text(body: String, size: Float, color: Int, bold: Boolean = false): TextView =
            TextView(this).apply {
                text = body
                textSize = size
                setTextColor(color)
                if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ).apply { bottomMargin = dp(8) }
            }
        fun button(label: String, onClick: () -> Unit): Button =
            Button(this).apply {
                text = label
                isAllCaps = false
                minHeight = dp(52)
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ).apply { bottomMargin = dp(8) }
                setOnClickListener { onClick() }
            }

        val lines = crash.lines()
        root.addView(text("上次闪退了", 24f, Color.WHITE, bold = true))
        root.addView(
            text(
                "崩溃原因已经记在下面，存档和成绩没有丢。先选一种方式进入，" +
                    "或者把日志复制/导出发给我看。",
                15f, Color.rgb(190, 198, 205),
            ),
        )
        val summary = buildString {
            lines.firstOrNull()?.let { append(it).append('\n') }
            lines.getOrNull(1)?.let { append(it).append('\n') }
            lines.filter { it.trimStart().startsWith("Caused by:") }
                .take(3).forEach { append(it.trim()).append('\n') }
        }.trim()
        if (summary.isNotEmpty()) {
            root.addView(text(summary, 14f, Color.rgb(255, 180, 171)))
        }
        root.addView(button("正常重试") { enter(safe = false) })
        root.addView(button("安全模式进入（关高刷/动态色/预加载）") { enter(safe = true) })
        var cleared = false
        lateinit var clearBtn: Button
        clearBtn = button("清缓存（不清成绩、令牌、备份、最新日志）") {
            if (!cleared) {
                cleared = true
                // 0.10.84 deleting the pano+tile caches (hundreds of
                // MB, thousands of files) ran on the UI thread and
                // ANR'd the safe page itself -- the one page that
                // must stay responsive after a crash
                clearBtn.isEnabled = false
                clearBtn.text = "清理中…"
                Thread {
                    clearCaches()
                    runOnUiThread {
                        clearBtn.text = "缓存已清除（成绩、令牌、备份、最新日志没动）"
                    }
                }.start()
            }
        }
        root.addView(clearBtn)
        var copied = false
        lateinit var copyBtn: Button
        copyBtn = button("复制日志") {
            try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("TuxunGuess crash log", crash))
                if (!copied) { copied = true; copyBtn.text = "已复制" }
            } catch (_: Throwable) { }
        }
        root.addView(copyBtn)
        root.addView(button("导出日志") { exportLog(crash) })
        root.addView(text("完整日志", 17f, Color.WHITE, bold = true))
        root.addView(
            text(crash, 11f, Color.rgb(210, 216, 222)).apply {
                typeface = android.graphics.Typeface.MONOSPACE
                setTextIsSelectable(true)
            },
        )
        return ScrollView(this).apply {
            setBackgroundColor(Color.rgb(20, 24, 28))
            addView(root)
        }
    }

    // Panorama/tile caches plus crash-log exports only --
    // scores, saved game, token and settings are never
    // touched. 1.10.30 the export directory used to be
    // deleted whole, taking the keep-newest-3 backups
    // still awaiting their share target with it (the
    // crash-export cleanup already counted .txt only);
    // clear-cache deleted only tuxunguess-crash-*.txt
    // there and backups/other exports stayed. 1.10.31
    // it still deleted EVERY crash log, including the
    // newest ones still awaiting their share target --
    // the exact loss keep-newest-3 exists to prevent.
    // Clear-cache now keeps the newest 3 crash logs
    // (the backup/crash-export keep-3 caliber; the
    // pre-1.10.28 fixed name counts as oldest) and
    // deletes only older excess, looping to 3 and
    // stopping on a failed delete like the export
    // cleanup. Pano/tile still clear whole.
    private fun clearCaches() {
        try {
            listOf("pano-cache", "tile-cache").forEach { name ->
                File(filesDir, name).listFiles()?.forEach { it.delete() }
            }
            val dir139 = File(cacheDir, "export")
            while (true) {
                val listed139 = dir139.listFiles() ?: break
                var count139 = 0
                var oldest139: File? = null
                var oldestKey139 = ""
                for (f139 in listed139) {
                    if (!f139.name.startsWith("tuxunguess-crash-") ||
                        !f139.name.endsWith(".txt")) continue
                    count139++
                    val key139 =
                        if (f139.name == "tuxunguess-crash-log.txt")
                            "" else f139.name
                    if (oldest139 == null || key139 < oldestKey139) {
                        oldest139 = f139
                        oldestKey139 = key139
                    }
                }
                if (count139 <= 3 || oldest139 == null) break
                if (!oldest139.delete()) break
            }
        } catch (_: Throwable) { }
    }

    private fun exportLog(text: String) {
        // 1.10.29 Boot crash export background: this
        // safe-page twin still ran mkdirs + writeText +
        // listFiles/delete synchronously on the main
        // thread (MainActivity's copy went background
        // chunked+deadline in 0.10.361, the clear-cache
        // button on this very page in 0.10.84), so slow
        // or full storage froze the one page that must
        // stay responsive after a crash and the share
        // chooser never came back. Now the whole export
        // runs on a background thread like its twins;
        // the chooser fires from there once the file is
        // written. (Smali reuses the clear-cache
        // Runnable class already in the package, keyed
        // by the String payload; no injected class.)
        Thread { exportLog137(text) }.start()
    }

    private fun exportLog137(text: String) {
        try {
            val dir = File(cacheDir, "export").apply { mkdirs() }
            // 1.10.28 crash filename, Boot twin of the
            // MainActivity export: this safe-page copy
            // still deleted EVERY export file (the
            // keep-newest-3 backups awaiting their
            // share target included; 1.10.27 fixed only
            // the MainActivity twin) and wrote the
            // fixed name that overwrote the previous
            // crash log at the destination. Date+time
            // name, subject names the file, cleanup
            // after the chooser opens keeps newest 3
            // .txt with the just-written file pinned.
            // 1.10.29 cleanup loops until 3 remain (one
            // oldest excess per export never converged
            // from an excess start: each export added
            // one and deleted one), a failed delete
            // stops the loop instead of spinning, and
            // the pre-1.10.28 fixed name counts as
            // oldest (name order read
            // tuxunguess-crash-log.txt as newest forever
            // -- 'l' sorts after every dated year -- so
            // it pinned a keep-3 slot for good). Backup
            // .json/.csv files are never touched: the
            // cleanup counts .txt only, and ordinary
            // exports keep newest 3 per extension.
            val stamp136 = java.text.SimpleDateFormat(
                "yyyyMMdd-HHmmss", java.util.Locale.US)
                .format(java.util.Date())
            val f = File(dir, "tuxunguess-crash-$stamp136.txt")
            // 1.10.29 chunked write under a 10.000s
            // total deadline, the MainActivity twin's
            // caliber; on expiry the partial file is
            // deleted and no chooser fires. The record
            // is bounded at 12000 chars, so this is
            // normally one chunk -- the deadline guards
            // the stalled-storage tail, off the UI
            // thread either way.
            val deadline137 =
                System.currentTimeMillis() + 10_000L
            val bytes137 = text.toByteArray(Charsets.UTF_8)
            java.io.FileOutputStream(f).use { out137 ->
                var off137 = 0
                while (off137 < bytes137.size) {
                    if (System.currentTimeMillis()
                        > deadline137) {
                        f.delete()
                        throw IllegalStateException(
                            "写入超时") // 1.10.29
                    }
                    val n137 = minOf(64 * 1024,
                        bytes137.size - off137)
                    out137.write(bytes137, off137, n137)
                    off137 += n137
                }
            }
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_STREAM, ExportProvider.uriFor(f.name))
                putExtra(Intent.EXTRA_SUBJECT, f.name)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(send, "导出崩溃日志"))
            while (true) {
                val listed136 = dir.listFiles() ?: break
                var count136 = 0
                var oldest136: File? = null
                var oldestKey137 = ""
                for (f136 in listed136) {
                    if (!f136.name.endsWith(".txt")
                        || f136.name == f.name) continue
                    count136++
                    val key137 =
                        if (f136.name
                            == "tuxunguess-crash-log.txt")
                            "" else f136.name
                    if (oldest136 == null
                        || key137 < oldestKey137) {
                        oldest136 = f136
                        oldestKey137 = key137
                    }
                }
                if (count136 <= 2 || oldest136 == null) break
                if (!oldest136.delete()) break
            }
        } catch (_: Throwable) { }
    }
}
