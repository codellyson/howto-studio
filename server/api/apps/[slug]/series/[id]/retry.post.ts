// Plans the series again after a failed plan, or tries one failed video again ({ guide }).
export default defineEventHandler(async (event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const s = seriesOr404(app.slug, getRouterParam(event, 'id'))
  const guide = String((await readBody<{ guide?: string }>(event).catch(() => null))?.guide ?? '')
  if (!guide) {
    if (s.state !== 'planning' && s.state !== 'outline') throw createError({ statusCode: 400, statusMessage: 'The plan is already approved' })
    s.state = 'planning'
    s.episodes = []
    writeSeries(app.slug, s)
    startSeriesOutline(app, s.id, s.task)
    return seriesView(app.slug, s)
  }
  const e = kept(s).find(x => x.guide === guide)
  if (!e) throw createError({ statusCode: 404, statusMessage: 'That video is not in this series' })
  e.failed = undefined
  e.started = false
  const hasScript = readScript(app.slug, guide).lines.length > 0
  if (!hasScript) s.state = 'scripts'
  else if (s.state === 'done' || s.state === 'stopped') s.state = 'filming'
  writeSeries(app.slug, s)
  tickSeries(app.slug, s)
  return seriesView(app.slug, s)
})
