<script setup lang="ts">
import logo from '~/assets/logo.png'

defineProps<{ crumbs?: { label: string, to?: string }[] }>()
</script>

<template>
  <header class="relative flex h-[56px] flex-none items-center gap-2.5 border-b border-line px-4">
    <NuxtLink to="/" aria-label="How-to Studio, your apps" class="flex-none no-underline"><img :src="logo" width="34" height="34" alt="" class="block"></NuxtLink>
    <template v-for="(c, i) in crumbs" :key="c.label">
      <span v-if="i" class="text-line-strong">/</span>
      <NuxtLink v-if="c.to" :to="c.to" class="min-w-0 truncate text-muted no-underline hover:text-ink">{{ c.label }}</NuxtLink>
      <span v-else class="min-w-0 truncate font-medium">{{ c.label }}</span>
    </template>
    <div class="ml-auto flex flex-none items-center gap-2">
      <slot />
    </div>
  </header>
</template>
