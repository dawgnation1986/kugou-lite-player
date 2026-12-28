<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  CheckCircle2,
  Crown,
  ExternalLink,
  Headphones,
  History,
  Library,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  TriangleAlert,
  UserPlus,
} from 'lucide-vue-next'
import { api } from '@/api'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

type Tab = 'qr' | 'phone' | 'register'
type QrStatus = 'idle' | 'loading' | 'waiting' | 'scanned' | 'expired' | 'success' | 'error'

const AGREEMENT_URL = 'https://www.kugou.com/about/agreement.html'
const PRIVACY_URL = 'https://www.kugou.com/about/privacy.html'

const route = useRoute()
const router = useRouter()
const ui = useUiStore()
const user = useUserStore()

let alive = true

const initialTab = route.query.tab
const tab = ref<Tab>(initialTab === 'phone' || initialTab === 'register' ? initialTab : 'qr')
const tabs: Array<{ id: Tab; label: string; icon: any }> = [
  { id: 'qr', label: '扫码登录', icon: QrCode },
  { id: 'phone', label: '手机登录', icon: Smartphone },
  { id: 'register', label: '注册账号', icon: UserPlus },
]

const redirect = computed(() => {
  const r = route.query.redirect
  if (typeof r === 'string' && r.startsWith('/') && !r.startsWith('//') && !r.startsWith('/login')) return r
  return '/'
})

/* ------------------------------ 协议 ------------------------------ */
const agreed = ref(false)
const agreeDialog = ref(false)

function requireAgreement(): boolean {
  if (agreed.value) return true
  agreeDialog.value = true
  return false
}

function agreeAndContinue() {
  agreed.value = true
  agreeDialog.value = false
}

/* ------------------------------ 扫码登录 ------------------------------ */
const qrStatus = ref<QrStatus>('idle')
const qrKey = ref('')
const qrImage = ref('')
const qrError = ref('')
const qrScannedName = ref('')
let pollTimer: number | undefined
let pollFailures = 0

const qrHintText = computed(() => {
  switch (qrStatus.value) {
    case 'loading':
    case 'idle':
      return '正在生成登录二维码…'
    case 'waiting':
      return '打开酷狗概念版 App 扫一扫'
    case 'scanned':
      return qrScannedName.value ? `已扫码：${qrScannedName.value}，请在手机上确认` : '已扫码，请在手机上确认登录'
    case 'expired':
      return '二维码已过期，请刷新后重试'
    case 'error':
      return qrError.value || '二维码加载失败，请刷新重试'
    case 'success':
      return '登录成功，正在进入…'
    default:
      return ''
  }
})

function stopPoll() {
  if (pollTimer !== undefined) {
    window.clearTimeout(pollTimer)
    pollTimer = undefined
  }
}

function schedulePoll() {
  stopPoll()
  pollTimer = window.setTimeout(pollQr, 2200)
}

async function loadQr() {
  stopPoll()
  qrStatus.value = 'loading'
  qrError.value = ''
  qrKey.value = ''
  qrImage.value = ''
  qrScannedName.value = ''
  pollFailures = 0
  try {
    const r = await api.qrNew()
    if (!alive || tab.value !== 'qr') return
    qrKey.value = r.key
    qrImage.value = r.image
    qrStatus.value = 'waiting'
    schedulePoll()
  } catch (e: any) {
    if (!alive) return
    qrStatus.value = 'error'
    qrError.value = e?.message || '获取登录二维码失败'
  }
}

async function pollQr() {
  const key = qrKey.value
  if (!key || tab.value !== 'qr') return
  try {
    const r = await api.qrCheck(key)
    if (!alive || tab.value !== 'qr' || key !== qrKey.value) return
    pollFailures = 0
    if (r.ok && r.status === 4) {
      qrStatus.value = 'success'
      await finishLogin(r.user?.nickname)
      return
    }
    if (r.status === 0) {
      qrStatus.value = 'expired'
      return
    }
    if (r.status === 2) {
      qrStatus.value = 'scanned'
      qrScannedName.value = r.nickname || ''
      schedulePoll()
      return
    }
    qrStatus.value = 'waiting'
    schedulePoll()
  } catch (e: any) {
    if (!alive || tab.value !== 'qr') return
    pollFailures += 1
    if (pollFailures >= 4) {
      qrStatus.value = 'error'
      qrError.value = e?.message || '检查二维码状态失败'
      return
    }
    schedulePoll()
  }
}

