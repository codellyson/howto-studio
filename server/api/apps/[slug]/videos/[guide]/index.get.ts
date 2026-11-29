import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// The browser picture drive.cjs saved during this job, and the step it shows.
function liveView(slug: string, guide: string) {
  const f = join(appDir(slug), 'out', `${guide}-live.jpg`)
  const t = existsSync(f) ? statSync(f).mtimeMs : 0
  const j = jobs.get(key(slug, guide))
  if (j?.state !== 'working' || t <= (j.started ?? 0)) return null
  let at: { line?: string | null, step?: object | null } = {}
  try { at = JSON.parse(readFileSync(join(appDir(slug), 'out', `${guide}-live.json`), 'utf8')) } catch {}
  const words = stepWords(at.step)
  const line = /^L\d+$/.test(at.line ?? '') ? `Line ${at.line!.slice(1).replace(/^0/, '')}` : ''
  return { t: Math.round(t), note: [line, words].filter(Boolean).join(': ') || null }
}

export default defineEventHandler((event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const guide = guideOr404(app, getRouterParam(event, 'guide'))
  const { title, lines } = readScript(app.slug, guide)
  const notesFile = join(appDir(app.slug), 'scripts', guide, 'notes.md')
  const taskFile = join(appDir(app.slug), 'scripts', guide, 'task.txt')
  return {
    app: { slug: app.slug, name: app.name },
    guide,
    title: title || guide,
    lines,
    checks: scriptChecks(app.slug, guide, lines),
    firstChanged: firstChanged(app.slug, guide, lines),
    recorded: readRecorded(app.slug, guide),
    status: videoStatus(app.slug, guide),
    notes: existsSync(notesFile) ? readFileSync(notesFile, 'utf8') : '',
    // Videos made before requests were saved start from their name.
    outline: readOutline(app.slug, guide),
    task: existsSync(taskFile) ? readFileSync(taskFile, 'utf8') : guide.replace(/-/g, ' '),
    oneWay: (app.summary?.saves ?? []).filter(s => s.oneWay),
    overlay: overlayView(app.slug, guide),
    canRemake: takeSaved(app.slug, guide),
    job: jobs.get(key(app.slug, guide)) ?? null,
    live: liveView(app.slug, guide),
    series: (() => { const sr = seriesOf(app.slug, guide); return sr ? { id: sr.id, title: sr.title } : null })(),
  }
})
