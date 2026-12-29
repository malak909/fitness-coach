# Next Set

*Called Fitness Coach until 1.19. The name and the colours changed in 1.20; the app's
id, its data and this repository's address did not, so an update installs over the old
one and keeps the log.*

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
- The app is named "Next Set" in `app/manifest.webmanifest`. No personal name is in it.
- Every push rebuilds and redeploys, and the tests gate it. Edit `core/plan.mjs`, push,
  and the app on your phone updates itself next time it has a connection.

### Your data is on the phone, so export it

The logs live in that phone's browser storage and nowhere else. The app asks Android to
protect them from eviction, but **Plan → Your data → Export backup** is the real
safety net. Do it at the end of each week. Import on a new phone restores everything.

## The Android app

```
build-apk.cmd      produces NextSet.apk in this folder
install-apk.cmd    pushes it to a phone plugged in with USB debugging on
```

Or copy `NextSet.apk` to the phone and tap it (you'll have to allow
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
- **No auto-update.** It has no internet permission, so a new APK has to be built
  and reinstalled. Plan → App version shows which one is installed.

## Versions and updates

`version.txt` holds the release number (`1.7`). Bump it for every release: the
web build, the PC build and the APK all read it (the APK's versionCode is
`major × 100 + minor`, so 1.7 is 107 and every release installs as an update).

Every build also stamps a fingerprint of the app's files into `build-info.js`
and `dist/version.json`. The web app compares the two when it opens and every
time it comes back to the foreground; when the server has a newer build, a
**New version ready — Update now** bar appears under the header. Opening the
app fresh loads the new version by itself within a couple of seconds. Neither
path touches the logs: they live in IndexedDB, and an update only replaces the
offline copy of the app's files.

The build refuses to finish if any shipped module imports a file that did not
ship, in any of the three targets — the PC app once sat on "Loading…" because
its file list was kept by hand.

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

`start.cmd`, `deploy.cmd` and `build-apk.cmd` look for Node on your PATH, then in known
locations. They find the one installed on this PC:

```
%ProgramFiles%\nodejs\node.exe
```

That is Node v26.15.1; all thirteen test suites and the build pass on it (checked
28 Dec 2026). The copy that came with your Logitech software, which the app used at
first, is gone: a Logitech update removed it.

## The program it runs

**Full, Fast, Extended** (Jim Stoppani) is the active program: five full-body
workouts on a 1 → 5 cycle, ten muscle groups per workout, one extended-set
pairing per muscle — exercise A to failure at 12–15 reps, then the easier B
move with the **same weight**, no rest, to failure. Two extended sets per
muscle, 60 seconds max between them.

Open the app and today's workout **is** the screen: ten cards in lifting
order, the recommended weight spelled out as the thing you physically do,
weight × reps × drop-move reps logged inline, one tap per set. "Felt off"
on any set records pain, and the pain rails from the original plan still
govern everything: 4–5 lighten or swap, 6+ stop that movement — they matter
more, not less, in a program that deadlifts to failure five days a week.

The article does not say what to do on days six and seven or how many weeks
to run it, so the app serves the next workout in the cycle whenever you show
up and invents nothing.

The original 8-week block is still here: Plan tab → Program → "8-week
block". It uses the same layout — the same three tabs, the workout on Today,
sets logged inline, any logged set fixable with a tap — and the same row of
workouts at the top, so **any workout can be opened and logged on any day**.
The plan pins each one to a weekday; the row marks which is today's and ticks
the ones already done this week. The two checklist days (Wednesday recovery,
Saturday mobility) have no sets and finish with the same button. Its Plan page
has the same shape as well: one short "How it runs" card in plain lines, then
one closed card per workout, instead of the stacked tables it used to be.

There is no start form. Like Full, Fast, Extended, choosing the block opens a
workout: the block starts itself that day, taking its starting weight and
waist from the latest weigh-in (or the first one logged inside the block).
Sunday is its rest day, so that page says so and puts the next workout one
button away ("Do Lower A now"). Plan → "Your 8-week block" shows the dates and
can start it over from a different day.

Each program keeps its own logs, and none can erase another's: starting
an 8-week block clears only that block's previous training log. The other
programs' workouts, their next-time weights and the bodyweight history
(one history, shared by every program) stay where they are.

### Daily Grind and Shortcut to Shred

Two more Jim Stoppani programs, on the same three tabs: Plan tab → Program.

**Daily Grind** is five weeks of five full-body workouts a week, done as
supersets: exercise A, straight into exercise B with no rest, then 30–60
seconds. The exercises never change; the reps do, every workout (3–6, 8–10,
12–15, 18–20 or 25–30), so each workout meets each rep range once. From week 2
the last set of every exercise is a drop set on the low-rep days and a
rest-pause on the high-rep days.

**Shortcut to Shred** is six weeks of six workouts a week: a three-day split
done twice, the first three days heavier each week (9–11, 6–8, 2–5 reps) and
the last three lighter (12–15, 16–20, 21–30). One minute of cardio after every
set. The last set of every exercise goes to failure, pauses for 15–20 seconds
of running in place, goes to failure again, then drops 20–30% and goes once
more.

The workouts themselves (which lifts, in what order, for how many sets) are in
`core/rx-builtin.mjs`, so both programs are ready the moment you pick them.

What the cards add is what these programs make you work out for yourself:

- **The weight when the reps change.** Last week's bench was 185 for 9; today
  is 3–6 reps. The card opens at your own weight for these reps if you have
  one. Otherwise it is estimated from the closest reps in your last six times
  on the lift (the Epley formula: weight × (1 + reps ÷ 30)), and the card says
  so: "Estimated from Dec 7: 185 lb × 9, 8, 7, 6. Set 1 is the real test." Set
  1 outside the range, and the app names the weight for the rest.
- **The drop.** "Drop the weight 20–30%" becomes a weight: on a bar, one you
  reach by pulling plates off where there is one (205 → pull the 25s → 155),
  otherwise the fewest plates; the next pair down on dumbbells; a pin on a
  stack. The card shows it in one line, and spells the steps out when the last
  set is the next one. Bodyweight and very light moves get the pause instead,
  as the programs say.
- **Where you are.** A row of weeks and a row of workouts at the top. The app
  serves the workout after the last one finished, whatever the weekday, and
  any workout of any week can be opened.

The two programs share lifts, so a bench press logged in one is history for
the other. "Change exercise" works on every card: the list is the other lifts
that do the same job (`core/lifts.mjs`), the same movement on other equipment
first, with the weight carried across where there is an honest way to.

Not logged: the cardio minutes, and the reps after a pause or a drop. A set is
the weight and the reps to the first failure.

## What it does

**Today** — the session for today's weekday: what it is, how long, the ordered list of
lifts with the weight for each, and one button into it. Nothing is logged from this
screen; it is there so you can see what you are in for before you start.

**The session screen** is the one you actually stand in front of. One exercise at a
time:

- **The weight, drawn.** A loaded barbell with the plates on it and the bar's own
  weight labelled, plus the sentence version — `45 lb bar + 45 each side = 135 lb`.
  `135 lb` is arithmetic; this is an instruction. Dumbbells, machines, landmines,
  bands and assisted work each get their own icon and phrasing (`Set the pin to 70`).
  Tap the number to type a weight, or use the ± buttons, which step by the right
  increment for that lift and start from the empty bar.
- **Every set as a row you fill in.** "3 × 10 at 185, but the third was only 8" has
  to be something you can see. Each planned set gets a row: done rows show what you
  actually lifted and whether it hit the top of the range, fell inside it, or came
  up short — which is exactly what the progression rules judge. Logged the wrong
  number? Delete the row; the rest renumber.
- **Last time, beside every set.** Each row carries what you did on that set in the
  previous session, with a ▲ when you beat it — so the comparison is in front of you
  mid-set, not in a chart afterwards.
- **Warm-ups are marked and excluded.** This is not cosmetic. Every logged set used
  to reach the rules, so a warm-up of 5 reps under the rep range read as "missed the
  bottom" and could turn a deserved GO UP into a GO DOWN. Warm-ups are now recorded,
  shown dashed and out of the count, and kept out of the maths — except pain, which
  still stops the movement wherever it appears.
- **A weight on day one.** Week 1 used to say "pick a weight at RPE 7", which hands
  the hardest judgement call straight back to you. It now opens with a number
  (`core/starting.mjs`), scaled to your bodyweight on the lifts where that makes
  sense, and labelled *starting point — change it if it is wrong*.
- **Three taps for a clean set.** Reps on a big stepper, pre-filled and always
  labelled with where the number came from — the target, or the set you just did, or
  yours once you touch it. RPE as five buttons, not a number field. Pain as one
  button: *None* or *Some*, and the 0–10 scales for back, hip and shoulder only
  appear if you say *Some*. The old screen asked for all of that up front — 33 pain
  buttons per set — which is the documented way logging dies.
- **Swap a lift, or add one.** The rack is taken, the shoulder is complaining, or you
  want to bench today. Any of those beats not logging. A swap keeps the slot, its set
  count and its rep range; both are for **that day only** — next week the plan stands
  as written. Lifts the block deliberately avoided say so at the moment you pick them.
- **A stand-in tells you what matches.** Swap barbell bench for dumbbells and the
  screen says: *standing in for barbell bench press, 185 lb · your goal here, 75 lb
  each hand × 5–8 · hit that and it counts as 185 on the bar.* Strength is **one
  number per movement**, expressed through whatever was free — so a month of "the
  racks were busy" doesn't leave your bench showing a flat line.

  Where that number comes from is always stated, because the claims differ:

  | Basis | When | What it means |
  | --- | --- | --- |
  | from your own logs | you've done both lifts at a matched effort | the ratio is measured from *your* training |
  | an estimate to start from | a published ratio exists for the pair | a starting point, corrected by what happens |
  | match the effort | machines, bodyweight, bands | no honest conversion — same reps, same RPE |

  It will not invent a number for a machine. "Pin 70" isn't 70 lb of anything, and a
  confident wrong weight is worse than none. Once you've logged both, the first row
  takes over.
- **A review before the rules run.** Finishing asks how it went, what worked, and
  what hurts *now* — which is often not what stopped a set. That answer is what the
  weekly pain trend and the next session's guidance are built from. It shows anything
  left unfinished, then applies the rules and tells you what changes next time,
  including what each stand-in counted as.
- **Bodyweight and waist are monthly.** They used to be a daily nag, which made the
  app about the scale. It now asks once every four weeks, and pain comes out of the
  session review instead.
- **What the coach said, where you can see it.** The reply and the rest countdown sit
  together in a sticky footer, because the useful half of logging a set is the answer
  that comes back.
- **A rest timer that cannot lie.** It stores a deadline, not a countdown, so locking
  the phone, backgrounding the app or the WebView being suspended mid-set doesn't
  skew it. ±15s and skip.
- The screen is kept awake while a session is open, where the browser allows it.

Mid-session it still makes the on-the-spot calls: bumps the weight after a set at RPE 6
at the top of the range, backs off at RPE 9.5+, tells you to drop or swap at pain 4–5,
stops the movement at 6+.

Shorthand still takes the line you'd say out loud — `squat 135x10 rpe 7 pain 1` — it is
just folded away now, as the fallback rather than the main path.

**Logging a day you missed:** add `?date=YYYY-MM-DD` to the URL. The screen says loudly
which day you are working on, because the sets get written against that date.

**End session** applies the rules, saves each decision as next session's prescription,
and hands back tracker-ready Daily Log rows to paste into the Claude Project.

**Log** — cardio, daily check-in, week 1 / week 8 tests. After a run it chases you for
next-morning pain, because the run gate is dead without it.

**Review** — the seven-point weekly review: bottom line, lifts up/held/dropped with the
rule that fired, run volume vs. last week and next week's target, pain trend per area,
bodyweight and waist vs. the cut, progress to each week-8 goal, next week's plan and one
thing to fix.

**Lift progress** (top of Review) — each main lift as a line, top set or estimated
1RM, with heaviest, best 1RM and where you are now. A session done on a stand-in is
converted in and drawn as a **hollow** point, so swapping to dumbbells for a month
shows as the line continuing rather than a gap and a jump — and you can still see
which points were estimated rather than measured.

**Goals** — the seven minimums scored live. Pain and attendance are marked *blocking*:
miss either and the verdict says the next block changes exercises, not load, regardless
of the other five.

**Plan** — the plate calculator (what goes on each side of a barbell, a hex bar or a leg
press), how the block runs, one card per workout, the run progression, the coach prompt,
and your data controls.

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
| `core/library.mjs` | the rest of the gym — lifts you can swap in or add, each with its caution |
| `core/equivalence.mjs` | what one lift is worth in another — the stand-in maths, and what it refuses to convert |
| `core/swaps.mjs` | the "change exercise" list for Full, Fast, Extended and the 8-week block, and the rule for each replacement's starting weight |
| `core/programs.mjs` | the programs the app knows, and how each one's rows are told apart in the shared store |
| `core/lifts.mjs` | every lift Daily Grind and Shortcut to Shred use, plus the ones that can stand in for them, grouped by the job they do |
| `core/grind.mjs`, `core/shred.mjs` | the rules of those two programs: rep schemes, techniques, how each runs |
| `core/rx-builtin.mjs` | the workouts of those two programs: which lifts, in what order, for how many sets |
| `core/rx-lists.mjs` | the checks those workouts must pass before the engine uses them |
| `core/rx-engine.mjs` | their engine: the day's cards, the weight when the reps change, finish, "change exercise" |
| `core/rx-load.mjs` | what one of their cards says about its weight: the plate call, the drop-set weight, the last set |
| `app/rx-view.js` | their Today, Plan and Progress |
| `app/swap-picker.js` | that list on a card: the rows, do it later, something else |
| `app/chart.js` | the progress line, drawn as SVG from what core/ computed |
| `core/starting.mjs` | what to put on the bar on day one, so week 1 has a number to calibrate from |
| `core/equipment.mjs` | the gym the app assumes — bar weights, plate tree, dumbbell rack, stack steps. Every loading call snaps to it |
| `core/progression.mjs` | rules engine, plate math, loading calls, shorthand parser. `loadBreakdown()` is the single source for every way a weight is shown — drawn, spoken or logged |
| `core/analysis.mjs` | weekly review, goal scoring, run gate — pure, over a snapshot |
| `core/engine.mjs` | today's prescription, the live set call, end-of-session |
| `app/ui.js` | the shell: today, log, review, goals, plan |
| `app/session.js` | an earlier one-exercise-at-a-time screen, no longer reached; `app/flow.js` replaced it |
| `app/plates.js` | draws the loaded barbell from the plates core/ chose, and the plate calculator's barbell, hex bar and leg press |
| `core/platecalc.mjs` | the plate calculator's maths — per-side plates for a weight, the closest loadable weight, lb ↔ kg |
| `app/calc.js` | the plate calculator card on the Plan tab |
| `app/load-line.js` | redoes a workout card's plate call when the weight is changed on the stepper |
| `app/` | `local-api.js` runs core on-device; `net-api.js` talks to the server |
| `app/sw.js` | service worker — what makes it work with no signal |
| `build.mjs` | assembles `dist/` and `public/` |
| `icons.mjs` | generates the app icons (a tiny PNG encoder; no image tools needed) |
| `server.mjs`, `db.mjs` | the PC server and its SQLite adapter |
| `selftest.mjs` | `node selftest.mjs` — rules and plate math |
| `selftest-phone.mjs` | `node selftest-phone.mjs` — the built phone app, end to end |
| `selftest-plates.mjs` | `node selftest-plates.mjs` — 176 assertions on plate math, the drawing and the plate calculator |
| `selftest-session.mjs` | `node selftest-session.mjs` — starting weights, swaps, added lifts, corrections |
| `selftest-equivalence.mjs` | `node selftest-equivalence.mjs` — stand-in weights and the one-thread round trip |
| `selftest-logging.mjs` | `node selftest-logging.mjs` — warm-ups stay out of the rules, previous sets, progress |
| `selftest-equipment.mjs` | `node selftest-equipment.mjs` — 64 assertions: the gym profile changes the calls, an empty one changes nothing, and the leg press is called per side |
| `selftest-swaps.mjs` | `node selftest-swaps.mjs` — 133 assertions: the swap list, each replacement's starting weight, the planned lift keeping its own numbers, and the 20–30% drop |
| `selftest-rx.mjs` | `node selftest-rx.mjs` — 208 assertions on the Daily Grind and Shortcut to Shred engine: the rules, estimates, the drop, the schedule, swaps. Run on made-up workouts (`selftest-rx-fixture.mjs`), so they do not change when a workout does |
| `selftest-review.mjs` | `node selftest-review.mjs` — 66 assertions on the weekly review, the text for a coach, and the weight a card opens with after an unfinished workout |
| `core/review.mjs`, `app/review-view.js` | the weekly review on the Progress tab and the Send to coach text |
| `selftest-history.mjs` | `node selftest-history.mjs` — 34 assertions on the Last time box (what was logged on a lift before today, in every program) and on the swap list's wording when there is nothing to convert yet |
| `core/history.mjs`, `app/history.js` | the Last time box on every exercise card: the date, how long ago, and each set as it was logged, with the few times before that one tap away |
| `app/flow.js` | the workout as one step at a time: the start screen, the warm-up step, the one open card, the rest clock, the Done line, Up next, Finish. Shared by all four programs |
| `selftest-pick.mjs`, `selftest-cardio.mjs`, `selftest-gym.mjs`, `selftest-progress.mjs`, `selftest-own.mjs` | the 1.18 suites: the weight picker's sums (26), cardio and its API (44), the gym's machines in every catalog (15), History / Lifts / Cardio (29), and programs built in the app (47) |
| `core/stations.mjs`, `selftest-stations.mjs` | 1.21, gym flow: where each lift is done, the order that keeps each place together, and 50 assertions on the rule and on Daily Grind and Shortcut to Shred with it on and off |
| `core/match.mjs`, `app/match-view.js`, `selftest-match.mjs` | 1.19, machine match: a bar lift and what that comes to on each of the gym's machines, the card on Reference, and 87 assertions on the rule and on the number turning up in every program |
| `selftest-flow.mjs` | `node selftest-flow.mjs` — 46 assertions on which step is on screen and when: one open card, a superset's A then B, a circuit's rounds, the rest after a set, the same-day warm-up |
| `selftest-lists.mjs` | `node selftest-lists.mjs` — 201 assertions on the two programs' real workouts (`core/rx-builtin.mjs`) and the engine run on them |
| `data/coach.db` | PC data. Git-ignored. **Testing the PC server? Point it at a throwaway file with `COACH_DB=path` — that is the only variable `db.mjs` reads, and any other name silently writes here.** |

## The workout, one step at a time

Today used to be every card of the workout at once: the week and workout chips, the
warm-up, the program's rules, then ten open logging forms in a column. Nothing said
which card was "now". From 1.17 the same cards are shown through one frame, in all
four programs:

- **Before you start**: which workout is next, a **Start workout** button, and a short
  list of what is in it. The chips for the other workouts are behind **Do a different
  workout**.
- **Warm-up** is step one. Tick it off or skip it. It is asked once a day.
- **Now**: one open card, the exercise to do. The weight is a box: the bar drawn with its
  plates, the number, and the sentence that says what to load. The cue and the "why" are
  behind **How to do it**.
- **After a set**: what you just logged, a rest clock, and what comes next with its
  weight. The clock starts from the program's own rest: no more than 60 seconds in
  Full, Fast, Extended; the plan's figure in the 8-week block; one minute of cardio
  between sets in Shortcut to Shred. In a Daily Grind superset A goes straight to B
  with no rest screen, and the rest comes after B.
- **Done**: finished exercises fold into one line. Tap it to see or fix their sets.
- **Up next**: the rest of the workout, three rows at a time. Tap one to jump to it;
  when it is finished the app goes back to the first unfinished one.
- **Finish**: when nothing is left the big button is Finish. Before that, **Finish
  early** is offered once a set is logged.

What gets saved has not changed: the same sets, weights and reps, so the weekly review
and every "Last time" box read the old log as before. A finished workout opened again
from the chips shows every card, for fixing. A recovery or mobility day in the 8-week
block is still its checklist.

The frame is `app/flow.js`. Each program still builds its own cards and talks to its
own API, and hands the cards over as a list; the frame only decides which one is on
screen.

## 1.18: plates, cardio, four tabs, your machines, your own program, history

Six things, built in the order Tony approved from mock-ups.

**The weight is picked the way it is loaded.** Tap **Change** on a card's weight box.
A bar or a plate machine opens the plates: tap a plate to put one on each side, tap
one on the bar to take it off, and the app does the adding ("two 45s a side" reads
225 lb). Dumbbells open your rack; tap the pair. A pin machine moves in the stack's
own steps. The old 5 lb stepper stays only where there is nothing to pick from.
(`core/pick.mjs`, `app/weight-picker.js`)

**Cardio on any day, in every program.** **Log a run or other cardio** is on the
start card, and **Add cardio** is on the page after a finished workout. Run, walk or
ruck, bike, row, stairs, swim, or something else you name; today, yesterday or another
day; minutes and how hard; distance and a note if you want. A run on its own does not
use up a workout: the next one stays next. In the 8-week block it counts as that
day's run. The morning after a run the app asks one question (back and hip, the worse
of the two), for three days at most. Cardio is in the weekly review and the Send to
coach text. Runs logged by hand survive "Start over" on the block. (`core/cardio.mjs`,
`app/cardio.js`)

