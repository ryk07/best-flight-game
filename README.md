# Ridge Runner — Merpati Island

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/ryk07/best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/ryk07/best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Fly Merpati-9, a little prop plane, over Merpati Island — a living island with a coastline, two peaks, a canyon gorge, a lake, a harbour city and the airfield at Merpati Field. Thread the rings, mind your fuel, and put her down gently on runway 09.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network: `game/` is plain static files (HTML + ES modules, no library), and the game runs offline in a desktop browser.

## How to play

- **Fly** — Arrow keys / WASD (Up climbs, Down descends, Left/Right roll), or hold the left mouse button and steer like a stick.
- **Throttle** — Shift up, Ctrl down (E/Q work too). **Flaps** — F. **Brake** — B.
- **Camera** — C toggles chase / cockpit. **Pause** — P / Esc. **Restart** — R. **Mute** — M.
- **Missions** — 1 / 2 / 3, or click a card on the title screen.

## The three missions

- **1 · Ring Run** — 12 rings on an island tour: off runway 09, over the lake, around both peaks and home. +250 a ring, +time bonus under 4:00.
- **2 · Canyon Slalom** — 11 gates down the gorge at 90–160 m, low-pass bonus under 150 m. Clip a wall and the sortie is over.
- **3 · Precision Landing** — start on downwind at 300 m, fly the pattern and land on runway 09 inside the touchdown zone. Scored on centreline, sink rate and speed.

## The flight model

Lift needs speed (stall below ~30 m/s, with buffet warning and nose drop), banks turn the nose, climbing bleeds speed, fuel burns with throttle (empty means gliding home), and the ground is unforgiving: ditch in the sea, clip a ridge, or arrive hard and the sortie is lost. A good landing is scored on the zone, the centreline, the sink rate and the speed.

## What you see

- A pseudo-3D island rendered from a real heightfield: sea, beaches, forest, rock, snow-capped peaks, the harbour city with its tower, and the runway with threshold bars and centreline.
- A live HUD: airspeed and altitude tapes, compass strip, attitude indicator, throttle and fuel, G-meter, a mission panel with the next-ring arrow and distance, and a minimap of the island.
- A cockpit view with a lit six-pack (attitude, airspeed, altitude, heading, vertical speed), throttle and fuel gauges, and a stick indicator.
- Synthesised engine and wind sound (WebAudio, no audio files).

## Files

- `game/index.html` — the page; `game/src/` is split by job: `config.js` (tuning, palette, missions), `terrain.js` (heightfield, city, clouds), `flight.js` (flight model, rings, landings), `render.js` (pseudo-3D world, aircraft), `hud.js` (tapes, cockpit, minimap, screens), `input.js` (keyboard + mouse), `sound.js` (synth audio), `shots.js` (deterministic screenshot scenes + autopilot), `main.js` (loop and screens), `random.js` (seeded RNG).
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.
- `serve.ts` — a tiny static server for local play.
- `shots.json` — the four screenshot scenes (`?shot=start|play|land|end`).
- `screenshots/` — real renders of the game's own code, taken in desktop Chrome.

## Verification

The flight model and all three missions were flown headlessly in Node (see the autopilot in `game/src/shots.js`): Ring Run 12/12 in 171 s (score 3,343), Canyon Slalom 11/11 in 86 s (score 4,569), Precision Landing +1,100 ("in the zone · on the centreline · firm but fine"). The four screenshots are real renders of the game running in Chrome.

---

<sub>Entered on [make.fun](https://make.fun/?ref=10mpjz35&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
