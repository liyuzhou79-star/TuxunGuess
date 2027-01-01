#!/usr/bin/env python3
"""1.10.18 native-settings backup patch (new static smali methods).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so native-side user settings (theme /
dynamic / font / reduce-motion / contrast / map-left, haptics,
reminder) travelling with the backup need smali: three new static
methods appended to MainActivity (exportNative127 injects them
into the JSON export text, applyNative127 lands them on overwrite
import -- haptics/reminder live, a changed appearance recreates
once with the import notice stashed in prefs -- and
restoreImportNotice127 replays that notice after the recreate),
plus three call sites that reuse dead registers without touching
.locals (handleEvent .locals 71, startNormal unchanged):

- importDone (:cond_3): capture this/o into v5/v6 (dead in that
  branch), call applyNative127 after the notice is set.
- export (:goto_24): text in v0, this in v10; CSV text fails the
  JSON prefix gate inside exportNative127 and passes through.
- startNormal tail: this in v2, restore the stashed notice.

Derived/device state never travels (home snapshot, tile usage,
reminder last-fired date, onboarding, secrets). Every field is
re-validated native-side (JS parse already validated; the bridge
payload is still untrusted). After patching the WHOLE package is
scanned with the 1.6.0 scanner: every method's max v-register <
.locals, every p-register within its parameter count, and every
35c/22c/12x register physically within v0..v15.
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)
KT = "Lcom/tuxunguess/android/MainActivityKt;"
MA = "Lcom/tuxunguess/android/MainActivity;"


def bool_export(json_key, pref, default):
    return f"""    const-string v4, "{pref}"

    const-string v2, "{json_key}"

    const/4 v3, {default}

    invoke-static {{v0, v4, v3}}, {KT}->access$safeBool(Landroid/content/SharedPreferences;Ljava/lang/String;Z)Z

    move-result v3

    invoke-virtual {{v1, v2, v3}}, Lorg/json/JSONObject;->put(Ljava/lang/String;Z)Lorg/json/JSONObject;
"""


def str_validate(reg, values, ok_label, fail_label=None):
    out = ""
    for i, val in enumerate(values):
        out += f"""    const-string v4, "{val}"

    invoke-virtual {{v4, {reg}}}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v5

    if-nez v5, :{ok_label}

