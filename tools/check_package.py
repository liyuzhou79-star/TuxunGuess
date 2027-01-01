#!/usr/bin/env python3
"""Package gate: one command verifies a built APK against
tools/version.txt -- package id, versionCode/Name, same test-key
certificate as previous releases, zipalign, manifest class in dex,
assets version marker. Usage: check_package.py [apk] [marker ...]

1.9.3 path repair: the script used to hardcode the author's old
checkout (~/workspace/tuxunguess-project), an Android SDK build-tools
dir and a JDK that no longer exist there, and a stale certificate
fingerprint, so it could not run at all. Paths now resolve from this
file; Android build-tools / JDK / uber-apk-signer are discovered
(env first, then the usual install spots), and every check has a
pure-Python fallback (binary manifest, dex class_defs, stored-entry
alignment) so the gate still runs with no SDK installed.
Default apk: $TG_APK_DIR/TuxunGuess-<version>-testsigned.apk, else
~/workspace/your_files/..., else <repo>/TuxunGuess-<version>-testsigned.apk.
Extra markers are searched in assets/index.html and the dex.
"""
import glob
import hashlib
import os
import pathlib
import re
import struct
import subprocess
import sys
import zipfile

HOME = pathlib.Path.home()
PROJ = pathlib.Path(__file__).resolve().parent.parent
# tuxuntest certificate used by every release so far (overlay install);
# verified against the 1.9.2 package (uber-apk-signer + keytool)
EXPECTED_CERT = "e1caa58853d26c7211e6b9d31443058b7e574b9b8c62dda77491fe8a8bfc1eed"


def find_build_tools():
    roots = []
    for env in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        if os.environ.get(env):
            roots.append(pathlib.Path(os.environ[env]) / "build-tools")
    roots += [HOME / "Android/Sdk/build-tools",
              HOME / "Android/build-tools",
              pathlib.Path("/opt/android-sdk/build-tools"),
              pathlib.Path("/usr/lib/android-sdk/build-tools")]
    cands = []
    for root in roots:
        if root.is_dir():
            cands += [p for p in root.iterdir() if p.is_dir()]
        elif (root / "aapt2").exists():
            cands.append(root)
    cands = [c for c in cands if (c / "aapt2").exists()]
    return sorted(cands)[-1] if cands else None


def find_tool(name, bt):
    if bt and (bt / name).exists():
        return str(bt / name)
    from shutil import which
    return which(name)


def find_keytool():
    cands = []
    if os.environ.get("JAVA_HOME"):
        cands.append(pathlib.Path(os.environ["JAVA_HOME"]) / "bin/keytool")
    cands += [pathlib.Path(p) for p in sorted(glob.glob(
        str(HOME / "workspace/tools-tuxunguess-build/jdk-*/bin/keytool")))]
    from shutil import which
    if which("keytool"):
        cands.append(pathlib.Path(which("keytool")))
    for c in cands:
        if c.exists():
            return str(c)
    return None


def find_uber_signer():
    cands = [HOME / "workspace/tools-tuxunguess-build/uber-apk-signer.jar",
             PROJ / "tools/uber-apk-signer.jar"]
    for c in cands:
        if c.exists():
            java = None
            if os.environ.get("JAVA_HOME"):
                j = pathlib.Path(os.environ["JAVA_HOME"]) / "bin/java"
                if j.exists():
                    java = str(j)
            if not java:
                jdks = sorted(glob.glob(str(
                    HOME / "workspace/tools-tuxunguess-build/jdk-*/bin/java")))
                java = jdks[-1] if jdks else None
            from shutil import which
            return (java or which("java")), str(c)
    return None, None


def run(args):
    return subprocess.run(args, capture_output=True, text=True)


