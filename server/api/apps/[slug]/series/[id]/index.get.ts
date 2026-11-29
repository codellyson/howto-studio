export default defineEventHandler((event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const s = seriesOr404(app.slug, getRouterParam(event, 'id'))
  // The server plugin moves the queue in the background; a look at the page moves it too.
  tickSeries(app.slug, s)
  return { app: { slug: app.slug, name: app.name }, ...seriesView(app.slug, s) }
})
