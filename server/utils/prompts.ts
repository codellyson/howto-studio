import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const VOICES: Record<string, string> = { Michael: 'am_michael', Adam: 'am_adam', Heart: 'af_heart', Bella: 'af_bella', George: 'bm_george', Emma: 'bf_emma' }

const SUMMARY_SCHEMA = {
  type: 'object',
  required: ['name', 'framework', 'clientRendered', 'signIn', 'signedInUrl', 'pages', 'saves'],
  properties: {
    name: { type: 'string' },
    framework: { type: 'string' },
    clientRendered: { type: 'boolean' },
    signIn: { type: 'string' },
    signedInUrl: { type: 'string' },
    build: { type: 'string' },
    serve: { type: 'string' },
    pages: { type: 'array', items: { type: 'string' } },
    saves: { type: 'array', items: { type: 'object', required: ['method', 'route', 'what', 'oneWay'], properties: { method: { type: 'string' }, route: { type: 'string' }, what: { type: 'string' }, oneWay: { type: 'boolean' } } } },
  },
}

// Reads the repo once when an app is connected. The write scan runs here, so the agent only reads.
export function startConnect(app: AppConfig) {
  if (!app.repo) return startConnectLive(app)
  let writes = ''
  try { writes = execFileSync('node', [join(SKILL, 'scripts/repo-writes.cjs'), app.repo], { encoding: 'utf8', maxBuffer: 4e6 }) } catch (e: any) { writes = `(scan failed: ${e.message})` }
  setUpRecorder(app.slug)
  const prompt = `This repository is a web app. Someone will film narrated how-to videos of it on ${app.site}${app.mode === 'local' ? ' (its dev server on this Mac)' : ''}, driving a browser and faking every save so real data never changes.
Read the code (do not run anything) and report:
- name: the product's name as its users see it (from the page title, README or branding), not the folder name.
- framework: the framework and version, short.
- clientRendered: true when the pages fetch their data in the browser (an SPA, ssr: false, data loaded after mount), so every save can be answered inside the browser; false if pages are server-rendered with data in the HTML.
- signIn: how users sign in, in one plain sentence (for example "Emailed 6-digit code, no password").
- signedInUrl: a JavaScript regex source matching the site's URL once signed in (for example "/albums").
- pages: the app's page routes, as paths.
${app.mode === 'local' ? `- build: the shell command, run from the repository root, that makes the production build ("" if there is none).
- serve: the command, run from the repository root, that serves that production build on port {port}. Write {port} literally where the port goes; for a server that reads PORT, write the command as it is. Examples: "cd apps/web && npx wrangler dev .output/server/index.mjs --assets .output/public --port {port}", "pnpm start -- -p {port}", "node .output/server/index.mjs". "" if there is none.
` : ''}- saves: every endpoint below that changes data. what = what it does, in a few plain words. oneWay = true when it cannot be undone (approve, send, email, pay, delete, publish).

The write scanner found these:
${writes}`
  return runClaude(key(app.slug), 'connect', prompt, {
    cwd: app.repo, schema: SUMMARY_SCHEMA, readOnly: true,
    onDone: (out) => {
      if (!out || !Array.isArray(out.saves)) throw new Error('The code could not be summarised')
      const { name, build, serve, ...summary } = out
      const current = readApp(app.slug)
      // A production build is filmed when both commands are known; the person's own commands are kept.
      const prod = current.mode === 'local' && !current.serve && typeof build === 'string' && build.trim() && typeof serve === 'string' && serve.trim() ? { build: build.trim(), serve: serve.trim() } : {}
      writeApp({ ...current, ...prod, ...(typeof name === 'string' && name.trim() ? { name: name.trim().slice(0, 60) } : {}), summary })
    },
  })
}

