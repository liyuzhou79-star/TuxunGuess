#!/usr/bin/env python3
"""1.10.25 export-receipt order + import drop classes (smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so two receipt fixes need smali (run
after patch_native_1124, whose receipt132 this builds on):

Export receipt / share order: the JS shed notice fired before
the export bridged and the 1.10.24 native-injection receipt
appended to whatever notice was showing, both before the file
was written -- a write/share failure then overwrote the receipt
whole, and a cancelled chooser left a receipt for a backup
never shared. Now JS sends shed133 with the export event and
no pre-share notice; exportNative127 collects its failure into
a StringBuilder instead of noticing; exportReceipt133 builds
the one receipt (shed sentence + injection receipt); the
receipt threads through the export captures
(MainActivity$21 -> $r8$lambda$U550... -> MainActivity$570 ->
$r8$lambda$ekGq... -> handleEvent$lambda$9$0$4, each gaining a
String capture/parameter, p3 unused in every body) and is set
as the notice only after startActivity(chooser) succeeds.
Write/share failures keep reporting the failure alone.

Import drops by class: importDone carries droppedParts133
(成绩/收藏题单/遇到标记/设置/索引, summed by JS); the notice
names the classes instead of blaming caps for every drop
(quota and setting refusals are not caps).

Idempotent: a decode already carrying exportReceipt133 is left
alone. After patching (or finding it already patched) the
WHOLE package is scanned with the 1.6.0 scanner: every
method's max v-register < .locals, every p-register within
its parameter count, and every 35c/22c/12x register physically
within v0..v15.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)
MA = "Lcom/tuxunguess/android/MainActivity;"

HELPER_METHOD = f"""
.method private static final exportReceipt133(ILjava/lang/StringBuilder;)Ljava/lang/String;
    .locals 3

    new-instance v0, Ljava/lang/StringBuilder;

    invoke-direct {{v0}}, Ljava/lang/StringBuilder;-><init>()V

    if-lez p0, :receipt133_shed_done

    const-string v1, "{U('题库索引太多，备份里少带了 ')}"

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v0, p0}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v1, "{U(' 条索引，成绩和收藏都在。')}"

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :receipt133_shed_done
    invoke-virtual {{p1}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v0}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method
