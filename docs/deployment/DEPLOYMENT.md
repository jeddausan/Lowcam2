# Hosting LOWCAM

## Phones only

The game page is a set of static files. Any `https` web host can serve `apps/web/dist`. For GitHub Pages:
in the repository open **Settings → Pages → Source: GitHub Actions**; the *Publish page* workflow then publishes every
change of `main`. The page is public, but it only delivers files: matches run inside the hosting phone's browser, and
phones connect directly to each other within their Wi-Fi. No match data goes through the internet.

Good to know:

- `https` is required, because browsers only give the camera to secure pages.
- If the hosting phone locks its screen or leaves the page, the match stops for everyone until it is back. If it
  closes the page, the match is over.
- "Still no connection": the Wi-Fi may keep devices apart (guest networks often do). Use one phone's hotspot. Allowing
  the camera on the hosting phone also helps, because the browser then reveals its real local address to the others.
- A phone that loses the connection for more than 20 seconds has to be added again by scanning.

# With a computer

One computer runs the host. It serves the game page and runs the matches. There is no cloud part.

```sh
npm install      # once
npm run host     # build and start
npm start        # start again without building
```

## Settings

Set these as environment variables (see `.env.example`), for example `PORT=3000 npm start`.

| Variable | Default | |
| --- | --- | --- |
| `PORT` | 2567 | Port for page and matches |
| `LAN_ONLY` | 1 | Refuses connections from outside private address ranges |
| `MAX_PLAYERS` | 8 | Largest match, 2 to 12 |
| `LAN_ADDRESS` | detected | Address shown in invites. Needed with Docker |

## Docker

```sh
LAN_ADDRESS=192.168.1.20 docker compose up --build
```

A container cannot see the computer's Wi-Fi address, so it has to be given.

## When another device cannot connect

1. **Same network?** Guest Wi-Fi and mobile data are different networks.
2. **Firewall.** Windows asks on the first start: allow Node.js on *private* networks. On macOS allow incoming
   connections. On Linux with ufw: `sudo ufw allow 2567/tcp`.
3. **Router isolation.** "AP isolation" or "client isolation" stops devices from seeing each other. Hotel and
   school networks often have it on. A phone hotspot is an easy way around it.
4. **Address.** Use `http://`, not `https://`, and the port.
5. **VPN** on either device can hide the local network.

## Plain http

The page is served over http because a home computer has no certificate. Browsers switch some features off there:
the **gamepad** may not be available on other devices (it works on the host computer through `localhost`). Sound,
touch, full screen and pointer lock work.

## Security

Do not forward the port to the internet. The host is built for a home network: there are no accounts, and anyone
who can reach it can join. `LAN_ONLY=1` refuses public source addresses, but a port forward or tunnel can hide
them behind a private one.
