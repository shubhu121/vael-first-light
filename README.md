# Vael — First Light

An alien exoplanet art piece, a first-person exploration game built from it, and a short film
made with the game's own engine.

## What is here

| Path | What it is |
| --- | --- |
| `alien-exoplanet-4k.jpg` | The art piece: a 5472×3072 landscape of an alien exoplanet. |
| `image-request.json` | The prompt and settings the art piece was generated from. |
| `game/` | "Vael — First Light", a three.js xenobotany survey. Source in `game/src`, single-file build in `game/dist/vael.html`. See `game/README.md`. |
| `film/` | A HyperFrames project that renders the film "Step into the picture". Rendered file: `film/renders/vael-first-light.mp4`. |

## Play the game

Open `game/dist/vael.html` in Chrome or Edge. It is one self-contained file and needs no server.
For development:

```
cd game
npm install
npm run dev      # http://localhost:5173/
```

## Work on the film

```
cd film
npx --yes hyperframes@0.10.10 preview
npx --yes hyperframes@0.10.10 check
npx --yes hyperframes@0.10.10 render
```

`film/SPEC.md` describes the structure and timings, `film/REVIEW.md` the check results and the
warnings that were kept on purpose, and `film/STORYLINES.md` the three storylines considered.

The film footage is the game engine drawn frame by frame, with the game's own HUD.
`node game/build-film.mjs` rebuilds `film/compositions/world.html`, `film/assets/vael-film.min.js`
and `film/assets/vael-art.jpg` from the game source.

## Assets

- `film/assets/bgm/vael-bed.mp3` is a music bed generated with an AI music tool.
- `film/assets/sfx/*.mp3` come from the HyperFrames sound-effect library.
- Everything else in the 3D world is generated in code at load time; there are no model, texture
  or audio files in the game.

## Notes

- The rendered film is 136,533,758 bytes, over GitHub's 100 MB per-file limit, so `*.mp4` is
  stored with Git LFS. Install Git LFS before cloning to get the real file; without it the clone
  holds a small pointer file instead.
- `game/node_modules` and the HyperFrames caches (`film/.hyperframes`, `film/.thumbnails`,
  `film/.waveform-cache`) are not tracked.
