#!/usr/bin/env bash
# Manual Beta build (no Gradle: the Gradle daemon cannot talk to its
# client in this VM — every Java process's loopback TCP is intercepted by
# the runtime gate, so the daemon handshake always fails with
# "Could not receive a message from the daemon"; proven 2026-12-06 with
# a Java loopback test that received the gate's own bytes instead of the
# server's token. Python loopback works; Java loopback does not.)
# Pipeline: aapt2 (resources) -> kotlinc 2.5.0 embeddable + compose
# compiler plugin 2.5.0 (code) -> R8 (dex) -> zipalign -> apksigner
# (test key, same tuxuntest key as the other projects).
# Dependency versions are BOM 2026.11.01 (material3 1.5.0, Compose
# 1.13.0) — see tools/fetch_deps.py. Do NOT downgrade to older BOMs
# because the local pipeline is harder; the versions stay latest.
# Usage: tools/local-build.sh [versionName] [versionCode]
#   Defaults are read from app/build.gradle.kts.
set -euo pipefail

PROJ=~/workspace/tuxunguess-project
BETA=~/workspace/beta-m2e-project
REPO=$PROJ
DEPS=$BETA/.deps
TOOLS=$BETA/tools
SDK=~/Android
BT=$SDK/build-tools/37.0.0
ANDROID_JAR=$SDK/platforms/android-37.1/android.jar
JAVA=~/workspace/.toolchain/jdk-25/bin/java
JAVAC=~/workspace/.toolchain/jdk-25/bin/javac
# apksigner is a shell script that calls plain `java` from PATH.
# Put the home JDK first so it always works.
export PATH=~/workspace/.toolchain/jdk-25/bin:$PATH
KOTLINC_HOME=~/workspace/.toolchain/kotlinc-2.5.0
KOTLINC=$KOTLINC_HOME/bin/kotlinc
KEYSTORE=$BETA/tools/test-signing.keystore
WORK=$PROJ/.build-work

# 0.10.61 tools/version.txt is the single version truth; explicit
# args must match it, so package name / in-app version / source
# version can never drift apart silently.
read -r FILE_VERSION_NAME FILE_VERSION_CODE < "$PROJ/tools/version.txt"
VERSION_NAME=${1:-$FILE_VERSION_NAME}
VERSION_CODE=${2:-$FILE_VERSION_CODE}
if [ "$VERSION_NAME" != "$FILE_VERSION_NAME" ] || [ "$VERSION_CODE" != "$FILE_VERSION_CODE" ]; then
    echo "VERSION MISMATCH: args $VERSION_NAME/$VERSION_CODE != tools/version.txt $FILE_VERSION_NAME/$FILE_VERSION_CODE"
    exit 1
fi
OUT_APK=~/workspace/your_files/TuxunGuess-$VERSION_NAME-testsigned.apk

for bin in "$BT/aapt2" "$BT/d8" "$BT/zipalign" "$BT/apksigner" "$KOTLINC" "$JAVA" "$JAVAC"; do
    [ -x "$bin" ] || { echo "MISSING: $bin"; exit 1; }
done
[ -f "$ANDROID_JAR" ] || { echo "MISSING: $ANDROID_JAR"; exit 1; }
[ -f "$DEPS/classpath.txt" ] || { echo "run tools/fetch_deps.py first"; exit 1; }

rm -rf "$WORK"
mkdir -p "$WORK/gen" "$WORK/classes" "$WORK/dex" "$WORK/res-compiled"

echo "== dedupe library jars =="
python3 "$TOOLS/dedupe_libs.py" "$DEPS" \
    "$KOTLINC_HOME/lib/kotlin-stdlib.jar" \
    "$KOTLINC_HOME/lib/annotations-13.0.jar" \
    "$KOTLINC_HOME/lib/kotlin-stdlib-jdk8.jar" \
    > "$WORK/dedupe.log" 2>&1
tail -2 "$WORK/dedupe.log"

