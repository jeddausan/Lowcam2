import { config } from './networking/config'
import { lanAddresses } from './security/lan'
import { startServer } from './app'

startServer(config.PORT).then(() => {
  const ips = lanAddresses()
  console.log('\n  LOWCAM host is running\n')
  console.log(`  On this computer:   http://localhost:${config.PORT}`)
  for (const ip of ips) console.log(`  On the same Wi-Fi:  http://${ip}:${config.PORT}`)
  if (!ips.length) console.log('  No Wi-Fi or network address found: only this computer can play.')
  console.log('\n  Press Ctrl+C to stop.\n')
}).catch((e: unknown) => {
  console.error((e as { code?: string }).code === 'EADDRINUSE' ? `Port ${config.PORT} is already in use. Set another PORT in the environment.` : e)
  process.exit(1)
})
