import { describe, expect, it } from 'vitest'
import { readListing, sortMatches, type OpenMatch } from '../../apps/web/src/networking/directory'
import { isCode, newCode, readNote } from '../../apps/web/src/networking/rendezvous'
import { decodeSignal, encodeSignal, readSdp, writeSdp, type Signal } from '../../apps/web/src/networking/signal'

const s: Signal = { kind: 'answer', ufrag: 'aB+/', pwd: 'x'.repeat(24), fp: 'ab'.repeat(32), hosts: [['192.168.1.20', 50123], ['3f2a4c1e-0000-4000-8000-123456789abc.local', 50124]], to: 'Qr1+' }
const raw = (a: unknown) => btoa(JSON.stringify(a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

describe('pairing codes', () => {
  it('survive the round trip, alone and inside a link', () => {
    expect(decodeSignal(encodeSignal(s))).toEqual(s)
    expect(decodeSignal(`https://example.org/game/#j=${encodeSignal(s)}`)).toEqual(s)
    expect(readSdp(writeSdp(s), 'answer', s.to)).toEqual(s)
    expect(encodeSignal(s).length).toBeLessThan(320)
  })
  it('never offer an address outside the local network', () => {
    const sdp = writeSdp(s).replace('192.168.1.20', '93.184.216.34')
    expect(readSdp(sdp, 'offer').hosts.map((h) => h[0])).toEqual([s.hosts[1]![0]])
  })
  it('hold public addresses only when joining with a match code', () => {
    const p: Signal = { ...s, hosts: [['192.168.1.20', 50123], ['93.184.216.34', 41000, 1], ['2606:2800:220:1::1', 50200]] }
    expect(decodeSignal(encodeSignal(p))).toBeNull()
    expect(decodeSignal(encodeSignal(p), true)).toEqual(p)
    expect(readSdp(writeSdp(p), 'answer', p.to, true)).toEqual(p)
    for (const h of [['evil.example.com', 5000], ['93.184.216.34\r\na=x', 5000], ['93.184.216.34', 0], ['93.184.216.34', 5000, 2], ['93.184.216.34', 5000, 1, 1]]) expect(decodeSignal(raw([1, s.ufrag, s.pwd, s.fp, [h], s.to]), true)).toBeNull()
  })
  it('match codes are readable, and notes from strangers are checked', () => {
    for (let i = 0; i < 200; i++) expect(isCode(newCode())).toBe(true)
    const id = '0123456789abcdef'
    expect(readNote({ t: 'hi', from: id, v: 2, extra: 1 })).toEqual({ t: 'hi', from: id, v: 2 })
    for (const n of [null, 'hi', {}, { t: 'hi', from: 'x', v: 2 }, { t: 'hi', from: id }, { t: 'offer', to: id }, { t: 'offer', to: id, s: 'x'.repeat(1501) }, { t: 'no', to: id, why: '<b>' }, { t: 'kick', to: id }]) expect(readNote(n)).toBeNull()
  })
  it('entries of the public list are checked and cleaned', () => {
    const m: OpenMatch = { code: 'ABC234', host: 'Kestrel 7', mode: 'tdm', map: 'industrial', players: 2, bots: 4, max: 8, playing: false }
    const open = (x: object) => readListing({ t: 'open', v: 2, m: { ...m, ...x } })
    expect(open({})).toEqual({ t: 'open', v: 2, m })
    expect(open({ host: '<b>Hi</b>' + 'x'.repeat(40), extra: 1 })).toMatchObject({ m: { host: 'bHib' + 'x'.repeat(12) } })
    for (const bad of [{ code: 'abc' }, { host: '<>' }, { host: 5 }, { mode: 'training' }, { map: 'range' }, { map: '__proto__' }, { players: 9 }, { players: 0 }, { players: 1.5 }, { max: 99 }, { bots: -1 }, { playing: 'yes' }]) expect(open(bad), JSON.stringify(bad)).toBeNull()
    for (const bad of [null, 'who', {}, { t: 'gone', code: 'x' }, { t: 'open', v: 2 }, { t: 'open', m }]) expect(readListing(bad)).toBeNull()
    const list = [{ ...m, code: 'A', players: 8 }, { ...m, code: 'B', players: 1 }, { ...m, code: 'C', players: 5, playing: true }, { ...m, code: 'D', players: 5 }]
    expect(sortMatches(list).map((x) => x.code)).toEqual(['D', 'C', 'B', 'A'])
  })
  it('refuse anything malformed, public or trying to inject lines', () => {
    const ok = [1, s.ufrag, s.pwd, s.fp, s.hosts, s.to]
    expect(decodeSignal(raw(ok))).not.toBeNull()
    const change = (i: number, v: unknown) => decodeSignal(raw(ok.map((x, k) => (k === i ? v : x))))
    for (const [i, v] of [[0, 2], [1, 'ab\r\na=x'], [2, ''], [3, 'zz'], [4, []], [4, [['8.8.8.8', 5000]]], [4, [['10.0.0.1', 0]]], [4, [['10.0.0.1\r\n', 5000]]], [4, [['evil.example.com', 5000]]], [5, 7]] as const) expect(change(i, v), `${i}`).toBeNull()
    for (const t of ['', 'hello', 'https://example.org/', 'A'.repeat(60), 'A'.repeat(5000)]) expect(decodeSignal(t)).toBeNull()
  })
})