# ---- pure-Python binary AndroidManifest.xml (AXML) fallback ----
def axml_package(data):
    """Return (package, versionCode, versionName) from AXML bytes."""
    if len(data) < 8 or struct.unpack_from("<H", data, 0)[0] != 0x0003:
        return None
    strings = []
    pos = 8
    pkg = code = name = None
    while pos + 8 <= len(data):
        ctype, hsize, size = struct.unpack_from("<HHI", data, pos)
        if size < 8 or pos + size > len(data) + 8:
            break
        chunk = data[pos:pos + size]
        if ctype == 0x0001:  # string pool
            count, _styles, flags, sstart = struct.unpack_from(
                "<IIII", chunk, 8)
            utf8 = bool(flags & 0x100)
            offs = struct.unpack_from("<%dI" % count, chunk, hsize)
            for off in offs:
                p = sstart + off
                try:
                    if utf8:
                        # u8 len (maybe 2 bytes), then u8 byte len
                        n = chunk[p]
                        p += 2 if n & 0x80 else 1
                        n = chunk[p]
                        if n & 0x80:
                            n = ((n & 0x7F) << 8) | chunk[p + 1]
                            p += 1
                        p += 1
                        strings.append(chunk[p:p + n].decode("utf-8", "replace"))
                    else:
                        n = struct.unpack_from("<H", chunk, p)[0]
                        p += 2
                        if n & 0x8000:
                            n2 = struct.unpack_from("<H", chunk, p)[0]
                            n = ((n & 0x7FFF) << 16) | n2
                            p += 2
                        strings.append(
                            chunk[p:p + n * 2].decode("utf-16-le", "replace"))
                except Exception:
                    strings.append("")
        elif ctype == 0x0102:  # start element
            ns, elname = struct.unpack_from("<II", chunk, 16)
            el = strings[elname] if elname < len(strings) else ""
            if el == "manifest":
                attr_start, attr_size, attr_count = struct.unpack_from(
                    "<HHH", chunk, 24)
                base = 16 + attr_start
                for i in range(attr_count):
                    a = base + i * attr_size
                    _ans, aname, araw = struct.unpack_from("<III", chunk, a)
                    _vsize, _zero, vtype, vdata = struct.unpack_from(
                        "<HBBI", chunk, a + 12)
                    key = strings[aname] if aname < len(strings) else ""
                    sval = (strings[araw] if araw != 0xFFFFFFFF
                            and araw < len(strings) else None)
                    if key == "package":
                        pkg = sval
                    elif key == "versionCode":
                        code = str(vdata)
                    elif key == "versionName":
                        name = sval if sval is not None else (
                            strings[vdata] if vtype == 0x03
                            and vdata < len(strings) else None)
                return pkg, code, name
        pos += size
    return (pkg, code, name) if pkg else None


# ---- pure-Python dex class_defs fallback ----
def dex_classes(data):
    """{descriptor: (superclass, access_flags, {direct method names})}"""
    if len(data) < 0x70 or not data[:4] == b"dex\n":
        return {}
    def u32(off):
        return struct.unpack_from("<I", data, off)[0]
    str_n, str_off = u32(0x38), u32(0x3C)
    type_n, type_off = u32(0x40), u32(0x44)
    meth_n, meth_off = u32(0x58), u32(0x5C)
    cls_n, cls_off = u32(0x60), u32(0x64)

    def read_str(idx):
        if idx >= str_n:
            return ""
        p = u32(str_off + idx * 4)
        # uleb128 utf16 length, then MUTF-8 bytes to NUL
        while data[p] & 0x80:
            p += 1
        p += 1
        end = data.index(b"\x00", p)
        return data[p:end].decode("utf-8", "replace")

    def type_name(idx):
        if idx == 0xFFFFFFFF or idx >= type_n:
            return None
        return read_str(u32(type_off + idx * 4))

    def meth_name(idx):
        if idx >= meth_n:
            return ""
        name_idx = u32(meth_off + idx * 8 + 4)
        return read_str(name_idx)

    def uleb(p):
        result = shift = 0
        while True:
            b = data[p]
            p += 1
            result |= (b & 0x7F) << shift
            if not b & 0x80:
                return result, p
            shift += 7

    out = {}
    for i in range(cls_n):
        base = cls_off + i * 32
        desc = type_name(u32(base))
        access = u32(base + 4)
        sup = type_name(u32(base + 8))
        class_data_off = u32(base + 24)
        direct = set()
        if class_data_off:
            p = class_data_off
            static_n, p = uleb(p)
            inst_n, p = uleb(p)
            direct_n, p = uleb(p)
            _virt_n, p = uleb(p)
            for _ in range(static_n + inst_n):
                _f, p = uleb(p)
                _a, p = uleb(p)
            midx = 0
            for _ in range(direct_n):
                diff, p = uleb(p)
                midx += diff
                _a, p = uleb(p)
                _c, p = uleb(p)
                direct.add(meth_name(midx))
        if desc:
            out[desc] = (sup, access, direct)
    return out


