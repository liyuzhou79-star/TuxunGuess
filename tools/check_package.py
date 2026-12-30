#!/usr/bin/env python3
"""0.10.61 package gate: one command verifies a built APK against
tools/version.txt -- package id, versionCode/Name, same test-key
certificate as previous releases, zipalign, manifest class in dex,
assets version marker. Usage: check_package.py [apk] [marker ...]
Default apk: ~/workspace/your_files/TuxunGuess-<version>-testsigned.apk
Extra markers are searched in assets/index.html and the dex.
"""
import hashlib
import os
import pathlib
import re
import subprocess
import sys
import zipfile

HOME = pathlib.Path.home()
PROJ = HOME / "workspace/tuxunguess-project"
BT = HOME / "Android/build-tools/37.0.0"
# tuxuntest certificate used by every release so far (overlay install)
EXPECTED_CERT = "5164d4f3b27bbd2cd963a88c4baebdf8b7f500771a3cf64471daa5348376efa5"
ENV = dict(os.environ, PATH=str(HOME / "workspace/.toolchain/jdk-25/bin")
           + ":" + os.environ["PATH"])


def run(args):
    return subprocess.run(args, capture_output=True, text=True, env=ENV)


def main():
    version, code = (PROJ / "tools/version.txt").read_text().split()
    apk = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else (
        HOME / f"workspace/your_files/TuxunGuess-{version}-testsigned.apk")
    markers = sys.argv[2:]
    fail = []

    def check(name, ok, detail=""):
        print(("OK  " if ok else "FAIL"), name, detail)
        if not ok:
            fail.append(name)

    check("apk exists", apk.exists(), str(apk))
    if fail:
        sys.exit(1)
    badging = run([str(BT / "aapt2"), "dump", "badging", str(apk)]).stdout
    m = re.search(r"package: name='([^']+)' versionCode='(\d+)' "
                  r"versionName='([^']+)'", badging)
    check("package/version", bool(m) and m.group(1) == "com.tuxunguess.android"
          and m.group(2) == code and m.group(3) == version,
          m.group(0) if m else badging[:120])
    certs = run([str(BT / "apksigner"), "verify", "--print-certs",
                 str(apk)]).stdout
    check("same test key", EXPECTED_CERT in certs)
    check("zipalign", run([str(BT / "zipalign"), "-c", "-p", "4",
                           str(apk)]).returncode == 0)
    z = zipfile.ZipFile(apk)
    names = z.namelist()
    dex = b"".join(z.read(n) for n in names
                   if re.fullmatch(r"classes\d*\.dex", n))
    # 0.10.73 definition, not mere string presence: a referenced-but-
    # undefined manifest class passes a substring check and crashes
    # at launch. dexdump class_defs is the truth.
    import tempfile
    defined = set()
    with tempfile.TemporaryDirectory() as td:
        for n in names:
            if re.fullmatch(r"classes\d*\.dex", n):
                dp = pathlib.Path(td) / n
                dp.write_bytes(z.read(n))
                out = run([str(BT / "dexdump"), "-f", str(dp)]).stdout
                defined |= set(re.findall(
                    r"Class descriptor\s+:\s+'([^']+)'", out))
    manifest_classes = [
        "Lcom/tuxunguess/android/TuxunGuessApp;",  # 0.10.75 crash-log Application
        "Lcom/tuxunguess/android/MainActivity;",
        "Lcom/tuxunguess/android/BootActivity;",  # 0.10.78 framework launcher
        "Lcom/tuxunguess/android/ExportProvider;",  # 0.10.78 own provider
        "Lcom/tuxunguess/android/ReminderReceiver;",
        "Lcom/tuxunguess/android/BootReceiver;",
    ]
    check("manifest classes defined in dex",
          all(c in defined for c in manifest_classes),
          f"{len(defined)} classes defined")
    # 0.10.81 device crash gate: Dispatchers.Main died with
    # ExceptionInInitializerError because META-INF/services never
    # entered the APK. The factory class in dex is not enough --
    # ServiceLoader needs the services file naming it.
    for svc, provider in [
        ("META-INF/services/kotlinx.coroutines.internal.MainDispatcherFactory",
         "kotlinx.coroutines.android.AndroidDispatcherFactory"),
        ("META-INF/services/kotlinx.coroutines.CoroutineExceptionHandler",
         "kotlinx.coroutines.android.AndroidExceptionPreHandler"),
    ]:
        body = z.read(svc).decode() if svc in names else ""
        check(f"services {svc.rsplit('/', 1)[-1]}",
              provider in body, body.strip()[:80] or "MISSING")
    # 0.10.82 AAR jni/*.so never entered the APK (same family
    # as the services crash): graphics-path native lib must be
    # present on every ABI its AAR ships, stored uncompressed
    # so zipalign can page-align it.
    for abi in ("arm64-v8a", "armeabi-v7a", "x86", "x86_64"):
        so = f"lib/{abi}/libandroidx.graphics.path.so"
        info = z.getinfo(so) if so in names else None
        check(f"native lib {abi}",
              info is not None and info.compress_type == zipfile.ZIP_STORED
              and info.file_size > 1000,
              f"{info.file_size}B stored" if info else "MISSING")
    # 0.10.83 device crash on 0.10.82: R8 hollowed
    # LifecycleRetainedValuesStoreOwner to abstract/no-<init>
    # (reflective ViewModelProvider instantiation roots nothing).
    # Gate the whole family: every dex class extending ViewModel
    # (except the legitimately abstract AndroidViewModel) must
    # define a constructor, and the retain owner must be concrete.
    import tempfile as _tf
    vm_bad = []
    retain_ok = False
    with _tf.TemporaryDirectory() as td:
        for n in names:
            if not re.fullmatch(r"classes\d*\.dex", n):
                continue
            dp = pathlib.Path(td) / n
            dp.write_bytes(z.read(n))
            out = run([str(BT / "dexdump"), str(dp)]).stdout
            for block in re.split(r"\nClass #\d+.*?\n", out):
                m = re.search(r"Class descriptor\s+:\s+'([^']+)'", block)
                sup = re.search(r"Superclass\s+:\s+'([^']+)'", block)
                if not m or not sup:
                    continue
                if m.group(1).endswith(
                        "compose/ui/platform/LifecycleRetainedValuesStoreOwner;"):
                    retain_ok = ("ABSTRACT" not in block.split("Superclass")[0]
                                 and "<init>" in block)
                if sup.group(1) in ("Landroidx/lifecycle/ViewModel;",
                                    "Landroidx/lifecycle/AndroidViewModel;") \
                        and not m.group(1).endswith(
                            "lifecycle/AndroidViewModel;") \
                        and "<init>" not in block:
                    vm_bad.append(m.group(1))
    check("retain owner concrete with <init>", retain_ok)
    check("ViewModel subclasses keep <init>", not vm_bad, ",".join(vm_bad))
    check("coroutines factory classes defined in dex",
          "Lkotlinx/coroutines/android/AndroidDispatcherFactory;" in defined
          and "Lkotlinx/coroutines/android/AndroidExceptionPreHandler;" in defined)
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
