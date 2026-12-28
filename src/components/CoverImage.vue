<script setup lang="ts">
import { ref, watch } from 'vue'
import { Music2 } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    src?: string
    alt?: string
    rounded?: 'none' | 'sm' | 'md' | 'lg' | 'xl' | 'full'
    iconSize?: number
  }>(),
  { src: '', alt: '', rounded: 'md', iconSize: 20 }
)

const failed = ref(false)
watch(
  () => props.src,
  () => {
    failed.value = false
  }
)
</script>

<template>
  <div class="cover" :class="`rounded-${rounded}`">
    <img
      v-if="src && !failed"
      :src="src"
      :alt="alt"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      draggable="false"
      @error="failed = true"
    />
    <div v-else class="cover-fallback">
      <Music2 :size="iconSize" :stroke-width="1.5" />
    </div>
  </div>
</template>

<style scoped>
.cover {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--surface-3);
  flex: none;
}
.cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.cover-fallback {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  background: var(--surface-3);
}
.rounded-none {
  border-radius: 0;
}
.rounded-sm {
  border-radius: var(--radius-sm);
}
.rounded-md {
  border-radius: var(--radius-md);
}
.rounded-lg {
  border-radius: var(--radius-lg);
}
.rounded-xl {
  border-radius: var(--radius-xl);
}
.rounded-full {
  border-radius: 50%;
}
</style>