**Four tabs.** Today, Progress, **Programs**, Reference. Programs is the switch on its
own tab: each program says where it stands, **Switch** is one tap, and **⋮** takes one
off the list (hidden, never deleted) or brings it back. Reference is the old Plan tab:
the plate calculator, your gym's machines, the whole "What to do instead" list, then
the program's own rules and workouts. (`app/programs-view.js`, `core/reference.mjs`)

**Your gym's machines.** The 12 plate-loaded machines from Tony's photos
(`core/gym.mjs`) are in every program's swap lists, loaded as plates with a peg each
side, and the card names the machine and what it starts at before any plates. The
number the app tracks is the plates you add, the same as the leg press. Nine took
over options that used to be generic pin machines; the decline press, the belt squat
and the glute drive are new.

**Build your own program.** Programs → **Build your own program**: name it, add up to
seven workouts, pick exercises from the catalog (search or by group), and set the
sets and a rep range for each. It runs on the same engine and screens as Daily Grind,
so it has everything they have. Change it or delete it from its **⋮**; deleting
removes the program, not the sets logged in it. (`core/own.mjs`, `app/own-view.js`)

**Progress you can read back.** Under the weekly review: **History** (every workout
and cardio session, newest first; tap one for its exercises and sets), **Lifts** (each
exercise with which way it is going; tap one for a chart and every time you did it),
and **Cardio** (your runs as a chart, and the rest). It reads the log that was already
there, so everything logged before 1.18 shows up. (`core/progress.mjs`,
`app/progress-view.js`)

