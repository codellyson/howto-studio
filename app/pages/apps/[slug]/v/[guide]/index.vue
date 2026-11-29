<script setup lang="ts">
import { PhArrowClockwise, PhChatCircle, PhDownloadSimple, PhHeadphones, PhX } from '@phosphor-icons/vue'
import type { Pin } from '~/components/PinsEditor.vue'

const { slug, guide, base, data: video, error, load, frame, lengths, oneWayLines } = useVideo()
const selected = ref('')
const ask = ref('')
const problem = ref('')
const showNotes = ref(false)
const confirmRecord = ref(false)
const tab = ref<'script' | 'look'>('script')
const view = computed(() => video.value?.overlay)
useHead(() => ({ style: view.value?.css ? [{ key: 'overlay-css', innerHTML: view.value.css }] : [] }))

async function saveLook(look: object, scope: 'app' | 'video') {
  problem.value = ''
  try {
    const o = await $fetch<Overlay>(`${base}/look`, { method: 'PUT', body: { look, scope } })
    if (video.value) video.value.overlay = o
  } catch (e) { problem.value = errorText(e) }
}
async function savePins(pins: Pin[]) {
  problem.value = ''
  try {
    const o = await $fetch<Overlay>(`${base}/pins`, { method: 'PUT', body: { pins } })
    if (video.value) video.value.overlay = o
  } catch (e) { problem.value = errorText(e) }
}
async function restyle() {
  problem.value = ''
  try {
    await $fetch(`${base}/restyle`, { method: 'POST' })
    load()
  } catch (e) { problem.value = errorText(e) }
}

watch(video, (v) => { if (v?.lines.length && !v.lines.some(l => l.id === selected.value)) selected.value = v.lines[0]!.id })
const line = computed(() => video.value?.lines.find(l => l.id === selected.value))
const working = computed(() => video.value?.job?.state === 'working')

// One page for a video. Filming and watching are states of it: while a take is filmed the picture shows progress,
// and once there is a video the picture is the player.
const filming = computed(() => working.value && ['record', 'remake'].includes(video.value?.job?.kind ?? ''))
// Demo data and filming drive a real browser; its latest picture shows behind the steps.
const driving = computed(() => filming.value || (working.value && video.value?.job?.kind === 'fakes'))
const player = ref<HTMLVideoElement>()
const playing = ref('')
const recorded = computed(() => video.value?.recorded?.lines ?? [])
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const times = computed(() => Object.fromEntries(recorded.value.map(l => [l.id, mmss(l.t)])))
const watching = computed(() => !!video.value?.recorded && !filming.value && tab.value === 'script')
function pick(id: string) {
  selected.value = id
  const l = recorded.value.find(x => x.id === id)
  if (!watching.value || !l || !player.value) return
  playing.value = id
  player.value.currentTime = l.t
  player.value.play()
}
function onTime() {
  const t = player.value?.currentTime ?? 0
  playing.value = [...recorded.value].reverse().find(l => l.t <= t + 0.05)?.id ?? ''
}
const listened = ref(false)
const storeKey = computed(() => `listened:${slug}/${guide}:${video.value?.recorded?.duration}`)
watch(storeKey, (k) => { try { listened.value = localStorage.getItem(k) === '1' } catch {} }, { immediate: true })
watch(listened, (v) => { try { localStorage.setItem(storeKey.value, v ? '1' : '0') } catch {} })

const saved = ref('')
async function download() {
  problem.value = ''
  try { saved.value = (await $fetch<{ file: string }>(`${base}/download`, { method: 'POST' })).file } catch (e) { problem.value = errorText(e) }
}
async function showInFinder() {
  problem.value = ''
  try { await $fetch(`${base}/reveal`, { method: 'POST' }) } catch (e) { problem.value = errorText(e) }
}
async function stop() {
  try { await $fetch(`${base}/stop`, { method: 'POST' }) } catch (e) { problem.value = errorText(e) }
  load()
}
const menu = computed(() => {
  const v = video.value
  if (!v) return []
  return [
    ...(v.lines.length ? [{ label: 'Rename', run: startRename, disabled: working.value }] : []),
    ...(v.notes ? [{ label: showNotes.value ? 'Hide notes' : 'Show notes', run: () => { showNotes.value = !showNotes.value } }] : []),
    ...(v.recorded ? [
      { label: 'Look and marks', run: () => { tab.value = 'look' } },
      { label: 'Record again', run: () => { confirmRecord.value = true }, disabled: working.value },
      { label: 'Show in Finder', run: showInFinder },
    ] : []),
    { label: 'Delete', run: () => { confirmDelete.value = true }, danger: true, disabled: working.value },
  ]
})