CP=$(ls "$DEPS/libs-deduped"/*.jar "$DEPS/artifacts-deduped"/*.jar | tr '\n' ':')

echo "== aapt2 compile app resources =="
"$BT/aapt2" compile --dir "$REPO/app/src/main/res" -o "$WORK/res-compiled/app.zip"

echo "== aapt2 compile library resources =="
LIB_RES_ZIPS=()
LIB_PKGS=()
i=0
while IFS= read -r line; do
    aar=$(echo "$line" | awk '{print $3}')
    case "$aar" in /*) ;; *) aar="$BETA/$aar";; esac
    [ "${aar##*.}" = "aar" ] || continue
    tmp="$WORK/aar-$i"
    mkdir -p "$tmp"
    resinfo=$(python3 "$TOOLS/aar_info.py" "$aar" "$tmp")
    hasres=$(echo "$resinfo" | cut -d' ' -f1)
    pkg=$(echo "$resinfo" | cut -d' ' -f2)
    if [ "$hasres" = "HASRES" ]; then
        "$BT/aapt2" compile --dir "$tmp/res" -o "$WORK/res-compiled/lib-$i.zip"
        LIB_RES_ZIPS+=("$WORK/res-compiled/lib-$i.zip")
    fi
    if [ -n "$pkg" ]; then LIB_PKGS+=("$pkg"); fi
    i=$((i+1))
done < "$DEPS/resolved.txt"

echo "== manifest (inject package) + aapt2 link =="
sed 's|<manifest |<manifest package="com.tuxunguess.android" |' \
    "$REPO/app/src/main/AndroidManifest.xml" > "$WORK/AndroidManifest.xml"
LINK_ARGS=(
    -o "$WORK/app-unsigned.apk"
    --manifest "$WORK/AndroidManifest.xml"
    -I "$ANDROID_JAR"
    --auto-add-overlay
    --java "$WORK/gen"
    --version-code "$VERSION_CODE"
    --version-name "$VERSION_NAME"
    --min-sdk-version 29
    --target-sdk-version 37
    -R "$WORK/res-compiled/app.zip"
)
for z in "${LIB_RES_ZIPS[@]}"; do LINK_ARGS+=(-R "$z"); done
for p in "${LIB_PKGS[@]}"; do LINK_ARGS+=(--extra-packages "$p"); done
"$BT/aapt2" link "${LINK_ARGS[@]}"

echo "== javac R.java first (kotlinc needs R.class on its classpath) =="
GEN_JAVA=$(find "$WORK/gen" -name "*.java")
# shellcheck disable=SC2086
"$JAVAC" -cp "$CP$ANDROID_JAR" -d "$WORK/classes" $GEN_JAVA

echo "== kotlinc =="
# shellcheck disable=SC2206
SOURCES=($(find "$REPO/app/src/main/java" -name "*.kt"))
# Compose compiler must run under the *embeddable* compiler: the kotlinc
# CLI uses the non-relocated com.intellij.* API, while the plugin is built
# against the relocated org.jetbrains.kotlin.com.intellij.* API, so the CLI
# rejects it with AbstractMethodError in registerProjectComponents.
# Kotlin 2.5.0: embeddable jar from Maven Central + the *embeddable*
# compose plugin jar (kotlin-compose-compiler-plugin-embeddable-2.5.0.jar,
# also from Maven Central, already in .deps). The pair must match: the
# dist's compose-compiler-plugin.jar is built against the NON-relocated
# com.intellij.* API (it pairs with the CLI compiler only), while the
# embeddable compiler relocates IntelliJ to
# org.jetbrains.kotlin.com.intellij.* — mixing them dies with
# NoClassDefFoundError: com/intellij/psi/PsiElement at plugin init.
# (In 2.0.x the dist plugin was the embeddable one; 2.5.0 split them.)
# trove4j is gone from the 2.5.0 distribution and is not on the
# classpath anymore. kotlin-reflect.jar IS needed on the compiler JVM
# classpath in 2.5.0 (ReflectJvmMapping), unlike 2.0.20.
EMBEDDABLE="$DEPS/kotlin-compiler-embeddable-2.5.0.jar"
COMPOSE_COMPILER="$DEPS/kotlin-compose-compiler-plugin-embeddable-2.5.0.jar"
[ -f "$EMBEDDABLE" ] || { echo "MISSING: $EMBEDDABLE"; exit 1; }
[ -f "$COMPOSE_COMPILER" ] || { echo "MISSING: $COMPOSE_COMPILER"; exit 1; }
# The embeddable compiler needs coroutines on its own JVM classpath
# (it uses them internally). Its kotlin-home must NOT be the CLI kotlinc
# home: the compiler auto-loads the default scripting plugin from
# kotlin-home/lib, and the CLI's kotlin-scripting-compiler-impl.jar
# references non-relocated com.intellij.* classes, crashing the
# embeddable compiler. Build a clean home with only the jars it needs.
EMBED_HOME="$DEPS/kotlin-home-embeddable"
mkdir -p "$EMBED_HOME/lib"
for j in kotlin-stdlib.jar kotlin-reflect.jar annotations-13.0.jar; do
  cp -n "$KOTLINC_HOME/lib/$j" "$EMBED_HOME/lib/" 2>/dev/null || true
done
# (JAR artifacts live in .deps/artifacts/, only AAR classes land in libs/.)
COROUTINES_JVM=$(grep "kotlinx-coroutines-core-jvm" "$DEPS/classpath.txt" | head -1)
# classpath.txt paths are relative to the beta project; a relative
# entry here silently dropped coroutines from the compiler JVM
# (SupervisorKt ClassNotFound) whenever the build ran from elsewhere
case "$COROUTINES_JVM" in /*) ;; *) COROUTINES_JVM="$BETA/$COROUTINES_JVM" ;; esac
# (kotlin-script-runtime.jar must NOT be on this classpath: the CLI
# distribution's scripting plugin references non-relocated com.intellij.*
# classes and crashes the embeddable compiler.)
"$JAVA" -cp "$EMBEDDABLE:$KOTLINC_HOME/lib/kotlin-stdlib.jar:$KOTLINC_HOME/lib/kotlin-reflect.jar:$KOTLINC_HOME/lib/annotations-13.0.jar:$COROUTINES_JVM" \
    org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
    -kotlin-home "$EMBED_HOME" \
    -cp "$CP$ANDROID_JAR:$WORK/classes" \
    -Xplugin="$COMPOSE_COMPILER" \
    -jvm-target 17 -d "$WORK/classes" "${SOURCES[@]}"

echo "== r8 (shrink) =="
# R8 lives in the same d8.jar. Rules: project rules in
# tools/r8-rules.pro (-dontobfuscate so crash-log stack traces stay
# readable) plus every resolved AAR's consumer proguard.txt, extracted
# by tools/extract_pgconf.py. If R8 reports missing classes, add a
# targeted -dontwarn to r8-rules.pro — never -ignorewarnings.
mkdir -p "$WORK/pgconf"
PGCONF_ARGS=()
# 0.10.83 device crash root cause (deeper): resolved.txt AAR paths
# are relative to the beta project root (.deps/artifacts/...), but
# extract_pgconf ran from this project's cwd -- every AAR looked
# missing, it extracted 0 consumer proguard.txt files, and NO
# library keep rule ever reached R8 (ViewModel <init> keep included:
# LifecycleRetainedValuesStoreOwner was hollowed to abstract).
# Run it from $BETA so the relative paths resolve, and hard-fail
# on 0 files instead of silently shipping without consumer rules.
while IFS= read -r pg; do
    PGCONF_ARGS+=(--pg-conf "$pg")
done < <(cd "$BETA" && python3 "$TOOLS/extract_pgconf.py" "$DEPS/resolved.txt" "$WORK/pgconf")
echo "pg-conf files: ${#PGCONF_ARGS[@]}"
if [ "${#PGCONF_ARGS[@]}" -eq 0 ]; then
    echo "FATAL: 0 consumer proguard files extracted -- library keep rules would not reach R8"
    exit 1
fi
# R8's directory input chokes on non-.class files (e.g. .kotlin_module);
# jar the classes first — R8 reads jars cleanly.
python3 - "$WORK/classes" "$WORK/classes.jar" <<'PYEOF'
import sys, zipfile, os
src, out = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(src):
        for f in files:
            if f.endswith(".kotlin_module"):
                continue
            p = os.path.join(root, f)
            z.write(p, os.path.relpath(p, src))
PYEOF
"$JAVA" -cp "$BT/lib/d8.jar" com.android.tools.r8.R8 --release --min-api 29 \
    --lib "$ANDROID_JAR" \
    --pg-conf "$PROJ/tools/r8-rules.pro" "${PGCONF_ARGS[@]}" \
    --output "$WORK/dex" "$WORK/classes.jar" "$DEPS"/libs-deduped/*.jar "$DEPS"/artifacts-deduped/*.jar

echo "== assemble + align + sign =="
python3 - "$WORK/app-unsigned.apk" "$WORK/dex" "$REPO/app/src/main/assets" "$DEPS" "$BETA" <<'PYEOF'
import sys, zipfile, glob, os
apk, dexdir, assets, deps, beta = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5]
# 0.10.81 device crash root cause: META-INF/services from dep jars
# never entered the APK, so ServiceLoader found no
# MainDispatcherFactory and Dispatchers.Main threw
# ExceptionInInitializerError on launch. Merge every services file
# from the exact jars fed to R8 (dedupe provider lines).
services = {}
for jar in sorted(glob.glob(os.path.join(deps, "libs-deduped", "*.jar"))
                  + glob.glob(os.path.join(deps, "artifacts-deduped", "*.jar"))):
    with zipfile.ZipFile(jar) as jz:
        for name in jz.namelist():
            if name.startswith("META-INF/services/") and not name.endswith("/"):
                lines = services.setdefault(name, [])
                for line in jz.read(name).decode("utf-8", "replace").splitlines():
                    line = line.strip()
                    if line and not line.startswith("#") and line not in lines:
                        lines.append(line)
# 0.10.82 same missing-piece family as the 0.10.81 services
# crash: AAR jni/*.so and assets never entered the APK either.
# graphics-path's libandroidx.graphics.path.so was absent on
# all four ABIs, saved only by R8 shrinking its classes out;
# any keep/new reference would UnsatisfiedLinkError at runtime
# with the package check none the wiser. Merge both from every
# resolved AAR (own assets win name clashes, reported).
native_libs = {}
aar_assets = {}
resolved = os.path.join(deps, "resolved.txt")
if os.path.exists(resolved):
    for line in open(resolved):
        parts = line.split()
        if len(parts) < 3 or not parts[2].endswith(".aar"):
            continue
        aar = parts[2]
        if not aar.startswith("/"):
            aar = os.path.join(beta, aar)
        if not os.path.exists(aar):
            continue
        with zipfile.ZipFile(aar) as az:
            for name in az.namelist():
                if name.startswith("jni/") and name.endswith(".so"):
                    native_libs["lib/" + name[4:]] = az.read(name)
                elif name.startswith("assets/") and not name.endswith("/"):
                    aar_assets.setdefault(name, az.read(name))
own_assets = set()
for root, dirs, files in os.walk(assets):
    for f in files:
        own_assets.add("assets/" + os.path.relpath(os.path.join(root, f), assets))
with zipfile.ZipFile(apk, "a") as z:
    for name, data in sorted(native_libs.items()):
        # stored uncompressed: zipalign -p page-aligns .so entries
        z.writestr(name, data, compress_type=zipfile.ZIP_STORED)
        print("native lib:", name, len(data))
    for name, data in sorted(aar_assets.items()):
        if name in own_assets:
            print("aar asset shadowed by own:", name)
            continue
        z.writestr(name, data, compress_type=zipfile.ZIP_DEFLATED)
        print("aar asset:", name, len(data))
    for name, lines in sorted(services.items()):
        z.writestr(name, "\n".join(lines) + "\n",
                   compress_type=zipfile.ZIP_DEFLATED)
        print("services:", name, "->", ", ".join(lines))
    for dex in sorted(glob.glob(os.path.join(dexdir, "classes*.dex"))):
        z.write(dex, os.path.basename(dex), compress_type=zipfile.ZIP_DEFLATED)
    # assets: images stored uncompressed (already JPEG/PNG), text deflated
    for root, dirs, files in os.walk(assets):
        for f in files:
            p = os.path.join(root, f)
            arc = "assets/" + os.path.relpath(p, assets)
            ct = zipfile.ZIP_STORED if f.lower().endswith((".jpg", ".png", ".webp")) else zipfile.ZIP_DEFLATED
            z.write(p, arc, compress_type=ct)
PYEOF
"$BT/zipalign" -f -p 4 "$WORK/app-unsigned.apk" "$WORK/app-aligned.apk"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-key-alias tuxuntest \
    --ks-pass pass:tuxunqr --key-pass pass:tuxunqr \
    --out "$OUT_APK" "$WORK/app-aligned.apk"
"$BT/apksigner" verify --verbose --print-certs "$OUT_APK" 2>&1 | tail -5

echo "== verify =="
"$BT/aapt2" dump badging "$OUT_APK" | grep -E "package:|sdkVersion|targetSdkVersion|uses-permission|application-label" || true
echo "== manifest class assertion =="
python3 - "$OUT_APK" "$WORK/AndroidManifest.xml" <<'PYEOF'
import sys, zipfile, re
apk, manifest = sys.argv[1], sys.argv[2]
xml = open(manifest).read()
pkg = re.search(r'package="([^"]+)"', xml).group(1)
names = re.findall(r'android:name="([^"]+)"', xml)
classes = []
for n in names:
    if n.startswith("android.") or n.startswith("android.permission"):
        continue
    if n.startswith("."):
        classes.append(pkg + n)
    elif "." in n and not n.startswith("android"):
        classes.append(n)
dex = b""
with zipfile.ZipFile(apk) as z:
    for name in z.namelist():
        if re.fullmatch(r"classes\d*\.dex", name):
            dex += z.read(name)
missing = [c for c in classes if ("L" + c.replace(".", "/") + ";").encode() not in dex]
print("manifest classes:", classes)
if missing:
    print("MISSING IN DEX:", missing)
    sys.exit(1)
print("manifest classes all in dex: OK")
PYEOF
ls -l "$OUT_APK"
sha256sum "$OUT_APK"
