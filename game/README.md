# Vael — First Light

A first-person xenobotany survey set inside the alien exoplanet art piece. You walk the valley
from the picture, scan its eight plant species, and return to the overlook to record the vista.

## Play

Open `dist/vael.html` in Chrome or Edge (double-click it). It is one self-contained file and
needs no server or internet connection.

If your browser blocks local files, serve it instead:

```
npm start
```

then open http://localhost:5173/.

## Controls

| Key | Action |
| --- | --- |
| W A S D | Walk |
| Mouse | Look |
| Shift | Sprint |
| Space | Jump |
| E or left click (hold) | Scan the plant under the reticle |
| Q | Survey pulse: marks nearby uncatalogued species for a while |
| T (hold) | Let time pass (dusk to night and back) |
| Tab | Field codex: species entries and habitat hints |
| H | Hide the HUD |
| P | Save a screenshot |
| F3 | Renderer diagnostics |
| Esc | Pause, settings |

The game captures the mouse when you start. If a browser refuses that, drag to look around,
hold E to scan, and Esc pauses and resumes.

## The game

- Catalogue all eight species. Each needs one scan; any plant of that species will do.
- The codex gives a habitat hint for every species you have not found yet.
- Lumen motes are optional collectibles scattered through the valley.
- When the survey is complete, return to the overlook and hold E to record the vista.
- Dusk turns to night on its own over a few minutes; at night the plants glow.

## Graphics settings

The pause menu has Low, Medium, High and Ultra presets, plus sensitivity, field of view and
volume. The game also lowers its render resolution by itself when the frame rate drops, and
raises it again when there is headroom.

## Development

```
npm install
npm run dev     # http://localhost:5173/ with unbundled ES modules
npm run build   # writes dist/vael.html
```

Source layout:

- `src/world` — terrain, sky and gas giant, water, time of day, scene assembly
- `src/assets` — procedural textures, plant and rock models, materials, placement
- `src/systems` — render pipeline, lighting, effects, audio
- `src/game` — species data and the scanner
- `src/ui` — HUD, codex, pause menu, title and ending screens
- `assets/vael-title.jpg` — the art piece, used as the title screen and the closing vista

Everything in the 3D world is generated in code at load time. There are no model, texture or
audio files.

Built with [three.js](https://threejs.org/) (MIT licence).