/* ------------------------------ 手机登录 ------------------------------ */
const mobile = ref('')
const code = ref('')
const sending = ref(false)
const countdown = ref(0)
const submitting = ref(false)
const phoneError = ref('')
const accounts = ref<Array<{ userid: string; nickname?: string }>>([])
let countTimer: number | undefined

const mobileValid = computed(() => /^1\d{10}$/.test(mobile.value.trim()))
const codeValid = computed(() => /^\d{4,8}$/.test(code.value.trim()))

function startCountdown() {
  countdown.value = 60
  if (countTimer !== undefined) window.clearInterval(countTimer)
  countTimer = window.setInterval(() => {
    countdown.value -= 1
    if (countdown.value <= 0) {
      window.clearInterval(countTimer)
      countTimer = undefined
    }
  }, 1000)
}

async function sendCode() {
  if (sending.value || countdown.value > 0) return
  if (!requireAgreement()) return
  if (!mobileValid.value) {
    phoneError.value = '请输入正确的 11 位手机号'
    return
  }
  sending.value = true
  phoneError.value = ''
  try {
    const r = await api.sendCaptcha(mobile.value.trim())
    if (!alive) return
    ui.toast(r.message || '验证码已发送', 'success')
    startCountdown()
  } catch (e: any) {
    if (!alive) return
    phoneError.value = e?.message || '验证码发送失败，请稍后再试'
  } finally {
    sending.value = false
  }
}

async function submitPhone(userid?: string) {
  if (submitting.value) return
  if (!requireAgreement()) return
  if (!mobileValid.value) {
    phoneError.value = '请输入正确的 11 位手机号'
    return
  }
  if (!codeValid.value) {
    phoneError.value = '请输入收到的短信验证码'
    return
  }
  submitting.value = true
  phoneError.value = ''
  try {
    const r = await api.cellphoneLogin({ mobile: mobile.value.trim(), code: code.value.trim(), userid })
    if (!alive) return
    if (r.ok) {
      accounts.value = []
      await finishLogin(r.user?.nickname)
      return
    }
    if (r.code === 'MULTI_ACCOUNT' && r.accounts && r.accounts.length) {
      accounts.value = r.accounts
      return
    }
    phoneError.value = r.message || '登录失败，请检查验证码是否正确'
  } catch (e: any) {
    if (!alive) return
    phoneError.value = e?.message || '登录失败，请稍后再试'
  } finally {
    submitting.value = false
  }
}

function resetPhoneFlow() {
  accounts.value = []
  phoneError.value = ''
}

/* ------------------------------ 公共 ------------------------------ */
async function finishLogin(nickname?: string) {
  stopPoll()
  await user.refreshSession()
  if (!alive) return
  ui.toast(nickname ? `登录成功，欢迎 ${nickname}` : '登录成功', 'success')
  router.replace(redirect.value)
}

function switchTab(t: Tab) {
  if (tab.value === t) return
  tab.value = t
}

function openRegisterSite() {
  window.open('https://www.kugou.com', '_blank', 'noopener,noreferrer')
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/')
}

function skip() {
  router.replace(redirect.value)
}

watch(tab, (t, prev) => {
  if (prev === 'qr') stopPoll()
  if (t === 'qr') loadQr()
  if (t !== 'phone') {
    accounts.value = []
    phoneError.value = ''
  }
})

onMounted(() => {
  if (tab.value === 'qr') loadQr()
})