// A live site connected without its code: learned from its public pages. Saves are found later, page by page,
// when filming blocks them.
function startConnectLive(app: AppConfig) {
  setUpRecorder(app.slug)
  const prompt = `${app.site} is a live web app. Someone will film narrated how-to videos of it, driving a browser and faking every save so real data never changes. There is no code to read: learn it from its pages. For the home page, the sign-in page and any page they link to inside the app, run
  node ${SKILL}/scripts/probe.cjs ${appDir(app.slug)} <full page address> ${appDir(app.slug)}/out/probe.png
It prints the page's buttons, labels and headings, and blocks every save. Run nothing else. Report:
- name: the product's name as its users see it (from the page title or branding).
- framework: the framework if the pages make it plain, else "".
- clientRendered: true when the pages load their data in the browser (an app shell, data after load), false when the data is already in the HTML.
- signIn: how users sign in, in one plain sentence (for example "Emailed 6-digit code, no password").
- signedInUrl: a JavaScript regex source matching the site's URL once signed in (for example "/albums"); your best guess from the links.
- pages: the app's page routes you found, as paths.
- saves: [] (they are found while filming).`
  return runClaude(key(app.slug), 'connect', prompt, {
    cwd: appDir(app.slug), schema: SUMMARY_SCHEMA, readOnly: true, env: guideEnv(app), tools: ['Read', 'Bash(node:*)'],
    onDone: (out) => {
      if (!out || !Array.isArray(out.pages)) throw new Error('The site could not be read')
      const { name, build, serve, ...summary } = out
      const current = readApp(app.slug)
      writeApp({ ...current, ...(typeof name === 'string' && name.trim() ? { name: name.trim().slice(0, 60) } : {}), summary: { ...summary, saves: [] } })
    },
  })
}

// Each app folder is a howto-video skill project; Playwright is installed in the background.
function setUpRecorder(slug: string) {
  const dir = appDir(slug)
  if (!existsSync(join(dir, 'package.json'))) writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: `howto-${slug}`, private: true }, null, 2) + '\n')
  if (existsSync(join(dir, 'node_modules', 'playwright'))) return
  const child = spawn('sh', ['-c', 'pnpm add -D playwright && pnpm exec playwright install chromium'], { cwd: dir, stdio: 'ignore', detached: true })
  child.unref()
}

// Jobs that open the site start the app's dev server first when it runs on this Mac, and stop it after.
const onThisMac = (app: AppConfig) => ({ before: (say: (t: string) => void) => ensureLocal(app, say), after: () => releaseLocal(app.slug) })

// Read when the agent starts, after the app may have moved to a free port.
const guideEnv = (app: AppConfig) => ({ GUIDE_PROFILE: profileDir(app.slug), get GUIDE_SITE() { return app.site } })

const shared = (app: AppConfig, guide: string) => `You make how-to videos with the howto-video skill. Read ${SKILL}/SKILL.md now and follow it.
- Project folder: this directory. It is already a skill project for this app.
${app.repo ? `- App code: ${app.repo}\n` : '- There is no app code: learn everything from the live pages.\n'}- Site to film: ${app.site}${app.mode === 'local' ? ' (the app running on this Mac from the code above; the studio has started it, so do not start or stop it yourself)' : ''}
${app.mode === 'local' ? `- The app's port changes on every run. GUIDE_SITE in your environment holds this run's address: takes.cjs must read it (const APP = process.env.GUIDE_SITE || '${app.site}'), and blockWrites must match any localhost port. Never write a fixed port into takes.cjs or the script.\n` : ''}- GUIDE_PROFILE is already set in your environment to ${profileDir(app.slug)}, so run the skill's scripts without prefixing it. Keep that folder: it holds the saved sign-in; never delete it.
- Video: ${guide}
- Nobody can answer questions during this run. Decide sensibly, and write anything the person should know to scripts/${guide}/notes.md.
- Your final message is shown to the person. Make it one or two plain sentences about the video, with no "I" or "we": if the work could not finish, say where it stopped and why (for example "Filming stopped at line 6. The Approve album button never appeared."). No praise, no exclamation marks.`

const OUTLINE_SCHEMA = {
  type: 'object',
  required: ['clear', 'angles'],
  properties: {
    clear: { type: 'boolean' },
    angles: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'object', required: ['title', 'who', 'after', 'steps'], properties: { title: { type: 'string' }, who: { type: 'string' }, after: { type: 'string' }, steps: { type: 'array', minItems: 3, maxItems: 12, items: { type: 'string' } } } } },
  },
}

