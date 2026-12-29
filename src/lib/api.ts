import { z } from 'zod'
const healthSchema = z.object({ service: z.literal('transit-scope'), status: z.literal('ok'), dataStatus: z.enum(['not_configured', 'configured']) })
export async function fetchHealth(signal?: AbortSignal) {
  const response = await fetch('/api/health', { signal })
  if (!response.ok) throw new Error('API unavailable')
  return healthSchema.parse(await response.json())
}
