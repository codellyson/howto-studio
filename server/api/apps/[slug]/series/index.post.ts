export default defineEventHandler(async (event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const task = String((await readBody<{ task?: string }>(event))?.task ?? '').trim()
  if (task.length < 4) throw createError({ statusCode: 400, statusMessage: 'Say what the series should teach' })
  if (task.length > 500) throw createError({ statusCode: 400, statusMessage: 'Keep it under 500 characters' })
  if (busy(key(app.slug))) throw createError({ statusCode: 409, statusMessage: 'The app is still being read. Try again in a moment.' })
  const s = newSeries(app.slug, task)
  startSeriesOutline(app, s.id, task)
  return { id: s.id }
})
