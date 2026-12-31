import { networkInterfaces } from 'node:os'
import { isLanAddress } from '@lowcam/shared'
import { config } from '../networking/config'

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

export { isLanAddress }
