<script setup lang="ts">
import { PhCheck, PhCircleNotch, PhClock, PhPlay, PhStack, PhWarningCircle } from '@phosphor-icons/vue'

type Video = { guide: string, title: string, status: string, duration: number | null, cover: string | null }
type SeriesCard = { id: string, title: string, state: string, count: number, filmed: number, cover: Video | null }
type App = { slug: string, name: string, summary?: object, videos: Video[], series: SeriesCard[], job: { state: string } | null }

const slug = String(useRoute().params.slug)
const { data: app, error } = usePoll<App>(() => `/api/apps/${slug}`, a => !!a && (a.job?.state === 'working' || a.series.some(x => ['planning', 'scripts', 'filming'].includes(x.state)) || a.videos.some(v => v.status === 'writing' || v.status === 'planning' || v.status === 'preparing' || v.status === 'recording' || v.status === 'rendering')), 2000)
const task = ref('')
// One video, or a series: a few short videos planned from one request and filmed one after another.
const kind = ref<'one' | 'series'>('one')
const layout = ref<'grid' | 'list'>('grid')
const sending = ref(false)
const problem = ref('')

async function start() {
  sending.value = true
  problem.value = ''
  try {
    if (kind.value === 'series') {
      const r = await $fetch<{ id: string }>(`/api/apps/${slug}/series`, { method: 'POST', body: { task: task.value } })
      await navigateTo(`/apps/${slug}/s/${r.id}`)
      return
    }
    const r = await $fetch<{ guide: string }>(`/api/apps/${slug}/videos`, { method: 'POST', body: { task: task.value } })
    await navigateTo(`/apps/${slug}/v/${r.guide}`)
  } catch (e) { problem.value = errorText(e) } finally { sending.value = false }
}

// Import a script written elsewhere: a skill table, or plain lines that become the voice.
const importing = ref(false)
const importName = ref('')
const importText = ref('')
async function readFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  importText.value = await file.text()
  if (!importName.value) importName.value = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')
}
async function importScript() {
  sending.value = true
  problem.value = ''
  try {
    const r = await $fetch<{ guide: string }>(`/api/apps/${slug}/videos/import`, { method: 'POST', body: { text: importText.value, name: importName.value } })
    await navigateTo(`/apps/${slug}/v/${r.guide}`)
  } catch (e) { problem.value = errorText(e) } finally { sending.value = false }
}

