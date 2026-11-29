<script setup lang="ts">
// Grid or list for a page of cards, remembered on this Mac under `store`.
import { PhList, PhSquaresFour } from '@phosphor-icons/vue'

const props = defineProps<{ store: string }>()
const layout = defineModel<'grid' | 'list'>({ required: true })
onMounted(() => { try { if (localStorage.getItem(props.store) === 'list') layout.value = 'list' } catch {} })
watch(layout, (v) => { try { localStorage.setItem(props.store, v) } catch {} })
</script>

<template>
  <span class="flex border border-line" role="radiogroup" aria-label="Show as">
    <button
      v-for="m in (['grid', 'list'] as const)" :key="m" type="button" role="radio" :aria-checked="layout === m" :aria-label="m === 'grid' ? 'Grid' : 'List'" :title="m === 'grid' ? 'Grid' : 'List'"
      class="grid h-7 w-8 cursor-pointer place-items-center border-0 border-l border-line first:border-l-0" :class="layout === m ? 'bg-ink text-page' : 'bg-page text-muted hover:text-ink'" @click="layout = m"
    ><component :is="m === 'grid' ? PhSquaresFour : PhList" :size="15" /></button>
  </span>
</template>
