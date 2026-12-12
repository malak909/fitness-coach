# Tony's Fitness Coach

The 8-week block from *Tony's Fitness Coach — Prompt & Training Plan*, as an app that
runs the parts a document can only describe: it does the plate math, applies the
progression rules and names which one fired, gates the return-to-run progression on
next-morning pain, and scores the seven week-8 goals from your logs.

Three builds, one source of truth. No npm packages anywhere.

| | Android app (`android/`) | Web app (`dist/`) | PC app (`public/`) |
| --- | --- | --- | --- |
| Runs | native APK | browser | browser + `server.mjs` |
| Storage | IndexedDB in the app | IndexedDB in the browser | SQLite in `data/coach.db` |
| Offline | always — no network code at all | after first install | needs the PC running |
| Install | sideloaded APK | home-screen PWA | a browser tab |
| Updates | rebuild and reinstall | automatic on push | automatic |

All three import the same `core/` modules, so the training logic cannot drift
between them. The Android app is a native shell around the very same `dist/`
build, not a reimplementation.

## Put it on your phone

```
deploy.cmd
```

It signs you into GitHub (one browser popup), creates the repo, and switches on Pages.
About a minute later the app is at `https://<your-github-user>.github.io/fitness-coach/`.

On the phone: open that link in Chrome → **⋮ → Add to Home screen**. After it installs
once it opens from the icon, full screen, and **works with no signal at all** — which is
the point, since a weight room is exactly where signal dies.

A few things worth knowing about that repo:

- It is **public**, because free GitHub Pages requires it. Your *code* is public; your
  *logs* are not — they never leave the phone.
- Your filled-in `coach-prompt.txt` is git-ignored. The app ships
  `coach-prompt.template.txt`, which has your name, age, rank and duty station replaced
  with `[brackets]`. Fill them in the Claude Project, not in the repo.
- The app is named "Tony's Fitness Coach" in `app/manifest.webmanifest`. Change that
  line if you would rather your first name not be on a public page.
- Every push rebuilds and redeploys, and the tests gate it. Edit `core/plan.mjs`, push,
  and the app on your phone updates itself next time it has a connection.

### Your data is on the phone, so export it

The logs live in that phone's browser storage and nowhere else. The app asks Android to
protect them from eviction, but **Plan → Your data → Export backup** is the real
safety net. Do it at the end of each week. Import on a new phone restores everything.

## The Android app

```
build-apk.cmd      produces FitnessCoach.apk in this folder
install-apk.cmd    pushes it to a phone plugged in with USB debugging on
```

Or copy `FitnessCoach.apk` to the phone and tap it (you'll have to allow
installing from that file manager once).

It is a native shell: a `WebView` loading the bundled `dist/` through
`WebViewAssetLoader`. That detail matters — the page is served from
`https://appassets.androidplatform.net`, a **secure origin**, instead of
`file://`, where browsers block IndexedDB outright. That is what lets the app
keep its logs while running entirely from inside the APK.

Consequences worth knowing:

- **It has no `INTERNET` permission.** Not "doesn't use the network" — it
  cannot. Every asset ships in the APK and the logs never leave the phone.
- **Export goes through a native bridge.** A WebView ignores `<a download>` on a
  `blob:` URL, so the backup would have silently written nothing. The shell
  exposes one method, `AndroidShell.saveText`, which writes to Downloads via
  MediaStore. Import needs `onShowFileChooser` for the same reason.
- **It is signed with the debug key**, which is fine for sideloading. A Play
  Store upload would need a real keystore.
- **No auto-update.** The web app redeploys itself on push; a new APK has to be
  built and reinstalled.

Build requirements: Android Studio (for its bundled JDK and the SDK), SDK
platform 37 and build-tools 36. Verified on AGP 9.5.3 / Gradle 9.9.4 / JDK 25.
The first build downloads Gradle and the Android plugin.

## Use it on the PC

Double-click **`start.cmd`**, or `node server.mjs`. It prints:

```
On this PC:    http://localhost:4178
On your phone: http://192.168.1.158:4178
```

- `/` is the PC app — data in `data/coach.db` on this machine.
- `/phone` is the phone app, served from here, storing on whatever device opens it.
  Handy for trying it before deploying, but over plain HTTP Android will not let it
  install or cache, so it needs the PC on. That is why the real answer is Pages.

The PC app and the phone app keep **separate** data. Move between them with
export/import; they do not sync.

### Node

