# F-Droid-Vorbereitung

Stand: Vorbereitet, **noch nichts eingereicht und nichts gegen F-Droid gebaut**. Die Punkte unter „Offen“ sind nur auf deinem Rechner bzw. mit F-Droid selbst prüfbar.

## Ergebnis der Prüfung
**Android-Bibliotheken** (aus den `build.gradle` der Plugins, Capacitor 7):

| Quelle | Bibliotheken | Bewertung |
|---|---|---|
| Capacitor Android | androidx (appcompat, core, activity, fragment, coordinatorlayout, webkit), Kotlin, Apache Cordova | frei (Apache-2.0), keine Google-Dienste |
| @capacitor/filesystem | `io.ionic.libs:ionfilesystem-android`, kotlinx-coroutines | frei (MIT/Apache) |
| @capacitor/share, @capacitor/local-notifications | androidx | frei |
| @capacitor-community/sqlite | `net.zetetic:sqlcipher-android` (AAR mit nativen Bibliotheken), androidx room/sqlite/security-crypto/biometric | frei, aber s. „Offen“ |

Gesucht und **nicht gefunden**: Google Play Services (`gms`), Firebase, Crashlytics, Play-Store-Bibliotheken, Werbe-/Analyse-SDKs. `tests/test_fdroid_meta.py` prüft das bei jedem Lauf in den eigenen Gradle-Dateien und – wenn `npm ci` gelaufen ist – in den Plugins.

**npm** (118 Pakete ohne optionale): Lizenzen MIT/ISC/BlueOak/Apache-2.0/0BSD/Unlicense; `jszip` ist MIT **oder** GPL-3.0+ (gewählt: MIT). Keiner dieser Pakete landet im APK: Das APK enthält von npm nur die Android-Quellen der Plugins; die Oberfläche kommt aus `app/static`.
Binärdateien in `node_modules` (Scanner von F-Droid sieht sie): `@img/*` (sharp, nur für `npm run icons`), `@rollup/*` (Werkzeug), `sql.js/*.wasm` (Web-Variante des SQLite-Plugins, in der App ungenutzt). Mit `npm ci --omit=optional` entstehen gar keine `.node`-Dateien; die WASM-Dateien von `sql.js` löscht das Rezept vor dem Scan (`scandelete`).

**Berechtigungen** (`AndroidManifest.xml`, per Test auf diese Liste festgelegt): `INTERNET`, `CAMERA` (optional), `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`; das Plugin ergänzt `RECEIVE_BOOT_COMPLETED` und `WAKE_LOCK`. Kein Cleartext, `allowBackup=false`.

## Version und Release (neu)
Die Version steht in `mobile/package.json` (`version`, `versionCode`), `build.gradle` liest sie dort. So baut F-Droid ohne Zusatzparameter dieselbe Version wie der Workflow.
`versionCode = major*1000000 + minor*1000 + patch` (0.7.0 → 7000).

Ablauf für ein Release:
```fish
cd mobile
npm version 0.7.1 --no-git-tag-version      # setzt version in package.json und package-lock.json
# "versionCode" in package.json von Hand auf 7001 setzen
# fastlane/metadata/android/de-DE/changelogs/7001.txt und en-US/... anlegen (höchstens 500 Bytes)
cd ..
python -m pytest -q tests/test_fdroid_meta.py
git commit -am "Release 0.7.1"; git tag v0.7.1; git push; git push --tags
```
Der Workflow `android.yml` bricht bei einem Tag ab, wenn Tag, `version` und `versionCode` nicht zusammenpassen. `tests/test_fdroid_meta.py` prüft zusätzlich Metadaten-Längen, Changelog zum aktuellen `versionCode` und das 512×512-Symbol.

## Reproduzierbarkeit
Was schon stimmt: Version aus dem Quelltext, `minifyEnabled false`, keine Signatur-Blobs (`dependenciesInfo` aus), `mobile/www` wird deterministisch gebaut (zweimal bauen, `diff -r` leer), feste Gradle-Version (Wrapper 8.11.1, Jar-SHA-256 `2db75c40…8046`).
Was zu prüfen ist (nur mit echtem Build möglich): Byte-Gleichheit zwischen Workflow-APK (JDK 21 Temurin, Node 22) und F-Droid-Build.

## Lokal gegen F-Droid prüfen (Arch)
```fish
sudo pacman -S fdroidserver
git clone https://gitlab.com/fdroid/fdroiddata.git ~/fdroiddata; cd ~/fdroiddata
cp ~/MeowMetrics/docs/fdroid/io.github.grosserlacher.meowmetrics.yml metadata/
fdroid lint io.github.grosserlacher.meowmetrics
fdroid build -v -l io.github.grosserlacher.meowmetrics
```
Danach als Merge Request bei fdroiddata einreichen (oder zuerst ein „Request for Packaging“). Für `AllowedAPKSigningKeys` den SHA-256 des Release-Zertifikats eintragen: `apksigner verify --print-certs meowmetrics-0.7.3.apk`.

