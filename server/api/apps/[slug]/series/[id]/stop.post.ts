// Stops the queue and whatever it is running now. Filmed videos stay.
export default defineEventHandler((event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const s = seriesOr404(app.slug, getRouterParam(event, 'id'))
  for (const e of kept(s)) if (e.guide && busy(key(app.slug, e.guide))) stopJob(key(app.slug, e.guide))
  for (const e of kept(s)) e.started = false
  s.state = s.state === 'scripts' ? 'review' : 'stopped'
  writeSeries(app.slug, s)
  return seriesView(app.slug, s)
})
