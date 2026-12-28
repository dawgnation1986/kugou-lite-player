<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Check,
  CheckCircle2,
  CloudDownload,
  Cpu,
  Crown,
  Database,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Keyboard,
  Loader2,
  LogIn,
  LogOut,
  Minimize2,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  TriangleAlert,
  UserRound,
  Volume2,
  Wifi,
} from 'lucide-vue-next'
import {
  api,
  type LocalAccount,
  type LocalDbInfo,
  type Quality,
  type UpdateDownloadState,
  type UpdateProbe,
  type UpdateRelease,
  type UpdateRoute,
} from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import { EQ_BAND_LABELS, EQ_BANDS, EQ_PRESETS, usePlayerStore } from '@/stores/player'
import { useUiStore, type ThemeMode } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const router = useRouter()
const ui = useUiStore()
const user = useUserStore()
const player = usePlayerStore()

const themeOptions: Array<{ value: ThemeMode; label: string; icon: any }> = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon },
]

const qualityOptions: Array<{ value: Quality; label: string; tag: string; desc: string }> = [
  { value: '128', label: '标准音质', tag: '128 kbps', desc: '省流量，所有账号都可用' },
  { value: '320', label: '高品音质', tag: '320 kbps', desc: '细节更清晰，日常听歌够用' },
  { value: 'flac', label: 'FLAC 无损', tag: 'FLAC', desc: '无损压缩，需要会员权益，否则自动降级' },
  { value: 'high', label: 'Hi-Res 无损', tag: 'Hi-Res', desc: '最高规格，仅部分歌曲与会员可用' },
]

const tabs = [
  { id: 'appearance', label: '外观', icon: Palette },
  { id: 'playback', label: '播放与音效', icon: SlidersHorizontal },
  { id: 'account', label: '账号与 VIP', icon: UserRound },
  { id: 'desktop', label: '托盘与后台', icon: Monitor },
  { id: 'local', label: '本地数据', icon: Database },
  { id: 'update', label: '云端更新', icon: CloudDownload },
  { id: 'system', label: '系统与关于', icon: ShieldCheck },
] as const
type TabId = (typeof tabs)[number]['id']

const initialTab = String(route.query.tab || '')
const activeTab = ref<TabId>(tabs.some((t) => t.id === initialTab) ? (initialTab as TabId) : 'appearance')
function selectTab(id: TabId) {
  activeTab.value = id
  try {
    router.replace({ query: { ...route.query, tab: id } })
  } catch {}
  if (id === 'local') {
    loadLocalInfo()
    loadMemoryInfo()
  }
}

const health = ref<{ ok: boolean; apiReady: boolean; apiVersion: string; version?: string; platform: string; lastApiError?: string } | null>(null)
const healthLoading = ref(false)
const healthError = ref('')

const claiming = ref(false)
const claimResult = ref('')
const vipLoading = ref(false)
const isVip = ref<boolean | null>(null)

const levelText = computed(() => (user.user?.level ? `Lv.${user.user.level}` : ''))
const appVersion = computed(() => health.value?.version || '1.4.0')
const isDesktop = computed(() => Boolean((window as any).kgDesktop?.isDesktop))

function desktopBridge(): any {
  return (window as any).kgDesktop || null
}

function toggleCloseToTray() {
  const next = !ui.settings.closeToTray
  ui.setCloseToTray(next)
  ui.toast(next ? '已开启：关闭窗口后继续在后台播放，右键托盘图标可控制' : '已关闭：关闭窗口时退出应用', 'info', 2400)
}

function hideToTray() {
  const bridge = desktopBridge()
  if (bridge && typeof bridge.hideToTray === 'function') bridge.hideToTray()
}

// ---- VIP 自动领取设置 ----
function todayBeijing(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}
function formatClock(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}
const vipAutoRecord = computed(() => {
  const r = user.vipAutoClaim
  if (!r || !user.user?.userid) return null
  return String(r.uid) === String(user.user.userid) ? r : null
})
const vipAutoText = computed(() => {
  if (!user.loggedIn) return '登录后生效：每次启动应用并登录账号时自动领取'
  const r = vipAutoRecord.value
  if (r && r.day === todayBeijing()) {
    return r.ok ? `今日已自动领取（${formatClock(r.at)}）` : `今日自动领取失败：${r.message || '请稍后手动领取'}`
  }
  return '开启后，应用每次启动并登录时自动领取今日概念版 VIP，一天只领一次'
})
function toggleAutoVip() {
  const next = !ui.settings.autoClaimVip
  ui.setAutoClaimVip(next)
  ui.toast(next ? '已开启：启动时自动领取每日概念版 VIP' : '已关闭：启动时不再自动领取每日概念版 VIP', 'info', 2400)
  if (next && user.loggedIn) user.maybeAutoClaimVip(false)
}

// ---- 均衡器 ----
const eqPresetList = Object.entries(EQ_PRESETS).map(([id, p]) => ({ id, label: p.label }))
function onEqBand(index: number, e: Event) {
  const v = Number((e.target as HTMLInputElement).value) || 0
  player.setEqBand(index, v)
}
function resetEq() {
  player.resetEq()
  ui.toast('均衡器已恢复默认', 'info', 1800)
}
function toggleEq() {
  player.setEqEnabled(!player.eqEnabled)
}

// ---- 云端更新 ----
const UPDATE_ROUTE_KEY = 'kg.updateRoute.v1'
const updateRoutes = ref<UpdateRoute[]>([])
const updateRoute = ref('auto')
const probeResults = ref<UpdateProbe[]>([])
const probing = ref(false)
const checking = ref(false)
const updateInfo = ref<UpdateRelease | null>(null)
const updateError = ref('')
const downloading = ref(false)
const preparing = ref(false)
const installing = ref(false)
const downloadState = ref<UpdateDownloadState | null>(null)
let statusTimer = 0
const threadOptions = [4, 8, 12, 16]

const bestProbe = computed(() => probeResults.value.find((x) => x.ok) || null)
const autoRouteDesc = computed(() => {
  if (probing.value) return '正在测试所有线路速度…'
  if (bestProbe.value) return `当前最快：${bestProbe.value.name}（${bestProbe.value.ms} ms）`
  return '实时测速所有线路，自动挑最快的一条'
})
const updateStatusText = computed(() => {
  if (checking.value) return '正在检查…'
  if (!updateInfo.value) return ''
  if (updateInfo.value.hasUpdate) return `发现新版本 v${updateInfo.value.latestVersion}`
  return '已是最新版本'
})
const updateStatusKind = computed(() => {
  if (checking.value || !updateInfo.value) return ''
  return updateInfo.value.hasUpdate ? 'has' : 'latest'
})
const extracting = computed(() => downloadState.value?.status === 'done' && downloadState.value?.phase === 'extracting')
const stagedReady = computed(
  () => downloadState.value?.status === 'done' && downloadState.value?.phase === 'ready' && Boolean(downloadState.value?.stagingDir)
)
const downloadOnly = computed(() => downloadState.value?.status === 'done' && downloadState.value?.phase === 'download-only')
const updateActive = computed(() => downloadState.value?.status === 'downloading' || extracting.value)
const downloadBtnText = computed(() => {
  if (downloading.value || updateActive.value) {
    if (extracting.value) return '正在校验并解压…'
    const st = downloadState.value
    if (st?.phase === 'verifying') return '正在校验 SHA-256…'
    if (st?.phase === 'merging') return '正在合并分片…'
    const p = st?.percent || 0
    return p > 0 ? `正在下载 ${p}%（${st?.threads || ui.settings.updateThreads} 线程）` : '正在探测线路…'
  }
  if (!updateInfo.value) return '检查更新后可下载'
  if (stagedReady.value) return '重新校验并解压'
  if (updateInfo.value.existing) return '校验并解压已下载的更新包'
  if (updateInfo.value.hasUpdate) return `下载更新包 v${updateInfo.value.latestVersion}（${ui.settings.updateThreads} 线程）`
  return `下载最新版 v${updateInfo.value.latestVersion || appVersion.value}`
})
const downloadDisabled = computed(() => downloading.value || updateActive.value || preparing.value || checking.value || !updateInfo.value || !updateInfo.value.ok)

function probeOf(id: string): UpdateProbe | null {
  if (id === 'auto') return null
  return probeResults.value.find((x) => x.id === id) || null
}

