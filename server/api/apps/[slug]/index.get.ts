export default defineEventHandler((event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const series = listSeries(app.slug)
  // A series' videos are shown inside it, not again on their own.
  const inSeries = new Set(series.flatMap(s => s.episodes.map(e => e.guide).filter(Boolean)))
  const videos = listVideos(app.slug)
  return {
    ...app,
    say: readSay(app.slug),
    videos: videos.filter(v => !inSeries.has(v.guide)),
    series: series.map((s) => {
      const eps = kept(s).map(e => videos.find(v => v.guide === e.guide))
      return { id: s.id, title: s.title, state: s.state, count: s.state === 'planning' || s.state === 'outline' ? s.episodes.length : eps.length, filmed: eps.filter(v => v?.duration).length, cover: eps.find(v => v?.cover) ?? null }
    }),
    job: jobs.get(key(app.slug)) ?? null,
  }
})