Not built: "a single workout, no program", which was drawn on the mock-up.

## 1.21: the rest dial, supersets shown whole, gym flow

Three notes Tony wrote after a Daily Grind workout (29 Dec).

- **The rest is a dial.** It still starts by itself after a set, but at *your* time
  for that kind of rest. Turn the dial (or tap the 15-second buttons) and it stops and
  shows the time being set, 0:15 to 5:00; **Start** runs it and keeps it. The
  program's own time is one tap away. The figure is kept on the device, one per kind
  of rest (a Daily Grind superset, a 90-second lift), so a longer rest between
  supersets does not stretch anything else. (`app/flow.js`: `restCard`,
  `dialSeconds`, `savedRest`)
- **A superset is on screen as a superset.** The exercise to do now is open; its
  partner is folded down beside it with what it is loaded with, the sets logged on it
  (tap one to fix it), its own **Change exercise**, and **Do this one first** for when
  the other machine is taken. The rest comes when the round is level, whichever one
  went first, and the line after a set says so. (`pickNow`'s `lead`, `restAfter`,
  the `peek` card in `app/rx-view.js`)
- **Group by equipment.** The programs order a workout by muscle, so Daily Grind's
  workout 2 opens at the cables, leaves, and comes back to them twice. One tap on the
  start screen puts the supersets in the order that keeps each station together
  (cables, cables, cables, then the bar work), and one tap puts the program's order
  back. It is offered only when it would change the day, it stays on for that program
  until turned off, and it is not offered once a set is logged. The first superset
  stays first, a superset is never split, and nothing else about the workout changes.
  The order is worked out from the planned lifts, so swapping a card mid-workout does
  not shuffle the rest. For Daily Grind, Shortcut to Shred and programs built in the
  app. (`core/stations.mjs`; `settings.gymOrder`; `POST /api/rx/order`)

