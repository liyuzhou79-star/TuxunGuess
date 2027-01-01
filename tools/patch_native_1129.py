#!/usr/bin/env python3
"""1.10.29 Boot crash-export background + keep-3 convergence (smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so these need smali (Kotlin synced):

- BootActivity exportLog ran mkdirs + writeText + listFiles/delete
  synchronously on the main thread (MainActivity's twin went
  background chunked+deadline in 0.10.361, this page's clear-cache
  button in 0.10.84), so slow/full storage froze the crash safe
  page itself. The old body becomes exportLog137(BootActivity,
  String) -- same p0/p1 positions, no register renumbering -- with
  a 64KB chunked write under a 10s total deadline (partial file
  deleted, no chooser on expiry; the record is bounded at 12000
  chars so normally one chunk). A new exportLog spawner runs it
  on a Thread reusing the package's existing BootActivity$10
  Runnable (the clear-cache thread class), keyed by a
  Ref$ObjectRef holding the String payload;
  safeView$lambda$6$0 branches on that payload type (String =
  export, Button ref = clear cache, unchanged). No injected
  class. One divergence from the Kotlin source: a write that
  throws leaves the stream to the GC finalizer instead of
  use{}-closing it (one fd, failed export only).
- Boot keep-newest-3 deleted one oldest excess per export, which
  never converges from an excess start (each export adds one,
  deletes one). Cleanup now loops to 3, a failed delete stops
  the loop instead of spinning, and the pre-1.10.28 fixed name
  tuxunguess-crash-log.txt counts as oldest in both twins (name
  order read it as newest forever -- 'l' sorts after every dated
  year -- pinning a keep-3 slot). MainActivity's loop also gains
  the failed-delete stop (it spun forever holding exportLock).
  Backup .json/.csv files are untouched either way: crash
  cleanup counts .txt only, ordinary exports keep 3/extension.

.locals: exportLog137 grows 5 -> 12 for the chunk/deadline
registers (p0/p1 shift is assembler-handled; every invoke stays
within v0..v15). All other methods keep their .locals. Register
types were checked per label, including the cleanup loop-back
merge (v0/v1/v3 nulled before the label, v11 pinned to the
legacy-name string on both edges). Idempotent: a decode already
carrying exportLog137 is left alone. After patching (or finding
it already patched) the WHOLE package is scanned with the 1.6.0
scanner: every method's max v-register < .locals, every
p-register within its parameter count, and every 35c/22c/12x
register physically within v0..v15.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)
MARKER = "exportLog137"
LEGACY = "tuxunguess-crash-log.txt"


def rep(s, old, new, n=1):
    assert s.count(old) == n, (s.count(old), old[:100])
    return s.replace(old, new)


SPAWNER = (
    ".method private final exportLog(Ljava/lang/String;)V\n"
    "    .locals 2\n\n"
    "    new-instance v0, Lkotlin/jvm/internal/Ref$ObjectRef;\n\n"
    "    invoke-direct {v0}, Lkotlin/jvm/internal/"
    "Ref$ObjectRef;-><init>()V\n\n"
    "    iput-object p1, v0, Lkotlin/jvm/internal/"
    "Ref$ObjectRef;->element:Ljava/lang/Object;\n\n"
    "    new-instance v1, Ljava/lang/Thread;\n\n"
    "    new-instance p1, Lcom/tuxunguess/android/"
    "BootActivity$10;\n\n"
    "    invoke-direct {p1, p0, v0}, Lcom/tuxunguess/android/"
    "BootActivity$10;-><init>(Lcom/tuxunguess/android/"
    "BootActivity;Lkotlin/jvm/internal/Ref$ObjectRef;)V\n\n"
    "    invoke-direct {v1, p1}, Ljava/lang/Thread;-><init>"
    "(Ljava/lang/Runnable;)V\n\n"
    "    invoke-virtual {v1}, Ljava/lang/Thread;->start()V\n\n"
    "    return-void\n"
    ".end method\n\n"
    ".method private static final exportLog137"
    "(Lcom/tuxunguess/android/BootActivity;"
    "Ljava/lang/String;)V\n"
    "    .locals 12\n")

CHUNK = (
    '    const-string v0, "UTF-8"\n\n'
    "    invoke-virtual {p1, v0}, Ljava/lang/String;"
    "->getBytes(Ljava/lang/String;)[B\n\n"
    "    move-result-object v3\n\n"
    "    new-instance v4, Ljava/io/FileOutputStream;\n\n"
    "    invoke-direct {v4, v1}, Ljava/io/FileOutputStream;"
    "-><init>(Ljava/io/File;)V\n\n"
    "    invoke-static {}, Ljava/lang/System;"
    "->currentTimeMillis()J\n\n"
    "    move-result-wide v7\n\n"
    "    const-wide/16 v9, 0x2710\n\n"
    "    add-long/2addr v7, v9\n\n"
    "    array-length v5, v3\n\n"
    "    const/4 v2, 0x0\n\n"
    "    const/4 v6, 0x0\n\n"
    "    const/4 v11, 0x0\n\n"
    "    const/4 v0, 0x0\n\n"
    "    :crash137_write\n"
    "    if-ge v2, v5, :crash137_written\n\n"
    "    invoke-static {}, Ljava/lang/System;"
    "->currentTimeMillis()J\n\n"
    "    move-result-wide v9\n\n"
    "    cmp-long v0, v9, v7\n\n"
    "    if-gtz v0, :crash137_expired\n\n"
    "    sub-int v6, v5, v2\n\n"
    "    const v0, 0x10000\n\n"
    "    if-le v6, v0, :crash137_n\n\n"
    "    move v6, v0\n\n"
    "    :crash137_n\n"
    "    invoke-virtual {v4, v3, v2, v6}, Ljava/io/"
    "OutputStream;->write([BII)V\n\n"
    "    add-int/2addr v2, v6\n\n"
    "    goto :crash137_write\n\n"
    "    :crash137_expired\n"
    "    invoke-virtual {v4}, Ljava/io/OutputStream;"
    "->close()V\n\n"
    "    invoke-virtual {v1}, Ljava/io/File;->delete()Z\n\n"
    "    const/4 v0, 0x0\n\n"
    "    const/4 v1, 0x0\n\n"
    "    const/4 v3, 0x0\n\n"
    f'    const-string v11, "{LEGACY}"\n\n'
    "    goto :cond_5\n\n"
    "    :crash137_written\n"
    "    invoke-virtual {v4}, Ljava/io/OutputStream;"
    "->close()V\n")


def main():
    dec = Path(sys.argv[1])
    base = dec / "smali/com/tuxunguess/android"
    target = base / "MainActivity.smali"
    boot = base / "BootActivity.smali"
    s = target.read_text()
    b = boot.read_text()
    if MARKER in b:
        print("already patched, exportLog137 present")
    else:
        # --- Boot: old body -> exportLog137 static, spawner ---
        b = rep(b,
            ".method private final exportLog"
            "(Ljava/lang/String;)V\n    .locals 5\n",
            SPAWNER)
        # --- Boot: chunked write + deadline replaces writeText
        # v1 file, p0 this, p1 text; v2 offset, v3 bytes,
        # v4 stream, v5 len, v6 n, v7:v8 deadline,
        # v9:v10 now, v11 legacy string later, v0 temp
        b = rep(b,
            "    const/4 v0, 0x2\n\n"
            "    const/4 v2, 0x0\n\n"
            "    .line 697\n"
            "    invoke-static {v1, p1, v2, v0, v2}, "
            "Lkotlin/io/FilesKt;->writeText$default"
            "(Ljava/io/File;Ljava/lang/String;"
            "Ljava/nio/charset/Charset;ILjava/lang/Object;)V\n",
            CHUNK)
        # --- Boot: cleanup loop-back label (null v0/v1/v3 and
        # pin v11 string so entry/back-edge types merge)
        b = rep(b,
            "    invoke-virtual {p0, p1}, Landroid/content/"
            "Context;->startActivity"
            "(Landroid/content/Intent;)V\n\n"
            "    invoke-virtual {v4}, Ljava/io/File;"
            "->getParentFile()Ljava/io/File;\n",
            "    invoke-virtual {p0, p1}, Landroid/content/"
            "Context;->startActivity"
            "(Landroid/content/Intent;)V\n\n"
            "    const/4 v0, 0x0\n\n"
            "    const/4 v1, 0x0\n\n"
            "    const/4 v3, 0x0\n\n"
            f'    const-string v11, "{LEGACY}"\n\n'
            "    :crash137_again\n"
            "    invoke-virtual {v4}, Ljava/io/File;"
            "->getParentFile()Ljava/io/File;\n")
        # --- Boot: legacy name is oldest (v11), v5 temp ---
        b = rep(b,
            "    const-string p0, \".txt\"\n\n"
            "    const/4 v3, 0x0\n\n"
            "    const/4 v2, 0x0\n\n"
            "    const/4 p1, 0x0\n",
            "    const-string p0, \".txt\"\n\n"
            "    const/4 v3, 0x0\n\n"
            "    const/4 v2, 0x0\n\n"
            "    const/4 p1, 0x0\n\n"
            f'    const-string v11, "{LEGACY}"\n')
        b = rep(b,
            "    if-eqz p1, :cond_2\n\n"
            "    invoke-virtual {v1, v2}, Ljava/lang/String;"
            "->compareTo(Ljava/lang/String;)I\n",
            "    if-eqz p1, :cond_2\n\n"
            "    invoke-virtual {v2, v11}, Ljava/lang/String;"
            "->equals(Ljava/lang/Object;)Z\n\n"
            "    move-result v5\n\n"
            "    if-nez v5, :cond_3\n\n"
            "    invoke-virtual {v1, v11}, Ljava/lang/String;"
            "->equals(Ljava/lang/Object;)Z\n\n"
            "    move-result v5\n\n"
            "    if-nez v5, :cond_2\n\n"
            "    invoke-virtual {v1, v2}, Ljava/lang/String;"
            "->compareTo(Ljava/lang/String;)I\n")
        # --- Boot: loop to 3, failed delete stops ---
        b = rep(b,
            "    :cond_4\n"
            "    if-eqz p1, :cond_5\n\n"
            "    invoke-virtual {p1}, Ljava/io/File;"
            "->delete()Z\n"
            "    :try_end_0\n",
            "    :cond_4\n"
            "    if-eqz p1, :cond_5\n\n"
            "    invoke-virtual {p1}, Ljava/io/File;"
            "->delete()Z\n\n"
            "    move-result v1\n\n"
            "    if-eqz v1, :cond_5\n\n"
            "    goto :crash137_again\n"
            "    :try_end_0\n")
        # --- Boot: clear-cache thread branch on payload ---
        b = rep(b,
            ".method private static final "
            "safeView$lambda$6$0(Lcom/tuxunguess/android/"
            "BootActivity;Lkotlin/jvm/internal/"
            "Ref$ObjectRef;)V\n"
            "    .locals 1\n\n"
            "    .line 649\n"
            "    invoke-direct {p0}, Lcom/tuxunguess/android/"
            "BootActivity;->clearCaches()V\n",
            ".method private static final "
            "safeView$lambda$6$0(Lcom/tuxunguess/android/"
            "BootActivity;Lkotlin/jvm/internal/"
            "Ref$ObjectRef;)V\n"
            "    .locals 1\n\n"
            "    iget-object v0, p1, Lkotlin/jvm/internal/"
            "Ref$ObjectRef;->element:Ljava/lang/Object;\n\n"
            "    instance-of v0, v0, Ljava/lang/String;\n\n"
            "    if-eqz v0, :cond_clear137\n\n"
            "    iget-object v0, p1, Lkotlin/jvm/internal/"
            "Ref$ObjectRef;->element:Ljava/lang/Object;\n\n"
            "    check-cast v0, Ljava/lang/String;\n\n"
            "    invoke-static {p0, v0}, Lcom/tuxunguess/"
            "android/BootActivity;->exportLog137"
            "(Lcom/tuxunguess/android/BootActivity;"
            "Ljava/lang/String;)V\n\n"
            "    return-void\n\n"
            "    :cond_clear137\n"
            "    .line 649\n"
            "    invoke-direct {p0}, Lcom/tuxunguess/android/"
            "BootActivity;->clearCaches()V\n")
        boot.write_text(b)

        # --- MainActivity: legacy oldest + delete stop ---
        # Labels arrive as cond_*/goto_* when decoding the
        # 1.10.28 APK (the pack flow) or crash136_* when
        # 1128 was applied in the same run; accept both.
        def rep_any(src, olds, news):
            for o, nw in zip(olds, news):
                if src.count(o) == 1:
                    return src.replace(o, nw)
            raise AssertionError([src.count(o) for o in olds])
        for oldest_l, next_l, done_l, again_l in [
                (":cond_2", ":cond_3", ":cond_5", ":goto_2"),
                (":crash136_oldest", ":crash136_next",
                 ":crash136_done", ":crash136_again")]:
            o = ("    add-int/lit8 v5, v5, 0x1\n\n"
                 f"    if-eqz p1, {oldest_l}\n\n"
                 "    invoke-virtual {v7, v4}, Ljava/lang/String;"
                 "->compareTo(Ljava/lang/String;)I\n")
            if s.count(o) == 1:
                break
        else:
            raise AssertionError("main oldest loop not found")
        s = s.replace(o,
            "    add-int/lit8 v5, v5, 0x1\n\n"
            f"    if-eqz p1, {oldest_l}\n\n"
            f'    const-string v6, "{LEGACY}"\n\n'
            "    invoke-virtual {v4, v6}, Ljava/lang/String;"
            "->equals(Ljava/lang/Object;)Z\n\n"
            "    move-result v6\n\n"
            f"    if-nez v6, {next_l}\n\n"
            f'    const-string v6, "{LEGACY}"\n\n'
            "    invoke-virtual {v7, v6}, Ljava/lang/String;"
            "->equals(Ljava/lang/Object;)Z\n\n"
            "    move-result v6\n\n"
            f"    if-nez v6, {oldest_l}\n\n"
            "    invoke-virtual {v7, v4}, Ljava/lang/String;"
            "->compareTo(Ljava/lang/String;)I\n")
        s = rep(s,
            "    invoke-virtual {p1}, Ljava/io/File;"
            "->delete()Z\n\n"
            f"    goto {again_l}\n",
            "    invoke-virtual {p1}, Ljava/io/File;"
            "->delete()Z\n\n"
            "    move-result v7\n\n"
            f"    if-eqz v7, {done_l}\n\n"
            f"    goto {again_l}\n")
        target.write_text(s)
        print("patched BootActivity exportLog137 + "
              "MainActivity crash137")
    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for x in bad[:20]:
        print("VIOLATION", x)
    assert not bad, "locals scan failed"
    assert MARKER in boot.read_text()
    # 1.10.30: crash137_again label does not survive a
    # decode of the 1.10.29 APK (renamed cond_*/goto_*),
    # so the already-patched path failed its own assert;
    # exportLog137 above is the decode-stable marker.
    print("PATCH1129_OK")


if __name__ == "__main__":
    main()
