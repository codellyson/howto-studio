<script setup lang="ts">
// The "…" button in the top bar: everything that isn't the page's one main action.
import { PhDotsThree } from '@phosphor-icons/vue'

export type MenuItem = { label: string, run: () => void, danger?: boolean, disabled?: boolean }
defineProps<{ items: MenuItem[] }>()
const open = ref(false)
const root = ref<HTMLElement>()
const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.value?.contains(e.target as Node)) open.value = false }
onMounted(() => { document.addEventListener('pointerdown', close); document.addEventListener('keydown', close) })
onBeforeUnmount(() => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) })
</script>

<template>
  <div ref="root" class="relative">
    <button type="button" class="btn btn-plain btn-icon" aria-label="More" aria-haspopup="menu" :aria-expanded="open" @click="open = !open"><PhDotsThree :size="20" weight="bold" /></button>
    <div v-if="open" role="menu" class="pop-in absolute top-[38px] right-0 z-20 flex w-[200px] flex-col border border-ink bg-page py-1">
      <button
        v-for="m in items" :key="m.label" type="button" role="menuitem" :disabled="m.disabled"
        class="cursor-pointer border-0 bg-transparent px-3 py-1.5 text-left text-[13px] hover:bg-hover disabled:cursor-default disabled:opacity-40"
        :class="m.danger ? 'text-rec' : 'text-ink'" @click="open = false; m.run()"
      >{{ m.label }}</button>
    </div>
  </div>
</template>
