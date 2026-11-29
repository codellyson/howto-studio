import { createReadStream, existsSync } from 'node:fs'
import { join } from 'node:path'

// The browser as the take is being built: drive.cjs saves it after every step.
export default defineEventHandler((event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const guide = guideOr404(app, getRouterParam(event, 'guide'))
  const f = join(appDir(app.slug), 'out', `${guide}-live.jpg`)
  if (!existsSync(f)) throw createError({ statusCode: 404, statusMessage: 'Nothing to show yet' })
  setHeader(event, 'Content-Type', 'image/jpeg')
  setHeader(event, 'Cache-Control', 'no-cache')
  return sendStream(event, createReadStream(f))
})
