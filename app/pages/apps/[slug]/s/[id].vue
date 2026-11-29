<script setup lang="ts">
// A series: planned as a few videos, scripts written together and checked on one page, then filmed one by one.
import { PhArrowDown, PhArrowUp, PhCheck, PhCircleNotch, PhClock, PhDownloadSimple, PhWarningCircle, PhX } from '@phosphor-icons/vue'

type Ep = { title: string, after: string, steps: string[], on: boolean, guide?: string, failed?: string, status?: string, lines?: { id: string, voice: string }[], duration?: number | null, cover?: string | null, job?: { kind: string, step: string } | null }
type Series = { app: { slug: string, name: string }, id: string, task: string, title: string, who: string, state: string, episodes: Ep[], job: { kind: string, state: string, steps: string[], error?: string, started?: number } | null }

const route = useRoute()
const slug = String(route.params.slug)
const id = String(route.params.id)
const base = `/api/apps/${slug}/series/${id}`
const { data: s, error, load } = usePoll<Series>(() => base, x => !x || ['planning', 'scripts', 'filming'].includes(x.state), 2000)
const problem = ref('')
const notice = ref('')
const post = async (path: string, body?: object) => {
  problem.value = ''
  try { s.value = { ...s.value!, ...(await $fetch<Series>(`${base}${path}`, { method: 'POST', body })) }; load() } catch (e) { problem.value = errorText(e) }
}

// The plan, as the person edits it: which videos stay, their names and their order.
const plan = ref<{ index: number, title: string, on: boolean }[]>([])
watch(() => s.value?.state === 'outline' ? s.value.episodes : null, (eps) => {
  if (eps && !plan.value.length) plan.value = eps.map((e, index) => ({ index, title: e.title, on: e.on }))
}, { immediate: true })
const keptPlan = computed(() => plan.value.filter(p => p.on))
function shift(i: number, by: number) {
  const j = i + by
  if (j < 0 || j >= plan.value.length) return
  const list = [...plan.value]
  ;[list[i], list[j]] = [list[j]!, list[i]!]
  plan.value = list
}
const openSteps = ref(-1)

const kept = computed(() => (s.value?.episodes ?? []).filter(e => e.on && e.guide))
const picked = ref(0)
const current = computed(() => kept.value[picked.value])
const scriptsReady = computed(() => kept.value.filter(e => e.lines?.length).length)
const filmed = computed(() => kept.value.filter(e => e.duration))
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const total = computed(() => mmss(filmed.value.reduce((n, e) => n + (e.duration ?? 0), 0)))
const playlist = computed(() => ['filming', 'done', 'stopped'].includes(s.value?.state ?? ''))