What a station is: the cables, the dumbbell rack, a bar (every barbell lift counts as
one place, which is coarse: the bench and the squat rack are not the same spot), the
Smith machine, and each machine by name. Bodyweight on the floor, a band and a carried
plate have none.

## 1.20: Next Set, in white and green

Tony asked for a new name and better colours, picked **Next Set** from five and said
"white and green".

- **The name** is on the home screen, in the top bar, on the version card and in a
  backup's file name (`next-set-<date>.json`). The Android app id
  (`com.tonymalak.fitnesscoach`), the browser database (`fitness-coach`) and the
  repository are unchanged on purpose: changing any of them would start a second,
  empty app. The APK is now `NextSet.apk`.
- **The colours** are one palette in `app/styles.css`: a white page, one dark green
  (`#0f7a36`) for everything that is tapped or done, amber for warnings, red for stop.
  Every colour reads as text on white at 4.5:1 or better and takes white text when it
  fills a button. The app no longer follows the phone's dark mode (he asked for
  white), so the dark palette and Android's `values-night` are gone.
- **The icon** is a white barbell on the green.

## 1.19: machine match

"I bench 135. What do I load on the chest machine?" Until now the answer was *start
light, find it*, which is honest and no help at the machine. Now eight of the gym's
machines get a number from the bar lift behind them, and the number always says where
it came from. (`core/match.mjs`)

