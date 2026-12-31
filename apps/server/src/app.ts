import { existsSync } from 'node:fs'
import type { Socket } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { matchMaker, Server } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { initNav, initPhysics, type LobbyEntry } from '@lowcam/shared'
import express from 'express'
import { config } from './networking/config'
import { MatchRoom } from './rooms/MatchRoom'
import { isLanAddress, lanAddresses } from './security/lan'

const WEB = join(fileURLToPath(new URL('.', import.meta.url)), '../../web/dist')

export const startServer = async (port: number) => {
  await initPhysics()
  await initNav()
  const transport = new WebSocketTransport({ maxPayload: 16 * 1024, pingInterval: 3000, pingMaxRetries: 3 })
  // Judged by the real socket address: the address Colyseus reports comes from headers anyone can set.
  transport.server!.on('connection', (socket: Socket) => { if (config.LAN_ONLY && !isLanAddress(socket.remoteAddress)) socket.destroy() })
  const server = new Server({
    greet: false,
    transport,
    express: (app) => {
      app.get('/api/host', (_req, res) => void res.json({ lowcam: true, addresses: lanAddresses(), port, maxPlayers: config.MAX_PLAYERS }))
      app.get('/api/matches', async (_req, res) => {
        const rooms = await matchMaker.query({ name: 'match' })
        const all = rooms.map((r) => ({ roomId: r.roomId, players: r.clients, max: r.maxClients, ...(r.metadata as Omit<LobbyEntry, 'roomId' | 'players' | 'max'> & { open: boolean }) }))
        res.json(all.filter((r) => r.open).map(({ open: _open, ...r }) => r satisfies LobbyEntry))
      })
      // Private rooms are not listed; whoever knows the code may look one up.
      app.get('/api/code/:code', async (req, res) => {
        const code = String(req.params.code).toUpperCase()
        const r = (await matchMaker.query({ name: 'match' })).find((q) => (q.metadata as { code?: string } | undefined)?.code === code)
        if (r) res.json({ roomId: r.roomId })
        else res.status(404).json({ error: 'No match with this code.' })
      })
      if (existsSync(WEB)) app.use(express.static(WEB, { maxAge: '1h', setHeaders: (res, p) => { if (p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache') } }))
      else app.get('/', (_req, res) => void res.send('Client not built yet. Run "npm run build".'))
    },
  })
  server.define('match', MatchRoom)
  await server.listen(port)
  return server
}