def stored_alignment_ok(apk_path, z):
    """zipalign -c -p 4 equivalent for stored entries: data offset
    4-aligned, .so page-aligned (4096)."""
    with open(apk_path, "rb") as fh:
        raw = fh.read()
    for info in z.infolist():
        if info.compress_type != zipfile.ZIP_STORED:
            continue
        off = info.header_offset
        if raw[off:off + 4] != b"PK\x03\x04":
            return False
        name_len, extra_len = struct.unpack_from("<HH", raw, off + 26)
        data_off = off + 30 + name_len + extra_len
        align = 4096 if info.filename.endswith(".so") else 4
        if data_off % align:
            return False
    return True


def main():
    version, code = (PROJ / "tools/version.txt").read_text().split()
    if len(sys.argv) > 1:
        apk = pathlib.Path(sys.argv[1])
    elif os.environ.get("TG_APK_DIR"):
        apk = (pathlib.Path(os.environ["TG_APK_DIR"])
               / f"TuxunGuess-{version}-testsigned.apk")
    elif (HOME / "workspace/your_files"
          / f"TuxunGuess-{version}-testsigned.apk").exists():
        apk = (HOME / "workspace/your_files"
               / f"TuxunGuess-{version}-testsigned.apk")
    else:
        apk = PROJ / f"TuxunGuess-{version}-testsigned.apk"
    markers = sys.argv[2:]
    fail = []

    def check(name, ok, detail=""):
        print(("OK  " if ok else "FAIL"), name, detail)
        if not ok:
            fail.append(name)

    check("apk exists", apk.exists(), str(apk))
    if fail:
        sys.exit(1)
    bt = find_build_tools()
    z = zipfile.ZipFile(apk)
    names = z.namelist()

    aapt2 = find_tool("aapt2", bt)
    if aapt2:
        badging = run([aapt2, "dump", "badging", str(apk)]).stdout
        m = re.search(r"package: name='([^']+)' versionCode='(\d+)' "
                      r"versionName='([^']+)'", badging)
        got = m.groups() if m else (None, None, None)
        detail = m.group(0) if m else badging[:120]
    else:
        got = axml_package(z.read("AndroidManifest.xml")) or (None,) * 3
        detail = f"axml {got}"
    check("package/version",
          got == ("com.tuxunguess.android", code, version), detail)

    apksigner = find_tool("apksigner", bt)
    cert_ok, cert_detail = False, "no apksigner/keytool/uber-signer found"
    if apksigner:
        certs = run([apksigner, "verify", "--print-certs", str(apk)]).stdout
        cert_ok = EXPECTED_CERT in certs.lower().replace(":", "")
        cert_detail = "apksigner"
    if not cert_ok:
        keytool = find_keytool()
        if keytool:
            out = run([keytool, "-printcert", "-jarfile", str(apk)])
            text = (out.stdout + out.stderr).lower().replace(":", "")
            cert_ok = EXPECTED_CERT in text
            cert_detail = "keytool"
    if not cert_ok:
        java, jar = find_uber_signer()
        if java and jar:
            out = run([java, "-jar", jar, "--apks", str(apk), "--onlyVerify"])
            text = (out.stdout + out.stderr).lower().replace(":", "")
            cert_ok = EXPECTED_CERT in text and "verified" in text
            cert_detail = "uber-apk-signer"
    check("same test key", cert_ok, cert_detail)

    zipalign = find_tool("zipalign", bt)
    if zipalign:
        check("zipalign",
              run([zipalign, "-c", "-p", "4", str(apk)]).returncode == 0)
    else:
        check("zipalign", stored_alignment_ok(apk, z), "pure-python")

    dex = b"".join(z.read(n) for n in names
                   if re.fullmatch(r"classes\d*\.dex", n))
    # definition, not mere string presence: a referenced-but-undefined
    # manifest class passes a substring check and crashes at launch.
    classes = {}
    for n in names:
        if re.fullmatch(r"classes\d*\.dex", n):
            classes.update(dex_classes(z.read(n)))
    manifest_classes = [
        "Lcom/tuxunguess/android/TuxunGuessApp;",
        "Lcom/tuxunguess/android/MainActivity;",
        "Lcom/tuxunguess/android/BootActivity;",
        "Lcom/tuxunguess/android/ExportProvider;",
        "Lcom/tuxunguess/android/ReminderReceiver;",
        "Lcom/tuxunguess/android/BootReceiver;",
    ]
    check("manifest classes defined in dex",
          all(c in classes for c in manifest_classes),
          f"{len(classes)} classes defined")
    # ServiceLoader needs the services file naming the factory.
    for svc, provider in [
        ("META-INF/services/kotlinx.coroutines.internal.MainDispatcherFactory",
         "kotlinx.coroutines.android.AndroidDispatcherFactory"),
        ("META-INF/services/kotlinx.coroutines.CoroutineExceptionHandler",
         "kotlinx.coroutines.android.AndroidExceptionPreHandler"),
    ]:
        body = z.read(svc).decode() if svc in names else ""
        check(f"services {svc.rsplit('/', 1)[-1]}",
              provider in body, body.strip()[:80] or "MISSING")
    for abi in ("arm64-v8a", "armeabi-v7a", "x86", "x86_64"):
        so = f"lib/{abi}/libandroidx.graphics.path.so"
        info = z.getinfo(so) if so in names else None
        check(f"native lib {abi}",
              info is not None and info.compress_type == zipfile.ZIP_STORED
              and info.file_size > 1000,
              f"{info.file_size}B stored" if info else "MISSING")
    # R8 once hollowed the retain owner / ViewModel subclasses:
    # every ViewModel subclass (except abstract AndroidViewModel)
    # must define a constructor, retain owner must be concrete.
    vm_bad = []
    retain_ok = False
    for desc, (sup, access, direct) in classes.items():
        if desc.endswith(
                "compose/ui/platform/LifecycleRetainedValuesStoreOwner;"):
            retain_ok = not (access & 0x400) and "<init>" in direct
        if sup in ("Landroidx/lifecycle/ViewModel;",
                   "Landroidx/lifecycle/AndroidViewModel;") \
                and not desc.endswith("lifecycle/AndroidViewModel;") \
                and "<init>" not in direct:
            vm_bad.append(desc)
    check("retain owner concrete with <init>", retain_ok)
    check("ViewModel subclasses keep <init>", not vm_bad, ",".join(vm_bad))
    check("coroutines factory classes defined in dex",
          "Lkotlinx/coroutines/android/AndroidDispatcherFactory;" in classes
          and "Lkotlinx/coroutines/android/AndroidExceptionPreHandler;"
          in classes)
    html = z.read("assets/index.html").decode()
    check("assets version", f'const VERSION="{version}"' in html)
    for marker in markers:
        check(f"marker {marker!r}",
              marker in html or marker.encode() in dex)
    data = apk.read_bytes()
    print(f"size {len(data)} sha256 {hashlib.sha256(data).hexdigest()}")
    if fail:
        sys.exit("PACKAGE CHECK FAILED: " + ", ".join(fail))
    print("PACKAGE CHECK PASS", apk.name)


if __name__ == "__main__":
    main()