| Machine | Worked out from | Published ratio used |
|---|---|---|
| Hammer Strength chest press, decline press | Bench press | 0.85 |
| Leg press | Squat | 1.65 |
| Hack squat machine | Squat | 1.10 |
| Hammer Strength belt squat | Squat | 1.30 |
| Hammer Strength row | Barbell row | 1.10 |
| Hammer Strength shoulder press | Barbell shoulder press | 1.10 |
| Hammer Strength seated bicep | Barbell curl | 1.20 |

- **Estimate.** The ratios are from Strength Level's lift-against-lift standards
  (`strengthlevel.com/strength-standards/<a>-vs-<b>/lb`, read 28 Dec 2026): the
  machine's standard over the bar lift's, for men, between the Novice and Intermediate
  rows, rounded down. They compare everyone who logged one lift with everyone who
  logged the other, on whatever machine each had, so they are a starting point. An
  estimate comes with a lighter first set (70% of it). The decline press has no table
  and uses the chest press's. Other sources put these higher or lower; that is why the
  next line exists.
- **From your own lifts.** Once the bar lift and the machine have both been done
  within 60 days of each other, the ratio between those two workouts replaces the
  table, and the machine's number moves when the bar lift does.
- Reps are compared through the Epley one-rep-max estimate, the formula the
  single-lift programs already used: 135 for 10 and 150 for 6 are the same bench.
