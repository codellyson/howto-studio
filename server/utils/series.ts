import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// A series is a few videos made from one request: planned together, scripts written two at a time, then filmed one
// after another. Each video is an ordinary video folder; the series only holds the order and where the queue is.
export type Episode = { title: string, after: string, steps: string[], on: boolean, guide?: string, started?: boolean, failed?: string }
export type Series = {
  id: string, task: string, title: string, who: string, created: number,
  state: 'planning' | 'outline' | 'scripts' | 'review' | 'filming' | 'done' | 'stopped'
  episodes: Episode[]
  runner?: number
}

const dir = (slug: string) => join(appDir(slug), 'series')
const file = (slug: string, id: string) => join(dir(slug), `${id}.json`)
export const seriesKey = (slug: string, id: string) => key(slug, `s-${id}`)

export function readSeries(slug: string, id: string): Series | null {
  if (!SAFE.test(id)) return null
  try { return JSON.parse(readFileSync(file(slug, id), 'utf8')) } catch { return null }
}
export function writeSeries(slug: string, s: Series) {
  mkdirSync(dir(slug), { recursive: true })
  writeFileSync(file(slug, s.id), JSON.stringify(s, null, 2) + '\n')
}
export function listSeries(slug: string): Series[] {
  if (!existsSync(dir(slug))) return []
  return readdirSync(dir(slug)).filter(f => f.endsWith('.json')).map(f => readSeries(slug, f.slice(0, -5))).filter((s): s is Series => !!s).sort((a, b) => a.created - b.created)
}
export function seriesOr404(slug: string, id?: string) {
  const s = id ? readSeries(slug, id) : null
  if (!s) throw createError({ statusCode: 404, statusMessage: 'No such series' })
  return s
}
// The series a video belongs to, if any.
export function seriesOf(slug: string, guide: string) {
  return listSeries(slug).find(s => s.episodes.some(e => e.guide === guide)) ?? null
}
export const kept = (s: Series) => s.episodes.filter(e => e.on)

export function newSeries(slug: string, task: string): Series {
  const base = slugify(task.split(/\s+/).slice(0, 5).join(' ')) || 'series'
  let id = base
  for (let i = 2; readSeries(slug, id); i++) id = `${base}-${i}`
  const s: Series = { id, task, title: task.slice(0, 80), who: '', created: Date.now(), state: 'planning', episodes: [] }
  writeSeries(slug, s)
  return s
}

// Approving the plan makes each kept video's folder, with the outline it is written from.
export function approveSeries(slug: string, s: Series) {
  for (const e of kept(s)) {
    if (e.guide) continue
    e.guide = newGuide(slug, e.title)
    writeFileSync(join(appDir(slug), 'scripts', e.guide, 'task.txt'), e.title)
    writeOutline(slug, e.guide, { task: e.title, clear: true, angles: [{ title: e.title, who: s.who, after: e.after, steps: e.steps }], chosen: { title: e.title, who: s.who, after: e.after, steps: e.steps } })
  }
  s.state = 'scripts'
  writeSeries(slug, s)
}

const alive = (pid?: number) => { if (!pid) return false; try { process.kill(pid, 0); return true } catch { return false } }

// One step of a series' queue. Runs every few seconds while the studio is open; the Mac app and a dev server can
// both be open on the same folder, so only one of them (the runner) moves a series.
export function tickSeries(slug: string, s: Series) {
  if (s.state !== 'scripts' && s.state !== 'filming') return
  if (s.runner !== process.pid) {
    if (alive(s.runner)) return
    s.runner = process.pid
    writeSeries(slug, s)
  }
  const app = readApp(slug)
  const eps = kept(s).filter(e => e.guide)
  const job = (e: Episode) => jobs.get(key(slug, e.guide!))
  const working = (e: Episode) => job(e)?.state === 'working'

  if (s.state === 'scripts') {
    const hasScript = (e: Episode) => readScript(slug, e.guide!).lines.length > 0
    for (const e of eps) {
      if (e.started && !working(e) && !hasScript(e) && !e.failed) e.failed = job(e)?.error || 'No script was written.'
    }
    const todo = eps.filter(e => !e.started && !hasScript(e))
    const running = eps.filter(working).length
    for (const e of todo.slice(0, Math.max(0, 2 - running))) {
      try { startScript(app, e.guide!, outlineTask(readOutline(slug, e.guide!)!), { fakes: false }); e.started = true } catch {}
    }
    if (eps.every(e => hasScript(e) || e.failed) && !eps.some(working)) {
      s.state = 'review'
      for (const e of eps) e.started = false
    }
    writeSeries(slug, s)
    return
  }

  // Filming: one video at a time, since they share one browser profile and one takes.cjs.
  if (eps.some(working)) return
  // Demo data done, filming about to start (it follows a moment later).
  if (eps.some(e => e.started && job(e)?.kind === 'fakes' && job(e)?.state === 'done' && Date.now() - (job(e)?.ended ?? 0) < 15000)) return
  for (const e of eps) {
    if (e.started && !e.failed && !readRecorded(slug, e.guide!)) e.failed = job(e)?.error || 'Filming stopped.'
    if (e.started) e.started = false
  }
  const next = eps.find(e => !e.failed && readScript(slug, e.guide!).lines.length && !readRecorded(slug, e.guide!))
  if (next) {
    try { startRecord(app, next.guide!); next.started = true } catch (err: any) { next.failed = err.message }
  } else s.state = 'done'
  writeSeries(slug, s)
}

export function tickAll() {
  for (const app of listApps()) for (const s of listSeries(app.slug)) {
    try { tickSeries(app.slug, s) } catch {}
  }
}

// What the series page shows for each kept video.
export function seriesView(slug: string, s: Series) {
  return {
    ...s,
    job: jobs.get(seriesKey(slug, s.id)) ?? null,
    episodes: s.episodes.map((e) => {
      if (!e.guide) return e
      const rec = readRecorded(slug, e.guide)
      const j = jobs.get(key(slug, e.guide))
      return { ...e, title: readScript(slug, e.guide).title || e.title, status: videoStatus(slug, e.guide), lines: readScript(slug, e.guide).lines, duration: rec?.duration ?? null, cover: rec ? rec.lines.at(-1)?.id ?? null : null, job: j?.state === 'working' ? { kind: j.kind, step: j.steps.at(-1) ?? '' } : null }
    }),
  }
}
