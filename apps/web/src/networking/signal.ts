import { isLanAddress } from '@lowcam/shared'

/**
 * What two browsers must tell each other to connect, small enough for a QR code. A full session description is
 * rebuilt from it. Everything read from a code is untrusted and checked before it goes into one.
 */
export interface Signal { kind: 'offer' | 'answer'; ufrag: string; pwd: string; fp: string; hosts: Host[]; to?: string }
/** `reflexive` marks the address the internet sees, in front of the router. */
export type Host = [address: string, port: number, reflexive?: 1]

const ICE = /^[A-Za-z0-9+/_-]{4,256}$/, FP = /^[0-9a-f]{64}$/, MDNS = /^[0-9a-f-]{8,64}\.local$/i
/** Codes for the same Wi-Fi only ever hold local addresses. Joining with a match code allows public ones too. */
const localAddress = (a: string) => a.length < 70 && (MDNS.test(a) || (/^[0-9a-f.:]+$/i.test(a) && isLanAddress(a)))

const anyAddress = (a: string) => localAddress(a) || (a.length < 46 && (/^\d{1,3}(\.\d{1,3}){3}$/.test(a) || (a.includes(':') && /^[0-9a-f:.]+$/i.test(a))))
const MAX_LOCAL = 6, MAX_ONLINE = 10

export const encodeSignal = (s: Signal) => btoa(JSON.stringify([s.kind === 'offer' ? 0 : 1, s.ufrag, s.pwd, s.fp, s.hosts, s.to ?? ''])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** Reads a code, an invite link or a reply. Null if it is anything else. */
export const decodeSignal = (text: string, online = false): Signal | null => {
  const m = /(?:[#&]j=|^)([A-Za-z0-9_-]{40,1500})\s*$/.exec(text.trim())
  if (!m) return null
  try {
    const a = JSON.parse(atob(m[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as unknown[]
    const [k, ufrag, pwd, fp, hosts, to] = a
    if (a.length !== 6 || (k !== 0 && k !== 1)) return null
    if (typeof ufrag !== 'string' || !ICE.test(ufrag) || typeof pwd !== 'string' || !ICE.test(pwd) || typeof fp !== 'string' || !FP.test(fp)) return null
    if (typeof to !== 'string' || (k === 1 && !ICE.test(to)) || !Array.isArray(hosts) || !hosts.length || hosts.length > (online ? MAX_ONLINE : MAX_LOCAL)) return null
    for (const h of hosts as unknown[]) if (!Array.isArray(h) || typeof h[0] !== 'string' || !(online ? anyAddress : localAddress)(h[0]) || (h.length > 2 && (!online || h[2] !== 1 || h.length > 3)) || !Number.isInteger(h[1]) || h[1] < 1 || h[1] > 65535) return null
    return { kind: k ? 'answer' : 'offer', ufrag, pwd, fp, hosts: hosts as Host[], to }
  } catch { return null }
}

export const readSdp = (sdp: string, kind: Signal['kind'], to?: string, online = false): Signal => {
  const line = (k: string) => new RegExp(`^a=${k}:(.+)$`, 'm').exec(sdp)?.[1]?.trim() ?? ''
  const hosts: Signal['hosts'] = []
  for (const m of sdp.matchAll(/^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ (host|srflx)/gim)) {
    const [, ip, port, type] = m as unknown as [string, string, string, string], outside = type === 'srflx'
    if (online ? !anyAddress(ip) : outside || !localAddress(ip)) continue
    if (hosts.length < (online ? MAX_ONLINE : MAX_LOCAL) && !hosts.some((h) => h[0] === ip && (!online || h[1] === Number(port)))) hosts.push(outside ? [ip, Number(port), 1] : [ip, Number(port)])
  }
  return { kind, ufrag: line('ice-ufrag'), pwd: line('ice-pwd'), fp: line('fingerprint').replace(/^sha-256 /i, '').replace(/:/g, '').toLowerCase(), hosts, to }
}
export const writeSdp = (s: Signal) => [
  'v=0', 'o=- 1 1 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
  `a=ice-ufrag:${s.ufrag}`, `a=ice-pwd:${s.pwd}`, `a=fingerprint:sha-256 ${s.fp.toUpperCase().match(/../g)!.join(':')}`,
  `a=setup:${s.kind === 'offer' ? 'actpass' : 'active'}`, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144',
  ...s.hosts.map(([ip, port, outside], i) => (outside ? `a=candidate:${i + 1} 1 udp ${1677729535 - i} ${ip} ${port} typ srflx raddr 0.0.0.0 rport 0` : `a=candidate:${i + 1} 1 udp ${2113937151 - i} ${ip} ${port} typ host`)), '',
].join('\r\n')
