# Wave Android releases

Android APKs are assembled on GitHub Actions with Expo prebuild and Gradle. No EAS Build quota is used. Android release builds embed the JavaScript and use the existing in-app APK updater instead of Expo OTA. The iOS OTA job is unchanged in purpose and remains separate.

## Production setup

Protect the `wave-android-production` GitHub environment so only `main` can deploy to it. Set the following as encrypted Actions secrets in that environment:
- `WAVE_KEYSTORE_BASE64`, `WAVE_KEY_ALIAS`, `WAVE_STORE_PASSWORD`, `WAVE_KEY_PASSWORD`: the **existing** Wave Android production signing key (not Kharcha's or a new key).
- `WAVE_GOOGLE_SERVICES_JSON_BASE64`: Wave production Firebase Android config for `com.aayush.wave`, needed for push notifications.

Existing production Actions secrets: `EXPO_PUBLIC_SERVER_URL`, `EXPO_PUBLIC_PUSHER_KEY`, `EXPO_PUBLIC_PUSHER_CLUSTER`, optional `EXPO_PUBLIC_GIPHY_API_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `UPDATE_PUBLISH_SECRET`. iOS OTA alone still uses `EXPO_TOKEN`. Expo SDK libraries and push configuration are not removed.

The branch check uses placeholder client config and produces an unsigned diagnostic artifact. It cannot publish. It does not verify real push, chat or the update install.

After main passes, run **Actions → Release → Run workflow** on `main` with **Publish a signed production APK** checked. The workflow verifies the application ID, increasing Android version code, embedded JS, release format and signer before it can publish. It keeps the existing R2 download URL and publishes the matching release assets and update manifest. A newer APK may update Wave in place without uninstalling if Android accepts the signature and version; verify on a device before treating the cutover as complete. Do not remove the old EAS credentials until after this check.
