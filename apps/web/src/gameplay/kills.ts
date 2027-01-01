import type { GameEvent } from '@lowcam/shared'

/** What the player is told after taking part in a kill. */
export interface Notice { title: string; sub: string; points: number; head: boolean }
const MULTI = ['', '', 'Double kill', 'Triple kill', 'Four in a row'], CHAIN_SECONDS = 4.5

/** Turns kill events into notices. Points follow the rules the host applies. */
export class KillLog {
  private chain = 0
  private last = -Infinity
  private streak = 0
  add(ev: Extract<GameEvent, { e: 'kill' }>, me: number, now: number, name: string, mate: boolean): Notice | null {
    if (ev.v === me) { this.streak = this.chain = 0; return null }
    if (ev.k !== me) return ev.a === me ? { title: name, sub: 'Assist', points: 50, head: false } : null
    if (mate) return { title: name, sub: 'Team-mate killed', points: -100, head: false }
    this.chain = now - this.last <= CHAIN_SECONDS ? this.chain + 1 : 1
    this.last = now
    this.streak++
    const sub = this.chain > 1 ? MULTI[Math.min(4, this.chain)]! : this.streak % 5 === 0 ? `${this.streak} kills without dying` : ev.hs ? 'Headshot' : 'Eliminated'
    return { title: name, sub, points: ev.hs ? 125 : 100, head: !!ev.hs }
  }
}