- A worked-out number is rounded down to a ten, so it is a load that is quick to make.
- The numbers are plates only, like every plate machine in the app.

Where it shows:

1. **Reference → Machine match.** Each bar lift with its number (the best set of the
   last workout with it, or a number typed here when the log has none; a newer workout
   replaces a typed number), and under it the machines: aim, plates, first set, and
   *Estimate* or *From your own lifts*. Machines with no bar lift behind them (leg
   extension, leg curl, calf, pulldown, glute drive) are listed apart with their own
   last weight.
2. **Change exercise and the card.** In all four programs and in a program built in the
   app, a matched machine that has never been done opens at the number instead of
   "start light". A machine that has its own weight keeps it.
3. **When the bar lift has moved on.** A card at the machine's own weight says so when
   his own ratio now puts it 10% or more higher.
4. **A light set.** A set that lands inside the rep range on less than 80% of the
   number gets one sentence: *That is light next to your bench press, which says about
   … here. If you had reps left, go up.* The programs already say "too light" when the
   reps run past the range; this is for the set that stopped inside it. A published
   ratio stops being used for this after the machine has been done twice. Daily Grind,
   Shred, built programs and Full, Fast, Extended say it; the 8-week block (RPE, not
   failure) does not.

## The weekly review, and Send to coach