"""


def rep(s, old, new, n=1):
    assert s.count(old) == n, (s.count(old), old[:100])
    return s.replace(old, new)


def patch_main(s):
    # exportNative127: collect receipt, do not notice
    s = rep(s,
        ".method private static final exportNative127"
        "(Landroid/app/Activity;Ljava/lang/String;)"
        "Ljava/lang/String;",
        ".method private static final exportNative127"
        "(Landroid/app/Activity;Ljava/lang/String;"
        "Ljava/lang/StringBuilder;)Ljava/lang/String;")
    s = rep(s, f"""    if-eqz v6, :cond_7

    check-cast p0, {MA}

    const-string v7, "{U('备份里没带上外观/提醒设置，其余都在。')}"

    invoke-static {{p0, v7}}, {MA}->receipt132({MA}Ljava/lang/String;)V

    :cond_7
    return-object p1""",
        f"""    if-eqz v6, :cond_7

    const-string v7, "{U('备份里没带上外观/提醒设置，其余都在。')}"

    invoke-virtual {{p2, v7}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :cond_7
    return-object p1""")
    # handleEvent export branch: builder + receipt + capture
    s = rep(s, f"""    invoke-virtual {{v1, v15}}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    invoke-static {{v10, v0}}, {MA}->exportNative127(Landroid/app/Activity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0""",
        f"""    invoke-virtual {{v1, v15}}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    new-instance v3, Ljava/lang/StringBuilder;

    invoke-direct {{v3}}, Ljava/lang/StringBuilder;-><init>()V

    invoke-static {{v10, v0, v3}}, {MA}->exportNative127(Landroid/app/Activity;Ljava/lang/String;Ljava/lang/StringBuilder;)Ljava/lang/String;

    move-result-object v0

    const-string v4, "shed133"

    const/4 v5, 0x0

    invoke-virtual {{v1, v4, v5}}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;I)I

    move-result v4

    invoke-static {{v4, v3}}, {MA}->exportReceipt133(ILjava/lang/StringBuilder;)Ljava/lang/String;

    move-result-object v4""")
    s = rep(s,
        "    invoke-direct {v3, v10, v2, v0}, "
        "Lcom/tuxunguess/android/MainActivity$21;-><init>"
        f"({MA}Ljava/lang/String;Ljava/lang/String;)V",
        "    invoke-direct {v3, v10, v2, v0, v4}, "
        "Lcom/tuxunguess/android/MainActivity$21;-><init>"
        f"({MA}Ljava/lang/String;Ljava/lang/String;"
        "Ljava/lang/String;)V")
    # export thread body: receipt parameter + UI capture
    s = rep(s,
        ".method public static $r8$lambda$"
        "U550EBsngEUw3fDtKKZgBHr9WIU"
        f"({MA}Ljava/lang/String;Ljava/lang/String;)V",
        ".method public static $r8$lambda$"
        "U550EBsngEUw3fDtKKZgBHr9WIU"
        f"({MA}Ljava/lang/String;Ljava/lang/String;"
        "Ljava/lang/String;)V")
    s = rep(s,
        "    invoke-direct {v0, p0, p1, p2}, "
        "Lcom/tuxunguess/android/MainActivity$570;-><init>"
        f"({MA}Ljava/lang/String;Landroid/net/Uri;)V",
        "    invoke-direct {v0, p0, p1, p2, p3}, "
        "Lcom/tuxunguess/android/MainActivity$570;-><init>"
        f"({MA}Ljava/lang/String;Landroid/net/Uri;"
        "Ljava/lang/String;)V")
    # chooser trampoline + body: receipt parameter
    s = rep(s,
        ".method public static synthetic $r8$lambda$"
        "ekGq-BcFaCLPeka_RrsFZoD3lP8"
        f"({MA}Ljava/lang/String;Landroid/net/Uri;)V",
        ".method public static synthetic $r8$lambda$"
        "ekGq-BcFaCLPeka_RrsFZoD3lP8"
        f"({MA}Ljava/lang/String;Landroid/net/Uri;"
        "Ljava/lang/String;)V")
    s = rep(s,
        "    invoke-static {p0, p1, p2}, "
        f"{MA}->handleEvent$lambda$9$0$4"
        f"({MA}Ljava/lang/String;Landroid/net/Uri;)V",
        "    invoke-static {p0, p1, p2, p3}, "
        f"{MA}->handleEvent$lambda$9$0$4"
        f"({MA}Ljava/lang/String;Landroid/net/Uri;"
        "Ljava/lang/String;)V")
    s = rep(s,
        ".method private static final "
        "handleEvent$lambda$9$0$4"
        f"({MA}Ljava/lang/String;Landroid/net/Uri;)V",
        ".method private static final "
        "handleEvent$lambda$9$0$4"
        f"({MA}Ljava/lang/String;Landroid/net/Uri;"
        "Ljava/lang/String;)V")
    # receipt notice after the chooser opens (outside try)
    s = rep(s, """    invoke-virtual {p0, p1}, Landroid/content/Context;->startActivity(Landroid/content/Intent;)V
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    return-void""",
        f"""    invoke-virtual {{p0, p1}}, Landroid/content/Context;->startActivity(Landroid/content/Intent;)V
    :try_end_0
    .catch Ljava/lang/Exception; {{:try_start_0 .. :try_end_0}} :catch_0

    if-eqz p3, :receipt133_done

    invoke-virtual {{p3}}, Ljava/lang/String;->length()I

    move-result v0

    if-eqz v0, :receipt133_done

    iget-object v0, p0, {MA}->noticeText:Landroidx/compose/runtime/MutableState;

    invoke-interface {{v0, p3}}, Landroidx/compose/runtime/MutableState;->setValue(Ljava/lang/Object;)V

    :receipt133_done
    return-void""")
    # importDone: drops named by class
    s = rep(s, f"""    const-string v2, " {U('项因已满上限没导入。')}"

    invoke-virtual {{v3, v2}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;""",
        f"""    const-string v2, " {U('项没导入')}"

    invoke-virtual {{v3, v2}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v2, "droppedParts133"

    invoke-virtual {{v6, v2}}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v2

    invoke-virtual {{v2}}, Ljava/lang/String;->length()I

    move-result v4

    if-eqz v4, :receipt133_parts_done

    const-string v4, "{U('（')}"

    invoke-virtual {{v3, v4}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v3, v2}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v4, "{U('）')}"

    invoke-virtual {{v3, v4}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :receipt133_parts_done
    const-string v2, "{U('。')}"

    invoke-virtual {{v3, v2}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;""")
    return s.rstrip() + "\n" + HELPER_METHOD


def patch_capture(path, cls, ctor_params, call_target,
                  call_params):
    """Add a String capture f$3 to a synthetic runnable."""
    s = path.read_text()
    s = rep(s, ".field public final synthetic f$2:",
            ".field public final synthetic f$3:"
            "Ljava/lang/String;\n\n"
            ".field public final synthetic f$2:")
    s = rep(s, f".method public synthetic constructor "
            f"<init>({ctor_params})V",
            f".method public synthetic constructor "
            f"<init>({ctor_params}Ljava/lang/String;)V")
    # iput for f$3 after the f$2 iput
    m = re.search(r"(    iput-object p3, p0, "
                  + re.escape(cls) + r"->f\$2:[^\n]*\n)", s)
    assert m, cls
    s = s[:m.end()] + \
        f"\n    iput-object p4, p0, {cls}->f$3:" \
        "Ljava/lang/String;\n" + s[m.end():]
    s = rep(s, ".method public final run()V\n    .locals 2\n",
            ".method public final run()V\n    .locals 3\n")
    s = rep(s, f"    iget-object p0, p0, {cls}->f$2:",
            f"    iget-object v2, p0, {cls}->f$3:"
            "Ljava/lang/String;\n\n"
            f"    iget-object p0, p0, {cls}->f$2:")
    s = rep(s, f"    invoke-static {{v0, v1, p0}}, "
            f"{MA}->{call_target}({call_params})V",
            f"    invoke-static {{v0, v1, p0, v2}}, "
            f"{MA}->{call_target}({call_params}"
            "Ljava/lang/String;)V")
    path.write_text(s)
    print(f"patched capture {cls}")


def main():
    dec = Path(sys.argv[1])
    base = dec / "smali/com/tuxunguess/android"
    target = base / "MainActivity.smali"
    s = target.read_text()
    if "exportReceipt133" in s:
        print("already patched, exportReceipt133 present")
    else:
        assert "receipt132" in s, "patch_native_1124 first"
        target.write_text(patch_main(s))
        print("patched MainActivity receipt133")
        patch_capture(
            base / "MainActivity$21.smali",
            "Lcom/tuxunguess/android/MainActivity$21;",
            MA + "Ljava/lang/String;Ljava/lang/String;",
            "$r8$lambda$U550EBsngEUw3fDtKKZgBHr9WIU",
            MA + "Ljava/lang/String;Ljava/lang/String;")
        patch_capture(
            base / "MainActivity$570.smali",
            "Lcom/tuxunguess/android/MainActivity$570;",
            MA + "Ljava/lang/String;Landroid/net/Uri;",
            "$r8$lambda$ekGq-BcFaCLPeka_RrsFZoD3lP8",
            MA + "Ljava/lang/String;Landroid/net/Uri;")
    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for b in bad[:20]:
        print("VIOLATION", b)
    assert not bad, "locals scan failed"
    for key in ("exportReceipt133", "droppedParts133",
                "shed133"):
        assert key in target.read_text(), key
    print("PATCH1125_OK")


if __name__ == "__main__":
    main()