const SERIES_LABEL: Record<string, string> = { planning: 'Planning', outline: 'Pick the videos', scripts: 'Writing scripts', review: 'Check the scripts', filming: 'Filming', done: 'Filmed', stopped: 'Stopped' }
const LABEL: Record<string, string> = { done: 'Up to date', changed: 'Script changed', draft: 'Not filmed yet', planning: 'Drafting outlines', preparing: 'Preparing demo data', outline: 'Pick an outline', writing: 'Writing the script', recording: 'Recording', rendering: 'Making it again', failed: 'Could not write the script' }
const link = (v: Video) => `/apps/${slug}/v/${v.guide}`
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <TopBar :crumbs="[{ label: app?.name ?? '' }]">
      <MoreMenu :items="[{ label: 'Settings', run: () => navigateTo(`/settings?app=${slug}`) }]" />
    </TopBar>

    <main class="mx-auto flex w-full max-w-[1180px] flex-1 flex-col gap-8 px-8 pt-10 pb-12 max-sm:px-4">
      <p v-if="error" class="m-0 text-rec" role="alert">{{ error }}</p>
      <section v-if="app" class="flex flex-col items-center gap-3">
        <h1 class="m-0 text-center font-serif text-[30px] leading-[1.15] font-medium tracking-[-0.01em]">What should {{ app.name }} users learn next?</h1>
        <p v-if="app.job?.state === 'working'" class="m-0 text-muted">The code is still being read. <NuxtLink :to="`/connect?app=${slug}`">Watch</NuxtLink></p>
        <form class="flex w-full max-w-[720px] gap-2" @submit.prevent="start">
          <label for="task" class="sr-only">Describe the next video</label>
          <input id="task" v-model="task" required minlength="4" maxlength="500" :placeholder="kind === 'series' ? 'e.g. Getting started for a new user' : 'e.g. How a photographer shares an album for review'" class="field min-w-0 flex-1">
          <button :disabled="sending || app.job?.state === 'working'" class="btn btn-primary">{{ sending ? 'Starting' : kind === 'series' ? 'Plan the series' : 'Write script' }}</button>
        </form>
        <span class="flex border border-ink" role="radiogroup" aria-label="How many videos">
          <button
            v-for="m in (['one', 'series'] as const)" :key="m" type="button" role="radio" :aria-checked="kind === m"
            class="flex h-[28px] cursor-pointer items-center gap-1.5 border-0 border-l border-ink px-3 text-[13px] first:border-l-0"
            :class="kind === m ? 'bg-ink text-page' : 'bg-page text-ink hover:bg-hover'" @click="kind = m"
          ><component :is="m === 'one' ? PhPlay : PhStack" :size="14" />{{ m === 'one' ? 'One video' : 'A series' }}</button>
        </span>
        <p v-if="kind === 'series'" class="meta m-0">A few short videos, one task each, planned together and filmed one after another.</p>
        <button v-if="!importing && kind === 'one'" type="button" class="btn btn-plain h-7 text-[13px] text-muted" @click="importing = true">Or import a script you already have</button>
        <form v-else class="flex w-full max-w-[720px] flex-col gap-2 border border-line p-4" @submit.prevent="importScript">
          <div class="flex items-center justify-between gap-3">
            <label for="import-text" class="font-medium">Import a script</label>
            <label class="btn btn-secondary h-7 cursor-pointer text-[13px]">Choose file…<input type="file" accept=".md,.txt,text/plain,text/markdown" class="sr-only" @change="readFile"></label>
          </div>
          <p class="meta m-0">Paste one voice line per step, and the agent works out what happens on screen from the code. A skill script table (rows like "| L01 | On screen | Voice |") is used as it is.</p>
          <input v-model="importName" maxlength="120" placeholder="Name, e.g. Approve an album" aria-label="Video name" class="field">
          <textarea id="import-text" v-model="importText" required rows="8" maxlength="20000" placeholder="Click New to ask for something.&#10;Write what you need in your own words.&#10;…" class="field h-auto resize-y py-2 leading-[1.5]" />
          <div class="flex gap-2">
            <button :disabled="sending || !importText.trim()" class="btn btn-primary">{{ sending ? 'Importing' : 'Import' }}</button>
            <button type="button" class="btn btn-plain" @click="importing = false">Cancel</button>
          </div>
        </form>
        <p v-if="problem" class="m-0 text-rec" role="alert">{{ problem }}</p>
      </section>

      <div v-if="app && !app.videos.length && !app.series.length" class="mx-auto flex w-full max-w-[720px] flex-col items-start gap-2 border border-ink px-[18px] py-[22px]">
        <p class="m-0 font-serif text-[18px]">No videos yet.</p>
        <span class="text-[13px] text-muted">Describe one task above and a script is written from the code.</span>
      </div>

      <div v-if="app?.videos.length || app?.series.length" class="-mb-4 flex items-center justify-between">
        <span class="meta">{{ [app.series.length ? `${app.series.length} ${app.series.length === 1 ? 'series' : 'series'}` : '', app.videos.length ? `${app.videos.length} ${app.videos.length === 1 ? 'video' : 'videos'}` : ''].filter(Boolean).join(' · ') }}</span>
        <LayoutToggle v-model="layout" store="videos-layout" />
      </div>

      <section v-if="app?.videos.length || app?.series.length" :class="layout === 'grid' ? 'grid grid-cols-3 gap-6 max-lg:grid-cols-2 max-sm:grid-cols-1' : 'flex flex-col border-t border-line'">
        <NuxtLink
          v-for="sr in app.series" :key="`s-${sr.id}`" :to="`/apps/${slug}/s/${sr.id}`" class="land flex no-underline"
          :class="layout === 'grid' ? 'flex-col gap-2.5' : 'items-center gap-4 border-b border-line py-2.5 hover:bg-hover'"
        >
          <span class="relative block" :class="layout === 'grid' ? 'mt-2 mr-2' : 'w-[120px] flex-none'">
            <span class="frame inset-0 opacity-40" style="position: absolute; transform: translate(8px, -8px)" />
            <span class="frame inset-0 opacity-70" style="position: absolute; transform: translate(4px, -4px)" />
            <img v-if="sr.cover" :src="`/api/apps/${slug}/videos/${sr.cover.guide}/frame/${sr.cover.cover}.jpg`" alt="" class="frame relative block aspect-[1440/750] w-full object-cover">
            <span v-else class="frame unfilmed relative grid aspect-[1440/750] w-full place-items-center text-muted"><template v-if="layout === 'grid'">{{ SERIES_LABEL[sr.state] }}</template></span>
          </span>
          <span class="flex min-w-0 flex-1 items-center gap-2" :class="layout === 'list' ? 'pr-2' : ''">
            <PhStack :size="15" class="flex-none text-muted" />
            <span class="min-w-0 flex-1 truncate font-medium">{{ sr.title }}</span>
            <span class="meta inline-flex flex-none items-center gap-1.5 whitespace-nowrap">
              <span v-if="sr.state === 'filming'" class="rec-dot pulse" />
              <PhCircleNotch v-else-if="sr.state === 'planning' || sr.state === 'scripts'" :size="15" class="spin" />
              {{ sr.state === 'filming' || sr.state === 'done' || sr.state === 'stopped' ? `${sr.filmed} of ${sr.count} filmed` : SERIES_LABEL[sr.state] }}
            </span>
          </span>
        </NuxtLink>
        <NuxtLink
          v-for="(v, i) in app.videos" :key="v.guide" :to="link(v)" class="land flex no-underline" :style="{ animationDelay: `${i * 60}ms` }"
          :class="layout === 'grid' ? 'flex-col gap-2.5' : 'items-center gap-4 border-b border-line py-2.5 hover:bg-hover'"
        >
          <img v-if="v.cover" :src="`/api/apps/${slug}/videos/${v.guide}/frame/${v.cover}.jpg`" alt="" class="frame block aspect-[1440/750] object-cover" :class="layout === 'grid' ? 'w-full' : 'w-[120px] flex-none'">
          <span v-else class="frame unfilmed grid aspect-[1440/750] place-items-center text-muted" :class="layout === 'list' ? 'w-[120px] flex-none' : ''"><template v-if="layout === 'grid'">{{ LABEL[v.status] }}</template></span>
          <span class="flex min-w-0 flex-1 items-center gap-2" :class="layout === 'list' ? 'pr-2' : ''">
            <span class="min-w-0 flex-1 truncate font-medium">{{ v.title }}</span>
            <span class="meta inline-flex flex-none items-center gap-1.5 whitespace-nowrap" :class="{ 'text-rec': v.status === 'failed' }" :aria-label="LABEL[v.status]">
              <PhCheck v-if="v.status === 'done'" :size="15" />
              <PhClock v-else-if="v.status === 'changed' || v.status === 'outline'" :size="15" />
              <PhCircleNotch v-else-if="v.status === 'writing' || v.status === 'planning' || v.status === 'preparing' || v.status === 'rendering'" :size="15" class="spin" />
              <span v-else-if="v.status === 'recording'" class="rec-dot pulse" />
              <PhWarningCircle v-else-if="v.status === 'failed'" :size="15" />
              {{ v.status === 'done' && v.duration ? mmss(v.duration) : LABEL[v.status] }}
            </span>
          </span>
        </NuxtLink>
      </section>
    </main>
  </div>
</template>
