<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowRight,
  AudioLines,
  Check,
  CheckCircle2,
  ChevronLeft,
  Crown,
  ExternalLink,
  History,
  Library,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  TriangleAlert,
  UserPlus,
  X,
} from 'lucide-vue-next'
import { api } from '@/api'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

type Tab = 'welcome' | 'qr' | 'phone' | 'register'
type QrStatus = 'idle' | 'loading' | 'waiting' | 'scanned' | 'expired' | 'success' | 'error'

const AGREEMENT_URL = 'https://www.kugou.com/about/agreement.html'
const PRIVACY_URL = 'https://www.kugou.com/about/privacy.html'

const route = useRoute()
const router = useRouter()
const ui = useUiStore()
const user = useUserStore()

let alive = true

const initialTab = route.query.tab
const tab = ref<Tab>(initialTab === 'qr' || initialTab === 'phone' || initialTab === 'register' ? initialTab : 'welcome')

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

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/')
}

function skip() {
  router.replace('/')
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
  <div class="lg-page">
    <!-- 舞台背景：暗色光束 + 唱片纹理 -->
    <div class="lg-stage" aria-hidden="true">
      <span class="lg-beam b1" />
      <span class="lg-beam b2" />
      <span class="lg-beam b3" />
      <span class="lg-beam b4" />
      <span class="lg-vinyl" />
      <span class="lg-vignette" />
    </div>

    <button class="lg-close" type="button" title="关闭并返回" @click="goBack">
      <X :size="22" />
    </button>

    <div class="lg-layout">
      <!-- 左侧品牌区 -->
      <aside class="lg-promo">
        <div class="lg-promo-brand">
          <span class="lg-logo"><AudioLines :size="23" :stroke-width="2.3" /></span>
          <div>
            <strong>酷狗概念版</strong>
            <em>KUGOU LITE PLAYER</em>
          </div>
        </div>
        <h2 class="lg-promo-title">
          因乐相遇
          <span>听见每一次心动</span>
        </h2>
        <p class="lg-promo-desc">登录后，歌单、听歌历史和每日概念 VIP 会跟着你的酷狗账号走，换一台电脑也不用重新收藏。</p>
        <ul class="lg-promo-list">
          <li>
            <span class="lg-feat-icon"><Library :size="15" /></span>
            <div>
              <strong>歌单云同步</strong>
              <em>我的歌单、收藏和最近播放跨设备同步</em>
            </div>
          </li>
          <li>
            <span class="lg-feat-icon"><Crown :size="15" /></span>
            <div>
              <strong>每日概念 VIP</strong>
              <em>每天签到领取免费听歌权益</em>
            </div>
          </li>
          <li>
            <span class="lg-feat-icon"><History :size="15" /></span>
            <div>
              <strong>沉浸式播放页</strong>
              <em>大字歌词、评论、倍速与定时关闭</em>
            </div>
          </li>
        </ul>
        <p class="lg-promo-foot">第三方开源桌面客户端 · 非酷狗官方产品</p>
      </aside>

      <!-- 右侧登录面板 -->
      <section class="lg-panel">
        <Transition name="lg-swap" mode="out-in">
          <!-- 登录方式选择 -->
          <div v-if="tab === 'welcome'" key="welcome" class="lg-screen lg-welcome">
            <span class="lg-app-badge"><AudioLines :size="30" :stroke-width="2.2" /></span>
            <h1 class="lg-welcome-title">登录后体验更多</h1>
            <p class="lg-welcome-sub">使用酷狗账号登录，同步你的歌单与听歌记录</p>

            <div class="lg-method-list">
              <button class="lg-pill lg-pill-primary" type="button" @click="switchTab('phone')">
                <Smartphone :size="18" />
                手机号登录
              </button>
              <button class="lg-pill lg-pill-glass" type="button" @click="switchTab('qr')">
                <QrCode :size="18" />
                扫码登录
              </button>
              <button class="lg-pill lg-pill-outline" type="button" @click="switchTab('register')">
                <UserPlus :size="18" />
                注册新账号
              </button>
            </div>

            <div class="lg-other">
              <span>其他方式</span>
              <div class="lg-circle-row">
                <button class="lg-circle" type="button" title="扫码登录" @click="switchTab('qr')">
                  <QrCode :size="20" />
                </button>
                <button class="lg-circle" type="button" title="注册新账号" @click="switchTab('register')">
                  <UserPlus :size="20" />
                </button>
                <button class="lg-circle lg-circle-ghost" type="button" title="先逛逛" @click="skip">
                  <ArrowRight :size="20" />
                </button>
              </div>
            </div>

            <label class="lg-agree">
              <input v-model="agreed" type="checkbox" />
              <span class="lg-checkbox" aria-hidden="true"><Check :size="11" /></span>
              <span>已阅读并同意<a :href="AGREEMENT_URL" target="_blank" rel="noreferrer" @click.stop>《用户协议》</a>和<a :href="PRIVACY_URL" target="_blank" rel="noreferrer" @click.stop>《隐私政策》</a></span>
            </label>
          </div>

          <!-- 手机号登录 -->
          <div v-else-if="tab === 'phone'" key="phone" class="lg-screen">
            <button class="lg-inline-back" type="button" title="返回" @click="switchTab('welcome')">
              <ChevronLeft :size="22" />
            </button>
            <p class="lg-eyebrow">酷狗概念版</p>
            <h1 class="lg-title">手机号登录</h1>
            <p class="lg-region">国家地区 <span>中国大陆</span></p>

            <form class="lg-form" @submit.prevent="submitPhone()">
              <label class="lg-field">
                <span class="lg-prefix">+86</span>
                <input
                  v-model="mobile"
                  class="lg-input"
                  type="tel"
                  inputmode="numeric"
                  maxlength="11"
                  placeholder="输入手机号"
                  autocomplete="tel"
                  @input="resetPhoneFlow"
                />
              </label>
              <label class="lg-field">
                <input
                  v-model="code"
                  class="lg-input"
                  type="text"
                  inputmode="numeric"
                  maxlength="8"
                  placeholder="输入短信验证码"
                  autocomplete="one-time-code"
                />
                <button
                  class="lg-send-btn"
                  type="button"
                  :disabled="sending || countdown > 0 || !mobileValid"
                  @click="sendCode"
                >
                  <Loader2 v-if="sending" :size="13" class="spin" />
                  {{ countdown > 0 ? `${countdown}s 后重发` : '获取验证码' }}
                </button>
              </label>

              <p v-if="phoneError" class="lg-error">
                <TriangleAlert :size="14" />
                <span>{{ phoneError }}</span>
              </p>

              <button class="lg-pill lg-pill-submit" type="submit" :disabled="!mobileValid || !codeValid || submitting">
                <Loader2 v-if="submitting" :size="17" class="spin" />
                {{ submitting ? '登录中…' : '登录' }}
              </button>
            </form>

            <div v-if="accounts.length" class="lg-accounts">
              <p>这个手机号绑定了多个酷狗账号，请选择要登录的一个：</p>
              <button
                v-for="a in accounts"
                :key="a.userid"
                class="lg-account"
                type="button"
                :disabled="submitting"
                @click="submitPhone(a.userid)"
              >
                <span>{{ a.nickname || `酷狗账号 ${a.userid}` }}</span>
                <ArrowRight :size="15" />
              </button>
            </div>

            <div class="lg-other">
              <span>其他登录方式</span>
              <div class="lg-circle-row">
                <button class="lg-circle" type="button" title="扫码登录" @click="switchTab('qr')">
                  <QrCode :size="20" />
                </button>
                <button class="lg-circle" type="button" title="注册新账号" @click="switchTab('register')">
                  <UserPlus :size="20" />
                </button>
              </div>
            </div>

            <label class="lg-agree">
              <input v-model="agreed" type="checkbox" />
              <span class="lg-checkbox" aria-hidden="true"><Check :size="11" /></span>
              <span>已阅读并同意<a :href="AGREEMENT_URL" target="_blank" rel="noreferrer" @click.stop>《用户协议》</a>和<a :href="PRIVACY_URL" target="_blank" rel="noreferrer" @click.stop>《隐私政策》</a></span>
            </label>
          </div>

          <!-- 扫码登录 -->
          <div v-else-if="tab === 'qr'" key="qr" class="lg-screen">
            <button class="lg-inline-back" type="button" title="返回" @click="switchTab('welcome')">
              <ChevronLeft :size="22" />
            </button>
            <p class="lg-eyebrow">酷狗概念版</p>
            <h1 class="lg-title">扫码登录</h1>
            <p class="lg-region">用酷狗概念版 App 扫一扫 <span>安全快捷</span></p>

            <div class="lg-qr-wrap">
              <div class="lg-qr-box">
                <img
                  v-if="qrImage && qrStatus !== 'loading' && qrStatus !== 'expired' && qrStatus !== 'error'"
                  :src="qrImage"
                  alt="酷狗扫码登录二维码"
                />
                <div v-else class="lg-qr-placeholder">
                  <Loader2 v-if="qrStatus === 'loading' || qrStatus === 'idle'" :size="28" class="spin" />
                  <template v-else>
                    <QrCode :size="34" />
                    <button class="lg-qr-refresh" type="button" @click="loadQr">
                      <RefreshCw :size="13" />
                      刷新二维码
                    </button>
                  </template>
                </div>
                <div v-if="qrStatus === 'scanned' || qrStatus === 'success'" class="lg-qr-mask">
                  <Loader2 v-if="qrStatus === 'scanned'" :size="26" class="spin" />
                  <CheckCircle2 v-else :size="30" />
                  <span>{{ qrStatus === 'success' ? '登录成功' : '已扫码' }}</span>
                </div>
              </div>
              <p class="lg-qr-status" :class="qrStatus">{{ qrHintText }}</p>
              <button
                v-if="qrStatus === 'expired' || qrStatus === 'error'"
                class="lg-qr-btn"
                type="button"
                @click="loadQr"
              >
                <RefreshCw :size="14" />
                刷新二维码
              </button>
            </div>

            <div class="lg-other">
              <span>其他登录方式</span>
              <div class="lg-circle-row">
                <button class="lg-circle" type="button" title="手机号登录" @click="switchTab('phone')">
                  <Smartphone :size="20" />
                </button>
                <button class="lg-circle" type="button" title="注册新账号" @click="switchTab('register')">
                  <UserPlus :size="20" />
                </button>
              </div>
            </div>

            <p class="lg-agree lg-agree-plain">
              <ShieldCheck :size="13" />
              扫码确认后，登录凭证只保存在本机
            </p>
          </div>

          <!-- 注册指引 -->
          <div v-else key="register" class="lg-screen">
            <button class="lg-inline-back" type="button" title="返回" @click="switchTab('welcome')">
              <ChevronLeft :size="22" />
            </button>
            <p class="lg-eyebrow">酷狗概念版</p>
            <h1 class="lg-title">注册账号</h1>
            <p class="lg-region">第一次使用？按下面任一种方式开通</p>

            <div class="lg-register-steps">
              <div class="lg-step">
                <span class="lg-step-no">1</span>
                <div>
                  <strong>手机号验证码登录</strong>
                  <em>回到“手机号登录”输入手机号获取验证码；未注册的号码按官方流程验证后会自动创建账号。</em>
                </div>
              </div>
              <div class="lg-step">
                <span class="lg-step-no">2</span>
                <div>
                  <strong>在酷狗官方渠道注册</strong>
                  <em>用浏览器打开酷狗官网，或用酷狗概念版 App 完成注册。</em>
                </div>
              </div>
              <div class="lg-step">
                <span class="lg-step-no">3</span>
                <div>
                  <strong>回到这里登录</strong>
                  <em>注册完回到本页用手机号或扫码登录，歌单与会员权益会自动同步。</em>
                </div>
              </div>
            </div>

            <button class="lg-pill lg-pill-primary" type="button" @click="switchTab('phone')">
              <Smartphone :size="17" />
              去手机号登录
            </button>
            <a class="lg-pill lg-pill-outline lg-pill-gap" :href="'https://www.kugou.com'" target="_blank" rel="noreferrer">
              <ExternalLink :size="16" />
              打开酷狗官网注册
            </a>

            <p class="lg-register-note">第三方客户端没有公开的注册接口，所以这里只提供官方注册指引，不会模拟注册或代填手机号。</p>
          </div>
        </Transition>
      </section>
    </div>

    <!-- 协议确认弹窗 -->
    <Transition name="lg-fade">
      <div v-if="agreeDialog" class="lg-dialog-mask" @click.self="agreeDialog = false">
        <div class="lg-dialog" role="dialog" aria-modal="true" aria-label="同意用户协议">
          <p>
            进入下一步，请阅读并同意酷狗概念版的<br />
            <a :href="AGREEMENT_URL" target="_blank" rel="noreferrer">《用户协议》</a>和<a :href="PRIVACY_URL" target="_blank" rel="noreferrer">《隐私政策》</a>
          </p>
          <div class="lg-dialog-actions">
            <button type="button" @click="agreeDialog = false">不同意</button>
            <button class="primary" type="button" @click="agreeAndContinue">同意并继续</button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.lg-page {
  position: relative;
  height: 100%;
  min-height: 100vh;
  overflow: hidden;
  background: #05070b;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-sans);
}

/* ---------- 舞台背景 ---------- */
.lg-stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background:
    radial-gradient(70% 90% at 78% 20%, rgba(38, 72, 128, 0.62) 0%, rgba(10, 16, 26, 0) 58%),
    radial-gradient(60% 80% at 12% 88%, rgba(20, 52, 88, 0.55) 0%, rgba(5, 7, 11, 0) 62%),
    linear-gradient(138deg, #030508 0%, #070b12 46%, #0a1220 100%);
}
.lg-beam {
  position: absolute;
  top: -34vh;
  height: 170vh;
  transform-origin: top center;
  background: linear-gradient(180deg, rgba(180, 210, 255, 0) 0%, rgba(182, 214, 255, 0.24) 24%, rgba(120, 160, 225, 0.08) 64%, rgba(90, 120, 180, 0) 100%);
  filter: blur(18px);
  mix-blend-mode: screen;
  pointer-events: none;
}
.lg-beam.b1 {
  left: 56%;
  width: 9vw;
  transform: rotate(24deg);
  opacity: 0.82;
}
.lg-beam.b2 {
  left: 69%;
  width: 4.5vw;
  transform: rotate(30deg);
  opacity: 0.6;
}
.lg-beam.b3 {
  left: 81%;
  width: 12vw;
  transform: rotate(21deg);
  opacity: 0.42;
}
.lg-beam.b4 {
  left: 6%;
  width: 7vw;
  transform: rotate(-27deg);
  opacity: 0.26;
}
.lg-vinyl {
  position: absolute;
  right: -17vw;
  top: 50%;
  width: min(66vw, 780px);
  aspect-ratio: 1;
  transform: translateY(-50%);
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.05);
  background: repeating-radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.026) 0 1px, transparent 1px 9px);
  opacity: 0.85;
  pointer-events: none;
}
.lg-vinyl::after {
  content: '';
  position: absolute;
  inset: 42%;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.05) 0 30%, transparent 32%);
}
.lg-vignette {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(120% 100% at 50% 50%, rgba(0, 0, 0, 0) 42%, rgba(0, 0, 0, 0.55) 100%),
    linear-gradient(180deg, rgba(0, 0, 0, 0.28) 0%, rgba(0, 0, 0, 0) 22%, rgba(0, 0, 0, 0) 76%, rgba(0, 0, 0, 0.4) 100%);
  pointer-events: none;
}

