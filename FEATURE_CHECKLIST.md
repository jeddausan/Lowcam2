# Feature checklist

`[x]` works and was checked, `[~]` partly, `[ ]` not done. "Dropped" follows from the decision to play on the same Wi-Fi only.

## Player
- [x] Walk, run, sprint, crouch, prone, jump, lean, slide, stamina, acceleration, air control
- [x] Soldiers: slide, fall, hard landing, steps when turning on the spot, leaning into starts, stops and curves
- [x] Walk, jog, run, sprint and crouched walk with feet fixed to the ground, one shared step clock, footstep sounds from the same clock
- [x] Six costumes with camouflage and contact shadows, chosen in the loadout with a moving 3D preview
- [x] Own weapon trails behind every change of speed and tips when sliding, jumping, landing and crouching
- [x] Bodycam: lens, sway, inertia, roll, shake, blur, colour fringe, grain, compression, exposure, vignette, each adjustable
- [x] Keyboard, mouse, rebinding; touch with movable buttons
- [~] Gamepad: written, never tried with a real one

## Weapons
- [x] 7 weapons in 6 classes: ammunition, tactical and empty reload, shell-by-shell loading, recoil, spread, range
- [x] Attachments with trade-offs; finishes
- [x] Muzzle flash, casings, tracers, impacts per surface, grenade
- [ ] Simulated bullet flight (rifles and snipers are hitscan)

## Multiplayer (same Wi-Fi)
- [x] Host, list of open matches, codes, QR invite, lobby with teams and ready
- [x] Host decides movement, hits, damage, ammunition, score; lag compensation; interest management
- [x] Touch buttons can be moved and resized during a match, over the running game (*Menu → Edit controls*)
- [x] Touch presets for 2 thumbs, 4 fingers and small hands; all fingers work at once; tapping the score opens the table
- [x] Joining from any network with a six-character match code, link or QR code
- [x] Quick match: list of public matches, private by default
- [x] The host can remove a player, in the lobby and during a match
- [x] Automatic rejoin after a dropped connection, and after closing the page, with the same seat and score (match code only, two minutes)
- [ ] Another player takes over when the host leaves
- [x] Mini map and full map: walls, team-mates, objectives, opponents who fire without a suppressor
- [x] Kill messages with points, assists, quick kills and streaks
- [x] Partial recovery of health (not in Search and Destroy)
- [x] Presses shorter than one drawn frame still count
- [x] Touch aim help (adjustable) and tilt aiming
- [ ] Relay (TURN) for networks that block direct connections
- [x] Phones only: one phone hosts up to 8, joining by scanning two codes; works offline after the first visit
- [ ] Rejoining a phone-hosted match without scanning again; handing the match to another phone
- [x] Message validation, rate limits, 20 s reconnection
- [ ] Dropped: public matchmaking, regions, cloud hosting, accounts, PostgreSQL

## Modes and bots
- [x] Team Deathmatch, Free For All, Gun Game, Search and Destroy, shooting range, private matches
- [x] Bots: sight, hearing, memory, cover, call-outs, objectives, navigation, doors; three skill levels

## World
- [x] Five combat maps and the range; doors, breaking glass, light switches, pick-ups
- [x] Baked light with bounced sunlight, sun shadows, fog that glows towards the sun, lamp halos and cones, rain
- [x] Two picture styles: Clear (sharp, graded, default) and Bodycam (worn recorder), in Settings, Graphics
- [x] Bodies fall by physics: pushed by the hit, stopped by floors, walls and stairs; the weapon drops
- [x] Replay of the kill through the opponent's eyes, can be skipped or switched off
- [x] Guide for new players on the range: look, walk, slide, aim, reload, grenade, plant
- [x] Bots share out the sites, follow a team-mate, go around, guard the charge and line up grenades
- [ ] Elevators

## Sound
- [x] Positional, distance, muffling behind walls, reverb zones, five volume controls
- [x] Recorded guns, reloads, footsteps, casings, doors and surroundings; five recordings per floor, never the same twice in a row
- [~] Concrete and wood hits, interface and bomb sounds are synthesised. The mix was set by measuring, not by ear

## Interface
- [x] Menu, lobby, loadout, settings, profile, statistics, credits, HUD, death, results
- [x] Levels, cosmetic unlocks, achievements, kept in the browser
- [ ] Moving a profile to another device

## Performance
- [x] Quality presets, adaptive resolution, instancing, merged chunks, distance models, pooled effects
- [ ] GPU texture compression (KTX2)
- [ ] Frame rate measured on real graphics hardware