function move(by: number) {
  const lines = video.value?.lines ?? []
  const next = lines[lines.findIndex(l => l.id === selected.value) + by]
  if (next) selected.value = next.id
}
function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement).closest('input, textarea, select, dialog')) return
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); move(1) }
  if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); move(-1) }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

async function saveLine(id: string, voice: string) {
  problem.value = ''
  try {
    const r = await $fetch<{ lines: Line[] }>(`${base}/lines/${id}`, { method: 'PATCH', body: { voice } })
    if (video.value) video.value.lines = r.lines
    load()
  } catch (e) { problem.value = errorText(e) }
}

// A script run that failed can be started again, from the saved request or an edited one.
const retryTask = ref('')
watch(video, (v) => { if (v && !retryTask.value) retryTask.value = v.task }, { immediate: true })
async function retry() {
  problem.value = ''
  try {
    await $fetch(`${base}/retry`, { method: 'POST', body: { task: retryTask.value } })
    load()
  } catch (e) { problem.value = errorText(e) }
}

const redo = ref(false)
const picking = computed(() => !working.value && !redo.value && !!video.value?.outline && !video.value.outline.chosen && video.value.job?.state !== 'error')
async function choose(angle: number, steps: string[]) {
  problem.value = ''
  try {
    await $fetch(`${base}/outline`, { method: 'POST', body: { angle, steps } })
    load()
  } catch (e) { problem.value = errorText(e) }
}
async function retryAndClose() {
  await retry()
  if (!problem.value) redo.value = false
}

// The script check's flags, as one change request for the agent.
const checks = computed(() => video.value?.checks)
async function fixFlags() {
  const c = checks.value
  if (!c?.count) return
  const items = [...c.video, ...Object.entries(c.lines).flatMap(([id, list]) => list.map(t => `${id}: ${t}`))]
  ask.value = `Fix what the script check found, keeping the task and the ending:\n${items.map(t => `- ${t}`).join('\n')}`
  await sendAsk()
}

// One flag at a time: the agent fixes only that line, or the person keeps the line as it is.
async function fixOne(id: string, flag: string) {
  ask.value = id === 'video' ? `${flag} Change as little as needed.` : `Line ${id}: ${flag} Fix only that line and keep the rest of the script as it is.`
  await sendAsk()
}
async function keepOne(id: string, flag: string) {
  problem.value = ''
  try {
    const c = await $fetch<NonNullable<Video['checks']>>(`${base}/keep`, { method: 'POST', body: { flag: `${id}: ${flag}` } })
    if (video.value) video.value.checks = c
  } catch (e) { problem.value = errorText(e) }
}

async function sendAsk() {
  if (!ask.value.trim()) return
  problem.value = ''
  try {
    await $fetch(`${base}/ask`, { method: 'POST', body: { request: ask.value } })
    ask.value = ''
    load()
  } catch (e) { problem.value = errorText(e) }
}

// Quick: the saved take replayed with the current voice and pronunciations, no agent.
async function remake() {
  confirmRecord.value = false
  problem.value = ''
  try {
    await $fetch(`${base}/remake`, { method: 'POST' })
    load()
  } catch (e) { problem.value = errorText(e) }
}

const renaming = ref(false)
const newTitle = ref('')
function startRename() { newTitle.value = video.value?.title ?? ''; renaming.value = true }
async function rename() {
  problem.value = ''
  try {
    const r = await $fetch<{ title: string }>(base, { method: 'PATCH', body: { title: newTitle.value } })
    if (video.value) video.value.title = r.title
    renaming.value = false
  } catch (e) { problem.value = errorText(e); renaming.value = false }
}

const confirmDelete = ref(false)
async function remove() {
  confirmDelete.value = false
  problem.value = ''
  try {
    await $fetch(base, { method: 'DELETE' })
    await navigateTo(`/apps/${slug}`)
  } catch (e) { problem.value = errorText(e) }
}

