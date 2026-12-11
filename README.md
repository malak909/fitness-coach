# Tony's Fitness Coach

A local web app for the 8-week block in *Tony's Fitness Coach — Prompt & Training Plan*.
It runs the parts the doc can only describe: it does the plate math, applies the
progression rules and names which one fired, gates the return-to-run progression on
next-morning pain, and scores the seven week-8 goals from the logs.

**No npm packages.** Storage is SQLite via `node:sqlite`, built into Node 22.

## Run it

Double-click **`start.cmd`**, or:

```
node server.mjs
```

It prints two URLs:

```
On this PC:    http://localhost:4178
On your phone: http://192.168.x.x:4178
```

The phone URL works on the same Wi-Fi. The first time, Windows Firewall will ask —
allow it on private networks. `Ctrl+C` stops the server; your data stays in
`data/coach.db`.

### Node

`start.cmd` looks for Node on your PATH, then in a few known locations. You don't
currently have Node installed system-wide — it's finding the copy bundled with your
Logitech software at:

```
%LOCALAPPDATA%\Logi\LogiPluginService\PluginHosts\node22\node\node.exe
```

That works (v22.23.4, verified), but a Logitech update could move or remove it.
When you get a chance, install Node 22+ from <https://nodejs.org> and `start.cmd`
will prefer that instead. Nothing else needs to change.

## What it does

**Today** — the session for today's weekday, straight from the plan. Each lift shows
the loading call in the format the prompt specifies, nothing else:

```
145 lb -> each side: 45 + 5
35s -> one in each hand
pin 70
25 on the end
```

Log a set and it answers with the next set's weight, reps and rest — and makes
on-the-spot calls: bumps the weight if a set came in at RPE 6 at the top of the range,
backs off at RPE 9.5+, tells you to drop or swap at pain 4–5, and stops the movement
at 6+.

There's also a shorthand box that takes the line you'd say out loud:

```
squat 135x10 rpe 7 pain 1
```

**End session** applies the progression rules, saves each decision as next session's
prescription, and hands back tracker-ready Daily Log rows you can paste into the
Claude Project.

**Log** — cardio, daily check-in, and the week 1 / week 8 tests. After a run the app
chases you for next-morning pain, because the run gate can't advance without it.

**Review** — the seven-point weekly review: bottom line, lifts up/held/dropped with
the rule that fired, run volume vs. last week and next week's target, pain trend per
area, bodyweight and waist vs. the cut, progress to each week-8 goal, next week's plan
and one thing to fix. Arrows move between weeks.

**Goals** — the seven week-8 minimums scored live. Pain and attendance are marked
*blocking*: miss either and the verdict says the next block changes exercises, not
load, regardless of the other five. Export-all-data button dumps JSON.

**Plan** — the whole block as reference: schedule, every session, warm-up, cooldown,
run progression, tests, pain scale, and a copy button for the coach prompt.

## The rules it enforces

| Rule | Trigger | Action |
| --- | --- | --- |
| `GO UP` | all sets at top of range, RPE ≤8, clean form, pain ≤3 | +5 lb upper, +10 lb barbell lower, +5 lb other lower |
| `HOLD` | in range but not at top, or RPE 9 | same weight, add reps |
| `GO DOWN` | pain 4–5, form broke, or missed bottom of range twice running | −5–10% |
| `SWAP` | pain 4+ on the same movement two sessions running | change the movement |
| `STOP` | pain 6+ | stop that movement, get it checked — no coaching around it |
| `EARLY DELOAD` | sleep, energy or joint pain trending the wrong way across a week | pull the deload forward |

Week 8 holds every weight and cuts sets by ~40%, then retests.

The run gate advances one week only when every run that week came back at 3/10 or
below the next morning. Otherwise it repeats the week — and the app shows you how far
behind the calendar your running is.

## Files

| File | What's in it |
| --- | --- |
| `plan.mjs` | the whole 8-week block — sessions, exercises, rep ranges, run progression, tests, goals. **Edit here to change the program.** |
| `progression.mjs` | the rules engine, plate math, loading calls, shorthand parser |
| `review.mjs` | weekly review, goal scoring, run gate |
| `db.mjs` | SQLite schema and queries |
| `server.mjs` | HTTP server and JSON API |
| `public/` | the front end (no build step) |
| `coach-prompt.txt` | the coach prompt, verbatim, for the Claude Project |
| `selftest.mjs` | `node selftest.mjs` — checks the rules and plate math |
| `data/coach.db` | your data. Back this file up. |

## Still open (from the doc's own list)

The app can't fill these in for you:

- [ ] Exact profile wording into the prompt
- [ ] Back / hip / shoulder details — which side, what movements hurt
- [ ] Clay gym equipment list (safety bar, trap bar, landmine, cables) — this decides
      which `load` type each exercise uses in `plan.mjs`
- [ ] Book PT with a new provider and fold their exercises into Wednesday

One thing worth knowing: the trap bar is set to a 45 lb bar weight in `plan.mjs`.
Most trap bars are 45–60 lb. Weigh the one at Clay and change `barWeight` on
`trap_bar_dl` if it's different, or every deadlift call will be light.

## Not medical advice

Your PT's guidance overrides this app. Pain 6+, sharp, radiating, numbness or
tingling means stop and get it checked — the app will say so, but it can't examine you.
