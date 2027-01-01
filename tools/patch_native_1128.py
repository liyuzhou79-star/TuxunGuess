#!/usr/bin/env python3
"""1.10.28 crash-log filename / preview overall (smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so these need smali (Kotlin synced):

- Crash filename, MainActivity twin: fixed name overwrote the
  previous crash log at the share destination, and deleting
  every old .txt before the write killed the previous log
  still awaiting its share target. Date+time name
  (tuxunguess-crash-yyyyMMdd-HHmmss.txt), cleanup after the
  write keeps newest 3 .txt with the just-written file pinned
  (name order is chronological), subject names the file.
  The 1.10.27 delete loop also clobbered its array-length
  register v4 with ".txt" -- an int/String type-merge conflict
  at the loop head that the locals scan cannot see; the loop
  is removed whole.
- Crash filename, BootActivity twin: the safe-page copy still
  deleted EVERY export file (keep-newest-3 backups awaiting
  their share target included; 1.10.27 fixed only the
  MainActivity twin) and wrote the same fixed name. Same
  date+time name and subject; cleanup after the chooser opens
  deletes the oldest excess .txt (one per export, the
  .locals 5 register budget; steady state keeps 3, pinned).
- Preview overall length: 1.10.26 bound the JS lines and
  1.10.27 the native main+footer separately, but the dialog
  shows both (~771 chars maximal). Native main spaces/units
  tightened, footer one line; JS side in index.html.

.locals never changes; only dead registers are used (verified
per site in the comments below). Idempotent: a decode already
carrying the crash136 name builder is left alone. After
patching (or finding it already patched) the WHOLE package is
scanned with the 1.6.0 scanner: every method's max v-register
< .locals, every p-register within its parameter count, and
every 35c/22c/12x register physically within v0..v15.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)

PREVIEW136 = [
    ("导出 ", "导出"),
    ("收藏未含（留本机）· ", "收藏未含（留本机）·"),
    ("收藏 ", "收藏"),
    (" 个 · ", "个·"),
    ("题单 ", "题单"),
    (" 份。", "份。"),
    ("\\n遇到街 ", "\\n遇到街"),
    (" · 收藏国 ", "·收藏国"),
    (" · 收藏市 ", "·收藏市"),
    ("\\n索引 ", "\\n索引"),
    (" 条 · 新街 ", "条·新街"),
    (" 条（与本机并集）", "条（与本机并集）"),
    ("历史 ", "历史"),
    (" 局 · 每日 ", "局·每日"),
    (" 天 · ", "天·"),
    ("\\n\\n合并：保留本机，只补缺（推荐）。\\n"
     "覆盖：整体替换，不能恢复。",
     "\\n\\n合并保留本机，只补缺（推荐）；"
     "覆盖整体替换，不能恢复。"),
]
MARKER = "crash136_again"
# 1.10.29: label names do not survive an apktool decode
# (renamed goto_*/cond_*), so a 1.10.28 decode looked
# unpatched and re-applying failed the pack chain. The
# quoted filename-prefix builder string survives decode
# and only exists once this patch has run.
MARKER137 = '"tuxunguess-crash-"'


def rep(s, old, new, n=1):
    assert s.count(old) == n, (s.count(old), old[:100])
    return s.replace(old, new)


def name_builder(dst, tmp, tmp2):
    """crash136 date+time filename into dst; tmp/tmp2 dead."""
    return (
        f"    new-instance {tmp}, Ljava/text/SimpleDateFormat;\n\n"
        f'    const-string {tmp2}, "yyyyMMdd-HHmmss"\n\n'
        f"    sget-object {dst}, Ljava/util/Locale;->US:"
        "Ljava/util/Locale;\n\n"
        f"    invoke-direct {{{tmp}, {tmp2}, {dst}}}, "
        "Ljava/text/SimpleDateFormat;-><init>"
        "(Ljava/lang/String;Ljava/util/Locale;)V\n\n"
        f"    new-instance {tmp2}, Ljava/util/Date;\n\n"
        f"    invoke-direct {{{tmp2}}}, "
        "Ljava/util/Date;-><init>()V\n\n"
        f"    invoke-virtual {{{tmp}, {tmp2}}}, "
        "Ljava/text/DateFormat;->format"
        "(Ljava/util/Date;)Ljava/lang/String;\n\n"
        f"    move-result-object {tmp}\n\n"
        f"    new-instance {dst}, Ljava/lang/StringBuilder;\n\n"
        f'    const-string {tmp2}, "tuxunguess-crash-"\n\n'
        f"    invoke-direct {{{dst}, {tmp2}}}, "
        "Ljava/lang/StringBuilder;-><init>"
        "(Ljava/lang/String;)V\n\n"
        f"    invoke-virtual {{{dst}, {tmp}}}, "
        "Ljava/lang/StringBuilder;->append"
        "(Ljava/lang/String;)Ljava/lang/StringBuilder;\n\n"
        f'    const-string {tmp2}, ".txt"\n\n'
        f"    invoke-virtual {{{dst}, {tmp2}}}, "
        "Ljava/lang/StringBuilder;->append"
        "(Ljava/lang/String;)Ljava/lang/StringBuilder;\n\n"
        f"    invoke-virtual {{{dst}}}, "
        "Ljava/lang/StringBuilder;->toString()"
        "Ljava/lang/String;\n\n"
        f"    move-result-object {dst}\n")


def main():
    dec = Path(sys.argv[1])
    base = dec / "smali/com/tuxunguess/android"
    target = base / "MainActivity.smali"
    boot = base / "BootActivity.smali"
    s = target.read_text()
    b = boot.read_text()
    if MARKER in s or MARKER137 in s:
        print("already patched, crash136 present")
    else:
        # --- preview136 main copy (string level) ---
        for old, new in PREVIEW136:
            s = rep(s, '"' + U(old) + '"', '"' + U(new) + '"')
        s = rep(s, 'const-string v9, " ' + U("条") + '"',
                'const-string v9, "' + U("条") + '"')
        # --- crash136 MainActivity: drop pre-delete loop ---
        # v0 lock, v1 dir, v3 write offset (0), p0/p1 alive;
        # the loop's v4 length clobber goes with it
        s = rep(s,
            "    .line 6938\n"
            "    invoke-virtual {v1}, Ljava/io/File;"
            "->listFiles()[Ljava/io/File;\n\n"
            "    move-result-object v2\n\n"
            "    const/4 v3, 0x0\n\n"
            "    if-eqz v2, :cond_1\n\n"
            "    .line 6940\n"
            "    array-length v4, v2\n\n"
            "    move v5, v3\n\n"
            "    :goto_0\n"
            "    if-ge v5, v4, :cond_1\n\n"
            "    aget-object v6, v2, v5\n\n"
            "    invoke-virtual {v6}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v7\n\n"
            '    const-string v4, ".txt"\n\n'
            "    invoke-virtual {v7, v4}, Ljava/lang/String;"
            "->endsWith(Ljava/lang/String;)Z\n\n"
            "    move-result v7\n\n"
            "    if-eqz v7, :cond_0\n\n"
            "    invoke-virtual {v6}, Ljava/io/File;"
            "->delete()Z\n\n"
            "    :cond_0\n"
            "    add-int/lit8 v5, v5, 0x1\n\n"
            "    goto :goto_0\n",
            "    const/4 v3, 0x0\n\n"
            "    goto :cond_1\n")
        # --- crash136 filename into v4 (v5/v6 dead) ---
        s = rep(s,
            '    const-string v4, "tuxunguess-crash-log.txt"\n',
            name_builder("v4", "v5", "v6"))
        # --- crash136 keep-newest-3 after write ---
        # v0 lock, v2 f, p0 this alive; v1 array, v3 i,
        # v4 oldest name, v5 count, v6/v7 temps, p1 oldest
        s = rep(s,
            "    invoke-static {v1, p1}, Lkotlin/io/CloseableKt;"
            "->closeFinally(Ljava/io/Closeable;"
            "Ljava/lang/Throwable;)V\n\n"
            "    .line 6962\n"
            "    sget-object p1, Lcom/tuxunguess/android/"
            "ExportProvider;->Companion:"
            "Lcom/tuxunguess/android/ExportProvider$Companion;\n\n"
            "    invoke-virtual {v2}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v1\n",
            "    invoke-static {v1, p1}, Lkotlin/io/CloseableKt;"
            "->closeFinally(Ljava/io/Closeable;"
            "Ljava/lang/Throwable;)V\n\n"
            "    :crash136_again\n"
            "    invoke-virtual {v2}, Ljava/io/File;"
            "->getParentFile()Ljava/io/File;\n\n"
            "    move-result-object v1\n\n"
            "    if-eqz v1, :crash136_done\n\n"
            "    invoke-virtual {v1}, Ljava/io/File;"
            "->listFiles()[Ljava/io/File;\n\n"
            "    move-result-object v1\n\n"
            "    if-eqz v1, :crash136_done\n\n"
            "    const/4 v3, 0x0\n\n"
            "    const/4 v5, 0x0\n\n"
            "    const/4 v4, 0x0\n\n"
            "    const/4 p1, 0x0\n\n"
            "    :crash136_loop\n"
            "    array-length v7, v1\n\n"
            "    if-ge v3, v7, :crash136_after\n\n"
            "    aget-object v6, v1, v3\n\n"
            "    invoke-virtual {v6}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v7\n\n"
            '    const-string v6, ".txt"\n\n'
            "    invoke-virtual {v7, v6}, Ljava/lang/String;"
            "->endsWith(Ljava/lang/String;)Z\n\n"
            "    move-result v6\n\n"
            "    if-eqz v6, :crash136_next\n\n"
            "    invoke-virtual {v2}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v6\n\n"
            "    invoke-virtual {v7, v6}, Ljava/lang/String;"
            "->equals(Ljava/lang/Object;)Z\n\n"
            "    move-result v6\n\n"
            "    if-nez v6, :crash136_next\n\n"
            "    add-int/lit8 v5, v5, 0x1\n\n"
            "    if-eqz p1, :crash136_oldest\n\n"
            "    invoke-virtual {v7, v4}, Ljava/lang/String;"
            "->compareTo(Ljava/lang/String;)I\n\n"
            "    move-result v6\n\n"
            "    if-gez v6, :crash136_next\n\n"
            "    :crash136_oldest\n"
            "    aget-object p1, v1, v3\n\n"
            "    move-object v4, v7\n\n"
            "    :crash136_next\n"
            "    const/4 v7, 0x0\n\n"
            "    add-int/lit8 v3, v3, 0x1\n\n"
            "    goto :crash136_loop\n\n"
            "    :crash136_after\n"
            "    const/4 v7, 0x2\n\n"
            "    if-le v5, v7, :crash136_done\n\n"
            "    if-eqz p1, :crash136_done\n\n"
            "    invoke-virtual {p1}, Ljava/io/File;"
            "->delete()Z\n\n"
            "    goto :crash136_again\n\n"
            "    :crash136_done\n"
            "    .line 6962\n"
            "    sget-object p1, Lcom/tuxunguess/android/"
            "ExportProvider;->Companion:"
            "Lcom/tuxunguess/android/ExportProvider$Companion;\n\n"
            "    invoke-virtual {v2}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v1\n\n"
            "    move-object v3, v1\n")
        # subject = actual filename (saved in v3)
        s = rep(s,
            '    const-string v2, "TuxunGuess '
            + U("崩溃日志") + '"\n',
            "    move-object v2, v3\n")
        target.write_text(s)

        # --- crash136 BootActivity twin ---
        # drop delete-everything loop (v0 dir, p0/p1 alive)
        b = rep(b,
            "    .line 695\n"
            "    invoke-virtual {v0}, Ljava/io/File;"
            "->listFiles()[Ljava/io/File;\n\n"
            "    move-result-object v1\n\n"
            "    if-eqz v1, :cond_0\n\n"
            "    .line 721\n"
            "    array-length v2, v1\n\n"
            "    const/4 v3, 0x0\n\n"
            "    :goto_0\n"
            "    if-ge v3, v2, :cond_0\n\n"
            "    aget-object v4, v1, v3\n\n"
            "    .line 695\n"
            "    invoke-virtual {v4}, Ljava/io/File;"
            "->delete()Z\n\n"
            "    add-int/lit8 v3, v3, 0x1\n\n"
            "    goto :goto_0\n",
            "")
        # filename into v2 (v3/v4 dead, v0 dir, v1 file)
        b = rep(b,
            '    const-string v2, "tuxunguess-crash-log.txt"\n',
            name_builder("v2", "v3", "v4"))
        # save f in v4, name in v3 (both dead at uriFor)
        b = rep(b,
            "    sget-object v2, Lcom/tuxunguess/android/"
            "ExportProvider;->Companion:"
            "Lcom/tuxunguess/android/ExportProvider$Companion;\n\n"
            "    invoke-virtual {v1}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v1\n",
            "    sget-object v2, Lcom/tuxunguess/android/"
            "ExportProvider;->Companion:"
            "Lcom/tuxunguess/android/ExportProvider$Companion;\n\n"
            "    move-object v4, v1\n\n"
            "    invoke-virtual {v1}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v1\n\n"
            "    move-object v3, v1\n")
        # subject = actual filename (saved in v3)
        b = rep(b,
            '    const-string v1, "TuxunGuess '
            + U("崩溃日志") + '"\n',
            "    move-object v1, v3\n")
        # cleanup after chooser: v4 f pinned, v0 array,
        # v3 i, v1 temp, v2 oldest name / temp, p0 count
        # then ".txt", p1 oldest; one oldest excess
        b = rep(b,
            '    const-string v0, "' + U("导出崩溃日志") + '"\n\n'
            "    invoke-static {p1, v0}, Landroid/content/"
            "Intent;->createChooser(Landroid/content/Intent;"
            "Ljava/lang/CharSequence;)Landroid/content/Intent;\n\n"
            "    move-result-object p1\n\n"
            "    invoke-virtual {p0, p1}, Landroid/content/"
            "Context;->startActivity"
            "(Landroid/content/Intent;)V\n"
            "    :try_end_0\n",
            '    const-string v0, "' + U("导出崩溃日志") + '"\n\n'
            "    invoke-static {p1, v0}, Landroid/content/"
            "Intent;->createChooser(Landroid/content/Intent;"
            "Ljava/lang/CharSequence;)Landroid/content/Intent;\n\n"
            "    move-result-object p1\n\n"
            "    invoke-virtual {p0, p1}, Landroid/content/"
            "Context;->startActivity"
            "(Landroid/content/Intent;)V\n\n"
            "    invoke-virtual {v4}, Ljava/io/File;"
            "->getParentFile()Ljava/io/File;\n\n"
            "    move-result-object v0\n\n"
            "    if-eqz v0, :crash136_done\n\n"
            "    invoke-virtual {v0}, Ljava/io/File;"
            "->listFiles()[Ljava/io/File;\n\n"
            "    move-result-object v0\n\n"
            "    if-eqz v0, :crash136_done\n\n"
            "    const/4 v3, 0x0\n\n"
            "    const/4 p0, 0x0\n\n"
            "    :crash136_count\n"
            "    array-length v1, v0\n\n"
            "    if-ge v3, v1, :crash136_counted\n\n"
            "    aget-object v1, v0, v3\n\n"
            "    invoke-virtual {v1}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v1\n\n"
            '    const-string v2, ".txt"\n\n'
            "    invoke-virtual {v1, v2}, Ljava/lang/String;"
            "->endsWith(Ljava/lang/String;)Z\n\n"
            "    move-result v1\n\n"
            "    if-eqz v1, :crash136_cnext\n\n"
            "    aget-object v1, v0, v3\n\n"
            "    invoke-virtual {v1, v4}, Ljava/io/File;"
            "->equals(Ljava/lang/Object;)Z\n\n"
            "    move-result v1\n\n"
            "    if-nez v1, :crash136_cnext\n\n"
            "    add-int/lit8 p0, p0, 0x1\n\n"
            "    :crash136_cnext\n"
            "    const/4 v1, 0x0\n\n"
            "    add-int/lit8 v3, v3, 0x1\n\n"
            "    goto :crash136_count\n\n"
            "    :crash136_counted\n"
            "    const/4 v1, 0x2\n\n"
            "    if-le p0, v1, :crash136_done\n\n"
            '    const-string p0, ".txt"\n\n'
            "    const/4 v3, 0x0\n\n"
            "    const/4 v2, 0x0\n\n"
            "    const/4 p1, 0x0\n\n"
            "    :crash136_loop\n"
            "    array-length v1, v0\n\n"
            "    if-ge v3, v1, :crash136_after\n\n"
            "    aget-object v1, v0, v3\n\n"
            "    invoke-virtual {v1}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v1\n\n"
            "    invoke-virtual {v1, p0}, Ljava/lang/String;"
            "->endsWith(Ljava/lang/String;)Z\n\n"
            "    move-result v1\n\n"
            "    if-eqz v1, :crash136_next\n\n"
            "    aget-object v1, v0, v3\n\n"
            "    invoke-virtual {v1, v4}, Ljava/io/File;"
            "->equals(Ljava/lang/Object;)Z\n\n"
            "    move-result v1\n\n"
            "    if-nez v1, :crash136_next\n\n"
            "    aget-object v1, v0, v3\n\n"
            "    invoke-virtual {v1}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v1\n\n"
            "    if-eqz p1, :crash136_oldest\n\n"
            "    invoke-virtual {v1, v2}, Ljava/lang/String;"
            "->compareTo(Ljava/lang/String;)I\n\n"
            "    move-result v1\n\n"
            "    if-gez v1, :crash136_next\n\n"
            "    :crash136_oldest\n"
            "    aget-object p1, v0, v3\n\n"
            "    aget-object v1, v0, v3\n\n"
            "    invoke-virtual {v1}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v2\n\n"
            "    :crash136_next\n"
            "    const/4 v1, 0x0\n\n"
            "    add-int/lit8 v3, v3, 0x1\n\n"
            "    goto :crash136_loop\n\n"
            "    :crash136_after\n"
            "    if-eqz p1, :crash136_done\n\n"
            "    invoke-virtual {p1}, Ljava/io/File;"
            "->delete()Z\n\n"
            "    :crash136_done\n"
            "    :try_end_0\n")
        boot.write_text(b)
        print("patched MainActivity+BootActivity crash136/preview136")
    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for x in bad[:20]:
        print("VIOLATION", x)
    assert not bad, "locals scan failed"
    assert MARKER137 in target.read_text()
    assert MARKER137 in boot.read_text()
    print("PATCH1128_OK")


if __name__ == "__main__":
    main()