async function record(from?: string) {
  confirmRecord.value = false
  problem.value = ''
  try {
    await $fetch(`${base}/record`, { method: 'POST', body: from ? { from } : {} })
    load()
  } catch (e) { problem.value = errorText(e) }
}

const shotMeta = computed(() => {
  if (!line.value) return ''
  const len = lengths.value[line.value.id]
  return `SHOT ${line.value.id.replace(/^L/, '')}${len ? ` · ${len.toFixed(1)} s` : ''}`
})
</script>

<template>
  <div class="flex h-screen min-h-[640px] flex-col overflow-hidden">
    <TopBar :crumbs="[{ label: video?.app.name ?? '', to: `/apps/${slug}` }, ...(video?.series ? [{ label: video.series.title, to: `/apps/${slug}/s/${video.series.id}` }] : []), { label: video?.title ?? '' }]">
      <span v-if="filming" class="meta flex items-center gap-1.5 max-md:hidden"><span class="rec-dot pulse" />{{ video?.job?.kind === 'remake' ? 'Remaking' : 'Filming' }}</span>
      <MoreMenu :items="menu" />
      <button v-if="filming" type="button" class="btn btn-secondary" @click="stop">Stop</button>
      <button v-else-if="video?.recorded" type="button" class="btn btn-primary" @click="download"><PhDownloadSimple :size="16" />Download</button>
      <button v-else-if="video?.lines.length" type="button" class="btn btn-primary" :disabled="working" @click="record()"><span class="rec-dot" />Record</button>
    </TopBar>

    <p v-if="error || problem || (video?.job?.state === 'error' && video.lines.length)" class="m-0 border-b border-line px-4 py-2 text-rec" role="alert">{{ problem || error || video?.job?.error }}</p>
    <p v-else-if="saved" class="m-0 flex items-center gap-3 border-b border-line px-4 py-2 text-muted" role="status">Saved to Downloads as “{{ saved }}”.<button type="button" class="btn btn-plain btn-icon ml-auto h-6" aria-label="Dismiss" @click="saved = ''"><PhX :size="14" /></button></p>
    <div v-else-if="checks?.count && !working && video?.status !== 'done'" class="flex items-center gap-3 border-b border-line px-4 py-2" role="status">
      <span class="text-oneway">{{ checks.count === 1 ? '1 thing' : `${checks.count} things` }} to fix before filming.</span>
      <span v-for="v in checks.video" :key="v" class="meta flex items-center gap-1 max-lg:hidden">{{ v }}
        <button type="button" class="btn btn-plain h-6 px-1.5 text-[12px] text-ink" @click="fixOne('video', v)">Fix</button>
        <button type="button" class="btn btn-plain h-6 px-1.5 text-[12px]" @click="keepOne('video', v)">Keep</button>
      </span>
      <button type="button" class="btn btn-secondary ml-auto h-7" @click="fixFlags">Fix all</button>
    </div>
    <p v-else-if="video?.status === 'changed'" class="m-0 flex items-center gap-3 border-b border-line px-4 py-2 text-muted">
      The script changed after filming.{{ video.firstChanged && view?.restyle ? ` Line ${video.firstChanged.replace(/^L/, '')} is the first change; the lines before it can stay.` : ' Record again to update the video.' }}
      <button v-if="video.firstChanged && view?.restyle" type="button" class="btn btn-secondary ml-auto h-7" @click="record(video.firstChanged)">Film from line {{ video.firstChanged.replace(/^L/, '') }}</button>
    </p>
    <div v-else-if="working && !driving && video?.job && video.lines.length" class="border-b border-line px-4 py-2"><JobProgress compact :job="video.job" :stop-url="`${base}/stop`" @stopped="load" /></div>
    <p v-else-if="view?.stale" class="m-0 flex items-center gap-3 border-b border-line px-4 py-2 text-muted">The look or marks changed. The video still has the old ones.<button type="button" class="btn btn-secondary h-7" @click="restyle">Make the video again</button></p>

    <div class="flex min-h-0 flex-1">
      <div class="flex w-[42%] max-w-[520px] min-w-[380px] flex-none flex-col border-r border-line">
      <section class="min-h-0 flex-1 overflow-y-auto" :aria-label="tab === 'look' ? 'Look' : 'Script'">
        <div v-if="tab === 'look'" class="mx-4 mt-3 flex items-center justify-between border-b border-line pb-2">
          <span class="font-medium">Look and marks</span>
          <button type="button" class="btn btn-plain h-7 text-[13px]" @click="tab = 'script'"><PhX :size="14" />Close</button>
        </div>
        <template v-if="tab === 'look' && video?.lines.length">
          <p v-if="!video.recorded" class="m-0 p-4 text-muted">Record the video first. Then you can change how captions and the cursor look.</p>
          <p v-else-if="!view?.restyle" class="m-0 p-4 text-muted">This video was filmed before looks could change. Record it again to change its look.</p>
          <LookPanel
            v-else :look="view.look" :scope="view.scope" :choices="view.choices" :backgrounds="view.backgrounds" :app-name="video.app.name" :busy="working" :stale="view.stale"
            @change="saveLook" @render="restyle"
          />
        </template>
        <div v-if="video && !video.lines.length" class="flex flex-col gap-2 p-4" aria-live="polite">
          <OutlinePicker v-if="picking" :outline="video.outline!" :busy="working" @choose="choose" @redo="redo = true" />
          <JobProgress v-else-if="video.job && !redo" :job="video.job" :stop-url="`${base}/stop`" @stopped="load" />
          <p v-else-if="!redo" class="m-0 font-medium">No script yet</p>
          <form v-if="!working && (video.job?.state === 'error' || redo)" class="mt-4 flex flex-col gap-2" @submit.prevent="retryAndClose">
            <label for="retry-task" class="font-medium">What the video should show</label>
            <textarea id="retry-task" v-model="retryTask" rows="3" maxlength="500" required class="field h-auto resize-none py-2 leading-[1.4]" />
            <div class="flex gap-2">
              <button class="btn btn-primary"><PhArrowClockwise :size="16" />{{ redo || !video.outline?.chosen || retryTask !== video.outline?.task ? 'Draft outlines again' : 'Write the script again' }}</button>
              <button v-if="redo" type="button" class="btn btn-plain" @click="redo = false">Back to the outlines</button>
            </div>
          </form>
        </div>
        <template v-else-if="video && tab === 'script'">
          <ScriptLines :lines="video.lines" :selected="watching ? playing || selected : selected" :times="watching ? times : undefined" :done="filming ? 0 : undefined" :one-way="oneWayLines" :flags="checks?.lines" :editable="!working" @fix="fixOne" @keep="keepOne" @select="pick" @save="saveLine">
            <template v-if="view?.restyle" #selected="{ id }">
              <div v-if="id !== video.lines[0]?.id" class="ml-[46px] pr-[10px] pb-2">
                <button type="button" class="btn btn-plain h-7 px-2 text-[13px]" :disabled="working" @click="record(id)"><span class="rec-dot" />Film again from here</button>
              </div>
              <PinsEditor :line="id" :targets="view.lines[id]?.targets ?? []" :pins="view.pins" :disabled="working" @save="savePins" />
            </template>
          </ScriptLines>
        </template>
      </section>
      <form v-if="video?.lines.length && tab === 'script' && !filming" class="relative flex-none border-t border-line p-3" @submit.prevent="sendAsk">
        <label for="ask" class="sr-only">Ask for a change</label>
        <PhChatCircle :size="16" class="pointer-events-none absolute top-5 left-6 text-muted" />
        <input id="ask" v-model="ask" :disabled="working" placeholder="Ask for a change…" class="field w-full pl-9 disabled:opacity-40">
      </form>
      </div>

      <main class="flex min-w-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto p-6">
        <div v-if="driving" class="flex w-full max-w-[860px] flex-col gap-3" aria-live="polite">
          <template v-if="video?.live">
            <figure class="m-0 flex flex-col gap-1.5">
              <img :src="`${base}/live?v=${video.live.t}`" alt="The app as the agent sees it now" class="frame block aspect-[1440/750] w-full object-cover object-top">
              <figcaption v-if="video.live.note" class="meta text-center">{{ video.live.note }}</figcaption>
            </figure>
            <JobProgress v-if="video?.job" :job="video.job" :stop-url="`${base}/stop`" @stopped="load" />
          </template>
          <div v-else class="frame unfilmed grid aspect-[1440/750] w-full place-items-center px-10">
            <div class="w-full max-w-[480px] border border-line bg-page p-5">
              <JobProgress v-if="video?.job" :job="video.job" :stop-url="`${base}/stop`" @stopped="load" />
            </div>
          </div>
          <p class="meta m-0 text-center">{{ video?.lines.length ?? 0 }} lines · saves are answered in the browser, so nothing real changes</p>
        </div>
        <div v-else-if="watching && video?.recorded" class="flex w-full max-w-[860px] flex-col gap-3">
          <div class="frame">
            <video
              ref="player" :src="`${base}/video?v=${video.recorded.duration}`" :poster="recorded.at(-1) ? frame(recorded.at(-1)!.id) ?? undefined : undefined"
              controls preload="metadata" class="block aspect-[1440/900] w-full bg-black" @timeupdate="onTime"
            />
          </div>
          <p class="meta m-0 text-center">{{ mmss(video.recorded.duration) }} · {{ recorded.length }} lines · click a line to jump to it</p>
          <FrameStrip :lines="recorded" :src="frame" :lengths="lengths" :selected="playing" :times="times" :one-way="oneWayLines" @pick="pick" />
          <label class="mt-1 flex cursor-pointer items-center gap-2 self-center text-[13px] text-muted">
            <input v-model="listened" type="checkbox" class="m-0 size-4 accent-[var(--text)]"><PhHeadphones :size="15" />I've listened to it
          </label>
        </div>
        <div v-else class="flex w-full max-w-[860px] flex-col gap-3">
          <StageFrame :src="line ? frame(line.id) : null" :subtitle="view?.restyle ? undefined : line?.voice" :full="view?.restyle" :on-screen="line?.screen" :alt="line ? `Shot ${line.id.replace(/^L/, '')}` : ''">
            <OverlayLayer
              v-if="view?.restyle && line && view.lines[line.id] && view.size" :html="view.lines[line.id]!.html" :size="view.size" :color="view.look.cursor.color ?? '#1E97F1'"
            />
          </StageFrame>
          <p v-if="line" class="meta m-0 text-center">{{ shotMeta }}<template v-if="oneWayLines.includes(line.id)"> · <span class="text-oneway">can't be undone</span></template></p>
          <FrameStrip v-if="video?.lines.length" :lines="video.lines" :src="frame" :lengths="lengths" :selected="selected" :one-way="oneWayLines" @pick="selected = $event" />
        </div>
      </main>
    </div>

    <aside v-if="showNotes && video?.notes" class="land fixed top-[60px] right-4 z-10 max-h-[70vh] w-[420px] overflow-auto border border-ink bg-page p-4 text-[13px] whitespace-pre-wrap" aria-label="Notes from reading the code">{{ video.notes }}</aside>

    <ConfirmDialog
      :open="confirmRecord" title="Record this video again?"
      :body="video?.canRemake
        ? 'Remake replays the saved take with the current voice and pronunciations, in about 2 minutes. Record again rebuilds the take from the page, for when the clicks changed. The current video is replaced when the new one is done.'
        : 'The current video is replaced when the new one is done.'"
      :action="video?.canRemake ? 'Remake' : 'Record again'" :alt="video?.canRemake ? 'Record again' : undefined"
      @confirm="video?.canRemake ? remake() : record()" @alt="record()" @cancel="confirmRecord = false"
    />
    <ConfirmDialog :open="renaming" title="Rename the video" action="Rename" @confirm="rename" @cancel="renaming = false">
      <label for="title" class="sr-only">Name</label>
      <input id="title" v-model="newTitle" maxlength="120" class="field w-full" @keydown.enter.prevent="rename">
    </ConfirmDialog>
    <ConfirmDialog
      :open="confirmDelete" :title="`Delete “${video?.title ?? guide}”?`" danger action="Delete"
      body="It leaves the studio. Its files are kept on disk in the app's .removed folder, so it can be found by hand."
      @confirm="remove" @cancel="confirmDelete = false"
    />
  </div>
</template>
