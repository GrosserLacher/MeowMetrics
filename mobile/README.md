# MeowMetrics – Android App (Capacitor)

Capacitor 7 Android wrapper for MeowMetrics. The frontend is bundled directly inside the APK (`npm run sync` builds `mobile/www` from `app/static`) and connects to your self-hosted server or runs standalone in local SQLite mode.

See [../docs/APP.md](../docs/APP.md) and [../docs/LOCAL.md](../docs/LOCAL.md) for server setup (`CORS_ORIGINS`), startup flow, and local-mode details.

- **Application ID:** `io.github.grosserlacher.meowmetrics`
- **Privacy & security:** Zero Google Play Services, no cleartext HTTP traffic, optional camera permission, `allowBackup="false"`, and support for user-installed Certificate Authorities (`network_security_config.xml`).

## Building Releases (GitHub Actions)

Workflow: `.github/workflows/android.yml`

| Trigger | Output |
|---|---|
| Tag `vX.Y.Z` (or `vX.Y.Z-beta.N`) | Signed release APK `meowmetrics-<version>.apk` attached to a GitHub Release |
| Push to `main` (changes in `mobile/`), pull request, or manual dispatch | Debug APK uploaded as workflow artifact |

`versionName` and `versionCode` are read from `mobile/package.json` (`versionCode = major*1000000 + minor*1000 + patch`). Tagged builds verify that the Git tag matches `package.json`.

### One-Time Setup: Release Keystore

The keystore signs every release build. **If it is lost, existing installations cannot be upgraded in place.** Store it safely offline (e.g., in a password manager) and never commit it to Git.

```bash
# Generates meowmetrics.keystore (valid ~27 years); uses Docker if JDK is not installed locally
docker run --rm -it -v "$PWD":/k -w /k eclipse-temurin:21 \
  keytool -genkeypair -v -keystore meowmetrics.keystore -alias meowmetrics \
  -keyalg RSA -keysize 4096 -validity 10000

# Base64-encode for GitHub Actions secrets
base64 -w0 meowmetrics.keystore        # macOS: base64 -i meowmetrics.keystore
```

Add under GitHub → Repository → *Settings → Secrets and variables → Actions → New repository secret*:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Base64 output of `meowmetrics.keystore` |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | `meowmetrics` |
| `ANDROID_KEY_PASSWORD` | Key password (usually identical to keystore password with `keytool`) |

### Triggering a Release

```bash
cd mobile
npm version 0.8.0 --no-git-tag-version   # update versionCode in package.json if major/minor/patch changed
cd ..
git add mobile/package.json mobile/package-lock.json
git commit -m "Release 0.8.0"
git tag -a v0.8.0 -m "Release 0.8.0"
git push origin main && git push origin v0.8.0
```

## Local Development

Requires Node.js 22+, JDK 21, and the Android SDK:

```bash
cd mobile
npm ci
npm run sync
cd android && ./gradlew assembleDebug
```

## App Icon Generation

Icons are generated from `app/static/favicon.svg` (falling back to `icon-512.png`):

```bash
cd mobile
npm ci
npm run icons                      # optional: npm run icons -- --src image.svg --bg "#c8563a"
git add android/app/src/main/res
```

The script generates legacy, round, and adaptive launcher icons for all Android screen densities.