async function download() {
  problem.value = ''
  try {
    const r = await $fetch<{ folder: string, count: number }>(`${base}/download`, { method: 'POST' })
    notice.value = `Saved ${r.count} ${r.count === 1 ? 'video' : 'videos'} to Downloads, in “${r.folder}”.`
  } catch (e) { problem.value = errorText(e) }
}
const confirmDelete = ref(false)
async function remove() {
  confirmDelete.value = false
  try { await $fetch(base, { method: 'DELETE' }); await navigateTo(`/apps/${slug}`) } catch (e) { problem.value = errorText(e) }
}
const menu = computed(() => [
  ...(s.value?.state === 'stopped' ? [{ label: 'Film the rest', run: () => post('/film') }] : []),
  ...(s.value?.state === 'scripts' ? [{ label: 'Stop writing', run: () => post('/stop') }] : []),
  { label: 'Delete the series', run: () => { confirmDelete.value = true }, danger: true, disabled: ['scripts', 'filming'].includes(s.value?.state ?? '') },
])
const n = (i: number) => String(i + 1).padStart(2, '0')
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <TopBar :crumbs="[{ label: s?.app.name ?? '', to: `/apps/${slug}` }, { label: s?.title ?? '' }]">
      <MoreMenu :items="menu" />
      <button v-if="s?.state === 'filming'" type="button" class="btn btn-secondary" @click="post('/stop')">Stop</button>
      <button v-else-if="s?.state === 'review' || s?.state === 'scripts'" type="button" class="btn btn-primary" :disabled="s.state === 'scripts' || !scriptsReady" @click="post('/film')"><span class="rec-dot" />Film all {{ scriptsReady || '' }}</button>
      <button v-else-if="playlist" type="button" class="btn btn-primary" :disabled="!filmed.length" @click="download"><PhDownloadSimple :size="16" />Download all</button>
    </TopBar>
    <p v-if="error || problem" class="m-0 border-b border-line px-4 py-2 text-rec" role="alert">{{ problem || error }}</p>
    <p v-else-if="notice" class="m-0 flex items-center gap-3 border-b border-line px-4 py-2 text-muted" role="status">{{ notice }}<button type="button" class="btn btn-plain btn-icon ml-auto h-6" aria-label="Dismiss" @click="notice = ''"><PhX :size="14" /></button></p>

    <!-- Planning -->
    <main v-if="s?.state === 'planning'" class="mx-auto flex w-full max-w-[620px] flex-1 flex-col gap-4 px-6 py-12">
      <h1 class="m-0 font-serif text-[26px] leading-tight font-medium">{{ s.task }}</h1>
      <JobProgress v-if="s.job" :job="s.job" />
      <button v-if="s.job?.state === 'error'" type="button" class="btn btn-secondary self-start" @click="post('/retry')">Plan again</button>
    </main>

    <!-- The plan: keep, rename and order the videos -->
    <main v-else-if="s?.state === 'outline'" class="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <h1 class="m-0 font-serif text-[26px] leading-tight font-medium">{{ s.title }}</h1>
        <p class="meta m-0 mt-1">For {{ s.who || 'your users' }}. One task per video, in the order they're watched. Untick any you don't want, and rename or move the rest.</p>
      </div>
      <ol class="m-0 flex list-none flex-col gap-2 p-0">
        <li v-for="(p, i) in plan" :key="p.index" class="flex flex-col border" :class="p.on ? 'border-ink' : 'border-line'">
          <div class="flex items-center gap-3 p-3">
            <input v-model="p.on" type="checkbox" class="flex-none accent-[var(--text)]" :aria-label="`Keep ${p.title}`">
            <span class="w-6 flex-none font-mono text-[13px] text-muted">{{ p.on ? n(keptPlan.indexOf(p)) : '–' }}</span>
            <span class="flex min-w-0 flex-1 flex-col gap-0.5" :class="{ 'opacity-50': !p.on }">
              <input v-model="p.title" maxlength="120" :aria-label="`Name of video ${i + 1}`" class="m-0 w-full border-0 bg-transparent p-0 font-medium text-ink outline-none focus-visible:underline">
              <span class="text-[13px] text-muted">After watching, they can {{ s.episodes[p.index]?.after.replace(/^./, c => c.toLowerCase()) }}</span>
            </span>
            <button type="button" class="btn btn-plain h-7 flex-none text-[12px] text-muted" :aria-expanded="openSteps === i" @click="openSteps = openSteps === i ? -1 : i">{{ s.episodes[p.index]?.steps.length }} steps</button>
            <span class="flex flex-none">
              <button type="button" class="btn btn-plain btn-icon h-7" aria-label="Move up" :disabled="i === 0" @click="shift(i, -1)"><PhArrowUp :size="14" /></button>
              <button type="button" class="btn btn-plain btn-icon h-7" aria-label="Move down" :disabled="i === plan.length - 1" @click="shift(i, 1)"><PhArrowDown :size="14" /></button>
            </span>
          </div>
          <ol v-if="openSteps === i" class="m-0 flex list-decimal flex-col gap-1 border-t border-line py-3 pr-4 pl-[68px] text-[13px] text-muted">
            <li v-for="(st, j) in s.episodes[p.index]?.steps" :key="j">{{ st }}</li>
          </ol>
        </li>
      </ol>
      <p class="meta m-0">{{ keptPlan.length }} {{ keptPlan.length === 1 ? 'video' : 'videos' }} · about {{ keptPlan.reduce((t, p) => t + (s!.episodes[p.index]?.steps.length ?? 0) * 5, 0) }} s in all</p>
      <div class="flex gap-2">
        <button type="button" class="btn btn-primary" :disabled="!keptPlan.length" @click="post('/approve', { episodes: plan })">Write {{ keptPlan.length }} {{ keptPlan.length === 1 ? 'script' : 'scripts' }}</button>
        <button type="button" class="btn btn-plain" @click="plan = []; post('/retry')">Plan again</button>
      </div>
    </main>

    <!-- Scripts: written two at a time, checked here before anything is filmed -->
    <main v-else-if="s && !playlist" class="mx-auto flex w-full max-w-[1000px] flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <h1 class="m-0 font-serif text-[26px] leading-tight font-medium">Check the scripts</h1>
        <p class="meta m-0 mt-1">{{ s.state === 'scripts' ? `Writing ${kept.length - scriptsReady} more. ` : '' }}Nothing is filmed until you press Film all. To change a script, open it and ask for the change, as for one video.</p>
      </div>
      <div class="grid grid-cols-[280px_1fr] gap-6 max-md:grid-cols-1">
        <ol class="m-0 flex list-none flex-col self-start border-t border-line p-0">
          <li v-for="(e, i) in kept" :key="e.guide">
            <button type="button" class="flex w-full cursor-pointer items-center gap-3 border-0 border-b border-line bg-transparent px-2 py-3 text-left text-ink" :class="picked === i ? 'bg-hover' : ''" @click="picked = i">
              <span class="w-6 font-mono text-[13px] text-muted">{{ n(i) }}</span>
              <span class="min-w-0 flex-1 truncate">{{ e.title }}</span>
              <PhWarningCircle v-if="e.failed" :size="15" class="text-rec" />
              <PhCheck v-else-if="e.lines?.length" :size="15" class="text-muted" />
              <PhCircleNotch v-else-if="e.job" :size="15" class="spin text-muted" />
              <PhClock v-else :size="15" class="text-muted" />
            </button>
          </li>
        </ol>
        <section v-if="current" class="flex flex-col gap-3">
          <div class="flex items-center justify-between gap-3">
            <h2 class="m-0 text-[15px] font-medium">{{ current.title }}</h2>
            <NuxtLink v-if="current.lines?.length" :to="`/apps/${slug}/v/${current.guide}`" class="btn btn-secondary h-7 text-[13px]">Open to change it</NuxtLink>
          </div>
          <ol v-if="current.lines?.length" class="m-0 flex list-none flex-col border-t border-line p-0">
            <li v-for="l in current.lines" :key="l.id" class="flex gap-4 border-b border-line py-2.5">
              <span class="w-8 flex-none font-mono text-[12px] text-muted">{{ l.id }}</span>
              <span>{{ l.voice }}</span>
            </li>
          </ol>
          <template v-else-if="current.failed">
            <p class="m-0 text-rec">{{ current.failed }}</p>
            <button type="button" class="btn btn-secondary self-start" @click="post('/retry', { guide: current.guide })">Write it again</button>
          </template>
          <p v-else class="meta m-0">{{ current.job ? current.job.step || 'Being written now.' : 'Waits for the ones before it.' }}</p>
        </section>
      </div>
    </main>

    <!-- The series as a playlist, filling in as the queue films -->
    <main v-else-if="s" class="mx-auto flex w-full max-w-[1000px] flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <h1 class="m-0 font-serif text-[26px] leading-tight font-medium">{{ s.title }}</h1>
        <p class="meta m-0 mt-1">{{ kept.length }} videos · {{ filmed.length }} filmed{{ filmed.length ? `, ${total} so far` : '' }}{{ s.who ? ` · for ${s.who}` : '' }}{{ s.state === 'stopped' ? ' · stopped' : '' }}</p>
      </div>
      <ol class="m-0 flex list-none flex-col border-t border-line p-0">
        <li v-for="(e, i) in kept" :key="e.guide" class="flex items-center gap-4 border-b border-line py-3">
          <span class="w-6 flex-none font-mono text-[13px] text-muted">{{ n(i) }}</span>
          <img v-if="e.cover" :src="`/api/apps/${slug}/videos/${e.guide}/frame/${e.cover}.jpg`" alt="" class="frame block aspect-[1440/750] w-[150px] flex-none object-cover">
          <span v-else class="frame unfilmed block aspect-[1440/750] w-[150px] flex-none" />
          <span class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="font-medium">{{ e.title }}</span>
            <span class="truncate text-[13px]" :class="e.failed ? 'text-rec' : 'text-muted'">{{ e.failed || (e.job ? e.job.step || 'Starting' : e.duration ? 'Filmed' : s.state === 'filming' ? 'Waiting' : 'Not filmed') }}</span>
          </span>
          <span class="meta inline-flex w-[90px] flex-none items-center justify-end gap-1.5">
            <template v-if="e.duration && !e.job"><PhCheck :size="15" />{{ mmss(e.duration) }}</template>
            <template v-else-if="e.job"><span class="rec-dot pulse" />{{ e.job.kind === 'fakes' ? 'Preparing' : 'Filming' }}</template>
            <template v-else-if="e.failed"><PhWarningCircle :size="15" class="text-rec" /><span class="text-rec">Stopped</span></template>
            <template v-else><PhClock :size="15" />Waiting</template>
          </span>
          <span class="flex w-[100px] flex-none justify-end">
            <button v-if="e.failed" type="button" class="btn btn-secondary h-7 text-[13px]" @click="post('/retry', { guide: e.guide })">Try again</button>
            <NuxtLink v-else :to="`/apps/${slug}/v/${e.guide}`" class="btn btn-plain h-7 text-[13px]">Open</NuxtLink>
          </span>
        </li>
      </ol>
      <p class="meta m-0">A video that stops doesn't stop the series: the next one starts, and you try the stopped one again after. Download all saves them numbered, in watching order, into one folder.</p>
    </main>

    <ConfirmDialog
      :open="confirmDelete" :title="`Delete the series “${s?.title}”?`" danger action="Delete"
      body="Only the series goes. Its videos stay in the app as ordinary videos." @confirm="remove" @cancel="confirmDelete = false"
    />
  </div>
</template>
