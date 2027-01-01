# LOWCAM architecture

## Shape of the system

```
 host computer on the Wi-Fi                      any phone / laptop on the same Wi-Fi
┌───────────────────────────────┐               ┌──────────────────────────────────┐
│ apps/server (Node)            │  HTTP: page   │ apps/web (browser)               │
│  · serves the built client    │ ────────────▶ │  · Three.js renderer             │
│  · Colyseus rooms             │  WebSocket    │  · React menus and HUD           │
│  · Match (packages/shared)    │ ◀──────────▶  │  · prediction (packages/shared)  │
└───────────────────────────────┘               └──────────────────────────────────┘
```

**Same-Wi-Fi only.** This is a product decision made by the project owner. There is no
cloud server, no public matchmaking and no account database. One computer runs the host;
the server refuses non-private source addresses (`apps/server/src/security`).

| Original brief | Now | Why |
| --- | --- | --- |
| Public matchmaking, regions | List of open matches on the host + room codes | Everyone is on one network |
| PostgreSQL, Prisma, accounts | Profile and statistics in IndexedDB on each device | Nothing central to log in to |
| Cloudflare/Vercel + game host | One `npm run host` process (or Docker) | Same reason |

## One simulation, three users

`packages/shared` contains the entire game simulation with no DOM, Three.js or network code:

1. **Server** – `MatchRoom` feeds client commands into a `Match` and sends out snapshots.
2. **Offline** – `LocalSession` runs the very same `Match` inside the browser, for training and bot games.
3. **Prediction** – the client runs `stepPlayer` (movement *and* weapon handling) on its own commands.

There is therefore no "offline version" of a rule that could drift from the server version.

## Networking

- The client creates 60 commands per second (buttons, move axes, view angles). It never sends
  positions, hits, ammunition or scores.
- The server ticks at 30 Hz, consumes commands against a **time budget** (more than 60 per second
  gains nothing) and replies with one snapshot per tick, per client.
- **Reconciliation:** a snapshot carries the full state of the receiving player and the last
  command applied. The client rewinds to it and replays newer commands.
- **Interpolation:** other players are drawn ~100 ms in the past.
- **Lag compensation:** each command says which server time the shooter was looking at. The
  server clamps it to 400 ms and rewinds hitboxes to that time from its own history.
- **Interest management:** enemies that are neither near nor possibly visible are left out of the
  snapshot, which saves bandwidth and starves wallhacks.
- Validation: Zod/number-range checks on every message, a message rate limit, and reconnection
  tokens (Colyseus) with a 20 s grace period.

## Phones without a computer

`shared/simulation/lobby.ts` (`MatchHost`) owns lobby, validation and the match clock. Two carriers use it:

| Host | Carrier | Joining |
| --- | --- | --- |
| Computer | `MatchRoom`, Colyseus over WebSocket | Address or QR code |
| Phone | `web/networking/phone.ts`, WebRTC data channels | Match code, or two QR codes without internet |

Two browsers must exchange a few hundred bytes before they can connect directly:

- **Match code** (`rendezvous.ts`): both open the Supabase Realtime channel named after the code. The guest says *hi*,
  the host answers with an offer for that guest, the guest replies, and the channel is no longer needed. Nothing is
  stored and no table is involved. STUN servers (Google, Cloudflare) tell each device its public address.
- **QR codes** (`signal.ts`): the same offer and reply on two screens. Local addresses only, no server at all.

**Public matches** (`directory.ts`) use one more channel that all public hosts and everyone on the Quick match screen
share. A browser asks *who*, hosts answer with one line about their match, and entries vanish 25 seconds after their host
falls silent. One question serves everybody and hosts answer at most every two seconds, which keeps the traffic low. Each
message still reaches everyone on the channel, so several dozen people at once would reach the limits of the free plan;
a table or a small function would be the next step. Anyone can write there, so entries are checked field by field and may
be fake: joining one then simply fails.

In both cases the session description is rebuilt from checked fields, never taken as it comes. Limits and trust:

- There is no TURN relay. If both networks hide their devices too well (some mobile networks, company Wi-Fi), no direct
  connection is possible and the guest is told so.
- Directly connected players can see each other's IP address, as in any peer-to-peer game.
- A guest who joined by code holds a random 128-bit key, sent only to the host over the encrypted connection. If the
  connection drops, the guest dials the code again and the key gives back seat, team and score for two minutes. The body
  leaves the match after four seconds (`AWAY_SECONDS`) without costing a death. Leaving on purpose sends `quit`.
- Whoever knows the code can join. The hosting player is trusted by the others.
- `VITE_RENDEZVOUS_URL` and `VITE_RENDEZVOUS_KEY` point a build to another Realtime project. The key in the source is a
  publishable browser key; secret keys must never go there.

## Key modules

| Module | Responsibility |
| --- | --- |
| `shared/world` | Rapier world, doors, glass, raycasts, navmesh |
| `shared/maps` | `MapBuilder` and the maps as data |
| `shared/simulation` | `stepPlayer`, weapon state machine, hitboxes, `Match`, mode rules |
| `shared/ai` | Perception and the bot state machine |
| `web/rendering` | Renderer, bodycam post-process, light baker, materials |
| `web/environment` | Turns a `MapDef` into merged, chunked, instanced geometry |
| `web/gameplay` | `Game`: prediction, interpolation, effects, frame loop |

Physics: Rapier drives the character controller, all raycasts and cosmetic debris. Player hitboxes
are analytic capsules, because rewinding them through time is then a pure function.
