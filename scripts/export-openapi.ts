import { writeFileSync } from 'node:fs'
import app from '../src/api/index.ts'
const res = await app.request('/api/openapi.json')
if (!res.ok) throw new Error('OpenAPI export failed')
writeFileSync('docs/openapi.json', JSON.stringify(await res.json(), null, 2) + '\n')
