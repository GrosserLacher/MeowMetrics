# F-Droid Preparation & Packaging Notes

Status: Prepared and pre-audited, **not yet submitted to F-Droid**. Items under "Open / Risks" require running `fdroid build` on a machine with the Android SDK or on the F-Droid buildserver.

## Current Version & Versioning Scheme

Version metadata is centralized in `mobile/package.json` (`version`, `versionCode`) and read directly by `mobile/android/app/build.gradle`:
- **Formula:** `versionCode = major * 1000000 + minor * 1000 + patch` (e.g., `0.8.0-beta.4` -> `versionCode: 8000`).
- **Pre-release tags:** Supported by `tests/test_fdroid_meta.py` (`X.Y.Z` or `X.Y.Z-(alpha|beta|rc)[.N]`), sharing the base `versionCode` of `X.Y.Z`.
- **Release checklist:**
  ```bash
  cd mobile
  npm version 0.8.0 --no-git-tag-version   # syncs package.json and package-lock.json
  # update "versionCode" in mobile/package.json when major/minor/patch increments
  # add changelogs at fastlane/metadata/android/{de-DE,en-US}/changelogs/<versionCode>.txt (<= 500 bytes)
  cd ..
  python -m pytest -q tests/test_fdroid_meta.py
  git commit -am "Release 0.8.0"
  git tag -a v0.8.0 -m "Release 0.8.0"
  git push origin main && git push origin v0.8.0
  ```
- `.github/workflows/android.yml` aborts tagged builds if the Git tag, `package.json` `version`, and `versionCode` disagree. `tests/test_fdroid_meta.py` also validates Fastlane metadata byte limits, changelog presence, dependency allowlist, permission allowlist, and the 512×512 store icon.

## Dependency & Binary Audit

**Android libraries (Capacitor 7 plugins):**

| Source | Libraries | License / Audit |
|---|---|---|
| `@capacitor/android` | AndroidX (`appcompat`, `core`, `activity`, `fragment`, `coordinatorlayout`, `webkit`), Kotlin, Apache Cordova | Apache-2.0, zero Google Play Services |
| `@capacitor/filesystem` | `io.ionic.libs:ionfilesystem-android`, `kotlinx-coroutines` | MIT / Apache-2.0 |
| `@capacitor/share`, `@capacitor/local-notifications` | AndroidX | Apache-2.0 |
| `@capacitor-community/sqlite` | `net.zetetic:sqlcipher-android` (prebuilt AAR with native `.so`), AndroidX `room`/`sqlite`/`security-crypto`/`biometric` | Open source (see Open / Risks) |

**Verified absent:** Google Play Services (`gms`), Firebase, Crashlytics, Play Store billing/libraries, and tracking/analytics SDKs. `tests/test_fdroid_meta.py` scans both project Gradle files and installed plugin Gradle files on every CI run.

**npm packages:** All non-optional packages use permissive FOSS licenses (MIT, ISC, BlueOak, Apache-2.0, 0BSD, Unlicense; `jszip` dual-licensed MIT/GPL-3.0+, MIT chosen). None of the npm JS bundles enter the APK — the APK packages only Android plugin sources plus `app/static`. Running `npm ci --omit=optional` excludes native `.node` prebuilds (`@img/sharp`, `@rollup`); `scandelete` strips unused `sql.js/*.wasm` files before F-Droid scans the tree.

**Android permissions (enforced by test):** `INTERNET`, `CAMERA` (optional), `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM` (notification plugin merges `RECEIVE_BOOT_COMPLETED` and `WAKE_LOCK`), `READ_CALENDAR` / `WRITE_CALENDAR` (optional, requested only when enabling local calendar sync). Cleartext HTTP disabled; `allowBackup="false"`.

## Reproducibility

- Version and `versionCode` derived directly from source (`mobile/package.json`).
- `minifyEnabled false`, `dependenciesInfo { includeInApk = false; includeInBundle = false }` (no Google signing dependency blocks).
- Deterministic `mobile/www` build (repeated runs yield an empty `diff -r`).
- Pinned Gradle Wrapper 8.11.1 (jar SHA-256 `2db75c40…8046`).

## Pre-Submission Verification Results

Verified with `fdroidserver` 2.4.6 against release APK `v0.7.1` / `v0.7.3` (2026-12-15):
- **`fdroid lint`:** Passed cleanly (verify `Sports & Health` against `fdroiddata/config/categories.yml`).
- **`fdroid checkupdates`:** Correctly detected GitHub tags via `UpdateCheckData` regexes against `mobile/package.json`.
- **Release signing certificate:** `CN=GrosserLacher`, valid until 2054, SHA-256 `faeff99112036f58c1c86b975a48b9bcabd21d0dfb313063d4cc6c227a0dc0d2` (recorded in `AllowedAPKSigningKeys`).
- **APK inspection (24 MB):** Zero proprietary/GMS classes; only native library is `libsqlcipher.so` (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`), plus Apache-2.0 `com.google.crypto.tink` pulled in transitively via `androidx.security:security-crypto`.

## Recipe Reference (`docs/fdroid/io.github.grosserlacher.meowmetrics.yml`)

The recipe uses canonical `fdroid rewritemeta` format (no inline comments):
- `Binaries` + `AllowedAPKSigningKeys`: Enables reproducible builds comparing F-Droid's output against the signed GitHub release APK.
- `sudo`: Installs `nodejs` and `npm` on the buildserver (**Node ≥ 20 required** for Capacitor CLI 7).
- `prebuild`: `npm ci --omit=optional && npm run sync`.
- `scandelete`: Removes `mobile/node_modules/sql.js` (unused web WASM binaries). Do **not** add `@img` or `@rollup` here because `--omit=optional` skips them and missing globs fail `fdroid build`.
- **Note before submitting:** Update `Builds`, `CurrentVersion`, and `CurrentVersionCode` in the YAML recipe from `0.7.3` (`7003`) to the target stable release tag (e.g., `0.8.0` / `8000`) once tagged.

## Local F-Droid Check & Submission

```bash
# Arch Linux example
sudo pacman -S fdroidserver
git clone https://gitlab.com/fdroid/fdroiddata.git ~/fdroiddata
cd ~/fdroiddata
cp /path/to/MeowMetrics/docs/fdroid/io.github.grosserlacher.meowmetrics.yml metadata/
fdroid lint io.github.grosserlacher.meowmetrics
fdroid build -v -l io.github.grosserlacher.meowmetrics
```

## Open / Risks

1. **`fdroid build` on real buildserver:** Needs Android SDK + buildserver run to verify byte-identical reproducibility with GitHub Actions (JDK 21 Temurin, Node 22).
2. **Node ≥ 20 availability:** Buildserver distro `nodejs` may be older than required by Capacitor CLI 7.
3. **JDK 21 requirement:** Android Gradle project targets Java 21.
4. **Prebuilt `sqlcipher-android` AAR:** Reviewers may request building SQLCipher from source (MeowMetrics does not use database encryption).
5. **Alpha transitive dependency:** `androidx.security:security-crypto:1.1.0-alpha06` is pulled in by `@capacitor-community/sqlite`.
6. **Gradle wrapper checksum:** Optionally pin `distributionSha256Sum` in `gradle-wrapper.properties` against https://gradle.org/release-checksums/.
