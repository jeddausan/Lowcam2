import { networkInterfaces } from 'node:os'
import { config } from '../networking/config'

/** Loopback, RFC 1918, link-local, CGNAT-free private ranges, IPv6 ULA/link-local. */
export const isLanAddress = (raw: string | undefined): boolean => {
  if (!raw) return false
  const ip = raw.replace(/^::ffff:/i, '').replace(/%.*$/, '').toLowerCase()
  if (ip === '::1') return true
  if (ip.includes(':')) return /^f[cd][0-9a-f]{2}:/.test(ip) || /^fe[89ab][0-9a-f]:/.test(ip)
  const o = ip.split('.').map(Number)
  if (o.length !== 4 || o.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
  const [a, b] = o as [number, number]
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)
}

/** IPv4 addresses under which other devices on the network reach this computer, most likely first. */
export const lanAddresses = (): string[] => {
  // Inside a container only the outside knows the address of the computer.
  if (config.LAN_ADDRESS) return [config.LAN_ADDRESS]
  const virtual = /docker|veth|br-|vmnet|vbox|virtual|wsl|hyper-v|tailscale|zt|utun/i
  const out: { ip: string; rank: number }[] = []
  for (const [name, list] of Object.entries(networkInterfaces())) for (const i of list ?? []) {
    if (i.family !== 'IPv4' || i.internal || !isLanAddress(i.address)) continue
    out.push({ ip: i.address, rank: (virtual.test(name) ? 10 : 0) + (/^192\.168\./.test(i.address) ? 0 : /^10\./.test(i.address) ? 1 : 2) })
  }
  return out.sort((a, b) => a.rank - b.rank).map((o) => o.ip)
}
