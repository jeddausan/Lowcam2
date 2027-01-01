# LOWCAM gameplay design

**Pillars:** the camera is worn, not floated; the gun points where it points; information is scarce;
fights are short.

- **Bodycam aim.** Bullets go where the *weapon* points. The camera is strapped to the chest and
  follows a little later, so the gun leads the picture in a turn. No crosshair by default
  (optional in settings, on by default for touch).
- **Damage.** 100 health. After 6 s without damage it recovers up to 60 (not in Search and Destroy). Rifles need 3 torso hits up close, 1 to the head.
  Medkits and ammunition boxes are placed on maps.
- **Movement.** Walk 3.1, run 4.4, sprint 6.0, crouch 1.9, prone 0.8 m/s with acceleration,
  stamina, leaning (Q/E) and stance changes that take time.
- **Slide.** Crouch during a sprint: 22% faster at the start, 0.85 s, about 4 m, body 1.05 m high. Costs 15% stamina and
  needs 0.7 s before the next one, so repeating it is no faster than sprinting. Shooting, aiming and jumping out of it work.
  Bots slide the last metres into cover.
- **Reloads.** Magazine based. A tactical reload keeps the chambered round (+1); an empty reload is
  longer because the action has to be worked. The shotgun loads shell by shell and can be interrupted.
- **Attachments trade.** Every attachment gives something and costs something.
- **Costumes.** Rifleman, Scout and Contractor from the start, Breacher at level 4, Hazard at 8, Marksman at 12. Looks only:
  every costume has the same hit shape. In team modes the clothes take the colour of the team.
- **Progression is cosmetic.** Levels unlock weapon finishes and uniforms, never power.

## Modes

| Mode | Rules |
| --- | --- |
| Team Deathmatch | Two teams, respawn 4 s, first to the score limit or best at time |
| Free For All | Individual kills, respawn 3 s |
| Search and Destroy | One life per round. Attackers plant at A or B (3.5 s), 40 s fuse, defuse 5 s. Sides swap at half time |
| Training | Shooting range: static, moving and pop-up targets, live accuracy |

Any mode can be filled with bots, online or offline.