.lg-close {
  position: absolute;
  top: 22px;
  right: 26px;
  z-index: 6;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.62);
  transition: background-color 0.14s var(--ease), color 0.14s var(--ease);
}
.lg-close:hover {
  background: rgba(255, 255, 255, 0.09);
  color: #fff;
}

/* ---------- 布局 ---------- */
.lg-layout {
  position: relative;
  z-index: 3;
  width: min(1080px, 93vw);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(36px, 6.5vw, 104px);
}

/* 左侧品牌 */
.lg-promo {
  flex: 1;
  min-width: 0;
  max-width: 430px;
  padding-bottom: 6px;
}
.lg-promo-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 42px;
}
.lg-logo {
  width: 42px;
  height: 42px;
  border-radius: 13px;
  background: #fff;
  color: #2f6bf0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 24px -8px rgba(120, 180, 255, 0.55);
}
.lg-promo-brand strong {
  display: block;
  font-size: 17px;
  font-weight: 720;
  letter-spacing: 0.01em;
}
.lg-promo-brand em {
  display: block;
  margin-top: 2px;
  font-style: normal;
  font-size: 10px;
  font-weight: 550;
  letter-spacing: 0.18em;
  color: rgba(255, 255, 255, 0.4);
}
.lg-promo-title {
  margin: 0 0 18px;
  font-size: clamp(38px, 4.2vw, 52px);
  line-height: 1.14;
  font-weight: 780;
  letter-spacing: -0.02em;
}
.lg-promo-title span {
  display: block;
  margin-top: 10px;
  font-size: 0.5em;
  font-weight: 480;
  letter-spacing: 0.01em;
  color: rgba(255, 255, 255, 0.58);
}
.lg-promo-desc {
  margin: 0;
  max-width: 380px;
  font-size: 14px;
  line-height: 1.8;
  color: rgba(255, 255, 255, 0.62);
}
.lg-promo-list {
  list-style: none;
  margin: 30px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 15px;
}
.lg-promo-list li {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.lg-feat-icon {
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: #7fc6ff;
}
.lg-promo-list strong {
  display: block;
  font-size: 13.5px;
  font-weight: 620;
  color: rgba(255, 255, 255, 0.92);
}
.lg-promo-list em {
  display: block;
  margin-top: 2px;
  font-style: normal;
  font-size: 12px;
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.44);
}
.lg-promo-foot {
  margin: 36px 0 0;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.3);
}

