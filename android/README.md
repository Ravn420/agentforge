# AgentForge Android APK Wrapper

Target App URL: https://ais-pre-2a2fxv5lmln5iaonrglnsb-884646001329.asia-southeast1.run.app

## Option 1: Build APK with GitHub Actions (No Android Studio Needed)
1. Push this folder to a GitHub repository.
2. Open the **Actions** tab and run **Build Installable Android APK**.
3. Download the `AgentForge-debug-apk` artifact and install the `.apk` on your Android device.

## Option 2: Build Locally with Android Studio / Gradle
1. Open this folder in **Android Studio**.
2. Go to **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
3. Or run `gradle assembleDebug` (output in `app/build/outputs/apk/debug/app-debug.apk`).
