<script setup lang="ts">
import { useRouter } from 'vue-router'
import { ChevronRight, Headphones } from 'lucide-vue-next'
import type { Rank } from '@/api'
import CoverImage from './CoverImage.vue'
import { formatCount } from '@/utils/format'

const props = defineProps<{ rank: Rank }>()
const router = useRouter()

function open() {
  router.push({ name: 'rank', params: { id: props.rank.id } })
}
</script>

<template>
  <button class="rank-card" :class="{ 'no-preview': !rank.preview.length }" type="button" @click="open">
    <div class="rc-cover">
      <CoverImage :src="rank.cover" :alt="rank.name" rounded="md" :icon-size="24" />
    </div>
    <div class="rc-body">
      <div class="rc-top">
        <span class="rc-name truncate">{{ rank.name }}</span>
        <ChevronRight :size="16" class="rc-arrow" />
      </div>
      <div class="rc-meta">
        <span v-if="rank.frequency" class="chip">{{ rank.frequency }}</span>
        <span v-if="rank.playCount > 0" class="rc-plays">
          <Headphones :size="12" />
          <span class="tabular">{{ formatCount(rank.playCount) }}</span>
        </span>
      </div>
      <div v-if="rank.preview.length" class="rc-preview">
        <span v-for="(t, i) in rank.preview" :key="t.hash" class="rc-track truncate">
          <b>{{ i + 1 }}</b>
          {{ t.name }}<em v-if="t.artist"> - {{ t.artist }}</em>
        </span>
      </div>
      <div v-else class="rc-placeholder">
        <span>查看完整榜单</span>
        <ChevronRight :size="13" />
      </div>
    </div>
  </button>
</template>

<style scoped>
.rank-card {
  display: flex;
  gap: 14px;
  width: 100%;
  padding: 12px;
  text-align: left;
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  transition: border-color 0.16s var(--ease), box-shadow 0.16s var(--ease), transform 0.16s var(--ease);
}
.rank-card:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-md);
  transform: translateY(-1px);
}
.rc-cover {
  width: 86px;
  height: 86px;
  flex: none;
  border-radius: var(--radius-md);
  overflow: hidden;
  box-shadow: var(--shadow-sm);
}
.rc-body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.rc-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.rc-name {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--text);
}
.rc-arrow {
  color: var(--text-3);
  flex: none;
  opacity: 0;
  transform: translateX(-3px);
  transition: opacity 0.15s var(--ease), transform 0.15s var(--ease);
}
.rank-card:hover .rc-arrow {
  opacity: 1;
  transform: translateX(0);
}
.rank-card.no-preview .rc-body {
  justify-content: center;
  gap: 7px;
}
.rc-placeholder {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  color: var(--text-3);
  margin-top: 2px;
}
.rc-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 22px;
}
.rc-plays {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  color: var(--text-3);
}
.rc-preview {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  font-size: 12px;
  line-height: 1.55;
  color: var(--text-2);
}
.rc-track b {
  display: inline-block;
  width: 14px;
  font-weight: 600;
  color: var(--text-3);
}
.rc-track em {
  font-style: normal;
  color: var(--text-3);
}
</style>