/* 右侧面板 */
.lg-panel {
  flex: none;
  width: 404px;
  min-height: 560px;
  padding: 34px 36px 26px;
  border-radius: 28px;
  background: linear-gradient(168deg, rgba(20, 27, 38, 0.72) 0%, rgba(10, 15, 23, 0.72) 100%);
  border: 1px solid rgba(255, 255, 255, 0.09);
  box-shadow: 0 34px 90px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.07);
  backdrop-filter: blur(26px) saturate(1.15);
  -webkit-backdrop-filter: blur(26px) saturate(1.15);
  display: flex;
  flex-direction: column;
}
.lg-screen {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
}
.lg-inline-back {
  align-self: flex-start;
  width: 34px;
  height: 34px;
  margin: -6px 0 8px -8px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.7);
  transition: background-color 0.14s var(--ease), color 0.14s var(--ease);
}
.lg-inline-back:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}
.lg-eyebrow {
  margin: 0 0 6px;
  font-size: 11.5px;
  font-weight: 650;
  letter-spacing: 0.14em;
  color: #6fb8ff;
}
.lg-title {
  margin: 0 0 8px;
  font-size: 32px;
  line-height: 1.18;
  font-weight: 760;
  letter-spacing: -0.015em;
  color: #fff;
}
.lg-region {
  margin: 0;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.46);
}
.lg-region span {
  margin-left: 6px;
  color: rgba(255, 255, 255, 0.78);
  font-weight: 550;
}

