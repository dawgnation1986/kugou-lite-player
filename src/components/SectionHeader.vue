<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next'
import { RouterLink } from 'vue-router'

defineProps<{
  title: string
  subtitle?: string
  to?: string
  linkText?: string
}>()
</script>

<template>
  <div class="section-header">
    <div class="sh-text">
      <h2>{{ title }}</h2>
      <p v-if="subtitle">{{ subtitle }}</p>
    </div>
    <div class="sh-actions">
      <slot />
      <RouterLink v-if="to" :to="to" class="link-btn sh-link">
        {{ linkText || '查看全部' }}
        <ArrowRight :size="14" />
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.section-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}
.sh-text h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.01em;
  line-height: 1.3;
}
.sh-text p {
  margin: 3px 0 0;
  font-size: 12.5px;
  color: var(--text-3);
}
.sh-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.sh-link {
  padding-bottom: 2px;
}
</style>