#!/usr/bin/env python3
"""1.10.30 clear-cache export caliber + version labels (smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so these need smali (Kotlin synced):

- Clear-cache (Boot clearCaches + MainActivity clearCrashCaches
  twin) deleted the WHOLE cache/export directory, taking the
  keep-newest-3 backups still awaiting their share target (the
  crash-export cleanup already counted .txt only, ordinary
  exports keep 3 per extension). Both twins now delete only
  tuxunguess-crash-*.txt in export -- the crash log on the safe
  page stays copyable/re-exportable -- while pano-cache and
  tile-cache still clear whole and backups/other exports stay.
  Button wording says so. No new class, no .locals change:
  Boot reuses dead v3/v4, Main dead v8/v9, both nulled before
  their export loop so entry/back-edge register types merge
  (name String vs null, verdict int vs 0).
- Hardcoded version labels were long stale: CrashLog
  VERSION_LABEL "0.10.106" (every crash record/sentinel),
  diagnostic report "0.10.244 (258)", User-Agent
  "TuxunGuess/0.10.244" / "TuxunGuess/0.10", About/subtitle
  source "1.4.0" (pack sed kept the package copy current).
  All re-sync from tools/version.txt on every pack, so the
  labels cannot drift stale again while this patch runs.

Idempotent: a decode already carrying clear138 skips the
clear-cache edits; version/wording sync is regex/string
replacement to the current values either way. After patching
(or finding it already patched) the WHOLE package is scanned
with the 1.6.0 scanner: every method's max v-register <
.locals, every p-register within its parameter count, and
every 35c/22c/12x register physically within v0..v15.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)
# Decode-stable marker: the clear138 label is renamed
# cond_*/goto_* when the 1.10.30 APK is decoded for the
# next pack (the 1129 crash137_again trap); the button
# wording string survives.
MARKER = U("清缓存（不清成绩、令牌、备份）")
# 1.10.31 wording supersedes MARKER (newest crash logs
# kept too); a decode of 1.10.31+ carries only the new
# string, and clear138 is already in -- accept either.
MARKER139 = U("清缓存（不清成绩、令牌、备份、最新日志）")
CRASH_PREFIX = "tuxunguess-crash-"


def rep(s, old, new, n=1):
    assert s.count(old) == n, (s.count(old), old[:100])
    return s.replace(old, new)


def version_sync(base, ver, code):
    """Re-sync every hardcoded version label to version.txt."""
    crash = base / "CrashLog.smali"
    c = crash.read_text()
    c, n1 = re.subn(r'(VERSION_LABEL:Ljava/lang/String; = ")[0-9.]+(")',
                    r"\g<1>" + ver + r"\g<2>", c)
    c, n2 = re.subn(r'("v)[0-9.]+( thread=")', r"\g<1>" + ver + r"\g<2>", c)
    c, n3 = re.subn(r'(" v)[0-9.]+( thread=")', r"\g<1>" + ver + r"\g<2>", c)
    c, n4 = re.subn(r'(" v)[0-9.]+(")', r"\g<1>" + ver + r"\g<2>", c)
    assert n1 == 1 and n2 == 1 and n3 == 2 and n4 == 1, (n1, n2, n3, n4)
    crash.write_text(c)
    diag = U("版本: ")
    about = U("版本 ")
    sub = U("· ")
    seen_diag = 0
    for f in sorted(base.glob("*.smali")):
        s = f.read_text()
        s, nd = re.subn(re.escape(diag) + r"[0-9.]+ \([0-9]+\)",
                        lambda m: diag + ver + " (" + code + ")", s)
        seen_diag += nd
        s = re.sub(r"TuxunGuess/[0-9]+(?:\.[0-9]+)*",
                   "TuxunGuess/" + ver, s)
        s = re.sub(re.escape(about) + r"[0-9.]+(?=\")",
                   lambda m: about + ver, s)
        s = re.sub(re.escape(sub) + r"[0-9.]+(?=\")",
                   lambda m: sub + ver, s)
        f.write_text(s)
    assert seen_diag == 1, seen_diag


def main():
    dec = Path(sys.argv[1])
    base = dec / "smali/com/tuxunguess/android"
    ver, code = (Path(__file__).resolve().parent
                 / "version.txt").read_text().split()
    target = base / "MainActivity.smali"
    boot = base / "BootActivity.smali"
    s = target.read_text()
    b = boot.read_text()
    if (MARKER in b or MARKER139 in b) and \
            (MARKER in s or MARKER139 in s):
        print("already patched, clear138 wording present")
    else:
        # --- Boot clearCaches: export deletes crash logs only.
        # v0 len, p0 array, v1 file, v2 index; v3 name, v4
        # prefix/verdict (dead here, nulled before the loop).
        b = rep(b,
            "    if-eqz p0, :cond_2\n\n"
            "    .line 719\n"
            "    array-length v0, p0\n",
            "    if-eqz p0, :cond_2\n\n"
            "    const/4 v3, 0x0\n\n"
            "    const/4 v4, 0x0\n\n"
            "    .line 719\n"
            "    array-length v0, p0\n")
        b = rep(b,
            "    aget-object v1, p0, v2\n\n"
            "    .line 688\n"
            "    invoke-virtual {v1}, Ljava/io/File;->delete()Z\n"
            "    :try_end_0\n",
            "    aget-object v1, p0, v2\n\n"
            "    invoke-virtual {v1}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v3\n\n"
            f'    const-string v4, "{CRASH_PREFIX}"\n\n'
            "    invoke-virtual {v3, v4}, Ljava/lang/String;"
            "->startsWith(Ljava/lang/String;)Z\n\n"
            "    move-result v4\n\n"
            "    if-eqz v4, :clear138_next\n\n"
            '    const-string v4, ".txt"\n\n'
            "    invoke-virtual {v3, v4}, Ljava/lang/String;"
            "->endsWith(Ljava/lang/String;)Z\n\n"
            "    move-result v4\n\n"
            "    if-eqz v4, :clear138_next\n\n"
            "    .line 688\n"
            "    invoke-virtual {v1}, Ljava/io/File;->delete()Z\n"
            "    :try_end_0\n")
        b = rep(b,
            "    add-int/lit8 v2, v2, 0x1\n\n"
            "    goto :goto_1\n",
            "    :clear138_next\n"
            "    add-int/lit8 v2, v2, 0x1\n\n"
            "    goto :goto_1\n")
        boot.write_text(b)

        # --- MainActivity clearCrashCaches twin (the $277
        # lambda body): v4 index, v5 len, v6 file, v0:v1
        # deadline, v2 exportLock; v8 name, v9 prefix/verdict
        # (dead here, nulled before the loop). Name check
        # runs before the deadline check so kept backups
        # never consume the clear budget.
        s = rep(s,
            "    array-length v5, v3\n\n"
            "    :goto_3\n"
            "    if-ge v4, v5, :cond_4\n\n"
            "    aget-object v6, v3, v4\n",
            "    array-length v5, v3\n\n"
            "    const/4 v8, 0x0\n\n"
            "    const/4 v9, 0x0\n\n"
            "    :goto_3\n"
            "    if-ge v4, v5, :cond_4\n\n"
            "    aget-object v6, v3, v4\n\n"
            "    invoke-virtual {v6}, Ljava/io/File;"
            "->getName()Ljava/lang/String;\n\n"
            "    move-result-object v8\n\n"
            f'    const-string v9, "{CRASH_PREFIX}"\n\n'
            "    invoke-virtual {v8, v9}, Ljava/lang/String;"
            "->startsWith(Ljava/lang/String;)Z\n\n"
            "    move-result v9\n\n"
            "    if-eqz v9, :clear138_next\n\n"
            '    const-string v9, ".txt"\n\n'
            "    invoke-virtual {v8, v9}, Ljava/lang/String;"
            "->endsWith(Ljava/lang/String;)Z\n\n"
            "    move-result v9\n\n"
            "    if-eqz v9, :clear138_next\n")
        s = rep(s,
            "    invoke-virtual {v6}, Ljava/io/File;->delete()Z\n\n"
            "    add-int/lit8 v4, v4, 0x1\n\n"
            "    goto :goto_3\n",
            "    invoke-virtual {v6}, Ljava/io/File;->delete()Z\n\n"
            "    :clear138_next\n"
            "    add-int/lit8 v4, v4, 0x1\n\n"
            "    goto :goto_3\n")
        target.write_text(s)
        print("patched clear138 Boot + MainActivity twins")

    # --- button wording: backups survive clear-cache now
    for f in (boot, target):
        t = f.read_text()
        t = t.replace(U("清缓存（不清成绩和令牌）"),
                      U("清缓存（不清成绩、令牌、备份）"))
        t = t.replace(U("缓存已清除（成绩和令牌没动）"),
                      U("缓存已清除（成绩、令牌、备份没动）"))
        f.write_text(t)

    version_sync(base, ver, code)
    print(f"version labels synced to {ver} ({code})")

    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for x in bad[:20]:
        print("VIOLATION", x)
    assert not bad, "locals scan failed"
    assert MARKER in boot.read_text() or MARKER139 in boot.read_text()
    assert MARKER in target.read_text() or MARKER139 in target.read_text()
    print("PATCH1130_OK")


if __name__ == "__main__":
    main()