/* 欢迎页 */
.lg-welcome {
  align-items: center;
  text-align: center;
  padding-top: 8px;
}
.lg-app-badge {
  width: 66px;
  height: 66px;
  border-radius: 19px;
  background: #fff;
  color: #2f6bf0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 14px 34px -12px rgba(110, 175, 255, 0.65);
  margin-bottom: 18px;
}
.lg-welcome-title {
  margin: 0 0 8px;
  font-size: 25px;
  font-weight: 740;
  letter-spacing: -0.01em;
}
.lg-welcome-sub {
  margin: 0 0 28px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
}
.lg-method-list {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* 胶囊按钮 */
.lg-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 52px;
  border-radius: 999px;
  font-size: 15.5px;
  font-weight: 660;
  letter-spacing: 0.01em;
  transition: transform 0.12s var(--ease), background-color 0.14s var(--ease), opacity 0.14s var(--ease), box-shadow 0.14s var(--ease);
  text-decoration: none;
}
.lg-pill:not(:disabled):active {
  transform: scale(0.982);
}
.lg-pill:disabled {
  opacity: 0.48;
  cursor: default;
}
.lg-pill-primary,
.lg-pill-submit {
  background: linear-gradient(92deg, #62bcff 0%, #338cff 52%, #246df0 100%);
  color: #fff;
  box-shadow: 0 14px 30px -12px rgba(52, 140, 255, 0.78), inset 0 1px 0 rgba(255, 255, 255, 0.28);
}
.lg-pill-primary:hover:not(:disabled),
.lg-pill-submit:hover:not(:disabled) {
  background: linear-gradient(92deg, #74c6ff 0%, #4298ff 52%, #2f79f7 100%);
}
.lg-pill-glass {
  background: rgba(255, 255, 255, 0.09);
  border: 1px solid rgba(255, 255, 255, 0.15);
  color: #f3f8ff;
  backdrop-filter: blur(8px);
}
.lg-pill-glass:hover {
  background: rgba(255, 255, 255, 0.15);
}
.lg-pill-outline {
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.28);
  color: #e6f0fb;
}
.lg-pill-outline:hover {
  background: rgba(255, 255, 255, 0.07);
  border-color: rgba(255, 255, 255, 0.44);
}
.lg-pill-gap {
  margin-top: 11px;
}

/* 其他登录方式 */
.lg-other {
  width: 100%;
  margin-top: 26px;
  text-align: center;
}
.lg-other > span {
  display: block;
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.36);
  letter-spacing: 0.04em;
}
.lg-circle-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  margin-top: 12px;
}
.lg-circle {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.94);
  color: #2f6bf0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 18px -8px rgba(0, 0, 0, 0.55);
  transition: transform 0.13s var(--ease), background-color 0.13s var(--ease);
}
.lg-circle:hover {
  transform: translateY(-2px);
  background: #fff;
}
.lg-circle-ghost {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: none;
}
.lg-circle-ghost:hover {
  background: rgba(255, 255, 255, 0.18);
}

