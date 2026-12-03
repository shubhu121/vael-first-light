# Review

## What was built

"Step into the picture": the painting opens the film, dissolves into the live game world with the lanterns and
the planet held in place, and the camera makes one continuous take - to the lanterns, up over the valley while
night falls, out over the lake, back to the overlook - before the painting returns under the end card.

The two storylines not built are in STORYLINES.md: "Field notes" (six scans cut on the beat) and
"One lantern, one night" (an endless zoom from one bulb's glow to the planet).

Creative calls:

- The footage is the real game: its engine draws the world as a function of film time, with the game's own HUD.
- The painting is the hook and the bookend. The opening and closing frames are the same view, composed like the
  painting: lantern heads at 65% / 85%, planet at 70% / 12%.
- The two dissolves are the film's device, so they are kept short (10 and 15 frames) and anchored on the lanterns.
- Music: one generated bed (the host's music tool, seven candidates). Every candidate had a female voice; the one
  used has a wordless vocal for its first 13 s, then orchestra. It was slowed 8.7% in two passes so that its last
  note reaches the end of the film (41.7 s), raised 1.5 dB and limited to -1 dBFS.
- Effects: three, each on a visible cause - a whoosh as the world appears, a whoosh on the survey pulse, a bass
  impact as the name lands.

## Problems found and fixed

- P0 - 4.6-15 s, the whole world: black frames in the first snapshot. The camera's aim was NaN (a helper called
  with a point where it expected three numbers). Fixed in game/src/filmPath.js; the path now refuses a
  non-finite key.
- P0 - 41.5 s to the end, end card: the painting disappeared under the end card, in snapshot and in render.
  Cause: the runtime hides the contents of a clip nested in a hidden clip, and the painting sat in an inner clip
  inside its scene. Fixed by removing the inner clip (compositions/art.html). Confirmed by a render of
  40-41.8 s and by frames at 41.5 s.
- P1 - 29.3 s to the end: survey beacons stayed visible after their life, depending on the previously rendered
  frame. Fixed by revealing before updating in game/src/film.js; confirmed by seeking out of order.
- P1 - 12.8-13.3 s: the camera passed through a coral on the rise. Rerouted around it.
- P1 - 9.3-12.5 s: the scan label sat on a glowing bulb (1.4:1). The scan is framed with the bulbs above the
  reticle, so the label reads over dark ground.
- P1 - the survey pulse: no beacons near the camera's own route, so none passes through the lens.
- P2 - the opening camera sat low enough that the lanterns were hidden by a boulder; lifted 0.91 m.

## Measured, looked at, not checked

Measured: `check` passes with no errors (three warnings kept below). The camera path's clearance from ground,
rocks and plants every 0.2-0.4 s. Beacon state under out-of-order seeks. Sound placement in film time (whoosh
peaks at 3.43 s and 12.83 s, impact at 36.93 s). The final file: see "Final file" below.

Looked at: 24 frames across the film, the five review sheets, both dissolves frame by frame.

Not checked: nobody heard the sound; it was measured and described by an audio model. The motion between the
sampled frames was not watched at speed.

## Final file

`renders/vael-first-light.mp4`: H.264 1920 x 1080, 30 fps, 1254 frames, 41.8 s; AAC 48 kHz stereo; 130 MB.
Sound: -16.0 LUFS integrated, true peak -1.3 dBTP, no clipping; 0.6 s of silence at the head, 0.5 s at the tail.
Frames pulled from the file at 0.5, 3.4, 4.0, 9.6, 13.0, 20.9, 31, 34.2, 36.5 and 41.7 s match the snapshots, and
the painting is still under the end card at 41.7 s.

## Weakest moment

The opening dissolve (3.2-3.54 s): the painting's planet is about 15% larger than the live one at that moment
(the painting is pushed in 1.15x), so for a few frames the two planets show as one soft double image. With more
time I would bring the live planet to the pushed-in size with a slightly longer lens for the first frame.

## Warnings kept on purpose

- Contrast 4.37:1 on one compass label (needs 4.5:1). The HUD is the game's real interface; its colours are the
  game's.
- The discovery card's body text (36 words) is on screen 3.2 s. It is the game's codex text; the viewer is meant
  to read the heading and the species name.
- 18 HUD texts are under the 28 px phone floor. The HUD is shown at the game's own scale (1.4x in the film);
  the film's own words are all 28 px or larger.