// Before a script: turn the request into one outline, or two or three when it is vague, for the person to pick.
// Reading only, so it is quick and needs no running app.
export function startOutline(app: AppConfig, guide: string, task: string) {
  const s = app.summary
  const prompt = `Someone wants a short narrated how-to video of ${app.name}, ${app.repo ? 'the web app in this repository' : `the web app at ${app.site}`}. Their request: "${task}"
${s ? `Pages: ${s.pages.join(', ')}. Sign-in: ${s.signIn}.` : ''}
${isLive(app) ? `${liveFirst(app)} Run nothing else.` : 'Read the code (do not run anything).'} Then plan the video. A video shows one task, 30 to 60 seconds, for someone who is not technical.
- clear: true when the request names one task and who it is for. Then return exactly one angle.
- Otherwise clear is false: the request is a tour, a feature list or a vague goal. Return two or three different videos it could be, each one task, most useful first. One of them may be a short tour if that fits.
Each angle:
- title: the video's name, in a few words, starting with a verb where it can ("File your first request").
- who: who watches, in a few words ("a new team member").
- after: what they can do after watching, in one short sentence.
- steps: what happens on screen, one short line each, 4 to 10 lines, in the app's own words${isLive(app) ? ' as the live pages show them' : ''}. The first step already does something; never open on a page where nothing happens. Every step that says "click X" really clicks X. When the video switches to another person's view, that step says whose view it is and how it looks different. The last step shows the result from the other side (what the customer, recipient or teammate sees).`
  return runClaude(key(app.slug, guide), 'plan', prompt, {
    cwd: app.repo || appDir(app.slug), schema: OUTLINE_SCHEMA, readOnly: true,
    // A live site is read from its pages, so the outline may run the probe and nothing else.
    ...(isLive(app) ? { env: guideEnv(app), tools: ['Read', 'Glob', 'Grep', 'Bash(node:*)'] } : {}),
    onDone: (out) => {
      const angles = (Array.isArray(out?.angles) ? out.angles : []).filter((a: any) => a?.title && Array.isArray(a.steps) && a.steps.length)
      if (!angles.length) throw new Error('No outline was written')
      writeOutline(app.slug, guide, { task, clear: !!out.clear, angles: angles.slice(0, 3), chosen: null })
    },
  })
}

const SERIES_SCHEMA = {
  type: 'object',
  required: ['title', 'who', 'episodes'],
  properties: {
    title: { type: 'string' },
    who: { type: 'string' },
    episodes: { type: 'array', minItems: 2, maxItems: 8, items: { type: 'object', required: ['title', 'after', 'steps'], properties: { title: { type: 'string' }, after: { type: 'string' }, steps: { type: 'array', minItems: 3, maxItems: 12, items: { type: 'string' } } } } },
  },
}

// A series: one request planned as several short videos, watched in order, each one task.
export function startSeriesOutline(app: AppConfig, id: string, task: string) {
  const s = app.summary
  const prompt = `Someone wants a short series of narrated how-to videos of ${app.name}, ${app.repo ? 'the web app in this repository' : `the web app at ${app.site}`}. Their request: "${task}"
${s ? `Pages: ${s.pages.join(', ')}. Sign-in: ${s.signIn}.` : ''}
${isLive(app) ? `${liveFirst(app)} Run nothing else.` : 'Read the code (do not run anything).'} Then plan the series. Each video shows one task, 30 to 60 seconds, for someone who is not technical; together they cover the request, in the order a person would watch them.
- title: the series' name, a few words ("Getting started").
- who: who watches, in a few words ("a new user").
- episodes: 2 to 8 videos, in watching order, each one task. Leave out tasks the request doesn't need; a short series beats a long one.
  - title: the video's name, starting with a verb where it can ("Add your first product").
  - after: what they can do after watching, in one short sentence.
  - steps: what happens on screen, one short line each, 4 to 10 lines, in the app's own words${isLive(app) ? ' as the live pages show them' : ''}. The first step already does something. A video may assume the ones before it were watched, but starts on its own page. The last step shows the result.`
  return runClaude(key(app.slug, `s-${id}`), 'plan', prompt, {
    cwd: app.repo || appDir(app.slug), schema: SERIES_SCHEMA, readOnly: true,
    ...(isLive(app) ? { env: guideEnv(app), tools: ['Read', 'Glob', 'Grep', 'Bash(node:*)'] } : {}),
    onDone: (out) => {
      const episodes = (Array.isArray(out?.episodes) ? out.episodes : []).filter((e: any) => e?.title && Array.isArray(e.steps) && e.steps.length)
      if (episodes.length < 2) throw new Error('No series was planned')
      const sr = readSeries(app.slug, id)!
      writeSeries(app.slug, { ...sr, title: String(out.title || sr.title).slice(0, 80), who: String(out.who || '').slice(0, 80), state: 'outline', episodes: episodes.slice(0, 8).map((e: any) => ({ title: String(e.title).slice(0, 120), after: String(e.after ?? '').slice(0, 200), steps: e.steps.map(String).slice(0, 12), on: true })) })
    },
  })
}