/* 协议 */
.lg-agree {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  margin-top: 22px;
  font-size: 11.5px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.44);
  text-align: left;
  cursor: pointer;
  user-select: none;
}
.lg-agree input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}
.lg-checkbox {
  flex: none;
  width: 15px;
  height: 15px;
  margin-top: 1px;
  border-radius: 50%;
  border: 1.2px solid rgba(255, 255, 255, 0.4);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: transparent;
  transition: background-color 0.13s, border-color 0.13s, color 0.13s;
}
.lg-agree input:checked + .lg-checkbox {
  background: #2f8bff;
  border-color: #2f8bff;
  color: #fff;
}
.lg-agree a {
  color: #7cc4ff;
}
.lg-agree a:hover {
  text-decoration: underline;
}
.lg-agree-plain {
  align-items: center;
  justify-content: center;
  cursor: default;
  margin-top: 22px;
}

/* 手机号表单 */
.lg-form {
  margin-top: 26px;
}
.lg-field {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 54px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.17);
  transition: border-color 0.15s var(--ease);
}
.lg-field + .lg-field {
  margin-top: 6px;
}
.lg-field:focus-within {
  border-color: #58b5ff;
}
.lg-prefix {
  flex: none;
  font-size: 16px;
  font-weight: 620;
  color: rgba(255, 255, 255, 0.9);
  font-variant-numeric: tabular-nums;
}
.lg-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  background: transparent;
  border: 0;
  outline: 0;
  color: #fff;
  font-size: 16px;
  font-family: var(--font-sans);
  letter-spacing: 0.01em;
}
.lg-input::placeholder {
  color: rgba(255, 255, 255, 0.34);
}
.lg-send-btn {
  flex: none;
  height: 30px;
  padding: 0 2px;
  font-size: 13px;
  font-weight: 600;
  color: #6fb8ff;
  white-space: nowrap;
  transition: opacity 0.13s, color 0.13s;
}
.lg-send-btn:not(:disabled):hover {
  color: #9bd3ff;
}
.lg-send-btn:disabled {
  opacity: 0.42;
  cursor: default;
}
.lg-error {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 12px 0 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: #ff9aa2;
}
.lg-error svg {
  flex: none;
  margin-top: 2px;
}
.lg-pill-submit {
  margin-top: 24px;
  height: 50px;
  font-size: 16px;
}
.lg-accounts {
  margin-top: 16px;
  padding: 12px 13px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.lg-accounts p {
  margin: 0 0 8px;
  font-size: 12px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.6);
}
.lg-account {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.08);
  color: #edf5ff;
  font-size: 13px;
  font-weight: 550;
  transition: background-color 0.13s;
}
.lg-account + .lg-account {
  margin-top: 6px;
}
.lg-account:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.15);
}

