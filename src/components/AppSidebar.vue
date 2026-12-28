<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AudioLines,
  BarChart3,
  CalendarDays,
  Compass,
  History,
  Library,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Radio,
  RadioTower,
  Search,
  Settings,
  Sun,
  UserRound,
} from 'lucide-vue-next'
import type { Playlist } from '@/api'
import CoverImage from './CoverImage.vue'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'
import type { ThemeMode } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const ui = useUiStore()
const user = useUserStore()

const mainNav = [
  { label: '发现音乐', to: '/', icon: Compass, match: 'discover' },
  { label: '每日推荐', to: '/daily', icon: CalendarDays, match: 'daily' },
  { label: '私人漫游', to: '/fm', icon: Radio, match: 'fm' },
  { label: '场景电台', to: '/radio', icon: RadioTower, match: 'radio' },
  { label: '排行榜', to: '/ranks', icon: BarChart3, match: 'ranks' },
  { label: '搜索', to: '/search', icon: Search, match: 'search' },
]

const mineNav = [
  { label: '我的歌单', to: '/library', icon: Library, match: 'library' },
  { label: '最近播放', to: '/history', icon: History, match: 'history' },
]

function isActive(match: string): boolean {
  if (match === 'ranks') return route.name === 'ranks' || route.name === 'rank'
  return route.name === match
}

function goLogin() {
  router.push({ name: 'login', query: { redirect: route.fullPath } })
}

function playlistTarget(p: Playlist) {
  return {
    name: 'playlist',
    params: { id: p.gid || p.id || p.listid },
    query: { listid: p.listid || undefined, name: p.name },
  }
}

function isPlaylistActive(p: Playlist): boolean {
  if (route.name !== 'playlist') return false
  const rid = String(route.params.id || '')
  if (rid && (rid === String(p.gid || p.id) || rid === String(p.listid))) return true
  return false
}

async function onLogout() {
  await user.logout()
  ui.toast('已退出登录', 'info', 1800)
  if (route.name === 'library' || route.name === 'history' || route.name === 'profile') router.push('/')
}

const vipInfo = computed(() => user.me?.vip || null)
const sideVipLabel = computed(() => {
  const v = vipInfo.value
  if (!v || !v.isVip) return ''
  const l = v.label || ''
  if (l.includes('超级')) return '超级VIP'
  if (l.includes('TVIP')) return 'TVIP'
  if (l.includes('畅听')) return '畅听包'
  if (l.includes('VIP')) return 'VIP'
  return l.slice(0, 6)
})
const userSub = computed(() => {
  if (!user.loggedIn) return ''
  const lv = user.me?.profile?.level ?? user.me?.grade?.p_grade ?? null
  const parts: string[] = []
  if (lv !== null && lv !== undefined && lv !== '') parts.push(`Lv.${lv}`)
  if (vipInfo.value) {
    if (vipInfo.value.isVip) parts.push(vipInfo.value.label.replace('概念版 ', ''))
    else parts.push('未开通 VIP')
  }
  return parts.join(' · ') || '已登录酷狗账号'
})

const themeIcon = computed(() => (ui.settings.theme === 'light' ? Sun : ui.settings.theme === 'dark' ? Moon : Monitor))
const themeLabel = computed(() => (ui.settings.theme === 'light' ? '浅色' : ui.settings.theme === 'dark' ? '深色' : '跟随系统'))

function cycleTheme() {
  const nextMap: Record<ThemeMode, ThemeMode> = { light: 'dark', dark: 'system', system: 'light' }
  const next = nextMap[ui.settings.theme]
  ui.setTheme(next)
  const label = next === 'light' ? '浅色' : next === 'dark' ? '深色' : '跟随系统'
  ui.toast(`外观已切换为「${label}」`, 'info', 1600)
}
</script>

