import { rmSync } from 'node:fs'
import { join } from 'node:path'

// Removes the series only. Its videos stay, as ordinary videos of the app.
export default defineEventHandler((event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const s = seriesOr404(app.slug, getRouterParam(event, 'id'))
  if (kept(s).some(e => e.guide && busy(key(app.slug, e.guide))) || busy(seriesKey(app.slug, s.id))) throw createError({ statusCode: 409, statusMessage: 'Stop the series first' })
  rmSync(join(appDir(app.slug), 'series', `${s.id}.json`), { force: true })
  return { ok: true }
})