/* 扫码 */
.lg-qr-wrap {
  width: 254px;
  margin: 26px auto 0;
  padding: 14px 14px 12px;
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.055);
  border: 1px solid rgba(255, 255, 255, 0.1);
  text-align: center;
}
.lg-qr-box {
  position: relative;
  width: 222px;
  height: 222px;
  border-radius: 16px;
  background: #fff;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.lg-qr-box img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.lg-qr-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: #9aa7b8;
}
.lg-qr-refresh {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border-radius: 99px;
  background: #eef4fd;
  color: #2f6bf0;
  font-size: 12px;
  font-weight: 600;
}
.lg-qr-mask {
  position: absolute;
  inset: 0;
  background: rgba(9, 14, 22, 0.74);
  color: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  backdrop-filter: blur(2px);
}
.lg-qr-status {
  margin: 12px 0 0;
  min-height: 18px;
  font-size: 12.5px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.54);
}
.lg-qr-status.scanned,
.lg-qr-status.success {
  color: #7cc4ff;
  font-weight: 550;
}
.lg-qr-status.expired,
.lg-qr-status.error {
  color: #ff9aa2;
}
.lg-qr-btn {
  margin-top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 13px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.1);
  color: #e8f2fc;
  font-size: 12px;
  font-weight: 550;
}

