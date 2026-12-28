<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Check,
  CheckCircle2,
  CloudDownload,
  Crown,
  Download,
  ExternalLink,
  FolderOpen,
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
  Sun,
  TriangleAlert,
  UserRound,
  Volume2,
  Wifi,
} from 'lucide-vue-next'
import { api, type Quality, type UpdateDownloadState, type UpdateProbe, type UpdateRelease, type UpdateRoute } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import { useUiStore, type ThemeMode } from '@/stores/ui'
import { useUserStore } from '@/stores/user'
import { usePlayerStore } from '@/stores/player'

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

const health = ref<{ ok: boolean; apiReady: boolean; apiVersion: string; version?: string; platform: string; lastApiError?: string } | null>(null)
const healthLoading = ref(false)
const healthError = ref('')

const claiming = ref(false)
const claimResult = ref('')
const vipLoading = ref(false)
const isVip = ref<boolean | null>(null)

const levelText = computed(() => (user.user?.level ? `Lv.${user.user.level}` : ''))
const appVersion = computed(() => health.value?.version || '1.3.0')
const isDesktop = computed(() => Boolean((window as any).kgDesktop?.isDesktop))

function toggleCloseToTray() {
  const next = !ui.settings.closeToTray
  ui.setCloseToTray(next)
  ui.toast(next ? '已开启：关闭窗口后继续在后台播放，右键托盘图标可控制' : '已关闭：关闭窗口时退出应用', 'info', 2400)
}

function hideToTray() {
  const bridge = (window as any).kgDesktop
  if (bridge && typeof bridge.hideToTray === 'function') bridge.hideToTray()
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
const downloadState = ref<UpdateDownloadState | null>(null)
let statusTimer = 0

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
const downloadBtnText = computed(() => {
  if (downloading.value) {
    const p = downloadState.value?.percent || 0
    return p > 0 ? `正在下载 ${p}%` : '正在准备下载…'
  }
  if (!updateInfo.value) return '检查更新后可下载'
  if (updateInfo.value.hasUpdate) return `下载更新包 v${updateInfo.value.latestVersion}`
  return `重新下载 v${updateInfo.value.latestVersion || appVersion.value}`
})
const downloadDisabled = computed(() => downloading.value || checking.value || !updateInfo.value || !updateInfo.value.ok)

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
  // 切换线路后立刻按新线路重新检查一遍
  await checkUpdate()
}

function stopStatusPolling() {
  if (statusTimer) {
    window.clearInterval(statusTimer)
    statusTimer = 0
  }
}

function startStatusPolling() {
  stopStatusPolling()
  statusTimer = window.setInterval(async () => {
    try {
      const r = await api.updateStatus()
      downloadState.value = r.state
      if (r.state.status === 'downloading') {
        downloading.value = true
      } else {
        downloading.value = false
        stopStatusPolling()
        if (r.state.status === 'done') {
          ui.toast(`更新包下载完成：${r.state.fileName}`, 'success', 3600)
          if (updateInfo.value) {
            updateInfo.value = { ...updateInfo.value, existing: { fileName: r.state.fileName, size: r.state.received, path: r.state.filePath || '' } }
          }
        } else if (r.state.status === 'error') {
          ui.toast(r.state.error || '更新包下载失败', 'error', 4000)
        }
      }
    } catch {
      // 单次轮询失败继续等下一次
    }
  }, 700)
}

async function downloadUpdate(force = false) {
  if (downloading.value || checking.value || !updateInfo.value) return
  updateError.value = ''
  downloading.value = true
  try {
    const r = await api.updateDownload(updateRoute.value, force)
    if (!r.ok || !r.state) {
      downloading.value = false
      const msg = r.message || '下载更新包失败'
      updateError.value = msg
      ui.toast(msg, 'error', 3600)
      if (r.state) downloadState.value = r.state
      return
    }
    downloadState.value = r.state
    if (r.state.status === 'downloading') {
      startStatusPolling()
    } else {
      downloading.value = false
      if (r.state.status === 'done') ui.toast('更新包已就绪，可打开所在文件夹查看', 'success', 3000)
      else if (r.state.status === 'error') ui.toast(r.state.error || '更新包下载失败', 'error', 3600)
    }
  } catch (e: any) {
    downloading.value = false
    updateError.value = e?.message || '下载更新包失败'
    ui.toast(updateError.value, 'error', 3600)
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
    if (r.state.status === 'downloading') {
      downloading.value = true
      startStatusPolling()
    }
  } catch {}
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
}

function goLogin() {
  router.push({ name: 'login', query: { redirect: '/settings' } })
}

const vipText = computed(() => {
  const v = user.me?.vip
  if (v) {
    if (v.isVip) return `${v.label}${v.subLabel ? ' · ' + v.subLabel : ''}${v.level ? ' · 成长 Lv.' + v.level : ''}`
    return '未开通 VIP · 可在个人主页签到领取概念版 VIP'
  }
  if (vipLoading.value) return '正在查询权益…'
  if (isVip.value === true) return '概念版 VIP 生效中'
  if (isVip.value === false) return '未检测到生效中的概念版 VIP'
  return '暂无法确认当前权益'
})

