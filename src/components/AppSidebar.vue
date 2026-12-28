<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AudioLines,
  BarChart3,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  FolderOpen,
  HeartOff,
  History,
  Library,
  ListMusic,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  MoreHorizontal,
  Pencil,
  PieChart,
  Play,
  Radio,
  RadioTower,
  Search,
  Settings,
  Sun,
  Trash2,
  UserRound,
} from 'lucide-vue-next'
import { api, type Playlist } from '@/api'
import CoverImage from './CoverImage.vue'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'
import { usePlayerStore } from '@/stores/player'
import type { ThemeMode } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const ui = useUiStore()
const user = useUserStore()
const player = usePlayerStore()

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
  { label: '本地音乐', to: '/local', icon: FolderOpen, match: 'local' },
  { label: '听歌统计', to: '/stats', icon: PieChart, match: 'stats' },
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

// ---- 歌单分组折叠与歌单操作菜单 ----
function toggleGroup(group: 'created' | 'collected') {
  const collapsed = group === 'created' ? ui.settings.createdCollapsed : ui.settings.collectedCollapsed
  ui.setPlaylistGroupCollapsed(group, !collapsed)
}

const menu = ref<{ playlist: Playlist; owned: boolean; x: number; y: number } | null>(null)
const renameTarget = ref<Playlist | null>(null)
const renameValue = ref('')
const renameBusy = ref(false)
const deleteTarget = ref<{ playlist: Playlist; owned: boolean } | null>(null)
const deleteBusy = ref(false)

function isLikePlaylist(p: Playlist): boolean {
  return p.name === '我喜欢'
}

function openMenu(e: MouseEvent, p: Playlist, owned: boolean) {
  const target = e.currentTarget as HTMLElement | null
  const rect = target && target.getBoundingClientRect ? target.getBoundingClientRect() : null
  const rawX = e.type === 'contextmenu' ? e.clientX : rect ? rect.left : e.clientX
  const rawY = e.type === 'contextmenu' ? e.clientY : rect ? rect.bottom + 4 : e.clientY
  menu.value = {
    playlist: p,
    owned,
    x: Math.max(8, Math.min(rawX, window.innerWidth - 200)),
    y: Math.max(8, Math.min(rawY, window.innerHeight - 250)),
  }
}

function closeMenu() {
  menu.value = null
}

function viewPlaylist(p: Playlist) {
  closeMenu()
  router.push(playlistTarget(p))
}

async function playAllFromMenu(p: Playlist) {
  closeMenu()
  try {
    const r = await api.playlist(p.gid || p.id || p.listid, { listid: p.listid, name: p.name })
    if (!r || !r.tracks || !r.tracks.length) {
      ui.toast('这个歌单里还没有可播放的歌曲', 'info')
      return
    }
    player.playList(r.tracks, 0)
    ui.toast(`开始播放「${p.name}」`, 'success', 1800)
  } catch (e: any) {
    ui.toast(e?.message || '读取歌单失败', 'error')
  }
}

async function copyPlaylistName(p: Playlist) {
  closeMenu()
  try {
    await navigator.clipboard.writeText(p.name)
    ui.toast('已复制歌单名', 'success', 1600)
  } catch {
    ui.toast('复制失败，请手动复制', 'warning')
  }
}

function openRename(p: Playlist) {
  closeMenu()
  renameTarget.value = p
  renameValue.value = p.name
}

async function confirmRename() {
  const target = renameTarget.value
  if (!target || renameBusy.value) return
  const name = renameValue.value.trim().slice(0, 40)
  if (!name) {
    ui.toast('歌单名不能为空', 'warning')
    return
  }
  if (name === target.name) {
    renameTarget.value = null
    return
  }
  renameBusy.value = true
  try {
    const r = await user.renamePlaylist(String(target.listid || target.id), name)
    if (r.ok) {
      ui.toast('歌单已重命名', 'success', 1800)
      renameTarget.value = null
    } else {
      ui.toast(r.message || '重命名失败，请稍后再试', 'error')
    }
  } catch (e: any) {
    ui.toast(e?.message || '重命名失败，请稍后再试', 'error')
  } finally {
    renameBusy.value = false
  }
}