/* 注册指引 */
.lg-register-steps {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 22px 0 22px;
}
.lg-step {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 12px 13px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.075);
}
.lg-step-no {
  flex: none;
  width: 23px;
  height: 23px;
  border-radius: 50%;
  background: linear-gradient(135deg, #62bcff, #2f7ef5);
  color: #fff;
  font-size: 11.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 1px;
}
.lg-step strong {
  display: block;
  font-size: 13px;
  font-weight: 620;
  color: rgba(255, 255, 255, 0.92);
}
.lg-step em {
  display: block;
  margin-top: 3px;
  font-style: normal;
  font-size: 12px;
  line-height: 1.62;
  color: rgba(255, 255, 255, 0.5);
}
.lg-register-note {
  margin: 16px 0 0;
  font-size: 11.5px;
  line-height: 1.65;
  color: rgba(255, 255, 255, 0.36);
}

/* 协议弹窗 */
.lg-dialog-mask {
  position: absolute;
  inset: 0;
  z-index: 50;
  background: rgba(0, 0, 0, 0.58);
  backdrop-filter: blur(5px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.lg-dialog {
  width: min(328px, 90vw);
  background: #fff;
  color: #171c24;
  border-radius: 18px;
  padding: 26px 22px 0;
  text-align: center;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.55);
  animation: lg-pop 0.18s var(--ease);
}
.lg-dialog p {
  margin: 0 0 22px;
  font-size: 14px;
  line-height: 1.7;
  color: #2c3440;
}
.lg-dialog a {
  color: #2f6bff;
  font-weight: 600;
}
.lg-dialog-actions {
  display: flex;
  margin: 0 -22px;
  border-top: 1px solid #edf0f4;
}
.lg-dialog-actions button {
  flex: 1;
  height: 50px;
  font-size: 15px;
  color: #737d8c;
  transition: background-color 0.13s;
}
.lg-dialog-actions button:hover {
  background: #f7f9fb;
}
.lg-dialog-actions button.primary {
  color: #2f6bff;
  font-weight: 650;
  border-left: 1px solid #edf0f4;
}
@keyframes lg-pop {
  from {
    opacity: 0;
    transform: scale(0.94);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

/* 切换动画 */
.lg-swap-enter-active,
.lg-swap-leave-active {
  transition: opacity 0.18s var(--ease), transform 0.18s var(--ease);
}
.lg-swap-enter-from {
  opacity: 0;
  transform: translateX(14px);
}
.lg-swap-leave-to {
  opacity: 0;
  transform: translateX(-10px);
}
.lg-fade-enter-active,
.lg-fade-leave-active {
  transition: opacity 0.16s var(--ease);
}
.lg-fade-enter-from,
.lg-fade-leave-to {
  opacity: 0;
}

@media (max-width: 940px), (max-height: 620px) {
  .lg-promo {
    display: none;
  }
  .lg-layout {
    width: min(440px, 92vw);
  }
}
@media (max-height: 720px) {
  .lg-panel {
    min-height: 0;
    padding: 22px 30px 18px;
  }
  .lg-promo-brand {
    margin-bottom: 24px;
  }
  .lg-promo-list {
    margin-top: 20px;
    gap: 10px;
  }
  .lg-promo-foot {
    margin-top: 20px;
  }
  .lg-other {
    margin-top: 16px;
  }
  .lg-agree {
    margin-top: 14px;
  }
  .lg-form {
    margin-top: 18px;
  }
  .lg-qr-wrap {
    margin-top: 14px;
    transform: scale(0.9);
    transform-origin: top center;
  }
}
@media (prefers-reduced-motion: reduce) {
  .lg-dialog {
    animation: none;
  }
}
</style>