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
Binärdateien in `node_modules` (Scanner von F-Droid sieht sie): `@img/*` (sharp, nur für `npm run icons`), `@rollup/*` (Werkzeug), `sql.js/*.wasm` (Web-Variante des SQLite-Plugins, in der App ungenutzt). Das Rezept löscht diese Ordner vor dem Scan (`scandelete`); mit `npm ci --omit=optional` entstehen gar keine `.node`-Dateien.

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
Danach als Merge Request bei fdroiddata einreichen (oder zuerst ein „Request for Packaging“). Für `AllowedAPKSigningKeys` den SHA-256 des Release-Zertifikats eintragen: `apksigner verify --print-certs meowmetrics-0.7.0.apk`.

## Offen / Risiken
1. **Node ≥ 20 auf dem F-Droid-Buildserver** (Capacitor CLI 7): Das Paket `nodejs` der Buildserver-Distribution kann zu alt sein. Lösung beim Review klären (andere Quelle oder Version im Rezept).
2. **JDK 21**: Das Android-Projekt kompiliert mit Java 21 (Capacitor 7). Der Buildserver muss JDK 21 bereitstellen.
3. **sqlcipher-android** bringt native `.so`-Dateien in einem fertigen AAR von Maven Central. F-Droid akzeptiert viele solcher Bibliotheken, Reviewer können aber verlangen, sie aus dem Quelltext zu bauen. Alternative: SQLCipher-Verschlüsselung nicht nutzen (App nutzt keine) – eine Plugin-Alternative ohne sqlcipher gäbe es nur mit Aufwand.
4. `androidx.security:security-crypto:1.1.0-alpha06` (Alpha, nutzt Tink) wird vom SQLite-Plugin mitgezogen.
5. **Gradle-Wrapper**: Hash des Jars gegen https://gradle.org/release-checksums/ prüfen. Optional `distributionSha256Sum` in `gradle-wrapper.properties` setzen (Hash der `-all.zip` von dort).
6. **Screenshots** fehlen (`fastlane/metadata/android/<locale>/images/phoneScreenshots/1.png`, …). Ohne sie nimmt F-Droid trotzdem auf.
7. **Zertifikat-Hash** im Rezept (`AllowedAPKSigningKeys`) ist ein Platzhalter.
8. `UpdateCheckData` liest `versionCode` und `version` per Regex aus `mobile/package.json` – bei den ersten Updates prüfen, ob `fdroid checkupdates` das findet.
9. `build.gradle` (Version aus `package.json`) und das Rezept wurden **nicht** mit Gradle/fdroidserver ausgeführt (kein Android-SDK im Prüfumfeld).
