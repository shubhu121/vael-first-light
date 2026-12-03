# SPEC

GOAL:    The viewer feels they have stepped into the painting and wants to play the world it came from.
OUTPUT:  HyperFrames 0.10.10, 1920 x 1080, 30 fps, H.264 MP4 with AAC stereo.
TIME:    41.8 s x 30 = 1254 frames. Music: one generated bed, about 65-72 BPM before a 6% slow-down to fit the
         cut. No cuts on beats: the picture follows the bed's four sections (quiet 0-13.7 s, build 13.7-22.2 s,
         full 22.2-35.9 s, resolve 35.9-41.8 s).
LOOK:    Ground: the painting itself (assets/vael-art.jpg, 5472 x 3072) and the live world it was painted from.
         Ink #eaf7f4; teal #86e6d6 (the HUD and the words FIRST LIGHT); one accent, amber #ffcb7d (the rule on
         the end card, the scan marks in the HUD). Display: Inter 900, 96 px, tracking 0.42em. Body: Inter 700
         30 px, Inter 400 40 px, Inter 400 28 px. Medium: the game's own renderer (three.js r187, ACES tone map,
         selective bloom 0.26-0.50, 34% vignette, 1.2% grain). End card scrim: radial #04141a, 86% at the centre
         to 20% at the edge.
OBJECTS: The lantern bulbs (emissive spheres on thin stems; they bloom at night). The ringed planet. The survey
         pulse ring and its beacons. The game's HUD (compass tape, survey pips, reticle, discovery card). The
         overlook boulders.
MOTION:  Painting push-in 1.00 -> 1.15 over 96 frames, sine.inOut, around the lantern cluster (65%, 84.5%).
         Dissolves: 10 frames in, 15 frames out, power1.inOut. Camera: cubic Hermite through 14 keys, zero
         velocity at the three holds. HUD: 12-frame fade in at 5.6 s, 21-frame fade out at 29.4 s. End card:
         scrim 27 frames power2.inOut; the name wipes in over 21 frames power3.out; lines blur in over 6-7
         frames; the rule draws over 15 frames; nothing moves after it lands.
SHOTS:   1. 0-96 (0.0-3.2 s) - the painting, full frame, pushing in toward its lanterns. Reads: the painting,
            its lanterns and its planet. Sound: the bed's quiet opening, a swell that crests at 3.4 s.
            Hands off: the dissolve.
         2. 96-106 (3.2-3.54 s) - the world fades in over the painting; lanterns and planet stay in place.
         3. 106-138 (3.54-4.6 s) - the overlook, held: the painting's composition, alive. Hands off: the push.
         4. 138-222 (4.6-7.4 s) - over the boulder to the lanterns; the HUD fades in at 5.6 s.
         5. 222-348 (7.4-11.6 s) - the scan: lock at 7.5 s, scan 7.8-9.3 s, "Lantern Bulb - Catalogued", the
            discovery card 9.3-12.5 s. Sound: a short whoosh on the pulse that follows.
         6. 348-450 (11.6-15.0 s) - the survey pulse at 12.8 s; the camera rises and turns north; beacons stand
            over the valley; the planet enters.
         7. 450-690 (15.0-23.0 s) - the glide down the stream; night falls 17.5-23.5 s. Sound: the bed builds.
         8. 690-780 (23.0-26.0 s) - out over the lake shore. Sound: the bed opens into its full section.
         9. 780-1026 (26.0-34.2 s) - up over the lake under the planet, then back to the overlook.
         10. 1020-1035 (34.0-34.5 s) - the world fades out; the painting is underneath, in the same view.
         11. 1035-1095 (34.5-36.5 s) - the painting pulls back to the whole picture.
         12. 1068-1254 (35.6-41.8 s) - end card: VAEL / FIRST LIGHT / Step into the picture / Play the game.
            Sound: a bass impact as the name lands; the bed resolves and ends with the film.
BANNED:  The defaults in references/spec.md, plus: no voiceover, no captions; no invented UI; type only on the
         end card; no logo in a corner; the HUD is the game's own, at its own scale.
QA:      0.3 s - the painting, full frame, not black. 3.4 s - the dissolve, lanterns and planet in place.
         4.0 s - the opening view: lantern heads at 65% / 85%, planet at 70% / 12%. 9.6 s - the scan label over
         dark ground, the card legible. 13.0 s - the pulse ring visible. 20.9 s - night, beacons standing.
         31 s - no beacons. 34.2 s - the closing view. 41.5 s - the end card over the painting.
