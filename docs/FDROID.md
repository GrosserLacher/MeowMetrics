# F-Droid Preparation

Status: Prepared, **not yet submitted and not yet built against F-Droid**. The items listed under "Open / Risks" can only be verified on a local machine with the Android SDK or on the F-Droid buildserver itself.

## Audit Results
**Android libraries** (from plugin `build.gradle` files, Capacitor 7):

| Source | Libraries | Assessment |
|---|---|---|
| Capacitor Android | androidx (appcompat, core, activity, fragment, coordinatorlayout, webkit), Kotlin, Apache Cordova | Free (Apache-2.0), no Google services |
| @capacitor/filesystem | `io.ionic.libs:ionfilesystem-android`, kotlinx-coroutines | Free (MIT/Apache) |
| @capacitor/share, @capacitor/local-notifications | androidx | Free |
| @capacitor-community/sqlite | `net.zetetic:sqlcipher-android` (AAR with native libraries), androidx room/sqlite/security-crypto/biometric | Free, see "Open / Risks" |

Searched and **not found**: Google Play Services (`gms`), Firebase, Crashlytics, Play Store libraries, and ad/analytics SDKs. `tests/test_fdroid_meta.py` checks this on every run in the project's Gradle files and — if `npm ci` has been run — in the plugins as well.

**npm** (118 packages excluding optional dependencies): Licenses MIT/ISC/BlueOak/Apache-2.0/0BSD/Unlicense; `jszip` is dual-licensed MIT **or** GPL-3.0+ (MIT selected). None of these npm packages end up in the APK: the APK only includes the Android plugin sources from npm, while the UI comes from `app/static`.
Binary files inside `node_modules` (visible to the F-Droid scanner): `@img/*` (sharp, used only for `npm run icons`), `@rollup/*` (build tooling), and `sql.js/*.wasm` (web variant of the SQLite plugin, unused in the Android app). Running `npm ci --omit=optional` avoids generating any `.node` files altogether; the recipe removes `sql.js` WASM files prior to scanning (`scandelete`).

**Permissions** (`AndroidManifest.xml`, locked via automated test): `INTERNET`, `CAMERA` (optional), `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`; the notification plugin adds `RECEIVE_BOOT_COMPLETED` and `WAKE_LOCK`. No cleartext traffic, `allowBackup=false`.

## Version and Release
The version lives in `mobile/package.json` (`version`, `versionCode`) and `build.gradle` reads it from there, ensuring F-Droid builds the exact same version as the GitHub Actions workflow without extra parameters.
`versionCode = major*1000000 + minor*1000 + patch` (e.g., `0.7.0` → `7000`).

Release workflow:
```fish
cd mobile
npm version 0.7.1 --no-git-tag-version      # updates version in package.json and package-lock.json
# manually set "versionCode" in package.json to 7001
# create fastlane/metadata/android/de-DE/changelogs/7001.txt and en-US/... (max. 500 bytes)
cd ..
python -m pytest -q tests/test_fdroid_meta.py
git commit -am "Release 0.7.1"; git tag v0.7.1; git push; git push --tags
```
The `android.yml` workflow aborts on a tag if the tag, `version`, and `versionCode` do not match. `tests/test_fdroid_meta.py` additionally verifies store metadata lengths, the changelog for the current `versionCode`, and the 512×512 app icon.

## Reproducibility
Already verified: version read from source, `minifyEnabled false`, no signing dependency blobs (`dependenciesInfo` disabled), deterministic `mobile/www` build (two consecutive builds produce an empty `diff -r`), and pinned Gradle wrapper version (8.11.1, jar SHA-256 `2db75c40…8046`).
Still to verify (requires a real F-Droid build): byte-for-byte identity between the GitHub workflow APK (JDK 21 Temurin, Node 22) and the F-Droid build.

## Testing Locally Against F-Droid (Arch Linux)
```fish
sudo pacman -S fdroidserver
git clone https://gitlab.com/fdroid/fdroiddata.git ~/fdroiddata; cd ~/fdroiddata
cp ~/MeowMetrics/docs/fdroid/io.github.grosserlacher.meowmetrics.yml metadata/
fdroid lint io.github.grosserlacher.meowmetrics
fdroid build -v -l io.github.grosserlacher.meowmetrics
```
Afterward, submit a Merge Request to `fdroiddata` (or open a "Request for Packaging" first). Set `AllowedAPKSigningKeys` to the SHA-256 fingerprint of the release certificate: `apksigner verify --print-certs meowmetrics-0.7.3.apk`.