onMounted(async () => {
  loadHealth()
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
        <p class="page-sub">外观、音质和账号都在这里；修改后立即生效并保存在本机</p>
      </div>
    </header>

    <!-- 外观 -->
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

    <!-- 音质 -->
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

    <!-- 账号 -->
    <!-- 常驻后台与托盘 -->
    <section class="set-card">
      <div class="set-card-head">
        <span class="set-icon"><Monitor :size="17" /></span>
        <div>
          <h2>常驻后台与托盘</h2>
          <p>把主窗口收进系统托盘，音乐继续播放；右键托盘图标就能控制播放</p>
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
        <span>托盘右键菜单：显示主窗口 / 播放·暂停 / 上一首 / 下一首 / 喜欢当前歌曲 / 关闭时最小化 / 退出</span>
        <button class="btn btn-subtle btn-sm" type="button" :disabled="!isDesktop" @click="hideToTray">
          <Minimize2 :size="14" />
          立即隐藏到托盘
        </button>
      </div>
      <p v-if="!isDesktop" class="tray-note">当前是浏览器页面，没有系统托盘；用打包后的 Windows 客户端启动即可使用。</p>
    </section>

    <section class="set-card">
      <div class="set-card-head">
        <span class="set-icon"><UserRound :size="17" /></span>
        <div>
          <h2>账号</h2>
          <p>登录状态保存在本机 data/session.json，不会上传到任何第三方服务器</p>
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
        <p class="acct-note">“领取今日概念 VIP”调用的是概念版 App 里的每日领 VIP 接口，一般每天可领一次，具体以酷狗账号权益为准。</p>
      </template>

      <div v-else class="acct-guest">
        <div class="acct-info">
          <div class="acct-name">还没有登录</div>
          <div class="acct-sub">登录后可同步歌单、听歌历史，并领取每日概念 VIP</div>
        </div>
        <button class="btn btn-primary" type="button" @click="goLogin">
          <LogIn :size="15" />
          去登录
        </button>
      </div>
    </section>

    <!-- 服务状态 -->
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

    <!-- 云端更新 -->
    <section class="set-card">
      <div class="set-card-head">
        <span class="set-icon"><CloudDownload :size="17" /></span>
        <div>
          <h2>云端更新</h2>
          <p>从 GitHub Release 检查新版并下载 Windows 更新包；支持自动测速选线、手动选线路或直连 GitHub</p>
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

      <div v-if="downloadState && downloadState.status !== 'idle'" class="upd-progress-box" :class="downloadState.status">
        <div class="upd-progress-top">
          <span class="upd-progress-name">
            <Wifi :size="14" />
            {{ downloadState.fileName || '更新包' }}
          </span>
          <span class="upd-progress-num tabular">
            <template v-if="downloadState.status === 'downloading'">
              {{ downloadState.percent || 0 }}% · {{ formatBytes(downloadState.received) }}<template v-if="downloadState.total"> / {{ formatBytes(downloadState.total) }}</template>
              <template v-if="downloadState.speed"> · {{ formatBytes(downloadState.speed) }}/s</template>
            </template>
            <template v-else-if="downloadState.status === 'done'">
              已完成 · {{ formatBytes(downloadState.received) }}<template v-if="downloadState.cached">（本地已存在）</template>
            </template>
            <template v-else>下载失败</template>
          </span>
        </div>
        <div class="upd-bar">
          <span class="upd-bar-fill" :class="{ err: downloadState.status === 'error' }" :style="{ width: (downloadState.status === 'done' ? 100 : downloadState.percent || 0) + '%' }" />
        </div>
        <p v-if="downloadState.status === 'error'" class="upd-err selectable">{{ downloadState.error || '下载失败，换个线路再试试' }}</p>
        <p v-else-if="downloadState.route" class="upd-progress-route">下载线路：{{ downloadState.route }}</p>
      </div>

      <div class="upd-actions">
        <button class="btn btn-primary" type="button" :disabled="downloadDisabled" @click="downloadUpdate(!updateInfo?.hasUpdate)">
          <Loader2 v-if="downloading" :size="15" class="spin" />
          <Download v-else :size="15" />
          {{ downloadBtnText }}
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
        更新包保存到本机 data/updates 目录；下载完成后解压 zip，退出旧版本后用新文件覆盖原程序目录即可。线路只负责加速访问 GitHub，不会修改你的账号或数据。
      </p>
    </section>

    <!-- 快捷键 -->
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
    </section>

    <!-- 关于 -->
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
          这是第三方学习用途的开源桌面客户端，<strong>不是酷狗官方产品</strong>。它不下载、不存储任何音乐文件，所有歌曲、封面、歌词均实时来自酷狗官方接口；账号凭证只保存在本机，不会上传到第三方服务器。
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
  </div>
</template>

<style scoped>
.settings-view {
  max-width: 920px;
}
.set-card {
  padding: 18px 22px 20px;
  margin-bottom: 16px;
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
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
.acct-guest {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.acct-guest .btn {
  margin-left: auto;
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
.upd-progress-box {
  margin-top: 12px;
  padding: 11px 13px;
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
  background: linear-gradient(90deg, var(--accent), #66c8f5);
  transition: width 0.3s linear;
}
.upd-bar-fill.err {
  background: var(--danger, #d0454c);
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

@media (max-width: 760px) {
  .theme-options {
    grid-template-columns: minmax(0, 1fr);
  }
  .shortcut-grid {
    grid-template-columns: minmax(0, 1fr);
  }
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
}
</style>