// The person keeps, drops, renames and orders the planned videos; then the scripts are written.
export default defineEventHandler(async (event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const s = seriesOr404(app.slug, getRouterParam(event, 'id'))
  if (s.state !== 'outline') throw createError({ statusCode: 400, statusMessage: 'The plan is already approved' })
  const body = await readBody<{ episodes?: { index: number, title?: string, on?: boolean }[] }>(event)
  const list: { index: number, title?: string, on?: boolean }[] = Array.isArray(body?.episodes) ? body.episodes : s.episodes.map((_, index) => ({ index, on: true }))
  const episodes = list.map((x) => {
    const e = s.episodes[Number(x.index)]
    if (!e) throw createError({ statusCode: 400, statusMessage: 'Unknown video in the plan' })
    return { ...e, title: String(x.title ?? e.title).trim().slice(0, 120) || e.title, on: x.on !== false }
  })
  if (episodes.filter(e => e.on).length < 1) throw createError({ statusCode: 400, statusMessage: 'Keep at least one video' })
  s.episodes = episodes
  approveSeries(app.slug, s)
  tickSeries(app.slug, s)
  return seriesView(app.slug, s)
})
