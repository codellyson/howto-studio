import { execFile } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Copies every filmed video into one Downloads folder, numbered in watching order, and shows it.
export default defineEventHandler((event) => {
  const app = appOr404(getRouterParam(event, 'slug'))
  const s = seriesOr404(app.slug, getRouterParam(event, 'id'))
  const clean = (t: string) => t.replace(/[/:\\]/g, '-').slice(0, 100)
  const filmed = kept(s).map((e, i) => ({ e, n: i + 1 })).filter(({ e }) => e.guide && existsSync(videoFile(app.slug, e.guide)))
  if (!filmed.length) throw createError({ statusCode: 400, statusMessage: 'No video in this series is filmed yet' })
  const base = clean(`${app.name} - ${s.title}`)
  let folder = join(homedir(), 'Downloads', base)
  for (let i = 2; existsSync(folder); i++) folder = join(homedir(), 'Downloads', `${base} ${i}`)
  mkdirSync(folder, { recursive: true })
  for (const { e, n } of filmed) copyFileSync(videoFile(app.slug, e.guide!), join(folder, `${String(n).padStart(2, '0')} - ${clean(readScript(app.slug, e.guide!).title || e.title)}.mp4`))
  execFile('open', [folder])
  return { folder: folder.split('/').pop(), count: filmed.length }
})
