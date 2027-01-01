#!/usr/bin/env python3
"""1.6.0 native visibility patch (string-append level smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so the 1.5.0 bridge scalars
(readyGames150 / countryOkRate150 / avgDistKm150 /
storageMb100_150) need smali appends at three existing text
builders to become visible in native Compose:

  classic card subtitle  += " · 已备好 N 局"        (N > 0)
  stats top card line    += " · 国家猜对率 X%"     (X >= 0)
                         += " · 平均距离 Y km"    (Y >= 0)
  settings data row      += " · 本机数据 A.BB MB"  (present)

Rules: every anchor must match exactly once and .locals NEVER
changes (growing it shifts p registers past the 4-bit
invoke-register limit v0..v15 -- apktool rejects the build).
Patches use only registers dead at the anchor (first later use
is a rewrite; verified per site). After patching the WHOLE
package is scanned: every method's max v-register < .locals,
every p-register within its parameter count, and every
35c/22c/12x register physically within v0..v15.
"""
import re
import sys
from pathlib import Path

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)

PATCHES = [
    # (method name fragment, old locals, new locals, anchor, replacement)
    (
        ".method private static final HomeScreen$lambda$5$0$0$0$2$0(",
        10, 10,
        f'''    const-string v4, "{U("随机 5 题")}"

    invoke-direct {{v3, v4}}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {{v3, v0}}, Ljava/lang/StringBuilder;->append(Ljava/lang/Object;)Ljava/lang/StringBuilder;

    invoke-virtual {{v3}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;''',
        f'''    const-string v4, "{U("随机 5 题")}"

    invoke-direct {{v3, v4}}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {{v3, v0}}, Ljava/lang/StringBuilder;->append(Ljava/lang/Object;)Ljava/lang/StringBuilder;

    const-string v8, "readyGames150"

    const/4 v7, 0x0

    invoke-virtual {{p1, v8, v7}}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;I)I

    move-result v7

    if-lez v7, :cond_tg160_ready

    const-string v8, " \\u00b7 {U("已备好")} "

    invoke-virtual {{v3, v8}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v3, v7}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v8, " {U("局")}"

    invoke-virtual {{v3, v8}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :cond_tg160_ready
    invoke-virtual {{v3}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;''',
    ),
    (
        ".method private static final StatsScreen$lambda$9$0$0$0$0(",
        33, 33,
        f'''    const-string v3, "{U("最佳连胜")} "

    invoke-direct {{v2, v3}}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {{v2, v0}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v3, " {U("题")}"

    invoke-virtual {{v2, v3}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v2}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;''',
        f'''    const-string v3, "{U("最佳连胜")} "

    invoke-direct {{v2, v3}}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {{v2, v0}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v3, " {U("题")}"

    invoke-virtual {{v2, v3}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move-object/from16 v3, p3

    iget-object v3, v3, Lcom/tuxunguess/android/MainActivity;->meta:Landroidx/compose/runtime/MutableState;

    invoke-interface {{v3}}, Landroidx/compose/runtime/MutableState;->getValue()Ljava/lang/Object;

    move-result-object v3

    check-cast v3, Lorg/json/JSONObject;

    if-eqz v3, :cond_tg160_stats_done

    const-string v0, "countryOkRate150"

    invoke-virtual {{v3, v0}}, Lorg/json/JSONObject;->has(Ljava/lang/String;)Z

    move-result v0

    if-eqz v0, :cond_tg160_rate_done

    const-string v0, "countryOkRate150"

    invoke-virtual {{v3, v0}}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;)I

    move-result v28

    if-ltz v28, :cond_tg160_rate_done

    const-string v0, " \\u00b7 \u56fd\u5bb6\u731c\u5bf9\u7387 "

    invoke-virtual {{v2, v0}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move/from16 v0, v28

    invoke-virtual {{v2, v0}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v0, "%"

    invoke-virtual {{v2, v0}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :cond_tg160_rate_done
    const-string v0, "avgDistKm150"

    invoke-virtual {{v3, v0}}, Lorg/json/JSONObject;->has(Ljava/lang/String;)Z

    move-result v0

    if-eqz v0, :cond_tg160_stats_done

    const-string v0, "avgDistKm150"

    invoke-virtual {{v3, v0}}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;)I

    move-result v28

    if-ltz v28, :cond_tg160_stats_done

    const-string v0, " \\u00b7 \u5e73\u5747\u8ddd\u79bb "

    invoke-virtual {{v2, v0}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    move/from16 v0, v28

    invoke-virtual {{v2, v0}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v0, " km"

    invoke-virtual {{v2, v0}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :cond_tg160_stats_done
    invoke-virtual {{v2}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;''',
    ),
    (
        ".method private static final SettingsScreen$lambda$121$0$0$0$0$0(",
        25, 25,
        f'''    new-instance v8, Lkotlin/Triple;

    const-string v10, "{U("保存日志与清除进度")}"

    sget-object v11, Lcom/tuxunguess/android/Screen;->SettingsData:Lcom/tuxunguess/android/Screen;''',
        f'''    new-instance v8, Lkotlin/Triple;

    new-instance v10, Ljava/lang/StringBuilder;

    const-string v11, "\u4fdd\u5b58\u65e5\u5fd7\u4e0e\u6e05\u9664\u8fdb\u5ea6"

    invoke-direct {{v10, v11}}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    move-object/from16 v11, p0

    iget-object v11, v11, Lcom/tuxunguess/android/MainActivity;->meta:Landroidx/compose/runtime/MutableState;

    invoke-interface {{v11}}, Landroidx/compose/runtime/MutableState;->getValue()Ljava/lang/Object;

    move-result-object v11

    check-cast v11, Lorg/json/JSONObject;

    if-eqz v11, :cond_tg160_store_done

    const-string v12, "storageMb100_150"

    const/4 v13, -0x1

    invoke-virtual {{v11, v12, v13}}, Lorg/json/JSONObject;->optInt(Ljava/lang/String;I)I

    move-result v12

    if-ltz v12, :cond_tg160_store_done

    const-string v11, " \\u00b7 \u672c\u673a\u6570\u636e "

    invoke-virtual {{v10, v11}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    const/16 v11, 0x64

    div-int v13, v12, v11

    invoke-virtual {{v10, v13}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v13, "."

    invoke-virtual {{v10, v13}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    rem-int v12, v12, v11

    const/16 v11, 0xa

    if-ge v12, v11, :cond_tg160_frac

    const-string v11, "0"

    invoke-virtual {{v10, v11}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :cond_tg160_frac
    invoke-virtual {{v10, v12}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v11, " MB"

    invoke-virtual {{v10, v11}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :cond_tg160_store_done
    invoke-virtual {{v10}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v10

    sget-object v11, Lcom/tuxunguess/android/Screen;->SettingsData:Lcom/tuxunguess/android/Screen;''',
    ),
]