// The approved outline, as the request the script is written from.
export function outlineTask(o: Outline) {
  const a = o.chosen!
  return `${a.title}
Who watches: ${a.who}. After watching, they can ${a.after.replace(/^./, c => c.toLowerCase())}
Approved outline. Follow it in order; each step becomes one or more script lines:
${a.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
}

// A live site is read from its pages: what the viewer sees is what is on the site, whatever the checked-out code says.
// The code is for what the pages can't show. An app filmed on this Mac isn't running yet, so its script comes from code.
const isLive = (app: AppConfig) => app.mode !== 'local'
const liveFirst = (app: AppConfig) => `The app is live at ${app.site}. Learn its screens from the live pages, not the code: for each page this task shows, run
  node ${SKILL}/scripts/probe.cjs ${appDir(app.slug)} <full page address> ${appDir(app.slug)}/out/probe.png
It prints the page's buttons, labels and headings as the site has them, signed in with the saved session, and blocks every save. ${app.repo ? "Read the code only for what a page can't show: what a save does, a guard, a confirm dialog, a field that is required." : 'There is no code to read.'}`

// Writing and changing a script: no voice, no filming, and no skill manual.
const scriptBrief = (app: AppConfig, guide: string) => {
  const s = app.summary
  const saves = s?.saves.map(x => `${x.method} ${x.route}: ${x.what}${x.oneWay ? ' (one-way)' : ''}`).join('; ')
  return `You write scripts for short narrated how-to videos of ${app.name}, a web app. ${app.repo ? `Its code is in ${app.repo}; read only the files this task needs.` : `It is live at ${app.site}; there is no code to read.`}
${s ? `What reading the ${app.repo ? 'code' : 'site'} found: ${s.framework}. Sign-in: ${s.signIn}. Pages: ${s.pages.join(', ')}.${saves ? ` Saves: ${saves}.` : ''}\n` : ''}${isLive(app) ? `${liveFirst(app)}\n` : ''}The video project is ${appDir(app.slug)}. The script for this video is ${appDir(app.slug)}/scripts/${guide}/script.md, and its notes are ${appDir(app.slug)}/scripts/${guide}/notes.md. Write only these two files, at these exact paths; never write inside the app's code.
${isLive(app) ? 'Do not make the voice or film.' : 'Do not start the app, open a browser, make the voice or film.'} Nobody can answer questions during this run.

The script format: a heading "# ${app.name} / <task, short>", a line on who watches and what they can do after, "## Setup needed" and "## Watch out" lists, then "## Script" with this table. Each row is one line of the video; the last cell is both the voice and the caption, so never put "|" in it.
| Shot | On screen | Voiceover |
|---|---|---|
| L01 | What the cursor does and what appears. | One short spoken sentence. |

Rules for every line:
- For someone who is not technical and a bit nervous. One action per line, in the words on the screen ("click Save"), short sentences, no jargon.
- Use labels exactly as ${isLive(app) ? 'the live page shows them' : 'the code renders them'}: button text, headings, menu items.
- Something happens in the first line. Every line that says "click X" clicks X; if it only points, say "this is X".
- Each voice line fits one caption line: about 70 characters.
- 30 to 60 seconds in all.
- In the On screen cell of a line whose click can't be undone (approve, send, pay, delete), add "(one-way)".
- When the video switches to another person's view, make it visible (their name or page) and say whose view it is.
- End on the result, ideally as the customer, recipient or teammate sees it.

Then run: node ${SKILL}/scripts/check.cjs ${appDir(app.slug)} ${guide}
Fix what it flags. If a flag is wrong for this video, keep the line and say why in the notes.
Your final message is shown to the person: one or two plain sentences, no "I" or "we", no praise. If you could not finish, say where it stopped and why.`
}

export function startScript(app: AppConfig, guide: string, task: string, opts: { fakes?: boolean } = {}) {
  const prompt = `${scriptBrief(app, guide)}

Task for this video: ${task}

Write the script. Then write the notes: the saves this video makes, which are one-way, guards and confirm dialogs, required fields, and anything else filming needs to know.`
  return runClaude(key(app.slug, guide), 'script', prompt, {
    cwd: appDir(app.slug), env: guideEnv(app),
    onDone: () => {
      if (!readScript(app.slug, guide).lines.length) throw new Error('No script was written')
      // The demo data is prepared straight after, while the person reads the script.
      // A series prepares it just before filming instead, one video at a time, since takes.cjs is shared.
      if (app.fakeSaves && opts.fakes !== false) setTimeout(() => { try { startFakes(readApp(app.slug), guide) } catch {} }, 1500)
    },
  })
}

// Before filming: make sure every read and save this video makes is answered with invented data, so filming only
// has to find targets. Checked against the real pages with drive.cjs, without building the take.
export function startFakes(app: AppConfig, guide: string, then?: () => void) {
  const dir = appDir(app.slug)
  const prompt = `${shared(app, guide)}

Prepare the invented data this video needs, before anyone films it. Do not build the take, do not write this video's steps anywhere and do not film: filming does that next, so stop after step 4.
1. Read ${dir}/scripts/${guide}/script.md and its notes.md, and ${dir}/takes.cjs. takes.cjs holds what the whole app needs: site, blockWrites and hooks; hooks.setup answers the app's requests with invented data (often from a fixtures file). If takes.cjs has no hooks yet, write them now, following "Build the take live" and "Write the takes from the repository" in section 4 of the skill.
2. ${isLive(app) ? `List every request the pages in this video make (reads) and every save its steps make from the live pages themselves: open them with drive.cjs (step 3), which prints REQUESTS NOT ANSWERED and BLOCKED WRITES. ${app.repo ? "Search the code only for what a save must return when the page doesn't show it." : 'There is no code: shape each answer like the real reads drive.cjs prints, and a save answer like the record it changes. Never download, search or read the site\'s JavaScript bundles; the printed reads are all you need.'}` : `From the app's code, list every request the pages in this video make (reads) and every save its steps make.`} For each one hooks.setup does not answer yet, add an answer that tells this video's story with the same invented people and records the app already uses. A save must return what the client expects and change the state the next reads show (a card that moves, a status that changes). Keep other videos working.
3. Check the reads: run node ${SKILL}/scripts/drive.cjs ${dir} ${guide} start, then open each page the video shows (drive.cjs open /path). Each answer lists REQUESTS NOT ANSWERED; fix hooks until none are left for this video's pages. Then drive.cjs stop.
4. Write what you faked, briefly, at the end of ${dir}/scripts/${guide}/notes.md under "## Faked data".`
  return runClaude(key(app.slug, guide), 'fakes', prompt, {
    cwd: dir, env: guideEnv(app), ...onThisMac(app),
    onDone: then && (() => { setTimeout(then, 1500) }),
  })
}

// Scripts written before the demo-data step existed, or imported, never had it.
const fakesMissing = (app: AppConfig, guide: string) => {
  const notes = join(appDir(app.slug), 'scripts', guide, 'notes.md')
  return !!app.fakeSaves && !(existsSync(notes) && readFileSync(notes, 'utf8').includes('## Faked data'))
}

export function startChange(app: AppConfig, guide: string, request: string) {
  const prompt = `${scriptBrief(app, guide)}

Change the script as asked: "${request}"
Keep the table format and the line numbering in order. If the request is about timing, pauses or clicks rather than words, also put it in the notes so filming follows it.`
  return runClaude(key(app.slug, guide), 'change', prompt, { cwd: appDir(app.slug), env: guideEnv(app) })
}

export function startRecord(app: AppConfig, guide: string, from?: string, fakesDone = false) {
  if (!fakesDone && fakesMissing(app, guide)) return startFakes(app, guide, () => { try { startRecord(readApp(app.slug), guide, from, true) } catch {} })
  const writes = app.fakeSaves
    ? `${app.mode === 'local' ? 'The app runs on this Mac, but its data may be shared' : 'The site is live'}: fake every write as the skill describes, block everything else to its host, and confirm the data is unchanged before and after.`
    : 'Writes may go through only if this is a test environment; register afterTake to undo each one. If it looks like production, fake them instead.'
  const part = from ? `\nFilm only from line ${from} on. The lines before it are already filmed and stay as they are: make the voice (only changed lines are remade), update this video's take if the script's actions changed, then run record.cjs with --from ${from} and cut.py, as "Changing part of a video" in section 5 says. Do not film the whole video again.\n` : ''
  const prompt = () => `${shared(app, guide)}
${part}
The invented data this video needs was prepared after the script was written (see "## Faked data" in the notes). If a step fails because a request isn't answered, add that one answer to the hooks and carry on. ${isLive(app) ? 'The script\'s labels were read from the live pages.' : 'The script was written from the code, without opening the app.'} Build this video's take live with drive.cjs, as "Build the take live" in section 4 says: one step at a time in the real page, choosing targets from the page it prints. Where a label on screen differs from the script's wording, correct the script (keep its meaning) and note it in scripts/${guide}/notes.md. Faked data and anything else the whole app needs belong in takes.cjs (site, blockWrites, hooks); add to it only what this video needs, and never write this video's steps there. Run drive.cjs check, then stop, before filming.

Film this video now, following sections 2 to 5 for ${guide}:
- Make the voice with voice "${VOICES[app.voice] ?? 'af_heart'}".
- Build the take from ${isLive(app) ? 'the live pages' : 'the repository section'} and scripts/${guide}/notes.md.
- ${writes}
- Record (up to three tries) and cut. The run is done when final/${guide}.mp4 and final/${guide}.lines.json exist.
Then review the frame sheet as section 6 says, and add what you found to scripts/${guide}/notes.md. Do not write look.json: the person sets the look in the studio. Note look problems in notes.md instead.`
  return runClaude(key(app.slug, guide), 'record', prompt, {
    cwd: appDir(app.slug), env: guideEnv(app), ...onThisMac(app),
    onDone: () => { if (!readRecorded(app.slug, guide)) throw new Error('No finished video was made') },
  })
}

// Films the saved take again with no agent: new voice, same steps. For a changed voice, pronunciation or wording
// that doesn't change what is clicked. About two minutes instead of a full filming run.
export const takeSaved = (slug: string, guide: string) => existsSync(join(appDir(slug), 'scripts', guide, 'take.json'))
export function startRemake(app: AppConfig, guide: string) {
  const s = (name: string) => join(SKILL, 'scripts', name)
  return runSteps(key(app.slug, guide), 'remake', [
    { say: 'Making the voice', cmd: 'python3', args: [s('voice.py'), '.', guide, VOICES[app.voice] ?? 'af_heart'] },
    { say: 'Filming the saved take', cmd: 'node', args: [s('record.cjs'), '.', guide], tries: 3 },
    { say: 'Cutting and checking the video', cmd: 'python3', args: [s('cut.py'), '.', guide] },
  ], { cwd: appDir(app.slug), env: guideEnv(app), failure: 'The saved take did not run. Record again to rebuild it.', ...onThisMac(app) })
}

// Pronunciations: <app>/say.json maps a word to how the voice should say it. Captions keep the real spelling.
const sayFile = (slug: string) => join(appDir(slug), 'say.json')
export function readSay(slug: string): Record<string, string> {
  try { return JSON.parse(readFileSync(sayFile(slug), 'utf8')) } catch { return {} }
}
export function writeSay(slug: string, say: Record<string, unknown>) {
  const clean = Object.fromEntries(Object.entries(say)
    .map(([w, v]) => [String(w).trim().slice(0, 40), String(v).replace(/[|\n\r]/g, ' ').trim().slice(0, 60)])
    .filter(([w, v]) => /^[\p{L}\p{N}][\p{L}\p{N}' .-]*$/u.test(w!) && v))
  writeFileSync(sayFile(slug), JSON.stringify(clean, null, 2) + '\n')
  return clean
}
