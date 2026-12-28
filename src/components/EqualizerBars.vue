<script setup lang="ts">
withDefaults(defineProps<{ playing?: boolean }>(), { playing: true })
</script>

<template>
  <span class="eq" :class="{ paused: !playing }" aria-hidden="true">
    <i v-for="n in 4" :key="n" :style="{ animationDelay: `${(n - 1) * -0.22}s` }" />
  </span>
</template>

<style scoped>
.eq {
  display: inline-flex;
  align-items: flex-end;
  justify-content: center;
  gap: 2px;
  width: 14px;
  height: 14px;
}
.eq i {
  width: 2.5px;
  height: 100%;
  border-radius: 1px;
  background: var(--accent);
  transform-origin: bottom;
  animation: eq-bounce 0.9s ease-in-out infinite alternate;
}
.eq.paused i {
  animation-play-state: paused;
  opacity: 0.65;
}
@keyframes eq-bounce {
  0% {
    transform: scaleY(0.25);
  }
  100% {
    transform: scaleY(1);
  }
}
</style>