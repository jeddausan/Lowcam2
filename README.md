# LOWCAM

A tactical first-person shooter seen through a body-worn camera. It runs in the browser on computers and
phones, and it is played **with people on the same Wi-Fi** or against bots.

![Industrial Complex](docs/media/industrial.webp)
![Forest Outpost](docs/media/forest.webp)

## Play on phones only

No computer is needed. Open the game's web page on each phone; after the first visit it also starts without internet.

- **Alone:** *Play* or *Training* run completely on the phone.
- **Together, from anywhere:** one player chooses *Multiplayer → Host on this phone → Open lobby* and shares the
  six-character match code, its QR code or the link. The others enter the code and press *Join*, from any Wi-Fi or
  mobile data. Up to 8 players.
- **Together, with anybody:** *Multiplayer → Quick match* lists public matches and joins without a code. A match is
  private unless its host switches on *Public match*.
- **Together, without internet:** on the same Wi-Fi or one phone's hotspot, *Add without internet* in the lobby and
  *Join without internet* on the other phone connect the two by scanning a code on each screen.

The page must come over `https`, see [publishing the page](docs/deployment/DEPLOYMENT.md#phones-only).
The touch layout comes as *2 thumbs* and *4 fingers*, and all fingers work at the same time.
Tap *Menu → Edit controls* during a match to move and resize the touch buttons.
Add it to the home screen for a full screen picture, which on iPhone is the only way to get one.

## Play with a computer as host

This gives the smoothest matches, up to 12 players and joining with a single scan. You need [Node.js](https://nodejs.org) 20.19 or newer on **one** computer.

```sh
npm install
npm run host
```

It prints two addresses:

```
On this computer:   http://localhost:2567
On the same Wi-Fi:  http://192.168.1.20:2567
```

Open the second one on every other device, or open **Multiplayer → New match** and let them scan the QR code.
Nothing has to be installed on the phones. If a device cannot connect, see
[docs/deployment/DEPLOYMENT.md](docs/deployment/DEPLOYMENT.md).

**Controls:** WASD move, mouse look, left fire, right aim, R reload, Shift sprint, C crouch (slides while sprinting), Z prone, Q/E lean,
F use, G grenade, T light, 1/2 or wheel switch, Tab scores. Everything can be changed in Settings. Phones get
touch controls whose buttons can be moved.

## What is in it

- Team Deathmatch, Free For All, Gun Game, Search and Destroy, a shooting range with a one-minute guide; five maps; up to 12 players with bots
- Seven weapons with attachments that give something and cost something
- Host-validated shooting with lag compensation, prediction, reconnection
- Every model and texture is made by scripts in this repository; most sounds are [free recordings](docs/assets/SOUND_CREDITS.md)

[FEATURE_CHECKLIST.md](FEATURE_CHECKLIST.md) lists what is done and what is not.

## Develop

| Command | |
| --- | --- |
| `npm run dev` | Client with hot reload (port 5173) and host |
| `npm run build` / `npm start` | Production build / run it |
| `npm test` | Unit, integration and server tests |
| `npm run test:e2e` | Browser tests (build first; `npx playwright install chromium` once) |
| `npm run test:perf` | Server tick benchmark |
| `npm run typecheck` / `npm run lint` | Static checks |

Start with [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).
