# 🌀 Gasing Battle

3D spinning-top arena fighter in the browser (Beyblade / gasing style).

## Features

- 6 tops with unique elements & skills
- **Spin** = health (×4 original baseline)
- Slash, dash, element skill, mythic **ultimate summons**
- Arena fruits / items with buffs
- Hard walls (bounce in); heavy hit can vault over for ring-out
- VS-style health bars on top; text/toasts at bottom
- Short KO pose before win/lose screen

## Controls

| Key | Action |
|-----|--------|
| **WASD** | Move |
| **Space** / Click | Spin slash |
| **Shift** | Dash |
| **C** / **V** | Element skill |
| **Q** / **E** / **F** | Ultimate summon |
| **R** | Rematch (after match) |

## Run

```bash
cd gasing-battle
npm install
npm run dev
```

Open http://localhost:5174/

## Assets

- Procedural tops: original (CC0)
- Summons & props: Poly Pizza / Quaternius (CC0 / CC-BY) — see `public/assets/CREDITS.md`

## Stack

Three.js + Vite
