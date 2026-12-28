<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronRight, RefreshCw, TriangleAlert } from 'lucide-vue-next'
import { api, type Rank } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import RankCard from '@/components/RankCard.vue'
import { formatCount } from '@/utils/format'

const router = useRouter()

const ranks = ref<Rank[]>([])
const loading = ref(true)
const error = ref('')

const featured = computed(() => ranks.value.filter((r) => r.preview && r.preview.length))
const others = computed(() => ranks.value.filter((r) => !(r.preview && r.preview.length)))

async function load() {
  loading.value = true
  error.value = ''
  try {
    const r = await api.ranks(16)
    ranks.value = r.ranks || []
  } catch (e: any) {
    error.value = e?.message || '加载排行榜失败'
  } finally {
    loading.value = false
  }
}

function openRank(r: Rank) {
  router.push({ name: 'rank', params: { id: r.id } })
}

onMounted(load)
</script>

<template>
  <div class="page ranks-view">
    <header class="page-head">
      <div>
        <h1 class="page-title">排行榜</h1>
        <p class="page-sub">酷狗概念版的热门榜单，点进去可以看完整排名并直接播放</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-ghost btn-sm" type="button" :disabled="loading" @click="load">
          <RefreshCw :size="14" :class="{ spin: loading }" />
          刷新
        </button>
      </div>
    </header>

    <div v-if="error && !ranks.length" class="state-box">
      <span class="state-icon"><TriangleAlert :size="24" /></span>
      <h3>排行榜没加载出来</h3>
      <p class="selectable">{{ error }}</p>
      <button class="btn btn-primary" type="button" @click="load">重新加载</button>
    </div>

    <div v-else-if="loading && !ranks.length" class="rank-grid">
      <div v-for="n in 6" :key="n" class="rank-sk">
        <div class="skeleton sk-cover" />
        <div class="sk-lines">
          <div class="skeleton sk-line" :style="{ width: `${40 + ((n * 9) % 25)}%` }" />
          <div class="skeleton sk-line sm" style="width: 30%" />
          <div class="skeleton sk-line sm" style="width: 78%" />
          <div class="skeleton sk-line sm" style="width: 64%" />
        </div>
      </div>
    </div>

    <template v-else-if="ranks.length">
      <section v-if="featured.length" class="featured-sec">
        <div class="sub-head">
          <h2>热门榜单</h2>
          <span>带上前三首预览，点卡片进完整榜单</span>
        </div>
        <div class="rank-grid">
          <RankCard v-for="r in featured" :key="r.id" :rank="r" />
        </div>
      </section>

      <section v-if="others.length" class="others-sec">
        <div class="sub-head">
          <h2>{{ featured.length ? '更多分类榜单' : '全部榜单' }}</h2>
          <span>共 {{ others.length }} 个</span>
        </div>
        <div class="other-grid">
          <button v-for="r in others" :key="r.id" class="other-item" type="button" :title="r.name" @click="openRank(r)">
            <span class="oi-cover">
              <CoverImage :src="r.cover" :alt="r.name" rounded="sm" :icon-size="16" />
            </span>
            <span class="oi-text">
              <span class="oi-name truncate">{{ r.name }}</span>
              <span class="oi-meta truncate">
                <template v-if="r.frequency">{{ r.frequency }}</template>
                <template v-if="r.frequency && r.playCount > 0"> · </template>
                <template v-if="r.playCount > 0">{{ formatCount(r.playCount) }} 次播放</template>
                <template v-if="!r.frequency && !r.playCount">分类榜单</template>
              </span>
            </span>
            <ChevronRight :size="15" class="oi-arrow" />
          </button>
        </div>
      </section>
    </template>

    <div v-else class="state-box">
      <h3>暂时没有榜单</h3>
      <p>稍后再刷新试试。</p>
    </div>
  </div>
</template>

<style scoped>
.rank-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.sub-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0 0 12px;
}
.sub-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 620;
}
.sub-head span {
  font-size: 12px;
  color: var(--text-3);
}
.featured-sec {
  margin-bottom: 26px;
}
.other-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.other-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 8px 10px;
  text-align: left;
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-md);
  transition: border-color 0.14s var(--ease), background-color 0.14s var(--ease), box-shadow 0.14s var(--ease);
}
.other-item:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
}
.oi-cover {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  flex: none;
}
.oi-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.oi-name {
  font-size: 13px;
  font-weight: 550;
  color: var(--text);
}
.oi-meta {
  font-size: 11.5px;
  color: var(--text-3);
}
.oi-arrow {
  flex: none;
  color: var(--text-3);
  opacity: 0;
  transition: opacity 0.13s var(--ease);
}
.other-item:hover .oi-arrow {
  opacity: 1;
}

.rank-sk {
  display: flex;
  gap: 14px;
  padding: 12px;
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
}
.sk-cover {
  width: 86px;
  height: 86px;
  border-radius: var(--radius-md);
  flex: none;
}
.sk-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 4px;
  min-width: 0;
}
.sk-line {
  height: 13px;
  border-radius: 3px;
}
.sk-line.sm {
  height: 10px;
}
@media (max-width: 1080px) {
  .rank-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .other-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 720px) {
  .other-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>