<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  name: string
  size?: number | string
  viewBox?: string
}>(), {
  size: 18,
})

const VIEW_BOXES: Record<string, string> = {
  play: '0 0 1024 1024',
  pause: '0 0 1024 1024',
  prevMusic: '0 0 1024 1024',
  nextMusic: '0 0 1024 1024',
  'list-loop': '0 0 24 24',
  'single-loop': '0 0 24 24',
  'list-random': '0 0 24 24',
  'list-order': '0 0 32 32',
  comment: '0 0 24 24',
  text: '0 0 24 24',
  'audio-wave': '0 0 24 24',
  'add-2': '0 0 512 512',
  'desktop-lyric-on': '0 0 512 512',
  'desktop-lyric-off': '0 0 512 512',
  close: '0 0 24 24',
  refresh: '0 0 24 24',
  left: '0 0 451.847 451.847',
  right: '0 0 451.846 451.847',
  'list-add': '0 0 24 24',
  sound: '0 0 291.063 291.064',
  love: '0 0 830.33 740.22',
  download: '0 0 475.078 475.077',
  search: '0 0 30.239 30.239',
  'play-outline': '0 0 512 512',
}

const box = computed(() => props.viewBox || VIEW_BOXES[props.name] || '0 0 1024 1024')
</script>

<template>
  <svg
    class="lx-icon"
    xmlns="http://www.w3.org/2000/svg"
    :width="size"
    :height="size"
    :viewBox="box"
    aria-hidden="true"
    focusable="false"
  >
    <use :href="`#icon-${name}`" />
  </svg>
</template>

<style scoped>
.lx-icon {
  display: inline-block;
  flex: none;
  vertical-align: middle;
  overflow: visible;
}
</style>