## Bereits geprüft (nicht nur Annahmen)
Mit `fdroidserver` 2.4.6 und der echten Release-APK v0.7.1 von GitHub (Stand 15.12.2026):
- **`fdroid lint`** auf dem Rezept: keine Befunde (mit einer Kategorien-Datei; die echte `config/categories.yml` liegt in fdroiddata, dort Kategorie „Sports & Health“ prüfen).
- **`fdroid checkupdates`** gegen die Tags auf GitHub: `UpdateCheckData found version 0.7.1 (7001)` und `0.7.0 (7000)`: Die Regexe in `mobile/package.json` funktionieren.
- **Zertifikat** der Release-APK: Owner `CN=GrosserLacher`, gültig bis 2054, SHA-256 `faeff99112036f58c1c86b975a48b9bcabd21d0dfb313063d4cc6c227a0dc0d2` (zweimal berechnet: `keytool -printcert -jarfile` und `openssl`; steht im Rezept bei `AllowedAPKSigningKeys`).
- **Inhalt der Release-APK** (24 MB): keine Klassen von Google Play Services, Firebase, Crashlytics oder Play-Store-Bibliotheken. Native Bibliothek nur `libsqlcipher.so` (arm64-v8a, armeabi-v7a, x86, x86_64). Mit dabei: Google Tink (`com.google.crypto.tink`, Apache-2.0, offene Bibliothek, kommt über `androidx.security:security-crypto` vom SQLite-Plugin) und `net.zetetic` (SQLCipher).

## Offen / Risiken
1. **`fdroid build` nicht gelaufen** (braucht Android-SDK und Buildserver). Das ist der eigentliche Test; er zeigt auch, ob Node ≥ 20 und JDK 21 verfügbar sind.
2. **Node ≥ 20 auf dem F-Droid-Buildserver** (Capacitor CLI 7): Das Paket `nodejs` der Buildserver-Distribution kann zu alt sein. Beim Review klären.
3. **JDK 21**: Das Android-Projekt kompiliert mit Java 21 (Capacitor 7).
4. **sqlcipher-android** bringt native `.so`-Dateien in einem fertigen AAR von Maven Central. Reviewer können verlangen, sie aus dem Quelltext zu bauen. Die App nutzt keine Verschlüsselung der Datenbank; eine Plugin-Alternative ohne SQLCipher gäbe es nur mit Aufwand.
5. `androidx.security:security-crypto:1.1.0-alpha06` (Alpha, nutzt Tink) wird vom SQLite-Plugin mitgezogen.
6. **Gradle-Wrapper**: Hash des Jars (`2db75c40…8046`) gegen https://gradle.org/release-checksums/ prüfen. Optional `distributionSha256Sum` in `gradle-wrapper.properties` setzen.
7. **Screenshots** liegen in `fastlane/metadata/android/<locale>/images/phoneScreenshots/` (7 pro Sprache).
8. Das Rezept nennt die jeweils neueste getaggte Version (jetzt 0.7.3). Vor dem Einreichen prüfen, dass dieses Tag existiert. Spätere Versionen trägt `AutoUpdateMode: Version` ein.
9. `build.gradle` (Version aus `package.json`) ist mit Gradle gebaut und bestätigt (`aapt2 dump badging` zeigt `versionCode='7000'`); mit dem F-Droid-Buildserver selbst noch nicht.

## Das Rezept (Format von `fdroid rewritemeta`)
`docs/fdroid/io.github.grosserlacher.meowmetrics.yml` ist bereits im Standardformat von `fdroid rewritemeta` (das CI von fdroiddata verlangt das). Dabei entfallen Kommentare, deshalb hier die Erklärung:
- `Binaries` + `AllowedAPKSigningKeys`: Reproduzierbarer Build. F-Droid baut aus dem Quelltext, vergleicht mit der signierten APK aus dem GitHub-Release (`meowmetrics-<version>.apk`) und veröffentlicht bei Gleichheit **deren** Signatur. Der Hash ist der SHA-256 des Release-Zertifikats (`apksigner verify --print-certs` oder `keytool -printcert -jarfile`).
- `sudo`: nur auf dem Buildserver ausgeführt. **Node ≥ 20 nötig** (Capacitor CLI 7); liefert `nodejs` der Buildserver-Distribution weniger, schlägt `npm run sync` fehl (dann im Merge Request klären).
- `prebuild`: `npm ci --omit=optional` (keine nativen `.node`-Dateien von `sharp`/`rollup`), `npm run sync` baut `www` und kopiert es samt Plugin-Liste ins Android-Projekt.
- `scandelete`: nur `sql.js` (WASM-Dateien der Web-Variante des SQLite-Plugins; gelangen nicht ins APK). `@img` (sharp) und `@rollup` brauchen **keinen** Eintrag: Mit `npm ci --omit=optional` fehlen deren Binärpakete; ein Eintrag für einen nicht vorhandenen Pfad lässt den Build abbrechen („Some glob paths did not match any files/dirs“, so beim ersten lokalen `fdroid build` passiert).
- Nach dem Vorbereitungsschritt bleibt als Binärdatei nur das Gradle-Wrapper-Jar (von F-Droid erlaubt); `git status` bleibt leer, die erzeugten Gradle-Dateien im Repo sind also aktuell (geprüft in einem frischen Checkout von v0.7.3).

## Einreichen
1. Fork von https://gitlab.com/fdroid/fdroiddata, Datei `metadata/io.github.grosserlacher.meowmetrics.yml` aus `docs/fdroid/` hineinkopieren.
2. Lokal: `fdroid lint` und `fdroid build -v -l io.github.grosserlacher.meowmetrics` (siehe oben).
3. Merge Request öffnen. Die Reviewer melden sich dort mit Fragen zu den Punkten 2 bis 5.