"""
    if fail_label:
        out += f"    goto :{fail_label}\n\n"
    return out


EXPORT_METHOD = f"""
.method private static final exportNative127(Landroid/app/Activity;Ljava/lang/String;)Ljava/lang/String;
    .locals 6

    :try_start_127
    const-string v0, "{{\\"app\\":\\"TuxunGuess\\""

    invoke-virtual {{p1, v0}}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v0

    if-eqz v0, :return_text_127

    const-string v0, "}}"

    invoke-virtual {{p1, v0}}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z

    move-result v0

    if-eqz v0, :return_text_127

    const-string v0, "tg_native"

    const/4 v1, 0x0

    invoke-virtual {{p0, v0, v1}}, Landroid/content/Context;->getSharedPreferences(Ljava/lang/String;I)Landroid/content/SharedPreferences;

    move-result-object v0

    new-instance v1, Lorg/json/JSONObject;

    invoke-direct {{v1}}, Lorg/json/JSONObject;-><init>()V

    const-string v2, "themeMode"

    const-string v3, "system"

    invoke-static {{v0, v2, v3}}, {KT}->access$safeString(Landroid/content/SharedPreferences;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v3

{str_validate("v3", ["system", "light", "dark"], "theme_ok_127")}    const-string v3, "system"

    :theme_ok_127
    const-string v2, "themeMode"

    invoke-virtual {{v1, v2, v3}}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

{bool_export("dynamic", "dynamic", "0x1")}
    const-string v4, "a11y_font"

    const/high16 v3, 0x3f800000

    invoke-static {{v0, v4, v3}}, {KT}->access$safeFloat(Landroid/content/SharedPreferences;Ljava/lang/String;F)F

    move-result v3

    const v4, 0x3f800000

    if-eq v3, v4, :font_ok_127

    const v4, 0x3f933333

    if-eq v3, v4, :font_ok_127

    const v4, 0x3fa66666

    if-eq v3, v4, :font_ok_127

    const/high16 v3, 0x3f800000

    :font_ok_127
    float-to-double v3, v3

    const-string v2, "a11yFont"

    invoke-virtual {{v1, v2, v3, v4}}, Lorg/json/JSONObject;->put(Ljava/lang/String;D)Lorg/json/JSONObject;

{bool_export("reduceMotion", "a11y_reduce_motion", "0x0")}
{bool_export("contrast", "a11y_contrast", "0x0")}
{bool_export("mapLeft", "a11y_map_left", "0x0")}
{bool_export("haptics", "haptics", "0x1")}
    const-string v2, "strength"

    const-string v3, "medium"

    invoke-static {{v0, v2, v3}}, {KT}->access$safeString(Landroid/content/SharedPreferences;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v3

{str_validate("v3", ["light", "medium", "strong"], "strength_ok_127")}    const-string v3, "medium"

    :strength_ok_127
    const-string v2, "strength"

    invoke-virtual {{v1, v2, v3}}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

{bool_export("reminderOn", "reminder_on", "0x0")}
    const-string v4, "reminder_hour"

    const/16 v3, 0x14

    invoke-static {{v0, v4, v3}}, {KT}->access$safeInt(Landroid/content/SharedPreferences;Ljava/lang/String;I)I

    move-result v3

    if-gez v3, :rh1_127

    const/4 v3, 0x0

    :rh1_127
    const/16 v4, 0x17

    if-le v3, v4, :rh2_127

    move v3, v4

    :rh2_127
    const-string v2, "reminderHour"

    invoke-virtual {{v1, v2, v3}}, Lorg/json/JSONObject;->put(Ljava/lang/String;I)Lorg/json/JSONObject;

    const-string v4, "reminder_minute"

    const/4 v3, 0x0

    invoke-static {{v0, v4, v3}}, {KT}->access$safeInt(Landroid/content/SharedPreferences;Ljava/lang/String;I)I

    move-result v3

    if-gez v3, :rm1_127

    const/4 v3, 0x0

    :rm1_127
    const/16 v4, 0x3b

    if-le v3, v4, :rm2_127

    move v3, v4

    :rm2_127
    const-string v2, "reminderMinute"

    invoke-virtual {{v1, v2, v3}}, Lorg/json/JSONObject;->put(Ljava/lang/String;I)Lorg/json/JSONObject;

    invoke-virtual {{p1}}, Ljava/lang/String;->length()I

    move-result v2

    add-int/lit8 v2, v2, -0x1

    const/4 v3, 0x0

    invoke-virtual {{p1, v3, v2}}, Ljava/lang/String;->substring(II)Ljava/lang/String;

    move-result-object v2

    new-instance v3, Ljava/lang/StringBuilder;

    invoke-direct {{v3, v2}}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    const-string v2, ",\\"nativeSettings\\":"

    invoke-virtual {{v3, v2}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v1}}, Lorg/json/JSONObject;->toString()Ljava/lang/String;

    move-result-object v2

    invoke-virtual {{v3, v2}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const-string v2, "}}"

    invoke-virtual {{v3, v2}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v3}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v2
    :try_end_127

    return-object v2

    :catch_127
    move-exception v0

    :return_text_127
    return-object p1

    .catch Ljava/lang/Exception; {{:try_start_127 .. :try_end_127}} :catch_127
.end method
"""


def bool_apply(tag, json_key, pref, default, appearance):
    compare = ""
    if appearance:
        compare = f"""    const-string v3, "{pref}"

    const/4 v4, {default}

    invoke-static {{v0, v3, v4}}, {KT}->access$safeBool(Landroid/content/SharedPreferences;Ljava/lang/String;Z)Z

    move-result v4

    if-eq v8, v4, :put_{tag}_127

    const/4 v6, 0x1

    :put_{tag}_127
"""
    return f"""    const-string v3, "{json_key}"

    invoke-virtual {{v1, v3}}, Lorg/json/JSONObject;->opt(Ljava/lang/String;)Ljava/lang/Object;

    move-result-object v7

    instance-of v3, v7, Ljava/lang/Boolean;

    if-eqz v3, :done_{tag}_127

    check-cast v7, Ljava/lang/Boolean;

    invoke-virtual {{v7}}, Ljava/lang/Boolean;->booleanValue()Z

    move-result v8

{compare}    const-string v3, "{pref}"

    invoke-interface {{v2, v3, v8}}, Landroid/content/SharedPreferences$Editor;->putBoolean(Ljava/lang/String;Z)Landroid/content/SharedPreferences$Editor;

    :done_{tag}_127
"""


def int_apply(tag, json_key, pref, hi):
    return f"""    const-string v3, "{json_key}"

    invoke-virtual {{v1, v3}}, Lorg/json/JSONObject;->opt(Ljava/lang/String;)Ljava/lang/Object;

    move-result-object v7

    instance-of v3, v7, Ljava/lang/Number;

    if-eqz v3, :done_{tag}_127

    check-cast v7, Ljava/lang/Number;

    invoke-virtual {{v7}}, Ljava/lang/Number;->doubleValue()D

    move-result-wide v3

    const-wide v5, 0x3ff0000000000000L

    rem-double v3, v3, v5

    const-wide/16 v5, 0x0

    cmpg-double v5, v3, v5

    if-nez v5, :done_{tag}_127

    invoke-virtual {{v7}}, Ljava/lang/Number;->intValue()I

    move-result v8

    if-ltz v8, :done_{tag}_127

    const/16 v3, {hi}

    if-gt v8, v3, :done_{tag}_127

    const-string v3, "{pref}"

    invoke-interface {{v2, v3, v8}}, Landroid/content/SharedPreferences$Editor;->putInt(Ljava/lang/String;I)Landroid/content/SharedPreferences$Editor;

    :done_{tag}_127
"""


APPLY_METHOD = f"""
.method private static final applyNative127({MA}Lorg/json/JSONObject;)V
    .locals 10

    const/4 v6, 0x0

    :try_start_127
    const-string v0, "mode"

    invoke-virtual {{p1, v0}}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    const-string v3, "overwrite"

    invoke-virtual {{v3, v0}}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v3

    if-eqz v3, :done_127

    const-string v0, "nativeSettings"

    invoke-virtual {{p1, v0}}, Lorg/json/JSONObject;->optJSONObject(Ljava/lang/String;)Lorg/json/JSONObject;

    move-result-object v1

    if-eqz v1, :done_127

    const-string v0, "tg_native"

    const/4 v3, 0x0

    invoke-virtual {{p0, v0, v3}}, Landroid/content/Context;->getSharedPreferences(Ljava/lang/String;I)Landroid/content/SharedPreferences;

    move-result-object v0

    invoke-interface {{v0}}, Landroid/content/SharedPreferences;->edit()Landroid/content/SharedPreferences$Editor;

    move-result-object v2

    const-string v3, "themeMode"

    invoke-virtual {{v1, v3}}, Lorg/json/JSONObject;->opt(Ljava/lang/String;)Ljava/lang/Object;

    move-result-object v7

    instance-of v3, v7, Ljava/lang/String;

    if-eqz v3, :theme_done_127

    check-cast v7, Ljava/lang/String;

{str_validate("v7", ["system", "light", "dark"], "theme_valid_127", "theme_done_127")}    :theme_valid_127
    const-string v3, "themeMode"

    const-string v4, "system"

    invoke-static {{v0, v3, v4}}, {KT}->access$safeString(Landroid/content/SharedPreferences;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v4

    invoke-virtual {{v7, v4}}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v3

    if-nez v3, :theme_put_127

    const/4 v6, 0x1

    :theme_put_127
    const-string v3, "themeMode"

    invoke-interface {{v2, v3, v7}}, Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;

    :theme_done_127
{bool_apply("dyn", "dynamic", "dynamic", "0x1", True)}
    const-string v3, "a11yFont"

    invoke-virtual {{v1, v3}}, Lorg/json/JSONObject;->opt(Ljava/lang/String;)Ljava/lang/Object;

    move-result-object v7

    instance-of v3, v7, Ljava/lang/Number;

    if-eqz v3, :font_done_127

    check-cast v7, Ljava/lang/Number;

    invoke-virtual {{v7}}, Ljava/lang/Number;->floatValue()F

    move-result v8

    const v3, 0x3f800000

    if-eq v8, v3, :font_valid_127

    const v3, 0x3f933333

    if-eq v8, v3, :font_valid_127

    const v3, 0x3fa66666

    if-eq v8, v3, :font_valid_127

    goto :font_done_127

    :font_valid_127
    const-string v3, "a11y_font"

    const/high16 v4, 0x3f800000

    invoke-static {{v0, v3, v4}}, {KT}->access$safeFloat(Landroid/content/SharedPreferences;Ljava/lang/String;F)F

    move-result v4

    if-eq v8, v4, :font_put_127

    const/4 v6, 0x1

    :font_put_127
    const-string v3, "a11y_font"

    invoke-interface {{v2, v3, v8}}, Landroid/content/SharedPreferences$Editor;->putFloat(Ljava/lang/String;F)Landroid/content/SharedPreferences$Editor;

    :font_done_127
{bool_apply("rm", "reduceMotion", "a11y_reduce_motion", "0x0", True)}
{bool_apply("ct", "contrast", "a11y_contrast", "0x0", True)}
{bool_apply("ml", "mapLeft", "a11y_map_left", "0x0", True)}
{bool_apply("hap", "haptics", "haptics", "0x1", False)}
    const-string v3, "strength"

    invoke-virtual {{v1, v3}}, Lorg/json/JSONObject;->opt(Ljava/lang/String;)Ljava/lang/Object;

    move-result-object v7

    instance-of v3, v7, Ljava/lang/String;

    if-eqz v3, :strength_done_127

    check-cast v7, Ljava/lang/String;

{str_validate("v7", ["light", "medium", "strong"], "strength_valid_127", "strength_done_127")}    :strength_valid_127
    const-string v3, "strength"

    invoke-interface {{v2, v3, v7}}, Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;

    :strength_done_127
{bool_apply("rem", "reminderOn", "reminder_on", "0x0", False)}
{int_apply("rh", "reminderHour", "reminder_hour", "0x17")}
{int_apply("rmin", "reminderMinute", "reminder_minute", "0x3b")}
    invoke-interface {{v2}}, Landroid/content/SharedPreferences$Editor;->commit()Z

    sget-object v3, Lcom/tuxunguess/android/ui/Haptics;->INSTANCE:Lcom/tuxunguess/android/ui/Haptics;

    iget-boolean v4, p0, {MA}->safeModeProcess:Z

    if-nez v4, :hap_off_127

    const-string v5, "haptics"

    const/4 v7, 0x1

    invoke-static {{v0, v5, v7}}, {KT}->access$safeBool(Landroid/content/SharedPreferences;Ljava/lang/String;Z)Z

    move-result v4

    goto :hap_set_127

    :hap_off_127
    const/4 v4, 0x0

    :hap_set_127
    invoke-virtual {{v3, v4}}, Lcom/tuxunguess/android/ui/Haptics;->setEnabled(Z)V

    const-string v5, "strength"

    const-string v7, "medium"

    invoke-static {{v0, v5, v7}}, {KT}->access$safeString(Landroid/content/SharedPreferences;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v5

    if-nez v5, :strength_live_127

    const-string v5, "medium"

    :strength_live_127
    invoke-virtual {{v3, v5}}, Lcom/tuxunguess/android/ui/Haptics;->setStrength(Ljava/lang/String;)V

    iget-boolean v4, p0, {MA}->safeModeProcess:Z

    if-nez v4, :rem_live_done_127

    sget-object v3, Lcom/tuxunguess/android/Reminder;->INSTANCE:Lcom/tuxunguess/android/Reminder;

    invoke-virtual {{v3, p0}}, Lcom/tuxunguess/android/Reminder;->schedule(Landroid/content/Context;)V

    :rem_live_done_127
    if-eqz v6, :done_127

    iget-object v3, p0, {MA}->noticeText:Landroidx/compose/runtime/MutableState;

    invoke-interface {{v3}}, Landroidx/compose/runtime/MutableState;->getValue()Ljava/lang/Object;

    move-result-object v3

    if-eqz v3, :recreate_127

    check-cast v3, Ljava/lang/String;

    invoke-interface {{v0}}, Landroid/content/SharedPreferences;->edit()Landroid/content/SharedPreferences$Editor;

    move-result-object v2

    const-string v4, "import_notice127"

    invoke-interface {{v2, v4, v3}}, Landroid/content/SharedPreferences$Editor;->putString(Ljava/lang/String;Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;

    move-result-object v2

    invoke-interface {{v2}}, Landroid/content/SharedPreferences$Editor;->commit()Z

    :recreate_127
    invoke-virtual {{p0}}, Landroid/app/Activity;->recreate()V
    :try_end_127

    :done_127
    return-void

    :catch_127
    move-exception v0

    return-void

    .catch Ljava/lang/Exception; {{:try_start_127 .. :try_end_127}} :catch_127
.end method
"""

RESTORE_METHOD = f"""
.method private static final restoreImportNotice127({MA})V
    .locals 6

    :try_start_127
    const-string v0, "tg_native"

    const/4 v1, 0x0

    invoke-virtual {{p0, v0, v1}}, Landroid/content/Context;->getSharedPreferences(Ljava/lang/String;I)Landroid/content/SharedPreferences;

    move-result-object v0

    const-string v1, "import_notice127"

    const-string v2, ""

    invoke-static {{v0, v1, v2}}, {KT}->access$safeString(Landroid/content/SharedPreferences;Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v2

    if-eqz v2, :done_127

    invoke-virtual {{v2}}, Ljava/lang/String;->length()I

    move-result v1

    if-eqz v1, :done_127

    invoke-interface {{v0}}, Landroid/content/SharedPreferences;->edit()Landroid/content/SharedPreferences$Editor;

    move-result-object v1

    const-string v3, "import_notice127"

    invoke-interface {{v1, v3}}, Landroid/content/SharedPreferences$Editor;->remove(Ljava/lang/String;)Landroid/content/SharedPreferences$Editor;

    move-result-object v1

    invoke-interface {{v1}}, Landroid/content/SharedPreferences$Editor;->apply()V

    iget-object v1, p0, {MA}->noticeText:Landroidx/compose/runtime/MutableState;

    invoke-interface {{v1}}, Landroidx/compose/runtime/MutableState;->getValue()Ljava/lang/Object;

    move-result-object v3

    if-nez v3, :done_127

    invoke-interface {{v1, v2}}, Landroidx/compose/runtime/MutableState;->setValue(Ljava/lang/Object;)V
    :try_end_127

    :done_127
    return-void

    :catch_127
    move-exception v0

    return-void

    .catch Ljava/lang/Exception; {{:try_start_127 .. :try_end_127}} :catch_127
.end method
"""

CAPTURE_ANCHOR = """    .line 6303
    :cond_3
    const-string v2, "dropped\""""
CAPTURE_REPLACEMENT = """    .line 6303
    :cond_3
    move-object v5, v0

    move-object v6, v1

    const-string v2, "dropped\""""
APPLY_ANCHOR = """    invoke-interface {v0, v1}, Landroidx/compose/runtime/MutableState;->setValue(Ljava/lang/Object;)V

    return-void

    .line 5992
    :sswitch_9"""
APPLY_REPLACEMENT = f"""    invoke-interface {{v0, v1}}, Landroidx/compose/runtime/MutableState;->setValue(Ljava/lang/Object;)V

    invoke-static {{v5, v6}}, {MA}->applyNative127({MA}Lorg/json/JSONObject;)V

    return-void

    .line 5992
    :sswitch_9"""
EXPORT_ANCHOR = """    :goto_24
    invoke-virtual {v1, v15}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0
"""
EXPORT_REPLACEMENT = f"""    :goto_24
    invoke-virtual {{v1, v15}}, Lorg/json/JSONObject;->optString(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    invoke-static {{v10, v0}}, {MA}->exportNative127(Landroid/app/Activity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0
"""
START_ANCHOR = """    :cond_6
    :goto_1
    return-void
.end method

.method private static final startNormal$lambda$0$0("""
START_REPLACEMENT = f"""    :cond_6
    :goto_1
    invoke-static {{v2}}, {MA}->restoreImportNotice127({MA})V

    return-void
.end method

.method private static final startNormal$lambda$0$0("""
OLD_DESC = U("纠错标记与题库索引")
NEW_DESC = U("纠错标记、设置与题库索引")
OLD_CONFIRM = U("设置（筛选/规则/地图源等）")
NEW_CONFIRM = U("设置（筛选/规则/地图源/外观/提醒等）")


def main():
    dec = Path(sys.argv[1])
    target = dec / "smali/com/tuxunguess/android/MainActivity.smali"
    s = target.read_text()
    assert "exportNative127" not in s, "already patched"
    for name, anchor, repl in (
            ("capture", CAPTURE_ANCHOR, CAPTURE_REPLACEMENT),
            ("apply", APPLY_ANCHOR, APPLY_REPLACEMENT),
            ("export", EXPORT_ANCHOR, EXPORT_REPLACEMENT),
            ("start", START_ANCHOR, START_REPLACEMENT),
            ("desc", OLD_DESC, NEW_DESC)):
        assert s.count(anchor) == 1, f"{name} anchor not unique: x{s.count(anchor)}"
        s = s.replace(anchor, repl)
    s = s.rstrip() + "\n" + EXPORT_METHOD + APPLY_METHOD + RESTORE_METHOD
    target.write_text(s)

    single = dec / ("smali/com/tuxunguess/android/"
                    "ComposableSingletons$MainActivityKt.smali")
    t = single.read_text()
    assert t.count(OLD_CONFIRM) == 1, \
        f"confirm anchor not unique: x{t.count(OLD_CONFIRM)}"
    single.write_text(t.replace(OLD_CONFIRM, NEW_CONFIRM))

    methods, bad = scan_package(dec)
    print(f"patched native-settings methods + 3 call sites")
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for b in bad[:20]:
        print("VIOLATION", b)
    assert not bad, "locals scan failed"
    for key in ("exportNative127", "applyNative127",
                "restoreImportNotice127", "nativeSettings",
                "import_notice127"):
        assert key in s, key
    print("PATCH1118_OK")


if __name__ == "__main__":
    main()