def param_count(sig):
    """Register count of a method signature (wide types count 2)."""
    params = sig[sig.index("(") + 1:sig.index(")")]
    n, i = 0, 0
    while i < len(params):
        c = params[i]
        if c == "L":
            i = params.index(";", i) + 1
            n += 1
        elif c == "[":
            i += 1
            continue
        elif c in "JD":
            i += 1
            n += 2
        else:
            i += 1
            n += 1
    return n


def scan_package(dec):
    """Every method in every smali file: max v < .locals, p in range."""
    bad = []
    methods = 0
    for f in Path(dec).rglob("*.smali"):
        text = f.read_text(errors="replace")
        for m in re.finditer(
                r"^\.method ([^\n]*)\n(.*?)^\.end method",
                text, re.M | re.S):
            methods += 1
            sig, body = m.group(1), m.group(2)
            lm = re.search(r"^\s*\.locals (\d+)", body, re.M)
            if not lm:  # abstract/native: no body registers
                continue
            locals_n = int(lm.group(1))
            # strip string literals + comments: "v1" in a const-string
            # or a ->v1 field name is not a register
            clean = re.sub(r'"(?:\\.|[^"\\])*"', '""', body)
            clean = re.sub(r"#[^\n]*", "", clean)
            vs = [int(x) for x in re.findall(r"(?<![\w$>/.-])v(\d+)(?![\w])", clean)]
            ps = [int(x) for x in re.findall(r"(?<![\w$>/.-])p(\d+)(?![\w])", clean)]
            if vs and max(vs) >= locals_n:
                bad.append(f"{f.name} {sig[:80]} max v{max(vs)} >= locals {locals_n}")
            # static methods have no implicit this in p0
            pmax = param_count(sig) + (0 if " static " in f" {sig} " else 1)
            if ps and max(ps) >= pmax:
                bad.append(f"{f.name} {sig[:80]} max p{max(ps)} >= params {pmax}")
            # 35c/22c/12x formats: physical register must be v0..v15
            for im in re.finditer(
                    r"^\s*(?:invoke-\w+|iget-\w+|iput-\w+|move(?:-object|-wide)?)"
                    r"\s+\{([^}]*)\}|^\s*(?:iget-\w+|iput-\w+|move(?:-object|-wide)?)"
                    r"\s+([vp]\d+)\s*,\s*([vp]\d+)",
                    clean, re.M):
                regs = (im.group(1) or "").replace(",", " ").split()
                if im.group(2):
                    regs = [im.group(2), im.group(3)]
                for r in regs:
                    phys = int(r[1:]) + (locals_n if r[0] == "p" else 0)
                    if phys > 15:
                        bad.append(
                            f"{f.name} {sig[:60]} 4-bit reg {r}=v{phys} > v15")
                        break
    return methods, bad


def main():
    dec = Path(sys.argv[1])
    target = dec / "smali/com/tuxunguess/android/MainActivity.smali"
    s = target.read_text()
    for frag, old_locals, new_locals, anchor, repl in PATCHES:
        assert s.count(frag) == 1, f"method anchor not unique: {frag} x{s.count(frag)}"
        assert s.count(anchor) == 1, f"text anchor not unique: {frag} x{s.count(anchor)}"
        # .locals must NOT grow: bumping it shifts p registers past
        # the 4-bit invoke-register limit (v0..v15) in methods whose
        # frame is already near 16. Patches use only registers dead
        # at the anchor (verified: first later use is a rewrite).
        pat = re.compile(
            re.escape(frag) + r"[^\n]*\n\s*\.locals "
            + str(old_locals) + r"\b")
        assert pat.search(s), f"locals mismatch: {frag}"
        assert new_locals == old_locals
        s = s.replace(anchor, repl)
        print(f"patched {frag} locals {old_locals} (unchanged)")
    target.write_text(s)
    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for b in bad[:20]:
        print("VIOLATION", b)
    assert not bad, "locals scan failed"
    for key in ("readyGames150", "countryOkRate150", "avgDistKm150",
                "storageMb100_150"):
        assert key in s, key
    print("PATCH160_OK")


if __name__ == "__main__":
    main()