<template>
  <aside class="sidebar">
    <button class="brand" type="button" title="回到发现音乐" @click="router.push('/')">
      <span class="brand-logo">
        <AudioLines :size="19" :stroke-width="2.4" />
      </span>
      <span class="brand-text">
        <span class="brand-name">概念播放器</span>
        <span class="brand-sub">Kugou Lite</span>
      </span>
    </button>

    <nav class="nav">
      <div class="nav-group">
        <button
          v-for="item in mainNav"
          :key="item.to"
          class="nav-item"
          :class="{ active: isActive(item.match) }"
          type="button"
          @click="router.push(item.to)"
        >
          <component :is="item.icon" :size="18" :stroke-width="1.8" />
          <span>{{ item.label }}</span>
        </button>
      </div>

      <div class="nav-group">
        <div class="nav-label">我的音乐</div>
        <button
          v-for="item in mineNav"
          :key="item.to"
          class="nav-item"
          :class="{ active: isActive(item.match) }"
          type="button"
          @click="router.push(item.to)"
        >
          <component :is="item.icon" :size="18" :stroke-width="1.8" />
          <span>{{ item.label }}</span>
        </button>
      </div>

      <div class="nav-group playlists-group">
        <div class="nav-label-row">
          <span class="nav-label">我创建的歌单</span>
          <Loader2 v-if="user.playlistsLoading" :size="13" class="spin loading-mini" />
        </div>

        <div v-if="!user.loggedIn" class="side-hint">
          <span>登录后同步酷狗里的歌单</span>
          <button class="link-btn" type="button" @click="goLogin">去登录</button>
        </div>

        <template v-else>
          <div v-if="user.createdPlaylists.length" class="pl-list">
            <button
              v-for="p in user.createdPlaylists"
              :key="p.listid || p.id"
              class="pl-item"
              :class="{ active: isPlaylistActive(p) }"
              type="button"
              :title="p.name"
              @click="router.push(playlistTarget(p))"
            >
              <span class="pl-thumb">
                <CoverImage :src="p.cover" :alt="p.name" rounded="sm" :icon-size="12" />
              </span>
              <span class="pl-text truncate">{{ p.name }}</span>
            </button>
          </div>
          <div v-else-if="!user.playlistsLoading" class="side-hint">
            <span>还没有自建歌单，到酷狗概念版里新建一个吧</span>
          </div>
        </template>
      </div>
    </nav>

    <div class="sidebar-foot">
      <div v-if="user.loggedIn" class="user-card">
        <button class="user-main" type="button" title="查看个人主页（VIP / 等级 / 勋章）" @click="router.push('/profile')">
          <span class="avatar">
            <CoverImage :src="user.user?.avatar" :alt="user.user?.nickname || '头像'" rounded="full" :icon-size="15" />
          </span>
          <span class="user-text">
            <span class="user-name-row">
              <span class="user-name truncate">{{ user.user?.nickname || '酷狗用户' }}</span>
              <span v-if="sideVipLabel" class="side-vip">{{ sideVipLabel }}</span>
            </span>
            <span class="user-sub truncate">{{ userSub }}</span>
          </span>
        </button>
        <button class="icon-btn logout-btn" type="button" title="退出登录" @click="onLogout">
          <LogOut :size="16" />
        </button>
      </div>
      <button v-else class="user-card user-main guest" type="button" @click="goLogin">
        <span class="avatar avatar-empty">
          <UserRound :size="16" />
        </span>
        <span class="user-text">
          <span class="user-name">未登录</span>
          <span class="user-sub">登录后同步歌单与历史</span>
        </span>
        <LogIn :size="16" class="guest-arrow" />
      </button>

      <div class="foot-row">
        <button class="foot-btn" :class="{ active: route.name === 'settings' }" type="button" @click="router.push('/settings')">
          <Settings :size="17" :stroke-width="1.8" />
          <span>设置</span>
        </button>
        <button class="foot-btn theme-btn" type="button" :title="`外观：${themeLabel}（点击切换）`" @click="cycleTheme">
          <component :is="themeIcon" :size="17" :stroke-width="1.8" />
          <span>{{ themeLabel }}</span>
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--sidebar-bg);
  border-right: 1px solid var(--border);
  user-select: none;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  height: var(--topbar-h);
  padding: 0 16px;
  flex: none;
  text-align: left;
  border-radius: 0;
}
.brand:hover .brand-name {
  color: var(--accent-text);
}
.brand-logo {
  width: 30px;
  height: 30px;
  border-radius: 7px;
  background: var(--accent);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  box-shadow: var(--shadow-sm);
}
.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
  min-width: 0;
}
.brand-name {
  font-size: 14.5px;
  font-weight: 650;
  letter-spacing: 0.01em;
  transition: color 0.15s var(--ease);
}
.brand-sub {
  font-size: 10.5px;
  color: var(--text-3);
  letter-spacing: 0.05em;
  margin-top: 1px;
}
.nav {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 4px 10px 0;
  overflow: hidden;
}
.nav-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: 10px;
}
.nav-group + .nav-group {
  padding-top: 10px;
  border-top: 1px solid var(--border-soft);
}
.nav-label {
  padding: 0 8px 4px;
  font-size: 11.5px;
  color: var(--text-3);
  letter-spacing: 0.02em;
}
.nav-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-right: 6px;
}
.loading-mini {
  color: var(--text-3);
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 34px;
  padding: 0 9px;
  border-radius: var(--radius-sm);
  font-size: 13.5px;
  color: var(--text);
  text-align: left;
  transition: background-color 0.13s var(--ease), color 0.13s var(--ease);
}
.nav-item svg {
  color: var(--text-2);
  flex: none;
  transition: color 0.13s var(--ease);
}
.nav-item:hover {
  background: var(--surface-hover);
}
.nav-item.active {
  background: var(--accent-soft);
  color: var(--accent-text);
  font-weight: 600;
}
.nav-item.active svg {
  color: var(--accent-text);
}
.playlists-group {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 6px;
  margin-right: -4px;
  padding-right: 4px;
}
.side-hint {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 4px 8px 2px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}
.pl-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.pl-item {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 6px;
  border-radius: var(--radius-sm);
  text-align: left;
  font-size: 13px;
  color: var(--text-2);
  transition: background-color 0.13s var(--ease), color 0.13s var(--ease);
}
.pl-item:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.pl-item.active {
  background: var(--accent-soft);
  color: var(--accent-text);
  font-weight: 500;
}
.pl-thumb {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-xs);
  overflow: hidden;
  flex: none;
}
.pl-text {
  min-width: 0;
  flex: 1;
}
.sidebar-foot {
  flex: none;
  padding: 8px 10px 10px;
  border-top: 1px solid var(--border-soft);
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--sidebar-bg);
}
.user-card {
  display: flex;
  align-items: center;
  gap: 2px;
  border-radius: var(--radius-md);
  transition: background-color 0.13s var(--ease);
}
.user-card:hover {
  background: var(--surface-hover);
}
.user-main {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1;
  min-width: 0;
  padding: 7px 8px;
  text-align: left;
  border-radius: var(--radius-md);
}
.avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  overflow: hidden;
  flex: none;
  box-shadow: var(--shadow-sm);
}
.avatar-empty {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-3);
  color: var(--text-2);
  box-shadow: none;
}
.user-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
}
.user-name-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.user-name {
  font-size: 13px;
  font-weight: 550;
  color: var(--text);
}
.side-vip {
  flex: none;
  height: 16px;
  padding: 0 4px;
  display: inline-flex;
  align-items: center;
  border-radius: 3px;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: #8a5a00;
  background: linear-gradient(135deg, #ffe7a8, #f7c65a);
}
:root[data-theme='dark'] .side-vip {
  color: #2a1c00;
}
.user-sub {
  font-size: 11px;
  color: var(--text-3);
  margin-top: 1px;
}
.guest .guest-arrow {
  color: var(--text-3);
  margin-left: auto;
  flex: none;
  margin-right: 4px;
}
.logout-btn {
  width: 28px;
  height: 28px;
  margin-right: 2px;
}
.logout-btn:hover {
  color: var(--danger);
  background: var(--danger-soft);
}
.foot-row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.foot-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  font-size: 12.5px;
  color: var(--text-2);
  transition: background-color 0.13s var(--ease), color 0.13s var(--ease);
}
.foot-btn:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.foot-btn.active {
  color: var(--accent-text);
  background: var(--accent-soft);
}
.theme-btn {
  margin-left: auto;
}
</style>