The cards already say what weight to use next time. The **Weekly review** at the top of
the Progress tab, in every program, is the bigger picture: the last seven days, read by
fixed rules on the phone, with no internet.

- **What to do**, first: pain (4–5 lighten or change, 6+ stop), a workout left
  unfinished, lifts that have stalled, too few workouts, a card skipped twice.
- Then the evidence, folded away: what went up, stayed the same, went down, stalled
  (flat three workouts running), was a first time, or was skipped.
- A workout that was started and never finished gets a **Finish** button, which runs
  the same finish as the Today screen so next time's weights are set from it.

Two workouts on a lift are compared by their best set, as an estimated one-rep max. One
rep short is "about the same"; down takes two reps or ten pounds; up is five pounds or
one more rep. A set of 5 is never judged against a set of 28: that is "not compared".

**Send to coach** hands the same week to someone who can think about it. It builds plain
text (what the rules noticed, then the log, set by set, and your question if you typed
one) and opens the phone's share list, so it can go to the Claude app or anywhere else
that takes text. In a browser without a share list it is copied instead. **See what
gets sent** shows the exact text. Nothing leaves the phone until you tap Send or Copy,
and the text carries no name or account. The code is `core/review.mjs` and
`app/review-view.js`; the Android side is `shareText` in `MainActivity.java`.

**A workout that was never finished** used to leave the next Full, Fast, Extended card
with no weight, because the rules only run on finish. The card now opens at the weight
that workout ended on, and says the app has not judged it.

## Last time, on every card

Each exercise card, in every program, has a **Last time** box where the sets are
entered: the date, how long ago, and each set as it was logged (*185 lb × 9, 8, 7, 6*).
It stays on the card after today's sets go in. **Show earlier** opens the few times
before that. A card you have never done says *no sets logged yet*. A swapped card shows
the history of the lift it was swapped to. In Full, Fast, Extended a set is two rep
counts, so the line reads *55 lb × 14 + 7, 12 + 5*: the 1st move + the 2nd. The code is
`core/history.mjs` and `app/history.js`.

## Change exercise: a swap for today

Every bench is taken, so you press dumbbells. Logging that on the bench card would tell
next week to load the bar to 55 lb. So every workout card, in every program, has a
**Change exercise** button:

1. Tap it and pick what you will do instead from a short list for that body part. The
   closest match is on top: the same move on other equipment, then other moves.
2. The card changes **for today only**. The sets are saved under what you actually did,
   the planned lift keeps its own numbers, and it is back next time.
3. **Do it later** moves the card to the end of today's list. **Something else** takes a
   typed name and logs it, with nothing carried forward.

Each row on the list says what weight to start with:

| It says | When | Example |
| --- | --- | --- |
| Your last weight | You have done that replacement before | *70 lb dumbbell in each hand* |
| Worked out for you | The same move between a bar and two dumbbells | A 225 lb bench is 93 lb a hand, so the 90s |
| Same plates | A Smith machine, counted as plates only | *45 + 45 each side = 180 lb of plates* |
| Same total | The same lift on a hex bar | 185 lb on either bar |
| From your bench press | 1.19: one of the gym's machines with a bar lift behind it (see *1.19: machine match*) | *45 + 10 each side = 110 lb of plates* |
| Start light, find it | Other machines and cables: no honest number exists | Pick a weight you are sure of, then adjust |
| No weight | Bodyweight | |

The dumbbell rule is the one the Arvo calculator uses: two dumbbells together come to
83% of the bar (Saeterbakken and colleagues, 2011, measured on the bench press), and the
app names the pair just below. Going the other way it divides by 0.83 and names the
nearest load at or below. Your own number replaces it after the first time.

