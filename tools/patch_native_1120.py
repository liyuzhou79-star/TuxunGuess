#!/usr/bin/env python3
"""1.10.20 native import-size notice patch (string-only smali).

pack.sh decodes the previous APK and swaps index.html; the native
layer is not recompiled, so the import size-caliber wording needs a
smali string swap: the native read caps the file at 8,000,000 UTF-8
bytes and used to refuse with a bare "文件太大，不导入。" naming
neither unit nor limit (the JS char cap now names its own caliber).
Text only, same const-string register, .locals untouched everywhere.

Idempotent: a decode already carrying the new string is left alone.
After patching (or finding it already patched) the WHOLE package is
scanned with the 1.6.0 scanner: every method's max v-register <
.locals, every p-register within its parameter count, and every
35c/22c/12x register physically within v0..v15.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from patch_native_160 import scan_package  # noqa: E402

U = lambda s: "".join(c if ord(c) < 128 else "\\u%04x" % ord(c) for c in s)

OLD = U("文件太大，不导入。")
NEW = U("文件太大（超过 800 万字节），不导入。")


def main():
    dec = Path(sys.argv[1])
    hits_old, hits_new = [], []
    for f in sorted(dec.rglob("*.smali")):
        t = f.read_text(errors="replace")
        if OLD in t:
            hits_old.append((f, t.count(OLD)))
        if NEW in t:
            hits_new.append((f, t.count(NEW)))
    if hits_new and not hits_old:
        print("already patched, string present:", hits_new)
    else:
        total = sum(n for _, n in hits_old)
        assert total == 1, f"old notice anchor not unique: {hits_old}"
        f = hits_old[0][0]
        f.write_text(f.read_text().replace(OLD, NEW))
        print(f"patched import-size notice in {f.name}")
    methods, bad = scan_package(dec)
    print(f"locals scan: {methods} methods, {len(bad)} violations")
    for b in bad[:20]:
        print("VIOLATION", b)
    assert not bad, "locals scan failed"
    print("PATCH1120_OK")


if __name__ == "__main__":
    main()
