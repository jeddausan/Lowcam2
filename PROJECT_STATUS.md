# Project status

**Playable, first version.** Two browsers were tested in one match through the host.

## Checked automatically
- Unit, integration and server tests, including full bot matches on every map
- Browser tests in Chromium: every menu, saved settings, shooting range, a match to its results, two browsers in one
  match by invite link, two-finger touch control. Any console error fails them
- Server: 12 players on the largest map take under 1 ms of the 33 ms available per tick (mean), about 28 kB/s per player

- Phone-hosted match between two browser pages, with the real QR scanner on a simulated camera, and offline start

- Joining with a match code: automated against a stand-in service, and by hand through the real one with 90-130 ms added delay each way

- Lighting and picture: bounced sunlight in the bake, new sky and sun per map, outline light on people, sharpening, colour grade and glow on every quality. Phones render at up to 1.35 times the screen's CSS size (was 0.85) and fall back by themselves. Same size in software rendering: 97 ms before, 139 ms now; lowest step 41 ms before, 50 ms now.
- Rendering: static props and walls share one mesh per texture and area, shadows refresh every 2nd or 3rd frame below High. Draw calls in the same view: 434 to 140 (Industrial) and 453 to 167 (Abandoned), same picture
- Costumes: kept in the profile and worn in a match (browser test), all on one skeleton in the model file, older pages without the field still join (unit tests). Four soldiers in view: 92 to 53 draw calls, about 3800 to 7400 triangles each, same frame time within a few percent without a graphics card
- Slide: trigger, cooldown, stamina, low ceilings, jumping and shooting out of it (unit tests); by touch during a sprint (browser test)
- Joining by code starts a second attempt when the first connection leads nowhere (browser test)

## Not checked yet
- **One failed join on GitHub**: after the lighting update the rejoin test once saw no guest within 25 s. 24 repeats here all worked, the cause is not proven. Failed browser tests now keep their screenshots
- **Tilt aiming on a real phone**: only the maths is tested
- **Two really different networks** (Wi-Fi to mobile data): the test machine has no such second network
- **Phone hosting on real phones**: camera scanning, Wi-Fi behaviour, and whether a phone is fast enough to host
- **Real devices.** Everything ran in Chromium on a machine without a graphics card. Frame rate, heat and feel on
  real computers and phones are unknown
- Safari and Firefox
- A real Wi-Fi with several devices; the two test browsers ran on the host itself
- Sound by ear, a real gamepad, the Docker image

## Known limits
- Headshots and body shots use capsules, not the exact model
- "Late packets" replaces packet loss in the network display, because WebSocket repeats lost data
- Bots often settle a Search and Destroy round by fighting; roughly one round in three sees the charge planted (70 of 200 measured)
- First visit downloads about 13 MB and lights the map, later visits use stored light

## Next
1. Play on real devices and tune recoil, sensitivity and quality presets
2. Judge the recorded sounds and their balance by ear
3. KTX2 textures
