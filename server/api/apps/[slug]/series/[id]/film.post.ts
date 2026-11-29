// Films every video that has a script and no video yet, one after another.
export default defineEventHandler((event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const s = seriesOr404(app.slug, getRouterParam(event, 'id'))
  if (!['review', 'stopped', 'done'].includes(s.state)) throw createError({ statusCode: 400, statusMessage: 'The scripts are still being written' })
  for (const e of kept(s)) { e.started = false; if (e.failed && readScript(app.slug, e.guide!).lines.length) e.failed = undefined }
  s.state = 'filming'
  writeSeries(app.slug, s)
  tickSeries(app.slug, s)
  return seriesView(app.slug, s)
})
