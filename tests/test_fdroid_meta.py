"""F-Droid-Vorbereitung: Version, Store-Metadaten, Berechtigungen und Abhängigkeiten bleiben im erlaubten Rahmen (siehe docs/FDROID.md)."""
import glob
import json
import os
import re
import struct

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PKG = json.load(open(os.path.join(ROOT, "mobile/package.json"), encoding="utf-8"))
META = os.path.join(ROOT, "fastlane/metadata/android")
LOCALES = ("de-DE", "en-US")
# Neue Plugins bewusst prüfen (Lizenz, Google-Abhängigkeiten, Binärdateien) und dann hier eintragen
ALLOWED_DEPS = {"@capacitor/android", "@capacitor/core", "@capacitor/filesystem", "@capacitor/share",
                "@capacitor/local-notifications", "@capacitor-community/sqlite"}
ALLOWED_PERMISSIONS = {"INTERNET", "CAMERA", "POST_NOTIFICATIONS", "SCHEDULE_EXACT_ALARM", "READ_CALENDAR", "WRITE_CALENDAR"}
FORBIDDEN = re.compile(r"com\.google\.android\.gms|com\.google\.firebase|firebase-|crashlytics|play-services|com\.google\.android\.play|appcenter|admob|sentry|mixpanel|amplitude", re.I)


def read(rel):
    return open(os.path.join(ROOT, rel), encoding="utf-8").read()


def test_version_and_code_match():
    m = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)(?:-(?:alpha|beta|rc)(?:\.\d+)?)?", PKG["version"])
    assert m, "mobile/package.json: version muss X.Y.Z oder X.Y.Z-(alpha|beta|rc)[.N] sein"
    a, b, c = map(int, m.groups())
    assert PKG["versionCode"] == a * 1000000 + b * 1000 + c, "versionCode = major*1000000 + minor*1000 + patch"
    lock = json.load(open(os.path.join(ROOT, "mobile/package-lock.json"), encoding="utf-8"))
    assert lock["version"] == PKG["version"] == lock["packages"][""]["version"], "package-lock.json: Version nicht synchron (npm version X.Y.Z --no-git-tag-version)"


def test_gradle_reads_version_from_package_json():
    g = read("mobile/android/app/build.gradle")
    assert "../package.json" in g and "pkg.versionCode" in g and "pkgVersion" in g
    assert not re.search(r"versionCode\s+\d+", g), "keine feste versionCode in build.gradle"
    assert "includeInApk = false" in g and "minifyEnabled false" in g   # keine Signatur-Blobs, deterministische Ausgabe


def test_store_metadata():
    for loc in LOCALES:
        d = os.path.join(META, loc)
        assert len(read(f"fastlane/metadata/android/{loc}/title.txt").strip()) <= 30
        short = read(f"fastlane/metadata/android/{loc}/short_description.txt").strip()
        assert 0 < len(short) <= 80, loc
        assert 0 < len(read(f"fastlane/metadata/android/{loc}/full_description.txt")) <= 4000
        cl = os.path.join(d, "changelogs", f"{PKG['versionCode']}.txt")
        assert os.path.exists(cl), f"Changelog für versionCode {PKG['versionCode']} fehlt: {cl}"
        assert 0 < len(open(cl, "rb").read()) <= 500, "Changelog: höchstens 500 Bytes"
        png = open(os.path.join(d, "images", "icon.png"), "rb").read()
        assert png[:8] == b"\x89PNG\r\n\x1a\n" and struct.unpack(">II", png[16:24]) == (512, 512), "icon.png muss 512x512 sein"


def test_dependencies_are_reviewed():
    deps = set(PKG.get("dependencies", {}))
    assert deps == ALLOWED_DEPS, f"Abhängigkeiten geändert: neu {deps - ALLOWED_DEPS}, entfernt {ALLOWED_DEPS - deps}. Prüfen und in tests/test_fdroid_meta.py eintragen (docs/FDROID.md)"


def test_no_proprietary_or_tracking_libraries():
    files = glob.glob(os.path.join(ROOT, "mobile/android/**/*.gradle"), recursive=True) + [os.path.join(ROOT, "mobile/android/app/src/main/AndroidManifest.xml")]
    for ext in glob.glob(os.path.join(ROOT, "mobile/node_modules/@capacitor*/*/android/build.gradle")) + glob.glob(os.path.join(ROOT, "mobile/node_modules/@capacitor/android/capacitor/build.gradle")):
        files.append(ext)   # nur wenn "npm ci" gelaufen ist
    for f in files:
        hit = FORBIDDEN.search(open(f, encoding="utf-8", errors="ignore").read())
        assert not hit, f"{os.path.relpath(f, ROOT)}: {hit.group(0)}"


def test_manifest_permissions_are_minimal():
    m = read("mobile/android/app/src/main/AndroidManifest.xml")
    perms = set(re.findall(r'uses-permission android:name="android\.permission\.([A-Z_]+)"', m))
    assert perms == ALLOWED_PERMISSIONS, f"Berechtigungen geändert: {perms ^ ALLOWED_PERMISSIONS}"
    assert 'usesCleartextTraffic="false"' in m and 'allowBackup="false"' in m


def test_release_workflow_checks_version():
    w = read(".github/workflows/android.yml")
    assert "package.json" in w and "versionCode" in w
