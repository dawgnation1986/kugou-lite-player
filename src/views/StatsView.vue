<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  BarChart3,
  CalendarDays,
  Clock3,
  Flame,
  Headphones,
  Loader2,
  Music2,
  PieChart,
  Play,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from 'lucide-vue-next'
import { api, type StatsOverview } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import { formatDuration, formatPlayedAt } from '@/utils/format'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const data = ref<StatsOverview | null>(null)
const loading = ref(false)
const error = ref('')
const clearing = ref(false)
let clearTimer = 0

function formatListenTime(sec: number): string {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  if (s < 60) return `${s} 秒`
  const totalMin = Math.floor(s / 60)
  if (totalMin < 60) return `${totalMin} 分钟`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return m ? `${h} 小时 ${m} 分` : `${h} 小时`
}

function formatCompact(sec: number): string {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return `${h}h${m % 60 ? ` ${m % 60}m` : ''}`
}

const maxDaySec = computed(() => {
  const arr = data.value?.days || []
  return Math.max(1, ...arr.map((d) => Number(d.sec) || 0))
})
function barHeight(sec: number): string {
  if (!sec) return '3px'
  const pct = Math.max(4, Math.round((sec / maxDaySec.value) * 100))
  return `${pct}%`
}

const maxArtistSec = computed(() => {
  const arr = data.value?.topArtists || []
  return Math.max(1, ...arr.map((a) => Number(a.sec) || Number(a.plays) || 0))
})
function artistBarWidth(a: { sec: number; plays: number }): string {
  const v = Number(a.sec) || Number(a.plays) || 0
  return `${Math.max(4, Math.round((v / maxArtistSec.value) * 100))}%`
}

async function load(showSpinner = true) {
  if (loading.value) return
  if (showSpinner) loading.value = true
  error.value = ''
  try {
    const r = await api.statsOverview()
    data.value = r
  } catch (e: any) {
    error.value = e?.message || '加载听歌统计失败'
  } finally {
    loading.value = false
  }
}

async function requestClear() {
  if (!data.value || (!data.value.totals.plays && !data.value.totals.sec)) return
  if (!clearing.value) {
    clearing.value = true
    ui.toast('再点一次「确认清空」会删除全部听歌统计', 'info', 2600)
    window.clearTimeout(clearTimer)
    clearTimer = window.setTimeout(() => {
      clearing.value = false
    }, 4000)
    return
  }
  window.clearTimeout(clearTimer)
  clearing.value = false
  try {
    const r = await api.clearStats()
    if (r.ok) {
      ui.toast('听歌统计已清空', 'success', 1800)
      await load(false)
    } else {
      ui.toast(r.message || '清空失败', 'error')
    }
  } catch (e: any) {
    ui.toast(e?.message || '清空失败', 'error')
  }
}

onMounted(() => load())
</script>

