# Wave — Maestro UI tests (native app only)

Maestro drives the real Wave app in Expo Go on an Android phone or
emulator: real taps, real assertions. These flows cover sign-in, all
5 tabs, sending a message, the emoji/GIF picker, in-chat search, and
delete-for-me. They do not cover the web app.

## Setup (done 2026-12-02)

On the laptop, user-local, no sudo:

- Java 17 — Eclipse Temurin JDK in `~/.local/jdk17`
- Maestro CLI — `~/.maestro/bin/maestro`
- adb — Android platform-tools in `~/Android/Sdk/platform-tools`

PATH for all three is added to `~/.config/fish/config.fish`.
Check with: `maestro --version` and `adb --version`.

## Before you run

1. Start the backend + Metro on the laptop, from the repo root:

   ```sh
   pnpm dev:native
   ```

   Note the Metro URL it prints, e.g. `exp://192.168.1.10:8081`.
   Use your laptop's LAN IP, not localhost — the phone has to reach it.

2. Connect the Android device so `adb devices` lists it:
   - Physical phone: enable USB debugging, plug in with USB
     (or wireless debugging), and install Expo Go from the Play Store.
   - Or an emulator (not set up yet — needs the full Android SDK + AVD).

3. Create two Wave accounts first (the flows sign in, they don't sign up):
   a test account and a second account to chat with. Know the second
   account's display name / username.

## Run

From the repo root, with your values filled in:

```sh
export MAESTRO_EXPO_URL='exp://192.168.1.10:8081'
export MAESTRO_TEST_EMAIL='test@example.com'
export MAESTRO_TEST_PASSWORD='your-test-password'
export MAESTRO_PEER_USERNAME='Second User'

# one flow
maestro test --no-reinstall-driver apps/native/maestro/01-auth-sign-in.yaml

# everything, in order
maestro test --no-reinstall-driver apps/native/maestro/
```

Always use `--no-reinstall-driver`: by default Maestro reinstalls its
helper apps at the start of every run, and Xiaomi pops an install
confirmation every time (the "remember" choice does not stick on
HyperOS). The helpers are already on the phone, so skipping the
reinstall skips the prompt entirely.

`01` signs in only if the "Welcome back" screen shows; if the app
is already signed in it skips straight to Chats. Flows `03` and `08`
need the peer account (`MAESTRO_PEER_USERNAME`).

## Flows

| Flow | What it checks |
| --- | --- |
| `01-auth-sign-in.yaml` | Expo Go opens the project, sign-in works, Chats loads |
| `02-chats-tab.yaml` | Chats list, search field, New message sheet |
| `03-chat-room.yaml` | Open a chat via People, send a message, emoji/GIF picker, in-chat search |
| `04-people-tab.yaml` | People search, "No people found" empty state, New message |
| `05-activity-tab.yaml` | Activity loads with Messages sent / received |
| `06-profile-tab.yaml` | Profile loads, Display name + Save changes visible (does not save) |
| `07-settings-tab.yaml` | Appearance / Blocked people / Account sections, Dark then back to System |
| `08-message-actions.yaml` | Long-press actions (Reply/Edit/Copy/Delete), Delete for me removes it |

## Known limits

- Flows tap by visible text / accessibility labels. There are no
  `testID`s in the native app yet, so a label change breaks a flow.
- Expo Go route: the app is the dev JS bundle, not a release build.
  A dev-client build (`com.anonymous.mybettertapp`) would be the
  next step if Expo Go proves too flaky — that needs the full
  Android SDK and `expo prebuild`, not set up yet.
- Maestro can't test two users talking to each other in one run;
  realtime / typing / receipts still need two devices by hand.