onBeforeUnmount(() => {
  alive = false
  stopPoll()
  if (countTimer !== undefined) window.clearInterval(countTimer)
})
</script>
<template>
  <div class="login-page">
    <div class="login-card">
      <aside class="login-aside">
        <div class="la-top">
          <div class="la-brand">
            <span class="la-logo"><AudioLines :size="20" :stroke-width="2.3" /></span>
            <div>
              <strong>概念播放器</strong>
              <em>Kugou Lite Player</em>
            </div>
          </div>
          <p class="la-desc">把酷狗概念版的每日推荐、歌单和听歌历史，放进一个干净、打开就能听的桌面播放器里。</p>
          <ul class="la-feats">
            <li>
              <span class="la-ic"><Library :size="15" /></span>
              <div>
                <strong>歌单与红心同步</strong>
                <em>登录后自动同步你创建和收藏的酷狗歌单</em>
              </div>
            </li>
            <li>
              <span class="la-ic"><History :size="15" /></span>
              <div>
                <strong>听歌历史云同步</strong>
                <em>播放过的歌曲会同步到概念版听歌历史</em>
              </div>
            </li>
            <li>
              <span class="la-ic"><Crown :size="15" /></span>
              <div>
                <strong>每日概念 VIP</strong>
                <em>设置页一键领取，解锁更完整的音质</em>
              </div>
            </li>
            <li>
              <span class="la-ic"><Headphones :size="15" /></span>
              <div>
                <strong>多档音质</strong>
                <em>标准 / 高品 / FLAC / Hi-Res 按权益自动降级</em>
              </div>
            </li>
          </ul>
        </div>
        <p class="la-foot"><ShieldCheck :size="13" /> 凭证只保存在本机 · 第三方客户端，非酷狗官方出品</p>
      </aside>

      <section class="login-main">
        <header class="lm-head">
          <button class="lm-back" type="button" title="返回" @click="goBack">
            <ArrowLeft :size="17" />
          </button>
          <span>登录酷狗账号</span>
        </header>

        <nav class="lm-tabs" role="tablist" aria-label="登录方式">
          <button
            v-for="t in tabs"
            :key="t.id"
            class="lm-tab"
            :class="{ active: tab === t.id }"
            type="button"
            role="tab"
            :aria-selected="tab === t.id"
            @click="switchTab(t.id)"
          >
            <component :is="t.icon" :size="15" />
            {{ t.label }}
          </button>
        </nav>

        <div class="lm-body">
          <!-- 扫码登录 -->
          <div v-if="tab === 'qr'" class="pane qr-pane">
            <div class="pane-intro">
              <span class="pi-ic"><QrCode :size="19" /></span>
              <div>
                <h3>扫码登录</h3>
                <p>打开酷狗概念版 App 扫一扫，在手机上确认登录。</p>
              </div>
            </div>

            <div class="qr-stage">
              <div class="qr-box">
                <img
                  v-if="qrImage && qrStatus !== 'loading' && qrStatus !== 'expired' && qrStatus !== 'error'"
                  :src="qrImage"
                  alt="酷狗扫码登录二维码"
                />
                <div v-else class="qr-placeholder">
                  <Loader2 v-if="qrStatus === 'loading' || qrStatus === 'idle'" :size="28" class="spin" />
                  <template v-else>
                    <QrCode :size="34" />
                    <button class="qr-refresh-inline" type="button" @click="loadQr">
                      <RefreshCw :size="13" />
                      刷新二维码
                    </button>
                  </template>
                </div>
                <div v-if="qrStatus === 'scanned' || qrStatus === 'success'" class="qr-mask">
                  <Loader2 v-if="qrStatus === 'scanned'" :size="26" class="spin" />
                  <CheckCircle2 v-else :size="30" />
                  <span>{{ qrStatus === 'success' ? '登录成功' : '已扫码' }}</span>
                </div>
              </div>
              <p class="qr-hint" :class="qrStatus">{{ qrHintText }}</p>
              <button
                v-if="qrStatus === 'expired' || qrStatus === 'error'"
                class="btn-blue qr-retry"
                type="button"
                @click="loadQr"
              >
                <RefreshCw :size="14" />
                刷新二维码
              </button>
            </div>

            <p class="pane-note"><ShieldCheck :size="13" /> 扫码确认后，登录凭证只保存在本机</p>
          </div>

          <!-- 手机登录 -->
          <div v-else-if="tab === 'phone'" class="pane">
            <div class="pane-intro">
              <span class="pi-ic"><Smartphone :size="19" /></span>
              <div>
                <h3>手机号登录</h3>
                <p>未注册的手机号按酷狗官方流程验证后会自动创建账号。</p>
              </div>
            </div>

            <form class="login-form" @submit.prevent="submitPhone()">
              <label class="field">
                <span class="field-prefix">+86</span>
                <input
                  v-model="mobile"
                  class="field-input"
                  type="tel"
                  inputmode="numeric"
                  maxlength="11"
                  placeholder="输入手机号"
                  autocomplete="tel"
                  @input="resetPhoneFlow"
                />
              </label>
              <label class="field">
                <input
                  v-model="code"
                  class="field-input"
                  type="text"
                  inputmode="numeric"
                  maxlength="8"
                  placeholder="输入短信验证码"
                  autocomplete="one-time-code"
                />
                <button
                  class="send-code"
                  type="button"
                  :disabled="sending || countdown > 0 || !mobileValid"
                  @click="sendCode"
                >
                  <Loader2 v-if="sending" :size="13" class="spin" />
                  {{ countdown > 0 ? `${countdown}s 后重发` : '获取验证码' }}
                </button>
              </label>

              <p v-if="phoneError" class="form-error">
                <TriangleAlert :size="14" />
                <span>{{ phoneError }}</span>
              </p>

              <button class="btn-blue submit-btn" type="submit" :disabled="!mobileValid || !codeValid || submitting">
                <Loader2 v-if="submitting" :size="16" class="spin" />
                {{ submitting ? '登录中…' : '登录' }}
              </button>
            </form>

            <div v-if="accounts.length" class="accounts-box">
              <p>这个手机号绑定了多个酷狗账号，请选择要登录的一个：</p>
              <button
                v-for="a in accounts"
                :key="a.userid"
                class="account-row"
                type="button"
                :disabled="submitting"
                @click="submitPhone(a.userid)"
              >
                <span>{{ a.nickname || `酷狗账号 ${a.userid}` }}</span>
                <ArrowRight :size="15" />
              </button>
            </div>

            <label class="agree-row">
              <input v-model="agreed" type="checkbox" />
              <span class="agree-box"><Check :size="10" :stroke-width="3" /></span>
              <span>已阅读并同意<a :href="AGREEMENT_URL" target="_blank" rel="noreferrer" @click.stop>《用户协议》</a>和<a :href="PRIVACY_URL" target="_blank" rel="noreferrer" @click.stop>《隐私政策》</a></span>
            </label>
          </div>

          <!-- 注册指引 -->
          <div v-else class="pane register-pane">
            <div class="pane-intro">
              <span class="pi-ic"><UserPlus :size="19" /></span>
              <div>
                <h3>注册酷狗账号</h3>
                <p>酷狗没有开放网页注册接口，账号需要先在官方渠道注册，再回来登录这里。</p>
              </div>
            </div>

            <div class="reg-steps">
              <div class="reg-step">
                <span class="reg-no">1</span>
                <div>
                  <strong>打开酷狗概念版 App，或访问酷狗官网</strong>
                  <em>手机应用商店搜索“酷狗概念版”，或在浏览器打开 kugou.com</em>
                </div>
              </div>
              <div class="reg-step">
                <span class="reg-no">2</span>
                <div>
                  <strong>用手机号完成注册</strong>
                  <em>按官方页面提示接收验证码、设置账号即可</em>
                </div>
              </div>
              <div class="reg-step">
                <span class="reg-no">3</span>
                <div>
                  <strong>回到这里登录</strong>
                  <em>用“扫码登录”或“手机登录”，歌单和历史会自动同步过来</em>
                </div>
              </div>
            </div>

            <div class="reg-actions">
              <button class="btn-blue" type="button" @click="openRegisterSite">
                打开酷狗官网注册
                <ArrowRight :size="15" />
              </button>
              <button class="btn-outline" type="button" @click="switchTab('phone')">我已有账号，去登录</button>
            </div>

            <p class="reg-note">第三方客户端没有公开的注册接口，所以这里只提供官方注册指引，不会模拟注册或代填手机号。</p>
          </div>
        </div>

        <footer class="lm-foot">
          <button class="skip-btn" type="button" @click="skip">
            暂不登录，先逛逛
            <ArrowRight :size="14" />
          </button>
        </footer>
      </section>
    </div>

    <!-- 协议确认弹窗 -->
    <Transition name="agree-fade">
      <div v-if="agreeDialog" class="agree-mask" @click.self="agreeDialog = false">
        <div class="agree-dialog" role="dialog" aria-modal="true" aria-label="同意用户协议">
          <p>
            进入下一步，请阅读并同意酷狗概念版的<br />
            <a :href="AGREEMENT_URL" target="_blank" rel="noreferrer">《用户协议》</a>和<a :href="PRIVACY_URL" target="_blank" rel="noreferrer">《隐私政策》</a>
          </p>
          <div class="agree-actions">
            <button type="button" @click="agreeDialog = false">不同意</button>
            <button class="primary" type="button" @click="agreeAndContinue">同意并继续</button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.login-page {
  height: 100%;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 24px;
  background: #f2f4f8;
  color: #1f2937;
  font-family: var(--font-sans);
  overflow-y: auto;
}
.login-card {
  width: min(980px, 100%);
  min-height: 540px;
  display: grid;
  grid-template-columns: 328px minmax(0, 1fr);
  background: #fff;
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 28px 64px -32px rgba(21, 32, 53, 0.4), 0 2px 8px rgba(21, 32, 53, 0.06);
}
.login-aside {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 24px;
  padding: 28px 26px 20px;
  background: linear-gradient(168deg, #283348 0%, #1f2737 100%);
  color: #fff;
}
.la-brand {
  display: flex;
  align-items: center;
  gap: 11px;
}
.la-logo {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: #2f96f3;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  box-shadow: 0 4px 12px -4px rgba(47, 150, 243, 0.7);
}
.la-brand div {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.la-brand strong {
  font-size: 15px;
  font-weight: 650;
  letter-spacing: 0.01em;
}
.la-brand em {
  font-style: normal;
  font-size: 11px;
  color: #9aa7bb;
  letter-spacing: 0.03em;
  margin-top: 1px;
}
.la-desc {
  margin: 22px 0 0;
  font-size: 12.5px;
  line-height: 1.8;
  color: #aeb9ca;
}
.la-feats {
  list-style: none;
  margin: 22px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.la-feats li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.la-ic {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.08);
  color: #c8d3e4;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  margin-top: 1px;
}
.la-feats strong {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
  color: #f1f5fb;
  line-height: 1.4;
}
.la-feats em {
  display: block;
  font-style: normal;
  font-size: 11.5px;
  line-height: 1.5;
  color: #93a0b4;
  margin-top: 2px;
}
.la-foot {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 11px;
  color: #7f8ca1;
  line-height: 1.5;
}
.la-foot svg {
  flex: none;
}
.login-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 20px 26px 14px;
  background: #fff;
}
.lm-head {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  font-size: 13px;
  color: #4b5563;
  flex: none;
}
.lm-back {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #6b7280;
  margin-left: -5px;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.lm-back:hover {
  background: #f1f5fa;
  color: #1f2937;
}
.lm-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 16px;
  border-bottom: 1px solid #e5e9f0;
  flex: none;
}
.lm-tab {
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 13.5px;
  color: #5b6472;
  border-bottom: 2px solid transparent;
  border-radius: 7px 7px 0 0;
  transition: background-color 0.12s ease, color 0.12s ease;
  white-space: nowrap;
}
.lm-tab:hover {
  color: #2b8fe8;
  background: #f6f9fd;
}
.lm-tab.active {
  color: #2b8fe8;
  font-weight: 600;
  background: #eaf4ff;
  border-bottom-color: #2b8fe8;
}
.lm-body {
  flex: 1;
  min-height: 0;
  padding: 20px 2px 4px;
}
.pane {
  display: flex;
  flex-direction: column;
}
.pane-intro {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.pi-ic {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: #eaf4ff;
  color: #2b8fe8;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.pane-intro h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  color: #1f2937;
  line-height: 1.35;
}
.pane-intro p {
  margin: 3px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: #7b8494;
}
.qr-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 22px 0 6px;
}
.qr-box {
  position: relative;
  width: 200px;
  height: 200px;
  padding: 10px;
  border-radius: 12px;
  border: 1px solid #e3e8f0;
  background: #fff;
  box-shadow: 0 8px 22px -16px rgba(21, 32, 53, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
}
.qr-box img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
.qr-placeholder {
  width: 100%;
  height: 100%;
  border-radius: 7px;
  background: #f6f8fb;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #9aa6b6;
}
.qr-refresh-inline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 550;
  color: #2b8fe8;
  background: #eaf4ff;
}
.qr-mask {
  position: absolute;
  inset: 10px;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.9);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
  color: #2b8fe8;
  backdrop-filter: blur(2px);
}
.qr-hint {
  margin: 13px 0 0;
  font-size: 12.5px;
  color: #6b7280;
  text-align: center;
  line-height: 1.5;
}
.qr-hint.scanned,
.qr-hint.success {
  color: #2b8fe8;
  font-weight: 550;
}
.qr-hint.error,
.qr-hint.expired {
  color: #d9534f;
}
.qr-retry {
  margin-top: 10px;
  height: 34px;
  padding: 0 14px;
}
.pane-note {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  margin: 16px 0 0;
  font-size: 11.5px;
  color: #909aa9;
}
.login-form {
  display: flex;
  flex-direction: column;
  gap: 11px;
  margin-top: 18px;
}
.field {
  display: flex;
  align-items: center;
  height: 42px;
  padding: 0 6px 0 12px;
  border-radius: 8px;
  border: 1px solid #dfe5ee;
  background: #f8fafc;
  transition: border-color 0.13s ease, box-shadow 0.13s ease, background-color 0.13s ease;
}
.field:focus-within {
  border-color: #2b8fe8;
  background: #fff;
  box-shadow: 0 0 0 3px rgba(43, 143, 232, 0.12);
}
.field-prefix {
  font-size: 13px;
  color: #5b6472;
  padding-right: 10px;
  margin-right: 10px;
  border-right: 1px solid #e1e7f0;
  line-height: 1.2;
  flex: none;
}
.field-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: none;
  background: transparent;
  color: #1f2937;
  font-size: 13.5px;
  font-family: inherit;
}
.field-input::placeholder {
  color: #9aa5b5;
}
.send-code {
  flex: none;
  height: 30px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 550;
  color: #2b8fe8;
  background: #eaf4ff;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  transition: background-color 0.12s ease, opacity 0.12s ease;
}
.send-code:hover:not(:disabled) {
  background: #dcecff;
}
.send-code:disabled {
  opacity: 0.55;
  cursor: default;
}
.form-error {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 7px;
  background: #fff3f2;
  color: #c0392b;
  font-size: 12px;
  line-height: 1.5;
}
.form-error svg {
  flex: none;
  margin-top: 1px;
}
.btn-blue {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 38px;
  padding: 0 16px;
  border-radius: 8px;
  background: #2b8fe8;
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  transition: background-color 0.13s ease, opacity 0.13s ease;
}
.btn-blue:hover:not(:disabled) {
  background: #2180d6;
}
.btn-blue:disabled {
  opacity: 0.5;
  cursor: default;
}
.submit-btn {
  width: 100%;
  height: 42px;
  margin-top: 2px;
  font-size: 14px;
}
.btn-outline {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 38px;
  padding: 0 15px;
  border-radius: 8px;
  border: 1px solid #d7dee8;
  background: #fff;
  color: #39424f;
  font-size: 13px;
  font-weight: 550;
  transition: border-color 0.13s ease, background-color 0.13s ease;
}
.btn-outline:hover {
  border-color: #2b8fe8;
  color: #2b8fe8;
  background: #f7fbff;
}
.accounts-box {
  margin-top: 12px;
  padding: 11px 12px;
  border-radius: 8px;
  background: #f6f9fd;
  border: 1px solid #e0eaf6;
}
.accounts-box p {
  margin: 0 0 8px;
  font-size: 12px;
  color: #5b6472;
  line-height: 1.5;
}
.account-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 34px;
  padding: 0 9px;
  margin-top: 5px;
  border-radius: 6px;
  background: #fff;
  border: 1px solid #e3e9f2;
  font-size: 12.5px;
  color: #1f2937;
  text-align: left;
}
.account-row:hover:not(:disabled) {
  border-color: #2b8fe8;
  color: #2b8fe8;
}
.agree-row {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 13px;
  font-size: 12px;
  line-height: 1.55;
  color: #7b8494;
  cursor: pointer;
  user-select: none;
}
.agree-row input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}
.agree-box {
  width: 15px;
  height: 15px;
  border-radius: 4px;
  border: 1.5px solid #c9d2df;
  background: #fff;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  margin-top: 2px;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}
.agree-box svg {
  opacity: 0;
}
.agree-row input:checked + .agree-box {
  background: #2b8fe8;
  border-color: #2b8fe8;
}
.agree-row input:checked + .agree-box svg {
  opacity: 1;
}
.agree-row a,
.reg-note a {
  color: #2b8fe8;
  text-decoration: none;
}
.agree-row a:hover {
  text-decoration: underline;
}
.reg-steps {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin-top: 18px;
}
.reg-step {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 11px 13px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e4e9f1;
}
.reg-no {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #eaf4ff;
  color: #2b8fe8;
  font-size: 11.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  margin-top: 1px;
}
.reg-step strong {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: #263041;
  line-height: 1.45;
}
.reg-step em {
  display: block;
  font-style: normal;
  font-size: 11.5px;
  line-height: 1.55;
  color: #7b8494;
  margin-top: 2px;
}
.reg-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px;
  margin-top: 16px;
}
.reg-note {
  margin: 11px 0 0;
  font-size: 11.5px;
  line-height: 1.65;
  color: #909aa9;
}
.lm-foot {
  flex: none;
  display: flex;
  justify-content: center;
  padding: 12px 0 2px;
}
.skip-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 12.5px;
  color: #8b95a5;
  transition: color 0.12s ease, background-color 0.12s ease;
}
.skip-btn:hover {
  color: #2b8fe8;
  background: #f4f8fd;
}

