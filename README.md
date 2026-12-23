# 🏮 Lantern Loop Grand Prix

An original kart racer that plays offline in a desktop browser.
Eight karts, three laps around a lantern-lit festival circuit, one smug trophy.

Built for the make.fun kart racer competition:
https://make.fun/bounty/best-kart-racer-game-20261222-1600

## Play

Open `game/index.html` in Chrome — no server, no network, no build step.

- **↑ / W** accelerate · **← → / A D** steer · **↓ / S** brake & reverse
- **Shift** drift — hold a slide to charge a boost, release to fire it
- **Space** use your item · **Mouse hold** drive toward the cursor
- **P** pause · **H** help · **M** mute · **R** restart

## The race

- A hand-built spline circuit with a starting grid, checkered finish,
  teal-and-cream curbs, a pond, festival tents and a grandstand
- 7 AI rivals (Momo, Pip, Suki, Bram, Noor, Tiko, Vera) who take their own
  lines, brake for bends, dodge ink, and use items back at you
- Item lanterns on the track give a 🔥 Lantern Boost, 🫧 Bubble Shield,
  🖋 Ink Slick to drop behind you, or a 🧨 homing Firecracker —
  trailing racers draw better items
- Golden lanterns on the racing line add a little permanent zip
- Slipstream drafting behind rivals, wrong-way warnings, and drift physics with skid marks and smoke, off-road slowdown, kart-to-kart
  bumps, rocket starts, live standings, minimap, lap/best-lap timing,
  three difficulties, a podium ceremony, and fully synthesized WebAudio
  engine, music and effects — no audio or image files at all

## Layout

- `game/index.html` + `game/style.css` — page shell, HUD, menus, podium
- `game/src/main.js` — the whole game: track spline, pre-rendered scenery,
  physics, AI, items, particles, rendering, sound
- `main.ts` — make.fun entry: copies `game/` + `screenshots/` out and writes
  `dossier.json` via the vendored library in `vendor/`

MIT licensed.
