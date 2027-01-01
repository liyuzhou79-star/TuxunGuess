#!/usr/bin/env python3
"""1.10.31 clear-cache keeps newest 3 crash logs (smali).

pack.sh decodes the previous APK and swaps index.html; the
native layer is not recompiled, so this needs smali (Kotlin
synced):

- Clear-cache (Boot clearCaches + MainActivity
  clearCrashCaches twin) deleted EVERY tuxunguess-crash-*.txt
  in cache/export since 1.10.30 (backups saved then), taking
  the newest crash logs still awaiting their share target --
  the exact loss the keep-newest-3 export cleanup exists to
  prevent. Both twins now keep the newest 3 crash logs (the
  backup/crash-export keep-3 caliber; the pre-1.10.28 fixed
  name tuxunguess-crash-log.txt counts as oldest, name order
  otherwise) and delete only older excess, looping to 3 and
  stopping on a failed delete like the export cleanup.
  MainActivity keeps its exportLock + 10s deadline check per
  round. Pano/tile still clear whole; backups/other exports
  untouched. Button/cleared wording names the kept logs.
- No injected class. Boot clearCaches .locals 5->10
  (v5 count, v6 oldest file, v7 oldest key, v8 file,
  v9 key; v3 name, v4 temp/verdict, all nulled before the
  outer loop so entry/back-edge types merge). MainActivity
  clear lambda .locals 10->15 (v10 listed, v11 count,
  v12 oldest file, v13 oldest key, v14 key; p0 physical
  v15, still inside the 35c v0..v15 bound; same nulling).
  Version labels stay with patch_native_1130's version.txt
  re-sync: runtime PackageManager reads were assessed and
  rejected -- every label site would need Context + IPC +
  try/catch register surgery (the crash handler above all,
  in a dying process), for no gain while 1130 re-syncs from
  the single version.txt source every pack.

Idempotent: a decode already carrying the new wording
skips the smali edits. After patching (or finding it
already patched) the WHOLE package is scanned with the
1.6.0 scanner: every method's max v-register < .locals,
every p-register within its parameter count, and every
35c/22c/12x register physically within v0..v15.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)
# Decode-stable marker: labels rename on decode, the
# button wording string survives.
MARKER = U("清缓存（不清成绩、令牌、备份、最新日志）")
OLD_WORDING = U("清缓存（不清成绩、令牌、备份）")
OLD_CLEARED = U("缓存已清除（成绩、令牌、备份没动）")
NEW_CLEARED = U("缓存已清除（成绩、令牌、备份、最新日志没动）")


def rep(s, old, new, n=1):
    assert s.count(old) == n, (s.count(old), old[:100])
    return s.replace(old, new)


BOOT_NEW = """    .line 688
    :cond_1
    new-instance v0, Ljava/io/File;

    invoke-virtual {p0}, Landroid/content/Context;->getCacheDir()Ljava/io/File;

    move-result-object p0

    const-string v1, "export"

    invoke-direct {v0, p0, v1}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V

    const/4 p0, 0x0

    const/4 v1, 0x0

    const/4 v2, 0x0

    const/4 v3, 0x0

    const/4 v4, 0x0

    const/4 v5, 0x0

    const/4 v6, 0x0

    const/4 v7, 0x0

    const/4 v8, 0x0

    const/4 v9, 0x0

    :clear139_loop
    invoke-virtual {v0}, Ljava/io/File;->listFiles()[Ljava/io/File;

    move-result-object p0

    if-eqz p0, :cond_3

    array-length v1, p0

    const/4 v2, 0x0

    const/4 v5, 0x0

    const/4 v6, 0x0

    const-string v7, ""

    :clear139_scan
    if-ge v2, v1, :clear139_verdict

    aget-object v8, p0, v2

    invoke-virtual {v8}, Ljava/io/File;->getName()Ljava/lang/String;

    move-result-object v3

    const-string v4, "tuxunguess-crash-"

    invoke-virtual {v3, v4}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v4

    if-eqz v4, :clear139_next

    const-string v4, ".txt"

    invoke-virtual {v3, v4}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z

    move-result v4

    if-eqz v4, :clear139_next

    add-int/lit8 v5, v5, 0x1

    const-string v4, "tuxunguess-crash-log.txt"

    invoke-virtual {v3, v4}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v4

    if-eqz v4, :clear139_keyname

    const-string v9, ""

    goto :clear139_keydone

    :clear139_keyname
    move-object v9, v3

    :clear139_keydone
    if-eqz v6, :clear139_take

    invoke-virtual {v9, v7}, Ljava/lang/String;->compareTo(Ljava/lang/String;)I

    move-result v4

    if-gez v4, :clear139_next

    :clear139_take
    move-object v6, v8

    move-object v7, v9

    :clear139_next
    add-int/lit8 v2, v2, 0x1

    goto :clear139_scan

    :clear139_verdict
    const/4 v4, 0x3

    if-le v5, v4, :cond_3

    if-eqz v6, :cond_3

    invoke-virtual {v6}, Ljava/io/File;->delete()Z

    move-result v4

    if-eqz v4, :cond_3

    goto :clear139_loop
    :try_end_0
    .catchall {:try_start_0 .. :try_end_0} :catchall_0

    :catchall_0
    :cond_3
    return-void
"""

MAIN_NEW = """    :try_start_1
    new-instance v3, Ljava/io/File;

    invoke-virtual {p0}, Landroid/content/Context;->getCacheDir()Ljava/io/File;

    move-result-object v5

    const-string v6, "export"

    invoke-direct {v3, v5, v6}, Ljava/io/File;-><init>(Ljava/io/File;Ljava/lang/String;)V

    const/4 v4, 0x0

    const/4 v5, 0x0

    const/4 v6, 0x0

    const/4 v7, 0x0

    const/4 v8, 0x0

    const/4 v9, 0x0

    const/4 v10, 0x0

    const/4 v11, 0x0

    const/4 v12, 0x0

    const/4 v13, 0x0

    const/4 v14, 0x0

    :clear139_loop
    invoke-direct {p0, v0, v1}, Lcom/tuxunguess/android/MainActivity;->clearPark362(J)Z

    move-result v7

    if-nez v7, :cond_5

    invoke-virtual {v3}, Ljava/io/File;->listFiles()[Ljava/io/File;

    move-result-object v10

    if-eqz v10, :cond_5

    array-length v5, v10

    const/4 v4, 0x0

    const/4 v11, 0x0

    const/4 v12, 0x0

    const-string v13, ""

    :clear139_scan
    if-ge v4, v5, :clear139_verdict

    aget-object v6, v10, v4

    invoke-virtual {v6}, Ljava/io/File;->getName()Ljava/lang/String;

    move-result-object v8

    const-string v9, "tuxunguess-crash-"

    invoke-virtual {v8, v9}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v9

    if-eqz v9, :clear139_next

    const-string v9, ".txt"

    invoke-virtual {v8, v9}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z

    move-result v9

    if-eqz v9, :clear139_next

    add-int/lit8 v11, v11, 0x1

    const-string v9, "tuxunguess-crash-log.txt"

    invoke-virtual {v8, v9}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v9

    if-eqz v9, :clear139_keyname

    const-string v14, ""

    goto :clear139_keydone

    :clear139_keyname
    move-object v14, v8

    :clear139_keydone
    if-eqz v12, :clear139_take

    invoke-virtual {v14, v13}, Ljava/lang/String;->compareTo(Ljava/lang/String;)I

    move-result v9

    if-gez v9, :clear139_next

    :clear139_take
    move-object v12, v6

    move-object v13, v14

    :clear139_next
    add-int/lit8 v4, v4, 0x1

    goto :clear139_scan

    :clear139_verdict
    const/4 v9, 0x3

    if-le v11, v9, :cond_5

    if-eqz v12, :cond_5

    invoke-virtual {v12}, Ljava/io/File;->delete()Z

    move-result v9

    if-eqz v9, :cond_5

    goto :clear139_loop

"""


def main():
    dec = Path(sys.argv[1])
    base = dec / "smali/com/tuxunguess/android"
    target = base / "MainActivity.smali"
    boot = base / "BootActivity.smali"
    s = target.read_text()
    b = boot.read_text()
    if MARKER in b and MARKER in s:
        print("already patched, clear139 wording present")
    else:
        # --- Boot clearCaches: keep newest 3 crash logs.
        b = rep(b,
                ".method private final clearCaches()V\n"
                "    .locals 5\n",
                ".method private final clearCaches()V\n"
                "    .locals 10\n")
        b, n = re.subn(
            r"    \.line 688\n    :cond_1\n.*?\n"
            r"    :cond_3\n    return-void\n(?=\.end method)",
            lambda m: BOOT_NEW, b, count=1, flags=re.S)
        assert n == 1, n
        boot.write_text(b)

        # --- MainActivity clearCrashCaches twin lambda.
        s = rep(s,
                "    .locals 10\n\n    .line 6882\n",
                "    .locals 15\n\n    .line 6882\n")
        s, n = re.subn(
            r"    :try_start_1\n"
            r"    new-instance v3, Ljava/io/File;\n.*?\n"
            r"(?=    :catchall_0\n)",
            lambda m: MAIN_NEW, s, count=1, flags=re.S)
        assert n == 1, n
        target.write_text(s)
        print("patched clear139 Boot + MainActivity twins")

    # --- wording: newest crash logs survive clear-cache
    for f in (boot, target):
        t = f.read_text()
        t = t.replace(OLD_WORDING, MARKER)
        t = t.replace(OLD_CLEARED, NEW_CLEARED)
        f.write_text(t)

    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for x in bad[:20]:
        print("VIOLATION", x)
    assert not bad, "locals scan failed"
    assert MARKER in boot.read_text()
    assert MARKER in target.read_text()
    assert "clear139_loop" in boot.read_text() or MARKER in boot.read_text()
    print("PATCH1131_OK")


if __name__ == "__main__":
    main()
