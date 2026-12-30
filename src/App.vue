<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppSidebar from '@/components/AppSidebar.vue'
import TopBar from '@/components/TopBar.vue'
import PlayerBar from '@/components/PlayerBar.vue'
import LxIconSprite from '@/components/LxIconSprite.vue'
import QueuePanel from '@/components/QueuePanel.vue'
import AddToPlaylistModal from '@/components/AddToPlaylistModal.vue'
import ToastHost from '@/components/ToastHost.vue'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'
import { usePlayerStore } from '@/stores/player'

const route = useRoute()
const router = useRouter()
const ui = useUiStore()
const user = useUserStore()
const player = usePlayerStore()

const standalone = computed(() => Boolean(route.meta.standalone))
const immersive = computed(() => Boolean(route.meta.immersive))
const bare = computed(() => standalone.value || immersive.value)
const scrollRef = ref<HTMLElement | null>(null)
let offTrayCommand: null | (() => void) = null
let offDesktopSettings: null | (() => void) = null

function desktopBridge(): any {
  return (window as any).kgDesktop || null
}

function syncTrayState() {
  const bridge = desktopBridge()
  if (!bridge || typeof bridge.updateTrayState !== 'function') return
  const t = player.currentTrack
  bridge.updateTrayState({
    hasTrack: Boolean(t),
    playing: Boolean(player.playing),
    title: t?.name || '',
    artist: t?.artist || '',
    liked: t ? user.isLiked(t) : false,
    mini: route.name === 'mini',
  })
}

async function trayToggleLike() {
  const t = player.currentTrack
  if (!t) return
  if (!user.loggedIn) {
    ui.toast('请先登录酷狗账号，再喜欢歌曲', 'info')
    return
  }
  const r = await user.toggleLike(t)
  if (r.ok) {
    ui.toast(r.liked ? `已喜欢「${t.name}」，同步到酷狗「我喜欢」` : `已取消喜欢「${t.name}」`, 'success', 1900)
  } else if (r.message && r.message !== 'NOT_LOGGED_IN') {
    ui.toast(r.message, 'error', 3200)
  }
  syncTrayState()
}

function handleTrayCommand(command: string) {
  if (command === 'toggle-play') player.togglePlay()
  else if (command === 'prev') player.prev()
  else if (command === 'next') player.next()
  else if (command === 'toggle-like') trayToggleLike()
  else if (command === 'show-window') desktopBridge()?.showWindow?.()
  else if (command === 'toggle-mini') {
    if (route.name === 'mini') {
      desktopBridge()?.setMiniMode?.(false)
      router.push('/player')
    } else {
      router.push('/mini')
    }
    syncTrayState()
  }
}

/** 让同一路由下的参数变化（搜索词、歌单 id、tab）重新挂载视图，其它 query 变化不闪烁 */
const viewKey = computed(() => {
  const name = String(route.name || '')
  if (name === 'search') return `search:${String(route.query.q || '')}:${String(route.query.type || 'song')}`
  if (name === 'playlist') return `playlist:${String(route.params.id || '')}:${String(route.query.listid || '')}`
  if (name === 'rank') return `rank:${String(route.params.id || '')}`
  return name
})

const BASE_TITLE = '概念播放器 · Kugou Lite'

function syncTitle() {
  const title = route.meta.title as string | undefined
  if (standalone.value) {
    document.title = `${title || '登录'} · ${BASE_TITLE}`
    return
  }
  if (player.currentTrack && (player.playing || player.audioLoadedHash)) {
    document.title = `${player.currentTrack.name} - ${player.currentTrack.artist} · 概念播放器`
    return
  }
  document.title = title ? `${title} · 概念播放器` : BASE_TITLE
}

function onKeydown(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  const typing = Boolean(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable))
  const mod = e.ctrlKey || e.metaKey || e.altKey

  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    const input = document.getElementById('global-search') as HTMLInputElement | null
    if (input) {
      input.focus()
      input.select()
    }
    return
  }
  if (typing || standalone.value) return
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === 'ArrowRight') {
    e.preventDefault()
    player.next()
    return
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === 'ArrowLeft') {
    e.preventDefault()
    player.prev()
    return
  }
  if (mod) return
  if (e.code === 'Space') {
    e.preventDefault()
    player.togglePlay()
  }
}

watch(
  () => route.fullPath,
  () => {
    ui.queueOpen = false
    if (!standalone.value) {
      requestAnimationFrame(() => {
        if (scrollRef.value) scrollRef.value.scrollTop = 0
      })
    }
    syncTitle()
  }
)

watch(
  () => [player.currentTrack?.hash, player.playing] as const,
  () => syncTitle()
)

watch(
  () =>
    [
      player.playing,
      player.currentTrack?.hash || '',
      player.currentTrack?.name || '',
      player.currentTrack?.artist || '',
      player.currentTrack ? user.isLiked(player.currentTrack) : false,
      player.queue.length > 0,
      user.loggedIn,
      route.name,
    ] as const,
  () => syncTrayState()
)

onMounted(async () => {
  ui.init()
  player.init()
  window.addEventListener('keydown', onKeydown)
  syncTitle()
  const bridge = desktopBridge()
  if (bridge && typeof bridge.onTrayCommand === 'function') {
    offTrayCommand = bridge.onTrayCommand(handleTrayCommand)
  }
  if (bridge && typeof bridge.onDesktopSettings === 'function') {
    offDesktopSettings = bridge.onDesktopSettings((s: any) => {
      if (s && typeof s.closeToTray === 'boolean') ui.applyDesktopCloseToTray(s.closeToTray)
    })
  }
  syncTrayState()
  await user.init()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (offTrayCommand) offTrayCommand()
  if (offDesktopSettings) offDesktopSettings()
})
</script>

<template>
  <div class="app-root" :class="{ 'is-immersive': immersive }">
    <RouterView v-if="bare" />

    <div v-else class="app-shell">
      <AppSidebar class="area-sidebar" />
      <div class="area-main">
        <TopBar />
        <main ref="scrollRef" class="app-scroll">
          <RouterView v-slot="{ Component }">
            <Transition name="page" mode="out-in">
              <component :is="Component" :key="viewKey" />
            </Transition>
          </RouterView>
        </main>
      </div>
      <PlayerBar class="area-player" />
      <QueuePanel />
    </div>

    <LxIconSprite />
    <AddToPlaylistModal />
    <ToastHost :raised="!standalone" />
  </div>
</template>

<style scoped>
.app-root {
  height: 100vh;
  overflow: hidden;
  background: var(--bg);
}
.app-root.is-immersive {
  background: #0b0f13;
}
.app-shell {
  height: 100vh;
  display: grid;
  grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) var(--player-h);
  grid-template-areas:
    'sidebar main'
    'player player';
  background: var(--bg);
}
.area-sidebar {
  grid-area: sidebar;
  min-height: 0;
  min-width: 0;
}
.area-main {
  grid-area: main;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--bg);
}
.app-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  position: relative;
  scrollbar-gutter: stable;
}
.area-player {
  grid-area: player;
  min-width: 0;
}
</style>