## Already Verified (Not Just Assumptions)
Tested with `fdroidserver` 2.4.6 and the actual GitHub release APK `v0.7.1` (as of 2026-12-15):
- **`fdroid lint`** on the recipe: no issues (using a categories file; verify the category `Sports & Health` against `config/categories.yml` in `fdroiddata`).
- **`fdroid checkupdates`** against GitHub tags: `UpdateCheckData found version 0.7.1 (7001)` and `0.7.0 (7000)` — the regexes targeting `mobile/package.json` work.
- **Release APK certificate:** Owner `CN=GrosserLacher`, valid until 2054, SHA-256 `faeff99112036f58c1c86b975a48b9bcabd21d0dfb313063d4cc6c227a0dc0d2` (verified twice via `keytool -printcert -jarfile` and `openssl`; recorded under `AllowedAPKSigningKeys` in the recipe).
- **Release APK contents** (24 MB): no classes from Google Play Services, Firebase, Crashlytics, or Play Store libraries. The only native library is `libsqlcipher.so` (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`). Included Java libraries include Google Tink (`com.google.crypto.tink`, Apache-2.0 open-source library pulled in via `androidx.security:security-crypto` by the SQLite plugin) and `net.zetetic` (SQLCipher).

## Open / Risks
1. **`fdroid build` has not run yet** (requires Android SDK and buildserver). This is the decisive check and will also confirm whether Node ≥ 20 and JDK 21 are available.
2. **Node ≥ 20 on the F-Droid buildserver** (Capacitor CLI 7): the buildserver distro's `nodejs` package may be too old. Clarify during review.
3. **JDK 21:** The Android project compiles with Java 21 (Capacitor 7).
4. **`sqlcipher-android`** ships native `.so` binaries inside a prebuilt AAR from Maven Central. Reviewers may ask to build it from source. The app does not use database encryption; switching to a non-SQLCipher plugin alternative would require significant effort.
5. `androidx.security:security-crypto:1.1.0-alpha06` (alpha release, uses Tink) is pulled in by the SQLite plugin.
6. **Gradle wrapper:** Verify the jar hash (`2db75c40…8046`) against https://gradle.org/release-checksums/. Optionally add `distributionSha256Sum` to `gradle-wrapper.properties`.
7. **Screenshots** are stored in `fastlane/metadata/android/<locale>/images/phoneScreenshots/` (7 per language).
8. The recipe references the latest tagged version (currently `0.7.3`). Confirm the tag exists before submission; later versions are picked up automatically via `AutoUpdateMode: Version`.
9. `build.gradle` reading the version from `package.json` was built and verified with Gradle (`aapt2 dump badging` reports `versionCode='7000'`), but not yet on the F-Droid buildserver itself.

## Recipe Notes (`fdroid rewritemeta` Format)
`docs/fdroid/io.github.grosserlacher.meowmetrics.yml` already follows the canonical `fdroid rewritemeta` format (required by `fdroiddata` CI). Since `rewritemeta` strips comments, the rationale is documented here:
- `Binaries` + `AllowedAPKSigningKeys`: Reproducible build. F-Droid builds from source, compares the result against the signed APK attached to the GitHub release (`meowmetrics-<version>.apk`), and publishes **that** signature if they match. The hash is the SHA-256 fingerprint of the release certificate (`apksigner verify --print-certs` or `keytool -printcert -jarfile`).
- `sudo`: Runs only on the buildserver. **Node ≥ 20 is required** (Capacitor CLI 7); if the distro's `nodejs` package is older, `npm run sync` will fail (address in the Merge Request).
- `prebuild`: `npm ci --omit=optional` (avoids native `.node` binaries from `sharp`/`rollup`), followed by `npm run sync` to build `www` and copy it along with the plugin manifest into the Android project.
- `scandelete`: Only `sql.js` (WASM files from the web build of the SQLite plugin; never packaged into the APK). `@img` (`sharp`) and `@rollup` must **not** be listed: with `npm ci --omit=optional`, those optional binary packages are absent, and a non-matching glob aborts the build ("Some glob paths did not match any files/dirs", observed during the first local `fdroid build`).
- After the preparation step, the only remaining binary is the Gradle wrapper jar (permitted by F-Droid); `git status` remains clean, confirming generated Gradle files in the repo are up to date (verified on a fresh checkout of `v0.7.3`).

## Submission Steps
1. Fork https://gitlab.com/fdroid/fdroiddata and copy `docs/fdroid/io.github.grosserlacher.meowmetrics.yml` into `metadata/`.
2. Run `fdroid lint` and `fdroid build -v -l io.github.grosserlacher.meowmetrics` locally (see above).
3. Open a Merge Request. Reviewers will follow up there regarding items 2 through 5.