<template>
  <div class="page stats-view">
    <header class="page-head">
      <div>
        <h1 class="page-title">听歌统计</h1>
        <p class="page-sub">记录保存在本机 SQLite 数据库（play_events 表），只统计这台电脑上的播放；不会上传到任何第三方</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-ghost btn-sm" type="button" :disabled="loading" @click="load(true)">
          <RefreshCw :size="14" :class="{ spin: loading }" />
          刷新
        </button>
        <button
          class="btn btn-ghost btn-sm clear-btn"
          :class="{ confirming: clearing }"
          type="button"
          :disabled="!data || (!data.totals.plays && !data.totals.sec) || loading"
          @click="requestClear"
        >
          <Trash2 :size="13" />
          {{ clearing ? '确认清空？' : '清空统计' }}
        </button>
      </div>
    </header>

    <div v-if="error" class="error-banner">
      <TriangleAlert :size="16" />
      <div>
        <div class="selectable">{{ error }}</div>
        <button class="link-btn retry-link" type="button" @click="load(true)">重试</button>
      </div>
    </div>

    <div v-if="loading && !data" class="stats-loading">
      <Loader2 :size="20" class="spin" />
      <span>正在读取听歌统计…</span>
    </div>

    <template v-else-if="data && data.ok">
      <div class="stat-cards">
        <div class="stat-card">
          <span class="stat-icon"><Headphones :size="17" /></span>
          <div class="stat-meta">
            <span class="stat-label">累计播放</span>
            <span class="stat-value tabular">{{ data.totals.plays }} <small>次</small></span>
          </div>
        </div>
        <div class="stat-card">
          <span class="stat-icon"><Clock3 :size="17" /></span>
          <div class="stat-meta">
            <span class="stat-label">累计收听时长</span>
            <span class="stat-value tabular">{{ formatListenTime(data.totals.sec) }}</span>
          </div>
        </div>
        <div class="stat-card">
          <span class="stat-icon warm"><Flame :size="17" /></span>
          <div class="stat-meta">
            <span class="stat-label">今日收听</span>
            <span class="stat-value tabular">{{ formatListenTime(data.today.sec) }}</span>
            <span class="stat-sub">今天播放 {{ data.today.plays }} 次</span>
          </div>
        </div>
        <div class="stat-card">
          <span class="stat-icon"><CalendarDays :size="17" /></span>
          <div class="stat-meta">
            <span class="stat-label">近 7 天收听</span>
            <span class="stat-value tabular">{{ formatListenTime(data.week.sec) }}</span>
            <span class="stat-sub">近 7 天播放 {{ data.week.plays }} 次</span>
          </div>
        </div>
      </div>

      <div class="stats-grid">
        <section class="stats-panel chart-panel">
          <div class="panel-head">
            <div class="panel-title"><BarChart3 :size="16" /> 近 7 天收听时长</div>
            <div class="panel-sub">本地曲库 {{ data.localCount }} 首</div>
          </div>
          <div class="bars" role="img" aria-label="近 7 天收听时长柱状图">
            <div v-for="d in data.days" :key="d.key" class="bar-col" :title="`${d.key}：${formatListenTime(d.sec)}，播放 ${d.plays} 次`">
              <div class="bar-value tabular">{{ d.sec ? formatCompact(d.sec) : '' }}</div>
              <div class="bar-track">
                <div class="bar-fill" :class="{ today: d.label === '今天', empty: !d.sec }" :style="{ height: barHeight(d.sec) }"></div>
              </div>
              <div class="bar-label" :class="{ today: d.label === '今天' }">{{ d.label }}</div>
              <div class="bar-plays tabular">{{ d.plays ? `${d.plays} 次` : '—' }}</div>
            </div>
          </div>
        </section>

        <section class="stats-panel">
          <div class="panel-head">
            <div class="panel-title"><Music2 :size="16" /> 最常听的歌手</div>
            <div class="panel-sub">按播放次数排序</div>
          </div>
          <div v-if="data.topArtists.length" class="rank-list">
            <div v-for="(a, i) in data.topArtists" :key="a.name" class="rank-row">
              <span class="rank-num" :class="{ top: i < 3 }">{{ i + 1 }}</span>
              <div class="rank-main">
                <div class="rank-line">
                  <span class="rank-name truncate" :title="a.name">{{ a.name }}</span>
                  <span class="rank-value tabular">{{ formatListenTime(a.sec) }} · {{ a.plays }} 次</span>
                </div>
                <div class="rank-bar"><div class="rank-bar-fill" :style="{ width: artistBarWidth(a) }"></div></div>
              </div>
            </div>
          </div>
          <div v-else class="panel-empty">还没有足够的播放记录，多听几首歌再来看看</div>
        </section>
      </div>

      <div class="stats-grid two">
        <section class="stats-panel">
          <div class="panel-head">
            <div class="panel-title"><PieChart :size="16" /> 最常听的歌曲</div>
            <div class="panel-sub">Top {{ data.topTracks.length || 0 }}</div>
          </div>
          <div v-if="data.topTracks.length" class="track-rank-list">
            <div v-for="(t, i) in data.topTracks" :key="`${t.hash}-${t.name}`" class="tr-row">
              <span class="rank-num" :class="{ top: i < 3 }">{{ i + 1 }}</span>
              <span class="tr-cover">
                <CoverImage :src="t.cover" :alt="t.name" rounded="sm" :icon-size="14" />
              </span>
              <div class="tr-text">
                <div class="tr-name truncate">{{ t.name }}<span v-if="t.source === 'local'" class="local-chip">本地</span></div>
                <div class="tr-artist truncate">{{ t.artist || '未知歌手' }}</div>
              </div>
              <div class="tr-meta">
                <span class="tabular">{{ formatListenTime(t.sec) }}</span>
                <small class="tabular">{{ t.plays }} 次</small>
              </div>
            </div>
          </div>
          <div v-else class="panel-empty">还没有播放记录</div>
        </section>

        <section class="stats-panel">
          <div class="panel-head">
            <div class="panel-title"><Clock3 :size="16" /> 最近播放记录</div>
            <div class="panel-sub">最近 {{ data.recent.length }} 条</div>
          </div>
          <div v-if="data.recent.length" class="recent-list">
            <div v-for="r in data.recent" :key="r.id" class="recent-row">
              <span class="tr-cover">
                <CoverImage :src="r.cover" :alt="r.name" rounded="sm" :icon-size="14" />
              </span>
              <div class="tr-text">
                <div class="tr-name truncate">{{ r.name }}<span v-if="r.source === 'local'" class="local-chip">本地</span></div>
                <div class="tr-artist truncate">{{ r.artist || '未知歌手' }} · {{ formatPlayedAt(r.startedAt) }}</div>
              </div>
              <div class="tr-meta">
                <span class="tabular">{{ formatDuration(r.listenedSec) }}</span>
                <small v-if="r.duration" class="tabular">/ {{ formatDuration(r.duration) }}</small>
              </div>
            </div>
          </div>
          <div v-else class="panel-empty">还没有播放记录</div>
        </section>
      </div>

      <div v-if="!data.totals.plays" class="state-box stats-empty">
        <span class="state-icon"><PieChart :size="24" /></span>
        <h3>还没有听歌记录</h3>
        <p>播放任意一首歌就会自动开始记录；每 15 秒同步一次已听时长，暂停或切歌时也会保存。</p>
        <RouterLink to="/" class="btn btn-primary">
          <Play :size="14" fill="currentColor" :stroke-width="0" />
          去听几首歌
        </RouterLink>
      </div>
    </template>
  </div>