function openDelete(p: Playlist, owned: boolean) {
  closeMenu()
  deleteTarget.value = { playlist: p, owned }
}

async function confirmDelete() {
  const t = deleteTarget.value
  if (!t || deleteBusy.value) return
  const p = t.playlist
  deleteBusy.value = true
  try {
    const r = await user.deletePlaylist(String(p.listid || p.id), t.owned ? 0 : 1)
    if (r.ok) {
      ui.toast(r.message || (t.owned ? '歌单已删除' : '已取消收藏'), 'success', 1800)
      if (isPlaylistActive(p)) router.push('/library')
      deleteTarget.value = null
    } else {
      ui.toast(r.message || '操作失败，请稍后再试', 'error')
    }
  } catch (e: any) {
    ui.toast(e?.message || '操作失败，请稍后再试', 'error')
  } finally {
    deleteBusy.value = false
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (renameTarget.value && !renameBusy.value) renameTarget.value = null
  else if (deleteTarget.value && !deleteBusy.value) deleteTarget.value = null
  else closeMenu()
}
function onResize() {
  closeMenu()
}
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', onResize)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onResize)
})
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
        <div v-if="!user.loggedIn" class="side-hint">
          <span>登录后同步酷狗里的歌单</span>
          <button class="link-btn" type="button" @click="goLogin">去登录</button>
        </div>

        <template v-else>
          <div class="pl-section">
            <div class="nav-label-row pl-head">
              <button class="pl-group-toggle" type="button" :title="ui.settings.createdCollapsed ? '展开我创建的歌单' : '折叠我创建的歌单'" @click="toggleGroup('created')">
                <component :is="ui.settings.createdCollapsed ? ChevronRight : ChevronDown" :size="13" class="pl-group-chev" />
                <span class="nav-label">我创建的歌单</span>
                <span class="pl-count">{{ user.createdPlaylists.length }}</span>
              </button>
              <Loader2 v-if="user.playlistsLoading" :size="13" class="spin loading-mini" />
            </div>
            <div v-show="!ui.settings.createdCollapsed" class="pl-list">
              <div
                v-for="p in user.createdPlaylists"
                :key="p.listid || p.id"
                class="pl-row"
                :class="{ active: isPlaylistActive(p) }"
                @contextmenu.prevent="openMenu($event, p, true)"
              >
                <button class="pl-item" type="button" :title="p.name" @click="router.push(playlistTarget(p))">
                  <span class="pl-thumb">
                    <CoverImage :src="p.cover" :alt="p.name" rounded="sm" :icon-size="12" />
                  </span>
                  <span class="pl-text truncate">{{ p.name }}</span>
                </button>
                <button class="pl-more" type="button" title="歌单操作" @click.stop="openMenu($event, p, true)">
                  <MoreHorizontal :size="15" />
                </button>
              </div>
              <div v-if="!user.createdPlaylists.length && !user.playlistsLoading" class="side-hint">
                <span>还没有自建歌单，到酷狗概念版里新建一个吧</span>
              </div>
            </div>
          </div>

          <div class="pl-section">
            <div class="nav-label-row pl-head">
              <button class="pl-group-toggle" type="button" :title="ui.settings.collectedCollapsed ? '展开我收藏的歌单' : '折叠我收藏的歌单'" @click="toggleGroup('collected')">
                <component :is="ui.settings.collectedCollapsed ? ChevronRight : ChevronDown" :size="13" class="pl-group-chev" />
                <span class="nav-label">我收藏的歌单</span>
                <span class="pl-count">{{ user.collectedPlaylists.length }}</span>
              </button>
            </div>
            <div v-show="!ui.settings.collectedCollapsed" class="pl-list">
              <div
                v-for="p in user.collectedPlaylists"
                :key="p.listid || p.id"
                class="pl-row"
                :class="{ active: isPlaylistActive(p) }"
                @contextmenu.prevent="openMenu($event, p, false)"
              >
                <button class="pl-item" type="button" :title="p.name" @click="router.push(playlistTarget(p))">
                  <span class="pl-thumb">
                    <CoverImage :src="p.cover" :alt="p.name" rounded="sm" :icon-size="12" />
                  </span>
                  <span class="pl-text truncate">{{ p.name }}</span>
                </button>
                <button class="pl-more" type="button" title="歌单操作" @click.stop="openMenu($event, p, false)">
                  <MoreHorizontal :size="15" />
                </button>
              </div>
              <div v-if="!user.collectedPlaylists.length && !user.playlistsLoading" class="side-hint">
                <span>还没有收藏别人的歌单</span>
              </div>
            </div>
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

  <Teleport to="body">
    <template v-if="menu">
      <div class="pl-ctx-backdrop" @click="closeMenu" @contextmenu.prevent="closeMenu"></div>
      <div class="pl-ctx-menu" :style="{ left: menu.x + 'px', top: menu.y + 'px' }" role="menu">
        <button class="pl-ctx-item" type="button" role="menuitem" @click="playAllFromMenu(menu.playlist)">
          <Play :size="14" /><span>播放全部</span>
        </button>
        <button class="pl-ctx-item" type="button" role="menuitem" @click="viewPlaylist(menu.playlist)">
          <ListMusic :size="14" /><span>查看歌单</span>
        </button>
        <button class="pl-ctx-item" type="button" role="menuitem" @click="copyPlaylistName(menu.playlist)">
          <Copy :size="14" /><span>复制歌单名</span>
        </button>
        <template v-if="!isLikePlaylist(menu.playlist)">
          <div class="pl-ctx-sep"></div>
          <button v-if="menu.owned" class="pl-ctx-item" type="button" role="menuitem" @click="openRename(menu.playlist)">
            <Pencil :size="14" /><span>重命名</span>
          </button>
          <button class="pl-ctx-item danger" type="button" role="menuitem" @click="openDelete(menu.playlist, menu.owned)">
            <component :is="menu.owned ? Trash2 : HeartOff" :size="14" />
            <span>{{ menu.owned ? '删除歌单' : '取消收藏' }}</span>
          </button>
        </template>
      </div>
    </template>

    <div v-if="renameTarget" class="pl-modal-backdrop" @click.self="!renameBusy && (renameTarget = null)">
      <div class="pl-modal" role="dialog" aria-label="重命名歌单">
        <div class="pl-modal-title">重命名歌单</div>
        <div class="pl-modal-desc">新名字会同步保存到你的酷狗账号（最多 40 个字）</div>
        <input
          v-model="renameValue"
          class="pl-modal-input"
          maxlength="40"
          autofocus
          placeholder="输入歌单名"
          @keydown.enter.prevent="confirmRename"
        />
        <div class="pl-modal-actions">
          <button class="btn" type="button" :disabled="renameBusy" @click="renameTarget = null">取消</button>
          <button class="btn primary" type="button" :disabled="renameBusy || !renameValue.trim()" @click="confirmRename">
            {{ renameBusy ? '保存中…' : '保存' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="deleteTarget" class="pl-modal-backdrop" @click.self="!deleteBusy && (deleteTarget = null)">
      <div class="pl-modal" role="dialog" aria-label="确认操作">
        <div class="pl-modal-title">{{ deleteTarget.owned ? '删除歌单' : '取消收藏' }}</div>
        <div class="pl-modal-desc">
          <template v-if="deleteTarget.owned">确定要删除歌单「{{ deleteTarget.playlist.name }}」吗？删除后不可恢复，歌单里的歌曲收藏不受影响。</template>
          <template v-else>确定要将「{{ deleteTarget.playlist.name }}」从收藏的歌单中移除吗？</template>
        </div>
        <div class="pl-modal-actions">
          <button class="btn" type="button" :disabled="deleteBusy" @click="deleteTarget = null">取消</button>
          <button class="btn danger" type="button" :disabled="deleteBusy" @click="confirmDelete">
            {{ deleteBusy ? '处理中…' : deleteTarget.owned ? '删除' : '取消收藏' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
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

/* ---- v1.4 歌单分组 / 折叠 / 操作菜单 ---- */
.pl-section + .pl-section {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--border-soft);
}
.pl-head {
  padding-right: 2px;
}
.pl-group-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 2px 4px 4px 2px;
  margin-left: -2px;
  border-radius: var(--radius-xs);
  color: var(--text-3);
  transition: color 0.13s var(--ease), background-color 0.13s var(--ease);
}
.pl-group-toggle:hover {
  color: var(--text);
  background: var(--surface-hover);
}
.pl-group-toggle .nav-label {
  padding: 0;
}
.pl-group-chev {
  flex: none;
  opacity: 0.8;
}
.pl-count {
  font-size: 10.5px;
  color: var(--text-3);
  background: var(--surface-3);
  border-radius: 999px;
  padding: 0 5px;
  line-height: 15px;
  min-width: 16px;
  text-align: center;
}
.pl-row {
  display: flex;
  align-items: center;
  min-width: 0;
  border-radius: var(--radius-sm);
  transition: background-color 0.13s var(--ease), color 0.13s var(--ease);
}
.pl-row:hover {
  background: var(--surface-hover);
}
.pl-row.active {
  background: var(--accent-soft);
}
.pl-row .pl-item {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 4px 0 6px;
  background: transparent;
}
.pl-row:hover .pl-item,
.pl-row.active .pl-item {
  background: transparent;
}
.pl-row.active .pl-item {
  color: var(--accent-text);
  font-weight: 500;
}
.pl-more {
  flex: none;
  width: 26px;
  height: 26px;
  margin-right: 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-xs);
  color: var(--text-3);
  opacity: 0;
  transition: opacity 0.12s var(--ease), background-color 0.12s var(--ease), color 0.12s var(--ease);
}
.pl-row:hover .pl-more,
.pl-row:focus-within .pl-more,
.pl-row.active .pl-more {
  opacity: 1;
}
.pl-more:hover {
  background: var(--surface-3);
  color: var(--text);
}
.pl-ctx-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
}
.pl-ctx-menu {
  position: fixed;
  z-index: 1201;
  min-width: 176px;
  padding: 5px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.pl-ctx-item {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 32px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--text);
  text-align: left;
  transition: background-color 0.12s var(--ease);
}
.pl-ctx-item svg {
  color: var(--text-2);
  flex: none;
}
.pl-ctx-item:hover {
  background: var(--surface-hover);
}
.pl-ctx-item.danger {
  color: var(--danger);
}
.pl-ctx-item.danger svg {
  color: var(--danger);
}
.pl-ctx-item.danger:hover {
  background: var(--danger-soft);
}
.pl-ctx-sep {
  height: 1px;
  margin: 4px 6px;
  background: var(--border-soft);
}
.pl-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1300;
  background: rgba(15, 19, 24, 0.42);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.pl-modal {
  width: min(420px, 100%);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  padding: 20px 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pl-modal-title {
  font-size: 15.5px;
  font-weight: 650;
  color: var(--text);
}
.pl-modal-desc {
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--text-2);
}
.pl-modal-input {
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2, var(--bg));
  color: var(--text);
  font-size: 13.5px;
  outline: none;
}
.pl-modal-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}
.pl-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}
.pl-modal-actions .btn {
  height: 34px;
  padding: 0 16px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--text);
  border: 1px solid var(--border);
  background: var(--surface);
}
.pl-modal-actions .btn:hover:not(:disabled) {
  background: var(--surface-hover);
}
.pl-modal-actions .btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
  font-weight: 600;
}
.pl-modal-actions .btn.primary:hover:not(:disabled) {
  filter: brightness(1.06);
}
.pl-modal-actions .btn.danger {
  background: var(--danger);
  border-color: var(--danger);
  color: #fff;
  font-weight: 600;
}
.pl-modal-actions .btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>