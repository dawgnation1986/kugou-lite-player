<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { CalendarDays, ChevronLeft, Clock3, Play, RefreshCw, TriangleAlert } from 'lucide-vue-next'
import { api, type HomeData } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import TrackList from '@/components/TrackList.vue'
import { formatDateCN } from '@/utils/format'
import { usePlayerStore } from '@/stores/player'
import { useUserStore } from '@/stores/user'
import { useUiStore } from '@/stores/ui'

const player = usePlayerStore()
const user = useUserStore()
const ui = useUiStore()

const daily = ref<HomeData['daily'] | null>(null)
const loading = ref(true)
const error = ref('')

const tracks = computed(() => daily.value?.tracks || [])
const totalText = computed(() => {
  const sec = tracks.value.reduce((sum, t) => sum + (Number(t.duration) || 0), 0)
  const min = Math.round(sec / 60)
  if (min < 60) return `约 ${min} 分钟`
  return `约 ${Math.floor(min / 60)} 小时 ${min % 60} 分钟`
})
const weekday = computed(() => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(daily.value?.date || '')
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return '星期' + '日一二三四五六'[d.getDay()]
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    const r = await api.home()
    daily.value = r.daily
  } catch (e: any) {
    error.value = e?.message || '加载每日推荐失败'
  } finally {
    loading.value = false
  }
}

function playAll() {
  if (!tracks.value.length) {
    ui.toast('今天还没有可播放的歌曲', 'info')
    return
  }
  player.playList(tracks.value, 0)
}

onMounted(load)
</script>

<template>
  <div class="page daily">
    <RouterLink to="/" class="back-link">
      <ChevronLeft :size="15" />
      发现音乐
    </RouterLink>

    <div v-if="error && !daily" class="state-box">
      <span class="state-icon"><TriangleAlert :size="24" /></span>
      <h3>每日推荐没加载出来</h3>
      <p class="selectable">{{ error }}</p>
      <button class="btn btn-primary" type="button" @click="load">
        <RefreshCw :size="15" />
        重新加载
      </button>
    </div>

    <template v-else>
      <header class="daily-head">
        <div class="dh-cover">
          <CoverImage :src="daily?.cover || ''" alt="每日推荐封面" rounded="lg" :icon-size="38" />
        </div>
        <div class="dh-body">
          <div class="dh-kicker">
            <CalendarDays :size="14" />
            <span>每日推荐<template v-if="daily"> · {{ formatDateCN(daily.date) }} {{ weekday }}</template></span>
          </div>
          <h1 class="dh-title">今天为你挑了 {{ tracks.length || '…' }} 首歌</h1>
          <p class="dh-desc">
            每天早上 0 点更新，越听越懂你。还没登录的话，<RouterLink :to="{ name: 'login', query: { redirect: '/daily' } }" class="dh-link">登录酷狗账号</RouterLink>后会按你的口味来推荐。
          </p>
          <div class="dh-actions">
            <button class="btn btn-primary btn-lg" type="button" :disabled="loading || !tracks.length" @click="playAll">
              <Play :size="16" fill="currentColor" :stroke-width="0" />
              播放全部
            </button>
            <span v-if="tracks.length" class="dh-meta">
              <Clock3 :size="13" />
              {{ totalText }}
            </span>
          </div>
        </div>
      </header>

      <section class="daily-list">
        <TrackList :tracks="tracks" :loading="loading" :skeleton-count="10" :show-header="false" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.daily-head {
  display: flex;
  align-items: flex-end;
  gap: 24px;
  padding-bottom: 24px;
  margin-bottom: 10px;
  border-bottom: 1px solid var(--border-soft);
}
.dh-cover {
  width: 168px;
  height: 168px;
  flex: none;
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--cover-shadow);
}
.dh-body {
  min-width: 0;
  flex: 1;
  padding-bottom: 4px;
}
.dh-kicker {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--accent-text);
}
.dh-title {
  margin: 8px 0 0;
  font-size: 25px;
  font-weight: 680;
  letter-spacing: -0.015em;
  line-height: 1.3;
}
.dh-desc {
  margin: 8px 0 0;
  max-width: 620px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--text-2);
}
.dh-link {
  font-weight: 500;
}
.dh-link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.dh-actions {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 16px;
}
.dh-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: var(--text-3);
}
.daily-list {
  padding-top: 6px;
}
@media (max-width: 900px) {
  .daily-head {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }
  .dh-cover {
    width: 128px;
    height: 128px;
  }
}
</style>