The list is `core/swaps.mjs`: 73 pairs across the ten body parts for Full, Fast,
Extended (47 already in the program, 26 added on its own rule — the harder move first,
then an easier one at the same weight) and two to four replacements for each of the
8-week block's 26 lifts. A swap can be made, or put back, only while nothing is logged
on the card. `selftest-swaps.mjs` pins all of it.

## Plate calculator

**Plan tab → "Plate calculator"**, right under the program switch on both programs. It
sits where the "Your gym — equipment" settings card used to be: a form about the plate
tree was information nobody standing at a rack needs. What was asked for instead is a
quick reference — what do I put on it?

- Pick **Barbell**, **Hex bar**, **Leg press** or **Dumbbells**, and **lb** or **kg**.
- Type a weight. − and + take one big plate off each side, or add one.
- It draws the load and says it: *Each side: 2 × 45 lb. Bar 45 lb. Total 225 lb (102 kg).*

| It does this | Because |
| --- | --- |
| Names the same plates a workout card does | Both use one rule (`platesFrom`), so they cannot disagree about 185 |
| Says "the closest is 140 lb" for 138 | A weight the plates cannot make is rounded to the nearest one, out loud; a tie goes down |
| Counts plates only on the leg press | The sled weighs something different on every machine |
| Converts when you flip lb ↔ kg | "The program says 225 lb — what is that in these plates?" (102.5 kg: two 20s and a 1.25 a side) |
| Keeps each weight as typed | Converting in place drifts: 135 lb is closest to 60 kg, and 60 kg is closest to 130 lb |
| Uses 20 kg as the big kilo plate | Every kilo gym has 20s; not every one has 25s |
| Asks how heavy the hex bar is | 45 to 65 lb and rarely marked — the one bar nobody can assume |

**Drop the weight 20–30%.** Under the answer, three buttons name the lighter loads for a
burnout set — from 205 lb: *165 lb · 20% off*, *155 lb · 25% off*, *145 lb · 30% off*.
Tap one and the picture and the "each side" line change to that weight; **Back to 205
lb** returns. Each is rounded to something the plates can make, the same way as any
other weight.

**Barbell to dumbbells, and back.** On the Barbell tab, under the answer: *The same lift
with dumbbells: 90 lb in each hand* (for 225 lb: 83% of the bar, split in two, is 93.4, so
the pair at or just below). The Dumbbells tab goes the other way: type one dumbbell's
weight and it shows the barbell that matches, with its plates (50 lb in each hand: 120 lb).
It is the rule the "Change exercise" list uses (`DB_SHARE` in `core/swaps.mjs`), which
needs a logged weight to work from; with an empty log that list now says *No weight to
convert yet* on a bar-and-dumbbell twin instead of a bare "start light". The figure was
measured on the bench press, so it is called a starting point.

**The leg press takes plates.** It has a peg each side, so its cards — Leg press in the
8-week block's Lower B, and the leg press calf raises in Full, Fast, Extended workout 3 —
say what goes on each side, the way a bar is called: *45 + 25 + 5 each side = 150 lb of
plates*, not "Set the pin to 150". The number logged is the plates only, exactly what the
calculator's Leg press shows, and + / − move a plate on both sides (5 lb). In the code
that is `load: 'plate_machine', sides: 2`; a plate machine with a single horn (`sides`
left out) is still one pile of plates.

**A card's plate line follows its stepper.** Tap + on any workout card and the line is
worked out again for the weight now set (`app/load-line.js`, same `loadBreakdown` the
plan uses). It used to go on describing the old weight in the 8-week block, and drop to
a bare number in Full, Fast, Extended.

The gym profile behind the loading calls is still there (`core/equipment.mjs`): a 45 lb
bar, plates from 45 down to 2.5, dumbbells to 100, pin stacks in 5s. It is simply not a
form any more. The hex bar's weight chosen in the calculator is saved into it, so the
trap bar deadlift card uses the same number; anything set in the old card keeps working
and travels with an export. `selftest-equipment.mjs` pins the defaults.

## Still open (from the doc's own list)

- [ ] Exact profile wording into the prompt
- [ ] Back / hip / shoulder details — which side, what movements hurt
- [ ] Gym equipment list — the settings card is gone; the app assumes a standard gym and
      asks only for the hex bar's weight. Known so far: the leg press is plate-loaded.
      The pin machines are not in the plate calculator
- [ ] Book PT with a new provider and fold their exercises into Wednesday

## Not medical advice

Your PT's guidance overrides this app. Pain 6+, sharp, radiating, numbness or tingling
means stop and get it checked — the app will say so, but it cannot examine you.
