import { describe, expect, it } from 'vitest'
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
  it('refuse anything malformed, public or trying to inject lines', () => {
    const ok = [1, s.ufrag, s.pwd, s.fp, s.hosts, s.to]
    expect(decodeSignal(raw(ok))).not.toBeNull()
    const change = (i: number, v: unknown) => decodeSignal(raw(ok.map((x, k) => (k === i ? v : x))))
    for (const [i, v] of [[0, 2], [1, 'ab\r\na=x'], [2, ''], [3, 'zz'], [4, []], [4, [['8.8.8.8', 5000]]], [4, [['10.0.0.1', 0]]], [4, [['10.0.0.1\r\n', 5000]]], [4, [['evil.example.com', 5000]]], [5, 7]] as const) expect(change(i, v), `${i}`).toBeNull()
    for (const t of ['', 'hello', 'https://example.org/', 'A'.repeat(60), 'A'.repeat(5000)]) expect(decodeSignal(t)).toBeNull()
  })
})
