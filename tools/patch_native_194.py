#!/usr/bin/env python3
"""1.9.4 native collections-row patch (string-append level smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so the 1.9.3 collections meta scalars
(plays / firstTotal / bestTotal) need a smali append at the
collection card subtitle builder to become visible in native
Compose:

  "<n> 题 · 当前可用 <avail> 题 · 没遇到过 <fresh> 题"
      += " · 打过 <plays> 次 · 首打 <first> · 最佳 <best>"
         (only when plays > 0; unplayed lists show nothing new)

Site: CollectionsScreen$lambda$20$0$0$4$0, .locals 39 (unchanged
-- growing it shifts p registers past the 4-bit invoke limit).
v2 = collection JSONObject (nullable), v4 = subtitle
StringBuilder, v0 = avail (read again by the start button, never
touched). Scratch v5/v7: first later use of each is a
move-result overwrite (verified against the 1.9.3 decode).
After patching the WHOLE package is scanned with the 1.6.0
scanner: every method's max v-register < .locals, every
p-register within its parameter count, and every 35c/22c/12x
register physically within v0..v15.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)

METHOD = ".method private static final CollectionsScreen$lambda$20$0$0$4$0("
LOCALS = 39
ANCHOR = f'''    const-string v5, " {U("题")}"

    invoke-virtual {{v4, v5}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v4}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;'''
REPLACEMENT = f'''    const-string v5, " {U("题")}"

    invoke-virtual {{v4, v5}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    if-eqz v2, :cond_tg194_col_done

    const-string v5, "plays"

    const/4 v7, 0x0

    invoke-virtual {{v2, v5, v7}}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;I)I

    move-result v7

    if-lez v7, :cond_tg194_col_done

    const-string v5, " \\u00b7 {U("打过")} "

    invoke-virtual {{v4, v5}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v4, v7}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v5, " {U("次")} \\u00b7 {U("首打")} "

    invoke-virtual {{v4, v5}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v5, "firstTotal"

    const/4 v7, -0x1

    invoke-virtual {{v2, v5, v7}}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;I)I

    move-result v7

    invoke-virtual {{v4, v7}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v5, " \\u00b7 {U("最佳")} "

    invoke-virtual {{v4, v5}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v5, "bestTotal"

    const/4 v7, -0x1

    invoke-virtual {{v2, v5, v7}}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;I)I

    move-result v7

    invoke-virtual {{v4, v7}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    :cond_tg194_col_done
    invoke-virtual {{v4}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;'''


def main():
    dec = Path(sys.argv[1])
    target = dec / "smali/com/tuxunguess/android/MainActivity.smali"
    s = target.read_text()
    assert s.count(METHOD) == 1, f"method anchor not unique: x{s.count(METHOD)}"
    assert s.count(ANCHOR) == 1, f"text anchor not unique: x{s.count(ANCHOR)}"
    assert "firstTotal" not in s, "already patched"
    pat = re.compile(
        re.escape(METHOD) + r"[^\n]*\n\s*\.locals " + str(LOCALS) + r"\b")
    assert pat.search(s), "locals mismatch"
    s = s.replace(ANCHOR, REPLACEMENT)
    print(f"patched {METHOD} locals {LOCALS} (unchanged)")
    target.write_text(s)
    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for b in bad[:20]:
        print("VIOLATION", b)
    assert not bad, "locals scan failed"
    for key in ("plays", "firstTotal", "bestTotal"):
        assert f'const-string v5, "{key}"' in s, key
    print("PATCH194_OK")


if __name__ == "__main__":
    main()
