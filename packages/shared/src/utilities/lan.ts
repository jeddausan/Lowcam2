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
