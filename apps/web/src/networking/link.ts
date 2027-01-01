import type { Room } from '@colyseus/sdk'
import type { LinkState } from './session'

/** A message channel to whoever runs the match. */
export interface Link {
  readonly id: string
  send(type: string, data: unknown): void
  /** Messages that arrive before their handler is set are kept. */
  on(type: string, fn: (data: unknown) => void): void
  onState: ((s: LinkState, why?: string) => void) | null
  close(): void
}

export abstract class BaseLink implements Link {
  onState: ((s: LinkState, why?: string) => void) | null = null
  private readonly handlers = new Map<string, (d: unknown) => void>()
  private waiting: [string, unknown][] = []
  constructor(public id: string) {}
  abstract send(type: string, data: unknown): void
  abstract close(): void
  on(type: string, fn: (d: unknown) => void) {
    this.handlers.set(type, fn)
    const mine = this.waiting.filter((w) => w[0] === type)
    this.waiting = this.waiting.filter((w) => w[0] !== type)
    for (const w of mine) fn(w[1])
  }
  receive(type: string, data: unknown) {
    const fn = this.handlers.get(type)
    if (fn) fn(data)
    else if (this.waiting.length < 200) this.waiting.push([type, data])
  }
}

export const colyseusLink = (room: Room): Link => {
  const link: Link = {
    id: room.sessionId,
    send: (type, data) => room.send(type, data),
    on: (type, fn) => { room.onMessage(type, fn) },
    onState: null,
    close: () => { room.reconnection.enabled = false; void room.leave().catch(() => {}) },
  }
  // A phone that briefly changes access point should get back into the same body
  room.reconnection.minUptime = 1000
  room.onDrop(() => link.onState?.('reconnecting'))
  room.onReconnect(() => link.onState?.('ok'))
  room.onError((code, msg) => console.warn('Room error', code, msg))
  room.onLeave((code) => link.onState?.('lost', code === 4401 ? 'The host removed you from the match.' : code === 4400 ? 'The host removed you for sending invalid data.' : undefined))
  return link
}
