#!/usr/bin/env python3
"""1.10.17 native import-preview patch (string-append smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so the 1.10.17 preview lines
(previewExtra126 / previewSettings126, JS-formatted with their own
leading newline or empty) need a smali append in the import-preview
dialog text builder to become visible in native Compose, and the
overwrite-confirm text gains the settings it now replaces.

Site 1: DataToolsCard$lambda$19$4, .locals 30 (unchanged -- growing
it shifts p registers past the 4-bit invoke limit). At the :goto_2
convergence v0 = preview JSONObject, v1 = exported-at header,
v5 = "". Scratch v14/v15: no use anywhere in the method before the
Compose call after the text is built, where v14 is first rewritten
by const-wide (verified against the 1.10.16 decode). The two lines
are captured there (pv is overwritten by the final StringBuilder)
and appended just before the merge/overwrite explanation.
Site 2: ComposableSingletons$MainActivityKt overwrite-confirm
const-string, same register, text only.

After patching the WHOLE package is scanned with the 1.6.0 scanner:
every method's max v-register < .locals, every p-register within
its parameter count, and every 35c/22c/12x register physically
within v0..v15.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)

METHOD = ".method private static final DataToolsCard$lambda$19$4("
LOCALS = 30
CAPTURE_ANCHOR = '''    :goto_2
    const-string v2, "games"'''
CAPTURE_REPLACEMENT = '''    :goto_2
    const-string v14, "previewExtra126"

    invoke-virtual {v0, v14}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v14

    const-string v15, "previewSettings126"

    invoke-virtual {v0, v15}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v15

    const-string v2, "games"'''
APPEND_ANCHOR = f'''    invoke-virtual {{v0, v5}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v1, "\\n\\n{U("合并：本机记录保留，只补缺的（推荐）。")}\\n{U("覆盖：本机成绩整体替换，不能恢复。")}"'''
APPEND_REPLACEMENT = f'''    invoke-virtual {{v0, v5}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v0, v14}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v0, v15}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v1, "\\n\\n{U("合并：本机记录保留，只补缺的（推荐）。")}\\n{U("覆盖：本机成绩整体替换，不能恢复。")}"'''
OLD_CONFIRM = U("本机成绩、收藏、题单与规则预设会被文件里的整体替换，"
                "未打完的局也会清掉，不能恢复。只想补缺就选合并导入。")
NEW_CONFIRM = U("本机成绩、收藏、题单、规则预设与设置（筛选/规则/地图源等）"
                "会被文件里的整体替换，未打完的局也会清掉，不能恢复。"
                "只想补缺就选合并导入。")


def main():
    dec = Path(sys.argv[1])
    target = dec / "smali/com/tuxunguess/android/MainActivity.smali"
    s = target.read_text()
    assert "previewExtra126" not in s, "already patched"
    assert s.count(METHOD) == 1, f"method anchor not unique: x{s.count(METHOD)}"
    pat = re.compile(
        re.escape(METHOD) + r"[^\n]*\n\s*\.locals " + str(LOCALS) + r"\b")
    assert pat.search(s), "locals mismatch"
    for name, anchor, repl in (
            ("capture", CAPTURE_ANCHOR, CAPTURE_REPLACEMENT),
            ("append", APPEND_ANCHOR, APPEND_REPLACEMENT)):
        assert s.count(anchor) == 1, f"{name} anchor not unique: x{s.count(anchor)}"
        s = s.replace(anchor, repl)
    target.write_text(s)

    single = dec / ("smali/com/tuxunguess/android/"
                    "ComposableSingletons$MainActivityKt.smali")
    t = single.read_text()
    assert t.count(OLD_CONFIRM) == 1, \
        f"confirm anchor not unique: x{t.count(OLD_CONFIRM)}"
    single.write_text(t.replace(OLD_CONFIRM, NEW_CONFIRM))

    methods, bad = scan_package(dec)
    print(f"patched {METHOD} locals {LOCALS} (unchanged) + confirm text")
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for b in bad[:20]:
        print("VIOLATION", b)
    assert not bad, "locals scan failed"
    for key in ("previewExtra126", "previewSettings126"):
        assert f'const-string v1{"4" if key.endswith("Extra126") else "5"}, "{key}"' in s, key
    print("PATCH1117_OK")


if __name__ == "__main__":
    main()