`start.cmd` and `deploy.cmd` look for Node on your PATH, then in known locations. You
have no system Node, so they find the copy bundled with your Logitech software:

```
%LOCALAPPDATA%\Logi\LogiPluginService\PluginHosts\node22\node\node.exe
```

That works (v22.23.4, verified) but a Logitech update could remove it. Installing Node
22+ from <https://nodejs.org> makes both scripts prefer it; nothing else changes.

## What it does

**Today** — the session for today's weekday. Each lift shows the loading call in the
format the prompt specifies, nothing else:

```
145 lb -> each side: 45 + 5
35s -> one in each hand
pin 70
25 on the end
```

Log a set and it answers with the next set's weight, reps and rest, and makes
on-the-spot calls: bumps the weight after a set at RPE 6 at the top of the range, backs
off at RPE 9.5+, tells you to drop or swap at pain 4–5, stops the movement at 6+.

Shorthand takes the line you'd say out loud: `squat 135x10 rpe 7 pain 1`

**End session** applies the rules, saves each decision as next session's prescription,
and hands back tracker-ready Daily Log rows to paste into the Claude Project.

**Log** — cardio, daily check-in, week 1 / week 8 tests. After a run it chases you for
next-morning pain, because the run gate is dead without it.

**Review** — the seven-point weekly review: bottom line, lifts up/held/dropped with the
rule that fired, run volume vs. last week and next week's target, pain trend per area,
bodyweight and waist vs. the cut, progress to each week-8 goal, next week's plan and one
thing to fix.

**Goals** — the seven minimums scored live. Pain and attendance are marked *blocking*:
miss either and the verdict says the next block changes exercises, not load, regardless
of the other five.

**Plan** — the whole block as reference, the coach prompt, and your data controls.

## The rules it enforces

| Rule | Trigger | Action |
| --- | --- | --- |
| `GO UP` | all sets at top of range, RPE ≤8, clean form, pain ≤3 | +5 lb upper, +10 lb barbell lower, +5 lb other lower |
| `HOLD` | in range but not at top, or RPE 9 | same weight, add reps |
| `GO DOWN` | pain 4–5, form broke, or missed bottom of range twice running | −5–10% |
| `SWAP` | pain 4+ on the same movement two sessions running | change the movement |
| `STOP` | pain 6+ | stop that movement, get it checked — no coaching around it |
| `EARLY DELOAD` | sleep, energy or joint pain trending down across a week | pull the deload forward |

Week 8 holds every weight, cuts sets ~40%, and retests.

The run gate advances one week only when every run that week came back at 3/10 or below
the next morning. Otherwise it repeats the week, and the app shows how far behind the
calendar your running is.

## Files

| Path | What's in it |
| --- | --- |
| `core/plan.mjs` | the whole block — sessions, rep ranges, run progression, tests, goals. **Edit here to change the program.** |
| `core/progression.mjs` | rules engine, plate math, loading calls, shorthand parser |
| `core/analysis.mjs` | weekly review, goal scoring, run gate — pure, over a snapshot |
| `core/engine.mjs` | today's prescription, the live set call, end-of-session |
| `app/` | the UI. `local-api.js` runs core on-device; `net-api.js` talks to the server |
| `app/sw.js` | service worker — what makes it work with no signal |
| `build.mjs` | assembles `dist/` and `public/` |
| `icons.mjs` | generates the app icons (a tiny PNG encoder; no image tools needed) |
| `server.mjs`, `db.mjs` | the PC server and its SQLite adapter |
| `selftest.mjs` | `node selftest.mjs` — rules and plate math |
| `selftest-phone.mjs` | `node selftest-phone.mjs` — the built phone app, end to end |
| `data/coach.db` | PC data. Git-ignored. |

## Still open (from the doc's own list)

- [ ] Exact profile wording into the prompt
- [ ] Back / hip / shoulder details — which side, what movements hurt
- [ ] Clay gym equipment list — this decides each exercise's `load` type in `plan.mjs`,
      which is what the weight calls are built from
- [ ] Book PT with a new provider and fold their exercises into Wednesday

The trap bar is set to a 45 lb bar in `core/plan.mjs`. Real ones run 45–60 lb. Weigh the
one at the gym and fix `barWeight` on `trap_bar_dl`, or every deadlift call is light.

## Not medical advice

Your PT's guidance overrides this app. Pain 6+, sharp, radiating, numbness or tingling
means stop and get it checked — the app will say so, but it cannot examine you.
