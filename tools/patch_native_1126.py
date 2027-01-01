#!/usr/bin/env python3
"""1.10.26 CSV export receipt (smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so the CSV receipt wording needs smali
(run after patch_native_1125, whose exportReceipt133 this extends):

CSV export now sheds oldest score rows to fit the bridge cap and
sends the shed count as shed133, exactly like the JSON backup's
index shed. The 1.10.25 receipt helper would report those rows as
shed index rows ("题库索引太多，备份里少带了 N 条索引") for a CSV
file. exportReceipt133 gains the filename parameter and branches
on the .csv suffix; the call site already holds the name in v2.

Idempotent: a decode already carrying the three-parameter helper
is left alone. After patching (or finding it already patched) the
WHOLE package is scanned with the 1.6.0 scanner: every method's
max v-register < .locals, every p-register within its parameter
count, and every 35c/22c/12x register physically within v0..v15.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)
MA = "Lcom/tuxunguess/android/MainActivity;"

OLD_HELPER = f"""
.method private static final exportReceipt133(ILjava/lang/StringBuilder;)Ljava/lang/String;
    .locals 3

    new-instance v0, Ljava/lang/StringBuilder;

    invoke-direct {{v0}}, Ljava/lang/StringBuilder;-><init>()V

    if-lez p0, :cond_0

    const-string v1, "{U('题库索引太多，备份里少带了 ')}"

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v0, p0}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v1, "{U(' 条索引，成绩和收藏都在。')}"

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :cond_0
    invoke-virtual {{p1}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v0}}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v0

    return-object v0
.end method
"""

NEW_HELPER = f"""
.method private static final exportReceipt133(ILjava/lang/StringBuilder;Ljava/lang/String;)Ljava/lang/String;
    .locals 3

    new-instance v0, Ljava/lang/StringBuilder;

    invoke-direct {{v0}}, Ljava/lang/StringBuilder;-><init>()V

    if-lez p0, :receipt134_shed_done

    const-string v1, ".csv"

    invoke-virtual {{p2, v1}}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z

    move-result v1

    if-eqz v1, :receipt134_json

    const-string v1, "{U('成绩太多，CSV 里少带了 ')}"

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v0, p0}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v1, "{U(' 条最旧记录，其余都在。')}"

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    goto :receipt134_shed_done

    :receipt134_json
    const-string v1, "{U('题库索引太多，备份里少带了 ')}"

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {{v0, p0}}, Ljava/lang/StringBuilder;->append(I)Ljava/lang/StringBuilder;

    const-string v1, "{U(' 条索引，成绩和收藏都在。')}"

    invoke-virtual {{v0, v1}}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    :receipt134_shed_done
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


def main():
    dec = Path(sys.argv[1])
    base = dec / "smali/com/tuxunguess/android"
    target = base / "MainActivity.smali"
    s = target.read_text()
    if ("exportReceipt133(ILjava/lang/StringBuilder;"
            "Ljava/lang/String;)" in s):
        # apktool renames labels on decode, so the
        # three-parameter signature is the idempotent key
        print("already patched, receipt134 present")
    else:
        assert "exportReceipt133" in s, "patch_native_1125 first"
        s = rep(s, OLD_HELPER.strip(), NEW_HELPER.strip())
        # call site: v2 holds the export filename, v4 the
        # shed count, v3 the receipt builder
        s = rep(s,
            "    invoke-static {v4, v3}, "
            f"{MA}->exportReceipt133"
            "(ILjava/lang/StringBuilder;)Ljava/lang/String;",
            "    invoke-static {v4, v3, v2}, "
            f"{MA}->exportReceipt133"
            "(ILjava/lang/StringBuilder;"
            "Ljava/lang/String;)Ljava/lang/String;")
        target.write_text(s)
        print("patched MainActivity receipt134")
    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for b in bad[:20]:
        print("VIOLATION", b)
    assert not bad, "locals scan failed"
    for key in ("exportReceipt133(ILjava/lang/"
            "StringBuilder;Ljava/lang/String;)", ".csv"):
        assert key in target.read_text(), key
    print("PATCH1126_OK")


if __name__ == "__main__":
    main()
