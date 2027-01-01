#!/usr/bin/env python3
"""1.10.27 export keep-newest-3 / preview main copy (smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so these need smali (Kotlin source synced):

- Preview main counts: 1.10.26 shortened the JS extra/settings
  lines, but the native main paragraph + merge/overwrite footer
  were outside that bound. Labels shortened, every count and
  absent-field verdict kept (favorites/collections builders gain
  their label as a prefix in v13, matching the Kotlin source;
  the number registers v7/v8 stay untouched).
- Export keep-newest-3 pins the file just written: mtime ties
  sorted by listFiles order, so the new export itself could be
  deleted before its share target read it. The collection loop
  now skips the just-written name (v3 = f) and the other
  newest 2 stay (threshold/loop start 3 -> 2).
- Share subject/type name the actual file (a same-second millis
  rename left the subject naming a file that was not shared):
  f.name is saved in v4 and the $570 capture takes it instead
  of the requested name p1.
- Crash export deletes only old crash logs (.txt): deleting
  every export file wiped the keep-newest-3 backups still
  awaiting their share target.

Idempotent: a decode already carrying the new preview footer is
left alone. After patching (or finding it already patched) the
WHOLE package is scanned with the 1.6.0 scanner: every method's
max v-register < .locals, every p-register within its parameter
count, and every 35c/22c/12x register physically within v0..v15.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)

PREVIEW = [
    ("导出于 ", "导出 "),
    ("（版本 ", "（"),
    ("收藏未包含（保留本机）、", "收藏未含（留本机）· "),
    (" 个收藏、", " 个 · "),
    ("题单未包含（保留本机）。", "题单未含（留本机）。"),
    (" 份题单。", " 份。"),
    ("\\n遇到过的街 ", "\\n遇到街 "),
    (" · 收藏国家 ", " · 收藏国 "),
    (" · 收藏市区 ", " · 收藏市 "),
    ("\\n题库索引 ", "\\n索引 "),
    (" 条 · 其中 ", " 条 · 新街 "),
    (" 条是本机没有的新街（导入与本机并集）",
     " 条（与本机并集）"),
    ("文件里有 ", "历史 "),
    (" 局历史、", " 局 · 每日 "),
    (" 天每日记录、", " 天 · "),
    ("\\n\\n合并：本机记录保留，只补缺的（推荐）。\\n"
     "覆盖：本机成绩整体替换，不能恢复。",
     "\\n\\n合并：保留本机，只补缺（推荐）。\\n"
     "覆盖：整体替换，不能恢复。"),
]
MARKER = U("合并：保留本机，只补缺")
# 1.10.29: 1128 rewrote that footer (合并保留本机, no colon),
# so the marker vanished from a 1.10.28 decode and this patch
# tried to re-apply itself and failed the whole pack chain.
MARKER136 = U("合并保留本机，只补缺")


def rep(s, old, new, n=1):
    assert s.count(old) == n, (s.count(old), old[:100])
    return s.replace(old, new)


def main():
    dec = Path(sys.argv[1])
    base = dec / "smali/com/tuxunguess/android"
    target = base / "MainActivity.smali"
    s = target.read_text()
    if MARKER in s or MARKER136 in s:
        print("already patched, preview135 present")
    else:
        # --- preview main-count copy ---
        for old, new in PREVIEW:
            s = rep(s, '"' + U(old) + '"', '"' + U(new) + '"')
        s = rep(s, 'const-string v11, "' + U(" 个。") + '"',
                'const-string v11, "' + U("。") + '"')
        s = rep(s, 'const-string v10, "' + U(" 个") + '"',
                'const-string v10, ""')
        # favorites builder v8, number v7, label temp v13
        s = rep(s,
            "    new-instance v8, Ljava/lang/StringBuilder;\n\n"
            "    invoke-direct {v8}, "
            "Ljava/lang/StringBuilder;-><init>()V\n\n"
            "    invoke-virtual {v8, v7}, "
            "Ljava/lang/StringBuilder;->append(I)"
            "Ljava/lang/StringBuilder;\n\n"
            '    const-string v7, "' + U(" 个 · ") + '"',
            "    new-instance v8, Ljava/lang/StringBuilder;\n\n"
            '    const-string v13, "' + U("收藏 ") + '"\n\n'
            "    invoke-direct {v8, v13}, "
            "Ljava/lang/StringBuilder;-><init>"
            "(Ljava/lang/String;)V\n\n"
            "    invoke-virtual {v8, v7}, "
            "Ljava/lang/StringBuilder;->append(I)"
            "Ljava/lang/StringBuilder;\n\n"
            '    const-string v7, "' + U(" 个 · ") + '"')
        # collections builder v9, number v8, label temp v13
        s = rep(s,
            "    new-instance v9, Ljava/lang/StringBuilder;\n\n"
            "    invoke-direct {v9}, "
            "Ljava/lang/StringBuilder;-><init>()V\n\n"
            "    invoke-virtual {v9, v8}, "
            "Ljava/lang/StringBuilder;->append(I)"
            "Ljava/lang/StringBuilder;\n\n"
            '    const-string v8, "' + U(" 份。") + '"',
            "    new-instance v9, Ljava/lang/StringBuilder;\n\n"
            '    const-string v13, "' + U("题单 ") + '"\n\n'
            "    invoke-direct {v9, v13}, "
            "Ljava/lang/StringBuilder;-><init>"
            "(Ljava/lang/String;)V\n\n"
            "    invoke-virtual {v9, v8}, "
            "Ljava/lang/StringBuilder;->append(I)"
            "Ljava/lang/StringBuilder;\n\n"
            '    const-string v8, "' + U(" 份。") + '"')
        # --- export keep-newest-3 pins just-written file ---
        # collection loop: v6 candidate, v3 = f; skip same name
        s = rep(s,
            "    aget-object v6, v0, v5\n",
            "    aget-object v6, v0, v5\n\n"
            "    invoke-virtual {v6}, "
            "Ljava/io/File;->getName()Ljava/lang/String;\n\n"
            "    move-result-object v7\n\n"
            "    invoke-virtual {v3}, "
            "Ljava/io/File;->getName()Ljava/lang/String;\n\n"
            "    move-result-object v8\n\n"
            "    invoke-virtual {v7, v8}, "
            "Ljava/lang/String;->equals(Ljava/lang/Object;)Z\n\n"
            "    move-result v7\n\n"
            "    if-nez v7, :cond_4\n")
        # other newest 2 stay (just-written pinned outside)
        s = rep(s,
            "    const/4 v2, 0x3\n\n    if-le v0, v2, :cond_8\n",
            "    const/4 v2, 0x2\n\n    if-le v0, v2, :cond_8\n")
        # --- share subject/type = actual file name ---
        # f.name lands in v0, then v0 is reused for $570;
        # save the name in v4 (dead after the delete loop)
        s = rep(s,
            "    invoke-virtual {v3}, "
            "Ljava/io/File;->getName()Ljava/lang/String;\n\n"
            "    move-result-object v0\n\n"
            "    invoke-virtual {v0}, "
            "Ljava/lang/Object;->getClass()Ljava/lang/Class;\n\n"
            "    invoke-virtual {p2, v0}, "
            "Lcom/tuxunguess/android/ExportProvider$Companion;"
            "->uriFor(Ljava/lang/String;)Landroid/net/Uri;",
            "    invoke-virtual {v3}, "
            "Ljava/io/File;->getName()Ljava/lang/String;\n\n"
            "    move-result-object v0\n\n"
            "    move-object v4, v0\n\n"
            "    invoke-virtual {v0}, "
            "Ljava/lang/Object;->getClass()Ljava/lang/Class;\n\n"
            "    invoke-virtual {p2, v0}, "
            "Lcom/tuxunguess/android/ExportProvider$Companion;"
            "->uriFor(Ljava/lang/String;)Landroid/net/Uri;")
        s = rep(s,
            "    invoke-direct {v0, p0, p1, p2, p3}, "
            "Lcom/tuxunguess/android/MainActivity$570;",
            "    invoke-direct {v0, p0, v4, p2, p3}, "
            "Lcom/tuxunguess/android/MainActivity$570;")
        # --- crash export deletes only old crash logs ---
        s = rep(s,
            "    aget-object v6, v2, v5\n\n"
            "    invoke-virtual {v6}, "
            "Ljava/io/File;->delete()Z\n",
            "    aget-object v6, v2, v5\n\n"
            "    invoke-virtual {v6}, "
            "Ljava/io/File;->getName()Ljava/lang/String;\n\n"
            "    move-result-object v7\n\n"
            '    const-string v4, ".txt"\n\n'
            "    invoke-virtual {v7, v4}, "
            "Ljava/lang/String;->endsWith"
            "(Ljava/lang/String;)Z\n\n"
            "    move-result v7\n\n"
            "    if-eqz v7, :crash135_skip\n\n"
            "    invoke-virtual {v6}, "
            "Ljava/io/File;->delete()Z\n\n"
            "    :crash135_skip\n")
        target.write_text(s)
        print("patched MainActivity preview135/export135")
    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for b in bad[:20]:
        print("VIOLATION", b)
    assert not bad, "locals scan failed"
    assert MARKER in target.read_text() or MARKER136 in target.read_text()
    print("PATCH1127_OK")


if __name__ == "__main__":
    main()