</template>

<style scoped>
.stats-view {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.clear-btn.confirming {
  color: var(--danger);
  background: var(--danger-soft);
  font-weight: 600;
}
.stats-loading {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 40px 0;
  justify-content: center;
  color: var(--text-2);
  font-size: 13px;
}
.stat-cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.stat-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  min-width: 0;
}
.stat-icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--accent-soft);
  color: var(--accent-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.stat-icon.warm {
  background: #fff1e3;
  color: #c46112;
}
:root[data-theme='dark'] .stat-icon.warm {
  background: rgba(230, 140, 50, 0.16);
  color: #f0a55a;
}
.stat-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.stat-label {
  font-size: 12px;
  color: var(--text-3);
}
.stat-value {
  font-size: 20px;
  font-weight: 650;
  color: var(--text);
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.stat-value small {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-3);
  margin-left: 2px;
}
.stat-sub {
  font-size: 11.5px;
  color: var(--text-3);
}
.stats-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 12px;
}
.stats-grid.two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.stats-panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: 16px 18px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.panel-title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 14px;
  font-weight: 650;
  color: var(--text);
}
.panel-title svg {
  color: var(--accent-text);
}
.panel-sub {
  font-size: 11.5px;
  color: var(--text-3);
}
.bars {
  display: flex;
  align-items: stretch;
  gap: 10px;
  height: 210px;
  padding-top: 4px;
}
.bar-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.bar-value {
  height: 16px;
  font-size: 10.5px;
  color: var(--text-3);
  white-space: nowrap;
}
.bar-track {
  flex: 1;
  width: 100%;
  max-width: 38px;
  display: flex;
  align-items: flex-end;
  background: var(--surface-2, var(--bg));
  border-radius: 6px;
  overflow: hidden;
}
.bar-fill {
  width: 100%;
  background: var(--accent);
  opacity: 0.72;
  border-radius: 6px 6px 0 0;
  transition: height 0.35s var(--ease), opacity 0.15s var(--ease);
}
.bar-fill.today {
  opacity: 1;
}
.bar-fill.empty {
  opacity: 0.25;
}
.bar-col:hover .bar-fill {
  opacity: 1;
}
.bar-label {
  font-size: 11.5px;
  color: var(--text-2);
}
.bar-label.today {
  color: var(--accent-text);
  font-weight: 650;
}
.bar-plays {
  font-size: 10.5px;
  color: var(--text-3);
}
.rank-list,
.track-rank-list,
.recent-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rank-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
}
.rank-num {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-3);
  background: var(--surface-3);
}
.rank-num.top {
  color: var(--accent-text);
  background: var(--accent-soft);
}
.rank-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.rank-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.rank-name {
  font-size: 13px;
  color: var(--text);
  font-weight: 500;
}
.rank-value {
  flex: none;
  font-size: 11.5px;
  color: var(--text-3);
}
.rank-bar {
  height: 4px;
  background: var(--surface-3);
  border-radius: 999px;
  overflow: hidden;
}
.rank-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--accent);
  opacity: 0.7;
}
.tr-row,
.recent-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  min-width: 0;
}
.tr-cover {
  width: 34px;
  height: 34px;
  border-radius: 6px;
  overflow: hidden;
  flex: none;
}
.tr-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.tr-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
}
.tr-artist {
  font-size: 11.5px;
  color: var(--text-3);
}
.local-chip {
  display: inline-flex;
  align-items: center;
  height: 15px;
  padding: 0 4px;
  margin-left: 5px;
  border-radius: 3px;
  font-size: 9.5px;
  font-weight: 600;
  color: var(--text-3);
  border: 1px solid var(--border);
  vertical-align: 1px;
}
.tr-meta {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  font-size: 12px;
  color: var(--text-2);
}
.tr-meta small {
  font-size: 10.5px;
  color: var(--text-3);
}
.panel-empty {
  padding: 26px 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--text-3);
}
.stats-empty {
  margin-top: 4px;
}
@media (max-width: 1080px) {
  .stat-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .stats-grid,
  .stats-grid.two {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 640px) {
  .stat-cards {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
