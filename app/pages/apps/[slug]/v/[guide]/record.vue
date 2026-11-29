<script setup lang="ts">
// Old address: filming and watching are now part of the video's own page.
const { slug, guide } = useRoute().params
await navigateTo(`/apps/${slug}/v/${guide}`, { replace: true })
</script>

<template><div /></template>
