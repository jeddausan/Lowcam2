import { z } from 'zod'
const env = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(2567),
  LAN_ONLY: z.enum(['0', '1']).default('1').transform((v) => v === '1'),
  LAN_ADDRESS: z.string().regex(/^[a-zA-Z0-9.-]*$/).default(''),
  MAX_PLAYERS: z.coerce.number().int().min(2).max(12).default(8),
})
export const config = env.parse(process.env)