function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B'
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${Math.round(n)} B`
}

async function probeUpdateRoutes() {
  if (probing.value) return
  probing.value = true
  try {
    const r = await api.updateProbe()
    probeResults.value = r.routes || []
  } catch {
    // 测速失败不影响更新检查
  } finally {
    probing.value = false
  }
}

async function loadUpdateRoutes() {
  try {
    const saved = localStorage.getItem(UPDATE_ROUTE_KEY) || 'auto'
    const r = await api.updateRoutes()
    updateRoutes.value = r.routes || []
    if (updateRoutes.value.some((x) => x.id === saved)) updateRoute.value = saved
    else updateRoute.value = 'auto'
  } catch (e: any) {
    updateError.value = e?.message || '读取更新线路失败'
  }
}

async function checkUpdate() {
  if (checking.value) return
  checking.value = true
  updateError.value = ''
  try {
    const r = await api.updateCheck(updateRoute.value)
    if (!r || (r as any).ok === false) {
      updateInfo.value = null
      updateError.value = (r as any)?.message || '检查更新失败，请稍后再试'
      if ((r as any)?.routes?.length) probeResults.value = (r as any).routes
    } else {
      updateInfo.value = r
      if (r.routes && r.routes.length) probeResults.value = r.routes
    }
  } catch (e: any) {
    updateError.value = e?.message || '检查更新失败，请稍后再试'
  } finally {
    checking.value = false
  }
}

async function onSelectRoute(id: string) {
  if (updateRoute.value === id || checking.value) return
  updateRoute.value = id
  try {
    localStorage.setItem(UPDATE_ROUTE_KEY, id)
  } catch {}
  await checkUpdate()
}

function stopStatusPolling() {
  if (statusTimer) {
    window.clearInterval(statusTimer)
    statusTimer = 0
  }
}

function finishUpdateState(st: UpdateDownloadState) {
  const active = st.status === 'downloading' || (st.status === 'done' && st.phase === 'extracting')
  downloading.value = active
  if (active) return
  stopStatusPolling()
  if (st.status === 'done') {
    if (st.phase === 'ready') {
      ui.toast(`更新包已${st.verified ? '通过 SHA-256 校验并' : ''}解压完成，可以立即重启安装`, 'success', 3800)
      if (updateInfo.value) {
        updateInfo.value = {
          ...updateInfo.value,
          existing: { fileName: st.fileName, size: st.received, path: st.filePath || '', version: st.version },
        }
      }
    } else if (st.phase === 'download-only') {
      ui.toast(`更新包已下载，但自动解压失败：${st.extractError || '未知错误'}`, 'warning', 4600)
    }
  } else if (st.status === 'error') {
    ui.toast(st.error || '更新包下载失败', 'error', 4200)
  }
}

function startStatusPolling() {
  stopStatusPolling()
  statusTimer = window.setInterval(async () => {
    try {
      const r = await api.updateStatus()
      downloadState.value = r.state
      finishUpdateState(r.state)
    } catch {
      // 单次轮询失败继续等下一次
    }
  }, 600)
}

async function downloadUpdate(force = false) {
  if (downloading.value || updateActive.value || checking.value || !updateInfo.value) return
  updateError.value = ''
  downloading.value = true
  downloadState.value = { ...(downloadState.value || ({} as UpdateDownloadState)), status: 'downloading', phase: 'probing', percent: 0, speed: 0, received: 0, total: 0, fileName: updateInfo.value.assetName || '', version: updateInfo.value.latestVersion || '', route: '', routeId: '', error: '', doneAt: 0 }
  try {
    const r = await api.updateDownload(updateRoute.value, force, ui.settings.updateThreads)
    if (!r.ok || !r.state) {
      downloading.value = false
      const msg = r.message || '下载更新包失败'
      updateError.value = msg
      ui.toast(msg, 'error', 3600)
      if (r.state) downloadState.value = r.state
      return
    }
    downloadState.value = r.state
    if (r.state.status === 'downloading' || (r.state.status === 'done' && r.state.phase === 'extracting')) {
      downloading.value = true
      startStatusPolling()
    } else {
      finishUpdateState(r.state)
    }
  } catch (e: any) {
    downloading.value = false
    updateError.value = e?.message || '下载更新包失败'
    ui.toast(updateError.value, 'error', 3600)
  }
}

async function retryExtract() {
  if (preparing.value) return
  preparing.value = true
  try {
    const r = await api.updatePrepare()
    if (r.state) downloadState.value = r.state
    if (r.ok) ui.toast('更新包校验并解压完成，可以立即重启安装', 'success', 3200)
    else ui.toast(r.message || '解压更新包失败', 'error', 3800)
  } catch (e: any) {
    ui.toast(e?.message || '解压更新包失败', 'error', 3800)
  } finally {
    preparing.value = false
  }
}

async function installNow() {
  if (!stagedReady.value || installing.value) return
  const st = downloadState.value
  if (!st || !st.stagingDir) return
  const bridge = desktopBridge()
  if (!bridge || typeof bridge.installUpdate !== 'function') {
    ui.toast('自动覆盖安装仅在打包后的 Windows 桌面版可用；当前可以先打开所在文件夹手动覆盖', 'info', 4200)
    return
  }
  installing.value = true
  try {
    const r = await bridge.installUpdate({
      stagingDir: st.stagingDir,
      version: st.version || updateInfo.value?.latestVersion || '',
      zipPath: st.filePath || '',
    })
    if (r && r.ok) {
      ui.toast(r.message || '更新程序已启动，应用即将退出并自动覆盖安装', 'success', 6000)
      return
    }
    installing.value = false
    ui.toast((r && r.message) || '启动自动安装失败', 'error', 4200)
  } catch (e: any) {
    installing.value = false
    ui.toast(e?.message || '启动自动安装失败', 'error', 4200)
  }
}

async function openUpdateFolder() {
  try {
    const r = await api.openUpdateFolder()
    if (!r.ok) ui.toast(r.message || '无法打开文件夹', 'warning')
  } catch (e: any) {
    ui.toast(e?.message || '无法打开文件夹', 'warning')
  }
}

async function resumeUpdateStatus() {
  try {
    const r = await api.updateStatus()
    downloadState.value = r.state
    const active = r.state.status === 'downloading' || (r.state.status === 'done' && r.state.phase === 'extracting')
    if (active) {
      downloading.value = true
      startStatusPolling()
    }
  } catch {}
}

// ---- 本地数据 / 本地账户 ----
const localAccounts = ref<LocalAccount[]>([])
const dbInfo = ref<LocalDbInfo | null>(null)
const appDataDir = ref('')
const currentUid = ref('')
const localInfoLoading = ref(false)
const localInfoError = ref('')
const removingUid = ref('')

async function loadLocalInfo() {
  if (localInfoLoading.value) return
  localInfoLoading.value = true
  localInfoError.value = ''
  try {
    const r = await api.localAccounts()
    localAccounts.value = r.accounts || []
    dbInfo.value = r.db || null
    appDataDir.value = r.appDataDir || ''
    currentUid.value = r.currentUid || ''
  } catch (e: any) {
    localInfoError.value = e?.message || '读取本地数据信息失败'
  } finally {
    localInfoLoading.value = false
  }
}

async function removeLocalAccount(acc: LocalAccount) {
  if (removingUid.value || acc.isCurrent) return
  removingUid.value = acc.uid
  try {
    const r = await api.removeLocalAccount(acc.uid)
    if (r.ok) ui.toast('已移除本地账号记录', 'success', 1800)
    else ui.toast(r.message || '移除失败', 'error')
    await loadLocalInfo()
  } catch (e: any) {
    ui.toast(e?.message || '移除失败', 'error')
  } finally {
    removingUid.value = ''
  }
}

function accountSub(acc: LocalAccount): string {
  const parts: string[] = []
  if (acc.level) parts.push(`Lv.${acc.level}`)
  if (acc.vipLabel) parts.push(acc.vipLabel)
  if (acc.updatedAt) parts.push(`更新于 ${new Date(acc.updatedAt).toLocaleDateString('zh-CN')}`)
  return parts.join(' · ') || '本地账户'
}

// ---- 内存占用 ----
const memoryInfo = ref<any>(null)
const memoryLoading = ref(false)
const memoryError = ref('')

async function loadMemoryInfo() {
  const bridge = desktopBridge()
  if (!bridge || typeof bridge.getMemoryInfo !== 'function') {
    memoryInfo.value = null
    return
  }
  memoryLoading.value = true
  memoryError.value = ''
  try {
    memoryInfo.value = await bridge.getMemoryInfo()
  } catch (e: any) {
    memoryError.value = e?.message || '获取内存信息失败'
  } finally {
    memoryLoading.value = false
  }
}

function processTypeLabel(type: string): string {
  const map: Record<string, string> = { Browser: '主进程 / 渲染进程', Tab: '页面进程', GPU: 'GPU 进程', Utility: '工具进程', Zygote: 'Zygote 进程' }
  return map[type] || type || '进程'
}

async function loadHealth() {
  healthLoading.value = true
  healthError.value = ''
  try {
    health.value = await api.health()
  } catch (e: any) {
    healthError.value = e?.message || '无法连接本地服务'
  } finally {
    healthLoading.value = false
  }
}

async function loadVip() {
  if (!user.loggedIn) return
  vipLoading.value = true
  try {
    const r = await api.vip()
    isVip.value = r.ok ? Boolean(r.isVip) : null
  } catch {
    isVip.value = null
  } finally {
    vipLoading.value = false
  }
}

async function claimVip() {
  if (claiming.value || !user.loggedIn) return
  claiming.value = true
  claimResult.value = ''
  try {
    const r = await api.claimVip()
    claimResult.value = r.message || (r.ok ? '已领取今日概念版 VIP' : '领取失败')
    ui.toast(claimResult.value, r.ok ? 'success' : 'warning')
    loadVip()
    if (r.ok) user.loadMe(true)
  } catch (e: any) {
    claimResult.value = e?.message || '领取失败，请稍后再试'
    ui.toast(claimResult.value, 'error')
  } finally {
    claiming.value = false
  }
}

async function onLogout() {
  await user.logout()
  isVip.value = null
  claimResult.value = ''
  ui.toast('已退出登录', 'info', 1800)
  loadLocalInfo()
}

function goLogin() {
  router.push({ name: 'login', query: { redirect: '/settings?tab=account' } })
}

const vipText = computed(() => {
  const v = user.me?.vip
  if (v) {
    if (v.isVip) return `${v.label}${v.subLabel ? ' · ' + v.subLabel : ''}${v.level ? ' · 成长 Lv.' + v.level : ''}`
    return '未开通 VIP · 可领取今日概念版 VIP 或到个人主页签到'
  }
  if (vipLoading.value) return '正在查询权益…'
  if (isVip.value === true) return '概念版 VIP 生效中'
  if (isVip.value === false) return '未检测到生效中的概念版 VIP'
  return '暂无法确认当前权益'
})

onMounted(async () => {
  loadHealth()
  loadLocalInfo()
  loadMemoryInfo()
  if (user.loggedIn) loadVip()
  await loadUpdateRoutes()
  resumeUpdateStatus()
  probeUpdateRoutes()
  checkUpdate()
})

onBeforeUnmount(() => stopStatusPolling())
</script>

<template>
  <div class="page settings-view">
    <header class="page-head">
      <div>
        <h1 class="page-title">设置</h1>
        <p class="page-sub">外观、音效、账号、本地数据和更新都在这里；修改后立即生效并保存在本机</p>
      </div>
    </header>

    <div class="settings-layout">
      <nav class="set-nav" aria-label="设置分类">
        <button
          v-for="t in tabs"
          :key="t.id"
          class="set-nav-item"
          :class="{ active: activeTab === t.id }"
          type="button"
          @click="selectTab(t.id)"
        >
          <component :is="t.icon" :size="16" :stroke-width="1.8" />
          <span>{{ t.label }}</span>
        </button>
      </nav>

      <div class="set-panel">
        <!-- 外观 -->
        <template v-if="activeTab === 'appearance'">
          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><Palette :size="17" /></span>
              <div>
                <h2>外观</h2>
                <p>Breeze 风格的浅色 / 深色两套蓝灰配色，跟随系统时会随系统主题自动切换</p>
              </div>
            </div>
            <div class="theme-options" role="radiogroup" aria-label="外观">
              <button
                v-for="opt in themeOptions"
                :key="opt.value"
                class="theme-opt"
                :class="{ active: ui.settings.theme === opt.value }"
                type="button"
                role="radio"
                :aria-checked="ui.settings.theme === opt.value"
                @click="ui.setTheme(opt.value)"
              >
                <span class="to-preview" :class="`to-${opt.value}`">
                  <span class="tp-side" />
                  <span class="tp-main">
                    <span class="tp-bar" />
                    <span class="tp-row" />
                    <span class="tp-row short" />
                  </span>
                </span>
                <span class="to-label">
                  <component :is="opt.icon" :size="15" />
                  {{ opt.label }}
                </span>
                <Check v-if="ui.settings.theme === opt.value" :size="15" class="to-check" />
              </button>
            </div>
          </section>
        </template>

        <!-- 播放与音效 -->
        <template v-if="activeTab === 'playback'">
          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><Volume2 :size="17" /></span>
              <div>
                <h2>播放音质</h2>
                <p>从高到低依次尝试，账号没有对应权益时会自动降级到可用音质；VIP 歌曲未登录只能试听片段</p>
              </div>
            </div>
            <div class="opt-list" role="radiogroup" aria-label="播放音质">
              <button
                v-for="opt in qualityOptions"
                :key="opt.value"
                class="opt-row"
                :class="{ active: ui.settings.quality === opt.value }"
                type="button"
                role="radio"
                :aria-checked="ui.settings.quality === opt.value"
                @click="ui.setQuality(opt.value)"
              >
                <span class="radio-dot"><span class="radio-dot-in" /></span>
                <span class="opt-text">
                  <span class="opt-title">{{ opt.label }}<em>{{ opt.tag }}</em></span>
                  <span class="opt-desc">{{ opt.desc }}</span>
                </span>
              </button>
            </div>
          </section>

          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><SlidersHorizontal :size="17" /></span>
              <div>
                <h2>7 段音效均衡器</h2>
                <p>频点 60Hz ~ 12kHz，调节范围 ±12dB；开启后音频会经本地代理进入 Web Audio 处理，不改变原始音质设置</p>
              </div>
              <button
                class="switch eq-switch"
                :class="{ on: player.eqEnabled }"
                type="button"
                role="switch"
                :aria-checked="player.eqEnabled"
                :title="player.eqEnabled ? '关闭均衡器' : '开启均衡器'"
                @click="toggleEq"
              >
                <span class="switch-knob" />
              </button>
            </div>

            <div class="eq-presets" role="radiogroup" aria-label="均衡器预设">
              <button
                v-for="p in eqPresetList"
                :key="p.id"
                class="eq-preset"
                :class="{ active: player.eqPreset === p.id }"
                type="button"
                role="radio"
                :aria-checked="player.eqPreset === p.id"
                @click="player.setEqPreset(p.id)"
              >
                {{ p.label }}
              </button>
              <span v-if="player.eqPreset === 'custom'" class="eq-preset active custom">自定义</span>
              <button class="btn btn-ghost btn-sm eq-reset" type="button" :disabled="player.eqPreset === 'flat' && !player.eqEnabled && player.eqGains.every((g: number) => g === 0)" @click="resetEq">
                恢复默认
              </button>
            </div>

            <div class="eq-bands" :class="{ disabled: !player.eqEnabled }">
              <div v-for="(freq, i) in EQ_BANDS" :key="freq" class="eq-row">
                <span class="eq-freq tabular">{{ EQ_BAND_LABELS[i] }}<small>Hz</small></span>
                <input
                  class="eq-range"
                  type="range"
                  min="-12"
                  max="12"
                  step="1"
                  :value="player.eqGains[i]"
                  :aria-label="`${EQ_BAND_LABELS[i]}Hz 增益`"
                  @input="onEqBand(i, $event)"
                />
                <span class="eq-val tabular" :class="{ plus: player.eqGains[i] > 0, minus: player.eqGains[i] < 0 }">
                  {{ player.eqGains[i] > 0 ? '+' : '' }}{{ player.eqGains[i] }} dB
                </span>
              </div>
            </div>
            <p class="acct-note">
              预设包括：{{ eqPresetList.map((p) => p.label).join(' / ') }}；手动拖动任意频段会保存为自定义预设。没有播放歌曲时也可以先调好，下一次播放生效。
            </p>
          </section>
        </template>

        <!-- 账号与 VIP -->
        <template v-if="activeTab === 'account'">
          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><UserRound :size="17" /></span>
              <div>
                <h2>账号</h2>
                <p>登录状态保存在应用目录 data/session.json，并同步写入 SQLite 本地账户库（data/kugou-lite.db），不会上传到任何第三方服务器</p>
              </div>
            </div>

            <template v-if="user.loggedIn">
              <div class="acct-row">
                <div class="acct-avatar">
                  <CoverImage :src="user.user?.avatar || ''" :alt="user.user?.nickname || '头像'" rounded="full" :icon-size="20" />
                </div>
                <div class="acct-info">
                  <div class="acct-name">
                    {{ user.user?.nickname || '酷狗用户' }}
                    <span v-if="levelText" class="chip">{{ levelText }}</span>
                  </div>
                  <div class="acct-sub">{{ vipText }}</div>
                </div>
                <div class="acct-actions">
                  <button class="btn btn-primary btn-sm" type="button" :disabled="claiming || vipLoading" @click="claimVip">
                    <Loader2 v-if="claiming" :size="14" class="spin" />
                    <Crown v-else :size="14" />
                    领取今日概念 VIP
                  </button>
                  <button class="btn btn-danger-ghost btn-sm" type="button" @click="onLogout">
                    <LogOut :size="14" />
                    退出登录
                  </button>
                </div>
              </div>
              <p v-if="claimResult" class="claim-result selectable">{{ claimResult }}</p>

              <div class="tray-row vip-auto-row">
                <div class="tray-info">
                  <strong>启动时自动领取每日概念版 VIP</strong>
                  <em>{{ vipAutoText }}</em>
                </div>
                <button
                  class="switch"
                  :class="{ on: ui.settings.autoClaimVip }"
                  type="button"
                  role="switch"
                  :aria-checked="ui.settings.autoClaimVip"
                  :title="ui.settings.autoClaimVip ? '当前开启' : '当前关闭'"
                  @click="toggleAutoVip"
                >
                  <span class="switch-knob" />
                </button>
              </div>

              <p class="acct-note">“领取今日概念 VIP”调用的是概念版 App 里的每日领 VIP 接口，一般每天可领一次；自动领取按酷狗账号 UID + 北京时间日期去重，一天只会调用一次。</p>
            </template>

            <div v-else class="acct-guest">
              <div class="acct-info">
                <div class="acct-name">还没有登录</div>
                <div class="acct-sub">登录后可同步歌单、听歌历史，并自动领取每日概念 VIP</div>
              </div>
              <button class="btn btn-primary" type="button" @click="goLogin">
                <LogIn :size="15" />
                去登录
              </button>
            </div>
          </section>
        </template>

        <!-- 托盘与后台 -->
        <template v-if="activeTab === 'desktop'">
          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><Monitor :size="17" /></span>
              <div>
                <h2>常驻后台与托盘</h2>
                <p>把主窗口收进系统托盘，音乐继续播放；右键托盘图标就能控制播放、切换迷你播放器</p>
              </div>
            </div>

            <div class="tray-row">
              <div class="tray-info">
                <strong>关闭主窗口时最小化到托盘</strong>
                <em>开启后点窗口右上角 × 不会退出，音乐和计时器继续在后台运行；要真正退出请用托盘菜单里的「退出概念播放器」。</em>
              </div>
              <button
                class="switch"
                :class="{ on: ui.settings.closeToTray }"
                type="button"
                role="switch"
                :aria-checked="ui.settings.closeToTray"
                :disabled="!isDesktop"
                :title="isDesktop ? (ui.settings.closeToTray ? '当前开启' : '当前关闭') : '仅桌面客户端可用'"
                @click="toggleCloseToTray"
              >
                <span class="switch-knob" />
              </button>
            </div>

            <div class="tray-hint">
              <span>托盘右键菜单：显示主窗口 / 迷你播放器 / 播放·暂停 / 上一首 / 下一首 / 喜欢当前歌曲 / 关闭时最小化 / 退出</span>
              <button class="btn btn-subtle btn-sm" type="button" :disabled="!isDesktop" @click="hideToTray">
                <Minimize2 :size="14" />
                立即隐藏到托盘
              </button>
            </div>
            <p v-if="!isDesktop" class="tray-note">当前是浏览器页面，没有系统托盘；用打包后的 Windows 客户端启动即可使用。</p>
            <p v-else class="tray-note">托盘菜单里的「迷你播放器」会把窗口缩成 380×560 的小卡片（始终置顶），再点「返回主窗口」或迷你窗右上角的按钮即可恢复。</p>
          </section>
        </template>

        <!-- 本地数据 -->
        <template v-if="activeTab === 'local'">
          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><Database :size="17" /></span>
              <div>
                <h2>本地数据库（SQLite）</h2>
                <p>v1.4 起数据不再放 C 盘 AppData，统一保存到应用目录旁的 data 文件夹；旧版数据首次启动会自动迁移过来</p>
              </div>
              <button class="icon-btn head-btn" type="button" title="刷新" :disabled="localInfoLoading" @click="loadLocalInfo">
                <RefreshCw :size="16" :class="{ spin: localInfoLoading }" />
              </button>
            </div>

            <div v-if="localInfoError" class="error-banner">
              <TriangleAlert :size="16" />
              <span class="selectable">{{ localInfoError }}</span>
            </div>

            <dl class="kv">
              <div class="kv-row">
                <dt>数据目录</dt>
                <dd class="selectable">{{ appDataDir || dbInfo?.dataDir || '—' }}</dd>
              </div>
              <div class="kv-row">
                <dt>数据库文件</dt>
                <dd class="selectable">{{ dbInfo?.path || '—' }}</dd>
              </div>
              <div class="kv-row">
                <dt>数据库大小</dt>
                <dd class="tabular">{{ dbInfo ? formatBytes(dbInfo.size) : '—' }}</dd>
              </div>
              <div class="kv-row">
                <dt>数据统计</dt>
                <dd>
                  本地账户 <b class="tabular">{{ dbInfo?.counts.accounts ?? 0 }}</b> 个 · 播放记录
                  <b class="tabular">{{ dbInfo?.counts.playEvents ?? 0 }}</b> 条 · 本地曲库
                  <b class="tabular">{{ dbInfo?.counts.localTracks ?? 0 }}</b> 首 · 设置
                  <b class="tabular">{{ dbInfo?.counts.settings ?? 0 }}</b> 项
                </dd>
              </div>
              <div class="kv-row">
                <dt>日志与更新</dt>
                <dd class="selectable">{{ appDataDir ? appDataDir + '\\logs\\server.log' : '—' }}；更新包位于 data/updates</dd>
              </div>
            </dl>
            <p class="acct-note">
              打包版的数据目录是 <code>Kugou Lite Player.exe</code> 同级的 <code>data</code>；把整个程序文件夹（含 data）一起搬走或备份即可保留账号、设置和听歌统计。首次升级时会从旧的
              <code>%APPDATA%\Kugou Lite Player</code> 复制 session.json、桌面设置和数据库。
            </p>
          </section>

          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><UserRound :size="17" /></span>
              <div>
                <h2>本地账户</h2>
                <p>保存在 SQLite accounts 表里的酷狗账号资料摘要；当前登录中的账号不能移除</p>
              </div>
            </div>
            <div v-if="localAccounts.length" class="la-list">
              <div v-for="acc in localAccounts" :key="acc.uid" class="la-row">
                <span class="la-avatar">
                  <CoverImage :src="acc.avatar" :alt="acc.nickname || '账号'" rounded="full" :icon-size="16" />
                </span>
                <div class="la-info">
                  <div class="la-name">
                    {{ acc.nickname || '酷狗用户' }}
                    <span v-if="acc.isCurrent" class="chip chip-accent">当前登录</span>
                  </div>
                  <div class="la-sub">{{ accountSub(acc) }}</div>
                </div>
                <button
                  class="btn btn-danger-ghost btn-sm"
                  type="button"
                  :disabled="acc.isCurrent || removingUid === acc.uid"
                  :title="acc.isCurrent ? '当前登录中的账号不能移除' : '从本地数据库移除这个账号记录'"
                  @click="removeLocalAccount(acc)"
                >
                  <Loader2 v-if="removingUid === acc.uid" :size="13" class="spin" />
                  <Trash2 v-else :size="13" />
                  移除记录
                </button>
              </div>
            </div>
            <div v-else class="la-empty">{{ localInfoLoading ? '正在读取本地账户…' : '本地账户表为空，登录一次酷狗账号后会自动记录' }}</div>
          </section>

          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><Cpu :size="17" /></span>
              <div>
                <h2>内存占用</h2>
                <p>v1.4 已开启 Chromium 精简启动参数（限制渲染进程数、关闭后台翻译/媒体路由/预加载等），并限制 V8 堆上限</p>
              </div>
              <button class="icon-btn head-btn" type="button" title="重新读取内存" :disabled="memoryLoading" @click="loadMemoryInfo">
                <RefreshCw :size="16" :class="{ spin: memoryLoading }" />
              </button>
            </div>

            <div v-if="!isDesktop" class="la-empty">浏览器页面无法读取整个客户端的进程内存；打包后的 Windows 客户端会在这里显示主进程、渲染进程和 GPU 进程的实际占用。</div>
            <div v-else-if="memoryError" class="error-banner">
              <TriangleAlert :size="16" />
              <span class="selectable">{{ memoryError }}</span>
            </div>
            <template v-else-if="memoryInfo && memoryInfo.ok">
              <div class="mem-total">
                <div class="mem-total-num tabular">{{ memoryInfo.totalWorkingSetMB }} <small>MB</small></div>
                <div class="mem-total-text">
                  <strong>当前进程组工作集合计</strong>
                  <span>共 {{ memoryInfo.processCount }} 个进程 · 主进程 RSS {{ memoryInfo.mainRssMB }} MB</span>
                </div>
              </div>
              <dl class="kv">
                <div v-for="p in memoryInfo.processes" :key="p.pid" class="kv-row">
                  <dt>{{ processTypeLabel(p.type) }}</dt>
                  <dd>
                    PID {{ p.pid }}<template v-if="p.name"> · {{ p.name }}</template> · 工作集
                    <b class="tabular">{{ p.workingSetMB }} MB</b>
                    <template v-if="p.privateMB"> · 私有 <span class="tabular">{{ p.privateMB }} MB</span></template>
                  </dd>
                </div>
              </dl>
              <p class="acct-note">工作集包含共享内存，任务管理器里的“内存”通常会比这里略低；Linux 下与 Windows 的统计口径也略有差异。渲染进程（页面）是主要占用来源，已限制为 1 个。</p>
            </template>
            <div v-else class="la-empty">{{ memoryLoading ? '正在读取内存信息…' : '点击右上角刷新可读取当前内存占用' }}</div>
          </section>
        </template>

        <!-- 云端更新 -->
        <template v-if="activeTab === 'update'">
          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><CloudDownload :size="17" /></span>
              <div>
                <h2>云端更新</h2>
                <p>从 GitHub Release 检查新版，多线程分片下载（支持 Range 续传）、SHA-256 校验、自动解压，然后一键退出并覆盖安装</p>
              </div>
              <button class="icon-btn head-btn" type="button" title="重新检查更新" :disabled="checking" @click="checkUpdate">
                <RefreshCw :size="16" :class="{ spin: checking }" />
              </button>
            </div>

            <div v-if="updateError" class="error-banner">
              <TriangleAlert :size="16" />
              <span class="selectable">{{ updateError }}</span>
            </div>

            <div class="upd-topline">
              <div class="upd-ver">
                <span>当前版本</span>
                <strong>v{{ appVersion }}</strong>
              </div>
              <span class="upd-arrow">→</span>
              <div class="upd-ver">
                <span>GitHub 最新</span>
                <strong>{{ updateInfo?.latestVersion ? 'v' + updateInfo.latestVersion : checking ? '检查中…' : '未检查' }}</strong>
              </div>
              <span v-if="updateStatusText" class="upd-badge" :class="updateStatusKind">
                <CheckCircle2 v-if="updateStatusKind === 'latest'" :size="13" />
                <Download v-else :size="13" />
                {{ updateStatusText }}
              </span>
              <button class="btn btn-primary btn-sm upd-check-btn" type="button" :disabled="checking" @click="checkUpdate">
                <Loader2 v-if="checking" :size="14" class="spin" />
                <RefreshCw v-else :size="14" />
                检查更新
              </button>
            </div>

            <div v-if="updateInfo" class="upd-meta">
              <span>仓库：<a :href="'https://github.com/' + updateInfo.repo" target="_blank" rel="noreferrer">{{ updateInfo.repo }}</a></span>
              <span v-if="updateInfo.route">检查线路：{{ updateInfo.route.name }}</span>
              <span v-if="updateInfo.updated">发布时间：{{ updateInfo.updated.slice(0, 10) }}</span>
              <span v-if="updateInfo.expectedSha256">SHA-256：<code class="selectable">{{ updateInfo.expectedSha256.slice(0, 16) }}…</code></span>
            </div>

            <div v-if="updateInfo?.notes" class="upd-notes">
              <div class="upd-notes-title">Release 说明</div>
              <p class="selectable">{{ updateInfo.notes }}</p>
            </div>

            <div class="upd-route-head">
              <span>下载线路</span>
              <span class="upd-route-tip">
                <Loader2 v-if="probing && !probeResults.length" :size="12" class="spin" />
                不同线路速度差别很大，切换后会按新线路重新检查
              </span>
            </div>
            <div class="upd-routes" role="radiogroup" aria-label="下载线路">
              <button
                v-for="r in updateRoutes"
                :key="r.id"
                class="upd-route"
                :class="{ active: updateRoute === r.id }"
                type="button"
                role="radio"
                :aria-checked="updateRoute === r.id"
                @click="onSelectRoute(r.id)"
              >
                <span class="radio-dot"><span class="radio-dot-in" /></span>
                <span class="upd-route-main">
                  <span class="upd-route-name">
                    {{ r.name }}
                    <em v-if="r.kind === 'auto'">推荐</em>
                    <em v-else-if="r.kind === 'direct'" class="plain">不走代理</em>
                  </span>
                  <span class="upd-route-desc">{{ r.kind === 'auto' ? autoRouteDesc : r.desc }}</span>
                </span>
                <span v-if="r.kind === 'auto'" class="upd-probe" :class="bestProbe ? 'ok' : probing ? 'wait' : 'bad'">
                  <Loader2 v-if="probing && !bestProbe" :size="12" class="spin" />
                  <template v-else-if="bestProbe">{{ bestProbe.ms }} ms</template>
                  <template v-else>测速中</template>
                </span>
                <span v-else-if="probeOf(r.id)" class="upd-probe" :class="probeOf(r.id)!.ok ? 'ok' : 'bad'">
                  {{ probeOf(r.id)!.ok ? probeOf(r.id)!.ms + ' ms' : '不可用' }}
                </span>
                <Loader2 v-else-if="probing" :size="13" class="spin upd-probe-spin" />
                <span v-else class="upd-probe wait">未测速</span>
              </button>
            </div>

            <div class="upd-route-head">
              <span>下载线程数</span>
              <span class="upd-route-tip">支持 Range 的线路会按线程切分分片并行下载，失败自动从已收字节续传重试</span>
            </div>
            <div class="upd-threads" role="radiogroup" aria-label="下载线程数">
              <button
                v-for="n in threadOptions"
                :key="n"
                class="upd-thread"
                :class="{ active: ui.settings.updateThreads === n }"
                type="button"
                role="radio"
                :aria-checked="ui.settings.updateThreads === n"
                @click="ui.setUpdateThreads(n)"
              >
                {{ n }} 线程
              </button>
              <span class="upd-thread-hint">代理限速时多线程能更充分地利用带宽；如果线路不支持分片会自动回退单线程</span>
            </div>

            <div v-if="downloadState && downloadState.status !== 'idle'" class="upd-progress-box" :class="downloadState.status">
              <div class="upd-progress-top">
                <span class="upd-progress-name">
                  <Wifi :size="14" />
                  {{ downloadState.fileName || '更新包' }}
                  <em v-if="downloadState.threads && downloadState.threads > 1" class="upd-thread-chip">{{ downloadState.threads }} 线程</em>
                </span>
                <span class="upd-progress-num tabular">
                  <template v-if="downloadState.status === 'downloading'">
                    <template v-if="downloadState.phase === 'probing'">正在探测线路是否支持分片…</template>
                    <template v-else-if="downloadState.phase === 'merging'">分片下载完成，正在合并…</template>
                    <template v-else-if="downloadState.phase === 'verifying'">正在校验 SHA-256…</template>
                    <template v-else>
                      {{ downloadState.percent || 0 }}% · {{ formatBytes(downloadState.received) }}<template v-if="downloadState.total"> / {{ formatBytes(downloadState.total) }}</template>
                      <template v-if="downloadState.speed"> · {{ formatBytes(downloadState.speed) }}/s</template>
                    </template>
                  </template>
                  <template v-else-if="downloadState.status === 'done'">
                    <template v-if="downloadState.phase === 'extracting'">正在自动解压更新包…</template>
                    <template v-else-if="downloadState.phase === 'ready'">
                      已完成 · {{ formatBytes(downloadState.received) }} · 已解压 {{ downloadState.fileCount || 0 }} 个文件
                    </template>
                    <template v-else>已下载 · {{ formatBytes(downloadState.received) }} · 待解压</template>
                    <template v-if="downloadState.cached">（本地已存在）</template>
                  </template>
                  <template v-else>下载失败</template>
                </span>
              </div>
              <div class="upd-bar">
                <span
                  class="upd-bar-fill"
                  :class="{ err: downloadState.status === 'error', busy: extracting || downloadState.phase === 'extracting' || downloadState.phase === 'verifying' || downloadState.phase === 'merging' }"
                  :style="{ width: (downloadState.status === 'done' ? 100 : downloadState.percent || 0) + '%' }"
                />
              </div>

              <div v-if="downloadState.chunks && downloadState.chunks.length > 1" class="upd-chunks">
                <div
                  v-for="c in downloadState.chunks"
                  :key="c.index"
                  class="upd-chunk"
                  :class="{ done: c.done }"
                  :title="`分片 ${c.index + 1}/${downloadState.chunks!.length}：${formatBytes(c.received)} / ${formatBytes(c.total)}`"
                >
                  <span class="upd-chunk-fill" :style="{ width: (c.total ? Math.min(100, (c.received / c.total) * 100) : 0) + '%' }"></span>
                </div>
              </div>

              <div v-if="downloadState.status === 'done' && downloadState.phase !== 'extracting'" class="upd-verify-line">
                <span v-if="downloadState.verified" class="upd-verify ok"><CheckCircle2 :size="13" /> SHA-256 校验通过</span>
                <span v-else-if="downloadState.sha256" class="upd-verify">
                  SHA-256：<code class="selectable">{{ downloadState.sha256.slice(0, 16) }}…</code>
                  <template v-if="!downloadState.expectedSha256">（Release 未附校验值）</template>
                </span>
                <span v-if="downloadState.staged && downloadState.stagingDir" class="upd-staged-path selectable" :title="downloadState.stagingDir">
                  已解压到：{{ downloadState.stagingDir }}
                </span>
              </div>
              <p v-if="downloadState.status === 'error'" class="upd-err selectable">{{ downloadState.error || '下载失败，换个线路再试试' }}</p>
              <p v-else-if="downloadState.extractError" class="upd-err selectable">自动解压失败：{{ downloadState.extractError }}</p>
              <p v-else-if="downloadState.route" class="upd-progress-route">
                下载线路：{{ downloadState.route }}<template v-if="downloadState.threads"> · 分片数：{{ downloadState.threads }}</template>
              </p>
            </div>

            <div v-if="stagedReady" class="upd-install-box">
              <div class="upd-install-info">
                <strong>更新包已校验并解压完成</strong>
                <span>点击右侧按钮后应用会退出，更新脚本会在后台把新文件覆盖到程序目录并自动重新启动（data 数据目录会保留）。</span>
              </div>
              <button class="btn btn-primary upd-install-btn" type="button" :disabled="installing" @click="installNow">
                <Loader2 v-if="installing" :size="15" class="spin" />
                <Download v-else :size="15" />
                {{ installing ? '正在退出并安装…' : '立即重启并安装' }}
              </button>
            </div>

            <div v-if="downloadOnly" class="upd-install-box warn">
              <div class="upd-install-info">
                <strong>自动解压没有成功</strong>
                <span>更新包本身已下载完成，可以重试解压；如果仍然失败，打开所在文件夹后手动解压覆盖。</span>
              </div>
              <button class="btn btn-primary" type="button" :disabled="preparing" @click="retryExtract">
                <Loader2 v-if="preparing" :size="15" class="spin" />
                <RefreshCw v-else :size="15" />
                重试校验并解压
              </button>
            </div>

            <div class="upd-actions">
              <button class="btn btn-primary" type="button" :disabled="downloadDisabled" @click="downloadUpdate(false)">
                <Loader2 v-if="downloading || updateActive || preparing" :size="15" class="spin" />
                <Download v-else :size="15" />
                {{ downloadBtnText }}
              </button>
              <button
                v-if="updateInfo?.existing || downloadState?.status === 'done' || downloadState?.status === 'error'"
                class="btn btn-ghost"
                type="button"
                :disabled="downloadDisabled"
                title="忽略本地缓存，从头重新分片下载"
                @click="downloadUpdate(true)"
              >
                <RefreshCw :size="14" />
                重新下载
              </button>
              <button v-if="downloadState?.status === 'done' || updateInfo?.existing" class="btn btn-ghost" type="button" @click="openUpdateFolder">
                <FolderOpen :size="15" />
                打开所在文件夹
              </button>
              <a v-if="updateInfo?.htmlUrl" class="link-btn" :href="updateInfo.htmlUrl" target="_blank" rel="noreferrer">
                <ExternalLink :size="13" />
                GitHub Release
              </a>
            </div>

            <p class="acct-note">
              更新包保存在 data/updates，下载完成后自动校验并解压到 data/updates/staging/版本号；点「立即重启并安装」会由应用生成并运行一个更新脚本，等主进程和本地服务退出后覆盖程序目录并重启。自动覆盖安装仅 Windows 打包版可用；浏览器页面访问时只会下载和解压，需手动替换文件。
            </p>
          </section>
        </template>

        <!-- 系统与关于 -->
        <template v-if="activeTab === 'system'">
          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><Server :size="17" /></span>
              <div>
                <h2>服务状态</h2>
                <p>应用启动时会在本机随机端口拉起内置的 KuGouMusicApi（platform=lite 概念版接口），不会向公网暴露</p>
              </div>
              <button class="icon-btn head-btn" type="button" title="重新检测" :disabled="healthLoading" @click="loadHealth">
                <RefreshCw :size="16" :class="{ spin: healthLoading }" />
              </button>
            </div>

            <div v-if="healthError" class="error-banner">
              <TriangleAlert :size="16" />
              <span class="selectable">{{ healthError }}</span>
            </div>
            <template v-else-if="health">
              <div class="status-line">
                <span class="status-dot" :class="{ ok: health.apiReady, bad: !health.apiReady }" />
                <span class="status-text">{{ health.apiReady ? '接口服务运行正常' : '接口服务还没就绪' }}</span>
                <span v-if="!health.apiReady && health.lastApiError" class="status-err selectable">· {{ health.lastApiError }}</span>
              </div>
              <dl class="kv">
                <div class="kv-row">
                  <dt>内置接口</dt>
                  <dd>KuGouMusicApi {{ health.apiVersion || 'v1.6.3' }}</dd>
                </div>
                <div class="kv-row">
                  <dt>接口模式</dt>
                  <dd>platform = {{ health.platform || 'lite' }}（酷狗概念版）</dd>
                </div>
                <div class="kv-row">
                  <dt>当前播放音质</dt>
                  <dd>{{ player.qualityLabel || (player.currentTrack ? '待开始播放' : '尚未播放') }}</dd>
                </div>
              </dl>
            </template>
            <div v-else class="status-line">
              <Loader2 :size="15" class="spin" />
              <span class="status-text">正在检测本地接口…</span>
            </div>
          </section>

          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><Keyboard :size="17" /></span>
              <div>
                <h2>快捷键</h2>
                <p>在非输入框状态下生效；如果焦点停在按钮上，空格会优先触发按钮本身</p>
              </div>
            </div>
            <div class="shortcut-grid">
              <div class="shortcut"><kbd>Space</kbd><span>播放 / 暂停</span></div>
              <div class="shortcut"><kbd>Ctrl</kbd><kbd>K</kbd><span>聚焦搜索框</span></div>
              <div class="shortcut"><kbd>Ctrl</kbd><kbd>←</kbd><span>上一首</span></div>
              <div class="shortcut"><kbd>Ctrl</kbd><kbd>→</kbd><span>下一首</span></div>
            </div>
            <p class="acct-note">桌面版还会注册系统全局媒体键：播放/暂停、上一首、下一首、停止（即使窗口最小化到托盘也生效）；托盘菜单可随时切换迷你播放器。</p>
          </section>

          <section class="set-card">
            <div class="set-card-head">
              <span class="set-icon"><ShieldCheck :size="17" /></span>
              <div>
                <h2>关于与免责声明</h2>
                <p>概念播放器 v{{ appVersion }} · 打开即用的桌面酷狗概念版客户端</p>
              </div>
            </div>
            <div class="about-text selectable">
              <p>
                这是第三方学习用途的开源桌面客户端，<strong>不是酷狗官方产品</strong>。它不下载、不存储任何音乐文件，所有歌曲、封面、歌词均实时来自酷狗官方接口；账号凭证只保存在本机的
                data 目录（session.json + SQLite），不会上传到第三方服务器。
              </p>
              <p>
                接口层内置了 <a href="https://github.com/MakcRe/KuGouMusicApi" target="_blank" rel="noreferrer">MakcRe/KuGouMusicApi</a>（MIT），界面布局思路参考了
                <a href="https://github.com/MoeKoeMusic/MoeKoeMusic" target="_blank" rel="noreferrer">MoeKoeMusic</a>、
                <a href="https://github.com/imsyy/SPlayer" target="_blank" rel="noreferrer">SPlayer</a> 与
                <a href="https://github.com/XiangZi7/KM-Music-Player" target="_blank" rel="noreferrer">KM-Music-Player</a>
                等社区项目，但代码是重新编写的。
              </p>
            </div>
            <div class="about-links">
              <a class="link-btn" href="https://github.com/MakcRe/KuGouMusicApi" target="_blank" rel="noreferrer">
                <ExternalLink :size="13" />
                KuGouMusicApi
              </a>
              <a class="link-btn" href="https://github.com/MoeKoeMusic/MoeKoeMusic" target="_blank" rel="noreferrer">
                <ExternalLink :size="13" />
                MoeKoeMusic
              </a>
              <a class="link-btn" href="https://github.com/imsyy/SPlayer" target="_blank" rel="noreferrer">
                <ExternalLink :size="13" />
                SPlayer
              </a>
              <a class="link-btn" href="https://github.com/XiangZi7/KM-Music-Player" target="_blank" rel="noreferrer">
                <ExternalLink :size="13" />
                KM-Music-Player
              </a>
              <a class="link-btn" href="https://lucide.dev" target="_blank" rel="noreferrer">
                <ExternalLink :size="13" />
                Lucide 图标
              </a>
            </div>
          </section>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-view {
  max-width: 1060px;
}
.settings-layout {
  display: grid;
  grid-template-columns: 196px minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.set-nav {
  position: sticky;
  top: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
}
.set-nav-item {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 36px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--text-2);
  text-align: left;
  transition: background-color 0.13s var(--ease), color 0.13s var(--ease);
}
.set-nav-item svg {
  color: var(--text-3);
  flex: none;
  transition: color 0.13s var(--ease);
}
.set-nav-item:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.set-nav-item.active {
  background: var(--accent-soft);
  color: var(--accent-text);
  font-weight: 600;
}
.set-nav-item.active svg {
  color: var(--accent-text);
}
.set-panel {
  min-width: 0;
}
.set-card {
  padding: 18px 22px 20px;
  margin-bottom: 16px;
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
}
.set-card:last-child {
  margin-bottom: 0;
}
.set-card-head {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  margin-bottom: 14px;
}
.set-icon {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  color: var(--accent-text);
  background: var(--accent-soft);
}
.set-card-head h2 {
  margin: 1px 0 0;
  font-size: 15px;
  font-weight: 620;
}
.set-card-head p {
  margin: 3px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text-3);
  max-width: 680px;
}
.head-btn {
  margin-left: auto;
  flex: none;
}
.eq-switch {
  margin-left: auto;
  flex: none;
}

/* 主题选择 */
.theme-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.theme-opt {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 9px;
  padding: 10px 10px 9px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  text-align: left;
  transition: border-color 0.14s var(--ease), background-color 0.14s var(--ease), box-shadow 0.14s var(--ease);
}
.theme-opt:hover {
  border-color: var(--border-strong);
}
.theme-opt.active {
  border-color: var(--accent);
  background: var(--accent-softer);
  box-shadow: 0 0 0 1px var(--accent) inset;
}
.to-preview {
  width: 100%;
  height: 64px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  display: flex;
  border: 1px solid rgba(0, 0, 0, 0.12);
  flex: none;
}
.to-preview.to-light {
  background: #f1f3f5;
}
.to-preview.to-dark {
  background: #1a1d20;
  border-color: #3a4046;
}
.to-preview.to-system {
  background: linear-gradient(90deg, #f1f3f5 0%, #f1f3f5 50%, #1a1d20 50%, #1a1d20 100%);
}
.tp-side {
  width: 24%;
  height: 100%;
  background: rgba(120, 140, 160, 0.25);
  border-right: 1px solid rgba(120, 140, 160, 0.18);
}
.tp-main {
  flex: 1;
  padding: 7px 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.tp-bar {
  height: 6px;
  border-radius: 2px;
  background: var(--accent);
  width: 70%;
}
.tp-row {
  height: 4px;
  border-radius: 2px;
  background: rgba(130, 150, 170, 0.45);
  width: 90%;
}
.tp-row.short {
  width: 58%;
}
.to-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 550;
  color: var(--text);
}
.theme-opt.active .to-label {
  color: var(--accent-text);
}
.to-check {
  position: absolute;
  right: 9px;
  bottom: 9px;
  color: var(--accent-text);
}

/* 音质选项 */
.opt-list {
  display: flex;
  flex-direction: column;
}
.opt-row {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  padding: 10px 8px;
  border-radius: var(--radius-md);
  text-align: left;
  transition: background-color 0.12s var(--ease);
}
.opt-row:hover {
  background: var(--surface-hover);
}
.opt-row + .opt-row {
  border-top: 1px solid var(--border-soft);
  border-radius: 0 0 var(--radius-md) var(--radius-md);
}
.radio-dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1.5px solid var(--border-strong);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  transition: border-color 0.13s var(--ease);
}
.radio-dot-in {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: transparent;
  transition: background-color 0.13s var(--ease), transform 0.13s var(--ease);
  transform: scale(0.4);
}
.opt-row.active .radio-dot {
  border-color: var(--accent);
}
.opt-row.active .radio-dot-in {
  background: var(--accent);
  transform: scale(1);
}
.opt-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.opt-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 550;
  color: var(--text);
}
.opt-title em {
  font-style: normal;
  font-size: 11px;
  font-weight: 500;
  color: var(--text-3);
  background: var(--surface-3);
  border-radius: 3px;
  padding: 1px 5px;
  line-height: 1.5;
}
.opt-row.active .opt-title {
  color: var(--accent-text);
}
.opt-desc {
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.55;
}

/* 均衡器 */
.eq-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 14px;
}
.eq-preset {
  height: 28px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--text-2);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  transition: border-color 0.13s var(--ease), background-color 0.13s var(--ease), color 0.13s var(--ease);
}
.eq-preset:hover {
  border-color: var(--border-strong);
  color: var(--text);
}
.eq-preset.active {
  color: var(--accent-text);
  border-color: var(--accent);
  background: var(--accent-softer);
  font-weight: 600;
}
.eq-preset.custom {
  pointer-events: none;
}
.eq-reset {
  margin-left: auto;
}
.eq-bands {
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: opacity 0.15s var(--ease);
}
.eq-bands.disabled {
  opacity: 0.55;
}
.eq-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 5px 8px;
  border-radius: var(--radius-sm);
}
.eq-row:hover {
  background: var(--surface-hover);
}
.eq-freq {
  width: 54px;
  flex: none;
  font-size: 12.5px;
  font-weight: 550;
  color: var(--text);
  text-align: right;
}
.eq-freq small {
  font-size: 10px;
  font-weight: 400;
  color: var(--text-3);
  margin-left: 2px;
}
.eq-range {
  flex: 1;
  height: 4px;
  accent-color: var(--accent);
  cursor: pointer;
}
.eq-val {
  width: 62px;
  flex: none;
  text-align: right;
  font-size: 12px;
  color: var(--text-2);
}
.eq-val.plus {
  color: var(--accent-text);
}
.eq-val.minus {
  color: var(--text-2);
}

/* 账号 */
.acct-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 2px 0 4px;
  flex-wrap: wrap;
}
.acct-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  overflow: hidden;
  flex: none;
  box-shadow: var(--shadow-sm);
}
.acct-info {
  flex: 1;
  min-width: 160px;
}
.acct-name {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 14.5px;
  font-weight: 600;
  color: var(--text);
}
.acct-sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--text-3);
}
.acct-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.claim-result {
  margin: 10px 0 0;
  padding: 8px 11px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  font-size: 12.5px;
  color: var(--text-2);
}
.acct-note {
  margin: 10px 0 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-3);
}
.acct-note code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  padding: 1px 4px;
  border-radius: 3px;
  background: var(--surface-2);
  color: var(--text-2);
}
.acct-guest {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.acct-guest .btn {
  margin-left: auto;
}
.vip-auto-row {
  margin-top: 14px;
}

/* 本地数据 */
.la-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.la-row {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 8px 4px;
  border-radius: var(--radius-sm);
}
.la-row:hover {
  background: var(--surface-hover);
}
.la-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  overflow: hidden;
  flex: none;
}
.la-info {
  flex: 1;
  min-width: 0;
}
.la-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 550;
  color: var(--text);
}
.la-sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
}
.la-empty {
  padding: 14px 4px;
  font-size: 12.5px;
  color: var(--text-3);
  line-height: 1.65;
}
.chip-accent {
  color: var(--accent-text);
  background: var(--accent-soft);
}
.mem-total {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 13px 16px;
  border-radius: var(--radius-md);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  margin-bottom: 12px;
}
.mem-total-num {
  font-size: 28px;
  font-weight: 680;
  color: var(--text);
  line-height: 1.1;
}
.mem-total-num small {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-3);
}
.mem-total-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mem-total-text strong {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}
.mem-total-text span {
  font-size: 12px;
  color: var(--text-3);
}

/* 服务状态 */
.status-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--text);
  margin-bottom: 10px;
}
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-3);
  flex: none;
}
.status-dot.ok {
  background: var(--success);
  box-shadow: 0 0 0 3px var(--success-soft);
}
.status-dot.bad {
  background: var(--danger);
  box-shadow: 0 0 0 3px var(--danger-soft);
}
.status-text {
  font-weight: 500;
}
.status-err {
  font-size: 12px;
  color: var(--text-3);
  overflow-wrap: anywhere;
}
.kv {
  margin: 0;
  border-top: 1px solid var(--border-soft);
}
.kv-row {
  display: flex;
  align-items: baseline;
  gap: 16px;
  padding: 8px 0;
  border-bottom: 1px solid var(--border-soft);
  font-size: 12.5px;
}
.kv-row:last-child {
  border-bottom: 0;
  padding-bottom: 0;
}
.kv-row dt {
  width: 96px;
  flex: none;
  color: var(--text-3);
}
.kv-row dd {
  margin: 0;
  color: var(--text);
  min-width: 0;
  overflow-wrap: anywhere;
  line-height: 1.6;
}
.kv-row dd b {
  font-weight: 650;
  color: var(--text);
}

/* 快捷键 */
.shortcut-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 22px;
}
.shortcut {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: var(--text-2);
}
.shortcut kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 22px;
  padding: 0 6px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  color: var(--text);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-bottom-width: 2px;
  border-radius: 4px;
}
.shortcut span {
  margin-left: 4px;
}

/* 云端更新 */
.upd-topline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 16px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
}
.upd-ver {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.upd-ver span {
  font-size: 11.5px;
  color: var(--text-3);
}
.upd-ver strong {
  font-size: 16px;
  font-weight: 680;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.upd-arrow {
  color: var(--text-3);
  font-size: 14px;
}
.upd-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 9px;
  border-radius: 99px;
  font-size: 11.5px;
  font-weight: 600;
}
.upd-badge.has {
  color: var(--accent-text);
  background: var(--accent-softer);
  border: 1px solid var(--accent-soft, rgba(61, 174, 233, 0.3));
}
.upd-badge.latest {
  color: #2f9a64;
  background: rgba(47, 154, 100, 0.12);
}
.upd-check-btn {
  margin-left: auto;
}
.upd-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin-top: 10px;
  font-size: 12px;
  color: var(--text-3);
}
.upd-meta a {
  color: var(--accent-text);
}
.upd-meta code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
}
.upd-notes {
  margin-top: 10px;
  padding: 11px 13px;
  border-radius: var(--radius-md);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
}
.upd-notes-title {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-2);
  margin-bottom: 5px;
}
.upd-notes p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.7;
  color: var(--text-2);
  white-space: pre-line;
  max-height: 132px;
  overflow-y: auto;
}
.upd-route-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 16px 0 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
}
.upd-route-tip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 450;
  color: var(--text-3);
  text-align: right;
}
.upd-routes {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.upd-route {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 11px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-soft);
  background: var(--surface-2);
  text-align: left;
  transition: border-color 0.13s var(--ease), background-color 0.13s var(--ease);
}
.upd-route:hover {
  border-color: var(--border-strong);
}
.upd-route.active {
  border-color: var(--accent);
  background: var(--accent-softer);
}
.upd-route-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.upd-route-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
}
.upd-route-name em {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
  padding: 3px 5px;
  border-radius: 4px;
  color: var(--accent-text);
  background: var(--accent-softer);
}
.upd-route-name em.plain {
  color: var(--text-3);
  background: var(--surface-3);
}
.upd-route-desc {
  font-size: 11.5px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.upd-probe {
  flex: none;
  font-size: 11.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  padding: 2px 7px;
  border-radius: 99px;
  white-space: nowrap;
}
.upd-probe.ok {
  color: #2f9a64;
  background: rgba(47, 154, 100, 0.12);
}
.upd-probe.bad {
  color: var(--danger, #d0454c);
  background: rgba(208, 69, 76, 0.12);
}
.upd-probe.wait {
  color: var(--text-3);
  background: var(--surface-3);
}
.upd-probe-spin {
  color: var(--text-3);
}
.upd-threads {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}
.upd-thread {
  height: 30px;
  padding: 0 13px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  font-size: 12.5px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
  transition: border-color 0.13s var(--ease), background-color 0.13s var(--ease), color 0.13s var(--ease);
}
.upd-thread:hover {
  border-color: var(--border-strong);
  color: var(--text);
}
.upd-thread.active {
  border-color: var(--accent);
  background: var(--accent-softer);
  color: var(--accent-text);
  font-weight: 600;
}
.upd-thread-hint {
  font-size: 11.5px;
  color: var(--text-3);
  margin-left: 4px;
}
.upd-progress-box {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
}
.upd-progress-box.done {
  border-color: rgba(47, 154, 100, 0.35);
}
.upd-progress-box.error {
  border-color: rgba(208, 69, 76, 0.35);
}
.upd-progress-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.upd-progress-name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
}
.upd-thread-chip {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 99px;
  color: var(--accent-text);
  background: var(--accent-softer);
}
.upd-progress-num {
  font-size: 12px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}
.upd-bar {
  height: 6px;
  margin-top: 9px;
  border-radius: 99px;
  background: var(--surface-3);
  overflow: hidden;
}
.upd-bar-fill {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--accent);
  transition: width 0.3s linear;
}
.upd-bar-fill.err {
  background: var(--danger, #d0454c);
}
.upd-bar-fill.busy {
  animation: barPulse 1.1s ease-in-out infinite alternate;
}
@keyframes barPulse {
  from {
    opacity: 0.55;
  }
  to {
    opacity: 1;
  }
}
.upd-chunks {
  display: flex;
  gap: 3px;
  margin-top: 8px;
}
.upd-chunk {
  flex: 1;
  min-width: 0;
  height: 4px;
  border-radius: 99px;
  background: var(--surface-3);
  overflow: hidden;
}
.upd-chunk-fill {
  display: block;
  height: 100%;
  background: var(--accent);
  opacity: 0.8;
  transition: width 0.25s linear;
}
.upd-chunk.done .upd-chunk-fill {
  opacity: 1;
}
.upd-verify-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  margin-top: 9px;
  font-size: 11.5px;
  color: var(--text-3);
}
.upd-verify {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.upd-verify.ok {
  color: #2f9a64;
  font-weight: 600;
}
.upd-verify code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
}
.upd-staged-path {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.upd-progress-route,
.upd-err {
  margin: 7px 0 0;
  font-size: 11.5px;
  color: var(--text-3);
}
.upd-err {
  color: var(--danger, #d0454c);
  line-height: 1.6;
}
.upd-install-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 12px;
  padding: 13px 15px;
  border-radius: var(--radius-md);
  background: var(--accent-softer);
  border: 1px solid var(--accent-soft, rgba(61, 174, 233, 0.3));
}
.upd-install-box.warn {
  background: rgba(208, 69, 76, 0.06);
  border-color: rgba(208, 69, 76, 0.3);
}
.upd-install-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.upd-install-info strong {
  font-size: 13.5px;
  font-weight: 650;
  color: var(--text);
}
.upd-install-info span {
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}
.upd-install-btn {
  flex: none;
}
.upd-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}

/* 关于 */
.about-text p {
  margin: 0 0 8px;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--text-2);
}
.about-text p:last-child {
  margin-bottom: 0;
}
.about-text strong {
  color: var(--text);
  font-weight: 600;
}
.about-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border-soft);
  font-size: 12.5px;
}

.tray-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-soft);
  background: var(--surface-2);
}
.tray-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.tray-info strong {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text);
}
.tray-info em {
  font-style: normal;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}
.switch {
  width: 42px;
  height: 24px;
  border-radius: 99px;
  padding: 2px;
  background: var(--surface-3);
  border: 1px solid var(--border);
  flex: none;
  transition: background-color 0.15s var(--ease), border-color 0.15s var(--ease);
}
.switch-knob {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.28);
  transition: transform 0.16s var(--ease);
}
.switch.on {
  background: var(--accent);
  border-color: var(--accent);
}
.switch.on .switch-knob {
  transform: translateX(18px);
}
.switch:disabled {
  opacity: 0.5;
  cursor: default;
}
.tray-hint {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 10px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-3);
}
.tray-note {
  margin: 9px 0 0;
  font-size: 11.5px;
  color: var(--text-3);
  line-height: 1.6;
}

@media (max-width: 880px) {
  .settings-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .set-nav {
    position: static;
    flex-direction: row;
    overflow-x: auto;
    padding: 5px;
  }
  .set-nav-item {
    flex: none;
    height: 32px;
    padding: 0 10px;
    white-space: nowrap;
  }
  .theme-options {
    grid-template-columns: minmax(0, 1fr);
  }
  .shortcut-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .upd-install-box {
    flex-direction: column;
    align-items: flex-start;
  }
  .eq-reset {
    margin-left: 0;
  }
  .upd-route-tip {
    display: none;
  }
}
</style>
