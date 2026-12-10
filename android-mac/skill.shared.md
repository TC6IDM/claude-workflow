Everything runs from the repository's root. No Android Studio is needed (it can open the project later, on the
same SDK). What differs per repo is in `android.config.sh` beside this file.

## 1. Check (read-only, always first)

```sh
sh .claude/skills/{{PREFIX}}-android-mac/check.sh
```

Each line is `OK` or `FIX` with its command. Fix them in order, then check again:

- **What asks for the Mac's password** (Homebrew, `brew install --cask`): give the person the exact line to paste
  into Terminal. Never ask for the password in chat or put it on a command line. The JDK has a route without one.
- **`setup.sh`** you can run yourself: about 2.5 GB the first time, with a long limit. Safe to run again. It writes
  `local.properties` for this machine, which is never committed.

## 2. Build, start the emulator, open the app

Start the development server first when the app needs one (`check.sh` prints its command). Then:

```sh
sh .claude/skills/{{PREFIX}}-android-mac/run.sh
```

Success is the line `OPENED`. A window opens, and the person can click and type in it; later runs reuse it and take
seconds. A phone on USB with debugging on is used instead. The server on another port: `SERVER_PORT=<port>` before `sh`.

## 3. Test and look

`adb` is in the SDK's `platform-tools`: `export PATH="$HOME/Library/Android/sdk/platform-tools:$PATH"`.

- **Unit tests:** `sh ./gradlew <TEST_TASK> --console=plain` in the Gradle folder (`sh`: the file may not be
  executable after a commit from Windows). Run the classes the change touches.
- **The screen:** `adb exec-out screencap -p > <scratch folder>/screen.png`, then read the picture. After every change to a screen.
- **Logs:** `adb logcat -d -b crash` (crashes), `adb logcat -d --pid=$(adb shell pidof <app id>)` (the app's own).
- **Done with it:** `adb emu kill`. An emulator left on slows every other step.

## When something fails

| Symptom | Fix |
|---|---|
| `No Java found`, or Gradle wants a JDK | the no-password line `check.sh` prints, or `brew install --cask temurin@21` |
| `SDK location not found` | `setup.sh` writes `local.properties` again |
| `permission denied: ./gradlew` | `sh ./gradlew …` |
| The app can't reach the server | is it running? does `adb reverse --list` show the port? run `run.sh` again |
| The emulator never finishes booting | `adb kill-server`, close its window, run again; on Intel, check no other VM app holds virtualization |
| `adb` doesn't return in 2 minutes | stuck, not slow: `adb kill-server`, once more, then say so |
| A dependency doesn't download | the network: run again. Never change a version to get past it without saying so |

A step that fails in a new way: if it is the shared part, log it in claude-workflow; if it is this app's, add it below.
Never point the emulator at production for a test, and never commit or push without the repo's own yes.
