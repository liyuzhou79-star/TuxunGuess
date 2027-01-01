#!/usr/bin/env python3
"""1.10.24 native-settings receipt patch (smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so the receipt for the 1.10.18 native
settings block needs smali: exportNative127 used to swallow an
injection failure and ship a backup without the native block,
applyNative127 ignored edit.commit()'s result and swallowed
every exception behind a success notice (the appearance then
reverted on restart), and the JS settings landing drops counted
into importDone dropped without ever being named.

This patch, inside the two 1.10.18 methods only:
- exportNative127 (.locals 6 -> 8, p0/p1 physical v8/v9): an
  attempted flag (v6) set once the JSON-backup gate passes; the
  catch appends a named receipt to the notice when injection
  was attempted and failed (CSV never passes the gate).
- applyNative127 (.locals 10 -> 12, p0/p1 physical v12/v13):
  settingsDropped132 from the importDone event is named in the
  notice first; applied fields count in v9 (increment after
  each of the 11 field puts, not the notice-stash put); the
  commit result lands in v10 -- zero applied fields from a
  non-empty block, or a failed commit, appends a named receipt
  and skips the live haptics/reminder apply and the recreate;
  a failed notice-stash commit skips the recreate so the
  receipt is not lost; the catch appends the failure receipt
  only when nothing landed (v11).
- receipt132(MainActivity, String): appends a suffix to the
  notice state, own try/catch, .locals 4.

Idempotent: a decode already carrying receipt132 is left alone.
After patching (or finding it already patched) the WHOLE package
is scanned with the 1.6.0 scanner: every method's max
v-register < .locals, every p-register within its parameter
count, and every 35c/22c/12x register physically within v0..v15.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)
MA = "Lcom/tuxunguess/android/MainActivity;"

RECEIPT_METHOD = f"""
.method private static final receipt132({MA}Ljava/lang/String;)V
    .locals 4

    if-eqz p1, :receipt132_done

    invoke-virtual {{p1}}, Ljava/lang/String;->length()I

    move-result v0

    if-eqz v0, :receipt132_done

    :try_start_132
    iget-object v0, p0, {MA}->noticeText:Landroidx/compose/runtime/MutableState;

    invoke-interface {{v0}}, Landroidx/compose/runtime/MutableState;->getValue()Ljava/lang/Object;

    move-result-object v1

    new-instance v2, Ljava/lang/StringBuilder;

    invoke-direct {{v2}}, Ljava/lang/StringBuilder;-><init>()V

    instance-of v3, v1, Ljava/lang/String;

    if-eqz v3, :receipt132_suffix

    check-cast v1, Ljava/lang/String;

    invoke-virtual {{v2, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :receipt132_suffix
    invoke-virtual {{v2, p1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v2}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v1

    invoke-interface {{v0, v1}}, Landroidx/compose/runtime/MutableState;->setValue(Ljava/lang/Object;)V
    :try_end_132
    .catch Ljava/lang/Exception; {{:try_start_132 .. :try_end_132}} :catch_132

    :receipt132_done
    return-void

    :catch_132
    move-exception v0

    return-void
.end method
"""


def extract(s, name):
    m = re.search(r"^\.method [^\n]*" + name + r"\([^\n]*\n.*?^\.end method",
                  s, re.M | re.S)
    assert m, name
    return m


def rep(body, old, new, n=1):
    assert body.count(old) == n, (body.count(old), old[:90])
    return body.replace(old, new)


def patch_export(body):
    body = rep(body, "    .locals 6\n",
               "    .locals 8\n\n    const/4 v6, 0x0\n")
    body = rep(body, '    const-string v0, "tg_native"\n',
               '    const/4 v6, 0x1\n\n'
               '    const-string v0, "tg_native"\n')
    body = rep(body, """    :catch_0
    move-exception v0

    :cond_7
    return-object p1""",
               f"""    :catch_0
    move-exception v0

    if-eqz v6, :cond_7

    check-cast p0, {MA}

    const-string v7, "{U('备份里没带上外观/提醒设置，其余都在。')}"

    invoke-static {{p0, v7}}, {MA}->receipt132({MA}Ljava/lang/String;)V

    :cond_7
    return-object p1""")
    return body


def patch_apply(body):
    body = rep(body, "    .locals 10\n\n    const/4 v6, 0x0\n",
               "    .locals 12\n\n    const/4 v6, 0x0\n\n"
               "    const/4 v9, 0x0\n\n"
               "    const/4 v10, 0x1\n\n"
               "    const/4 v11, 0x0\n")
    # JS settings landing drops named first
    body = rep(body, """    :try_start_0
    const-string v0, "mode"
""",
               f"""    :try_start_0
    const-string v0, "settingsDropped132"

    invoke-virtual {{p1, v0}}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    invoke-virtual {{v0}}, Ljava/lang/String;->length()I

    move-result v3

    if-eqz v3, :receipt132_setdrop_done

    new-instance v3, Ljava/lang/StringBuilder;

    invoke-direct {{v3}}, Ljava/lang/StringBuilder;-><init>()V

    const-string v4, "{U('设置没落地：')}"

    invoke-virtual {{v3, v4}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v3, v0}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v4, "{U('（保留本机）。')}"

    invoke-virtual {{v3, v4}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v3}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v4

    invoke-static {{p0, v4}}, {MA}->receipt132({MA}Ljava/lang/String;)V

    :receipt132_setdrop_done
    const-string v0, "mode"
""")
    # applied counter after the 11 field puts (not the stash put)
    head, sep, tail = body.partition('"import_notice127"')
    assert sep
    puts = re.findall(
        r"    invoke-interface \{v2, v3, v[78]\}, "
        r"Landroid/content/SharedPreferences\$Editor;->put\w+"
        r"\([^\n]*\n", head)
    assert len(puts) == 11, len(puts)
    head = re.sub(
        r"(    invoke-interface \{v2, v3, v[78]\}, "
        r"Landroid/content/SharedPreferences\$Editor;->put\w+"
        r"\([^\n]*\n)",
        r"\1\n    add-int/lit8 v9, v9, 0x1\n", head)
    body = head + sep + tail
    # commit result + receipt + skip live apply on failure
    body = rep(body, """    invoke-interface {v2}, Landroid/content/SharedPreferences$Editor;->commit()Z

    sget-object v3, Lcom/tuxunguess/android/ui/Haptics;->INSTANCE:Lcom/tuxunguess/android/ui/Haptics;""",
               f"""    invoke-interface {{v2}}, Landroid/content/SharedPreferences$Editor;->commit()Z

    move-result v10

    if-nez v9, :receipt132_applied

    invoke-virtual {{v1}}, Lorg/json/JSONObject;->length()I

    move-result v3

    if-eqz v3, :receipt132_done

    const-string v4, "{U('外观/提醒设置无效，没落地（保留本机）。')}"

    invoke-static {{p0, v4}}, {MA}->receipt132({MA}Ljava/lang/String;)V

    goto :receipt132_done

    :receipt132_applied
    if-nez v10, :receipt132_done

    const-string v4, "{U('外观/提醒设置没能保存（保留本机）。')}"

    invoke-static {{p0, v4}}, {MA}->receipt132({MA}Ljava/lang/String;)V

    :receipt132_done
    if-eqz v10, :cond_18

    const/4 v11, 0x1

    sget-object v3, Lcom/tuxunguess/android/ui/Haptics;->INSTANCE:Lcom/tuxunguess/android/ui/Haptics;""")
    # failed stash commit keeps the activity (and receipt)
    body = rep(body, """    invoke-interface {v2}, Landroid/content/SharedPreferences$Editor;->commit()Z

    :cond_17
    invoke-virtual {p0}, Landroid/app/Activity;->recreate()V""",
               """    invoke-interface {v2}, Landroid/content/SharedPreferences$Editor;->commit()Z

    move-result v10

    if-eqz v10, :cond_18

    :cond_17
    invoke-virtual {p0}, Landroid/app/Activity;->recreate()V""")
    # catch receipt only when nothing landed
    body = rep(body, """    :catch_0
    move-exception v0

    return-void
.end method""",
               f"""    :catch_0
    move-exception v0

    if-nez v11, :receipt132_catch_done

    const-string v4, "{U('外观/提醒设置没能保存（保留本机）。')}"

    invoke-static {{p0, v4}}, {MA}->receipt132({MA}Ljava/lang/String;)V

    :receipt132_catch_done
    return-void
.end method""")
    return body


def main():
    dec = Path(sys.argv[1])
    target = dec / "smali/com/tuxunguess/android/MainActivity.smali"
    s = target.read_text()
    if "receipt132" in s:
        print("already patched, receipt132 present")
    else:
        for name, fn in (("exportNative127", patch_export),
                         ("applyNative127", patch_apply)):
            m = extract(s, name)
            s = s[:m.start()] + fn(m.group(0)) + s[m.end():]
            print(f"patched {name} receipt")
        s = s.rstrip() + "\n" + RECEIPT_METHOD
        target.write_text(s)
    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for b in bad[:20]:
        print("VIOLATION", b)
    assert not bad, "locals scan failed"
    for key in ("receipt132", "settingsDropped132"):
        assert key in target.read_text(), key
    print("PATCH1124_OK")


if __name__ == "__main__":
    main()