/* 协议弹窗 */
.agree-mask {
  position: fixed;
  inset: 0;
  z-index: 1600;
  background: rgba(15, 23, 42, 0.44);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.agree-dialog {
  width: min(340px, 100%);
  padding: 22px 20px 16px;
  border-radius: 14px;
  background: #fff;
  color: #1f2937;
  box-shadow: 0 24px 60px -20px rgba(8, 15, 30, 0.55);
}
.agree-dialog p {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.8;
  color: #374151;
  text-align: center;
}
.agree-dialog a {
  color: #2b8fe8;
  text-decoration: none;
}
.agree-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px;
  margin-top: 18px;
}
.agree-actions button {
  height: 36px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 550;
  color: #4b5563;
  background: #f3f5f9;
  transition: background-color 0.12s ease;
}
.agree-actions button:hover {
  background: #e9edf4;
}
.agree-actions button.primary {
  background: #2b8fe8;
  color: #fff;
}
.agree-actions button.primary:hover {
  background: #2180d6;
}
.agree-fade-enter-active,
.agree-fade-leave-active {
  transition: opacity 0.16s ease;
}
.agree-fade-enter-from,
.agree-fade-leave-to {
  opacity: 0;
}

@media (max-width: 960px) {
  .login-card {
    grid-template-columns: 280px minmax(0, 1fr);
  }
  .login-aside {
    padding: 24px 20px 18px;
  }
  .login-main {
    padding: 18px 20px 12px;
  }
}
@media (max-width: 800px) {
  .login-page {
    padding: 18px 14px;
    align-items: flex-start;
  }
  .login-card {
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
  }
  .login-aside {
    display: none;
  }
  .lm-body {
    padding-top: 16px;
  }
}
</style>
