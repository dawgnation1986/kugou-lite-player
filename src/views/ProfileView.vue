<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Award,
  CalendarClock,
  Crown,
  Gift,
  Heart,
  Loader2,
  Music2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  UserRound,
} from 'lucide-vue-next'
import { api, type MedalItem } from '@/api'
import CoverImage from '@/components/CoverImage.vue'
import { useUiStore } from '@/stores/ui'
import { useUserStore } from '@/stores/user'

const router = useRouter()
const ui = useUiStore()
const user = useUserStore()

const claiming = ref(false)

const me = computed(() => user.me)
const profile = computed(() => me.value?.profile || null)
const vip = computed(() => me.value?.vip || null)
const grade = computed(() => me.value?.grade || null)
const medals = computed(() => me.value?.medals || { total: 0, received: 0, list: [], ok: false })

const heroBgStyle = computed(() => {
  const src = profile.value?.bgPic || ''
  if (!src) return {}
  return { backgroundImage: `url("${String(src).replace(/"/g, '%22')}")` }
})

const createdCount = computed(() => user.createdPlaylists.length)
const collectedCount = computed(() => user.collectedPlaylists.length)

const levelNumber = computed<number | null>(() => {
  const v = profile.value?.level ?? grade.value?.p_grade ?? null
  return v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v)
})

const listenSeconds = computed(() => {
  const d = Number(grade.value?.duration ?? 0) || 0
  const b = Number(grade.value?.d_sec ?? 0) || 0
  return Math.max(d, b)
})

const listenText = computed(() => {
  const sec = listenSeconds.value
  if (!sec || sec < 0) return '—'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (h >= 24) {
    const d = Math.floor(h / 24)
    return `${d} 天 ${h % 24} 小时`
  }
  if (h > 0) return `${h} 小时 ${m} 分钟`
  return `${Math.max(1, m)} 分钟`
})

const gradeProgress = computed<number | null>(() => {
  const g = grade.value
  if (!g) return null
  const cur = Number(g.p_current_point)
  const next = Number(g.p_next_grade_point)
  if (!Number.isFinite(cur) || !Number.isFinite(next) || next <= 0) return null
  return Math.min(100, Math.max(0, Math.round((cur / next) * 100)))
})

const gradeRemain = computed(() => {
  const g = grade.value
  if (!g) return ''
  const cur = Number(g.p_current_point)
  const next = Number(g.p_next_grade_point)
  const ng = g.p_next_grade
  if (Number.isFinite(cur) && Number.isFinite(next) && next > cur) {
    return `距离 Lv.${ng ?? '?'} 还差 ${next - cur} 成长值`
  }
  if (ng) return `下一等级 Lv.${ng}`
  return ''
})

const genderText = computed(() => {
  const g = profile.value?.gender
  if (g === 1 || g === '1') return '男'
  if (g === 2 || g === '2') return '女'
  return g === 0 || g === '0' ? '保密' : ''
})

const infoRows = computed(() => {
  const p = profile.value
  if (!p) return []
  const rows: Array<{ label: string; value: string }> = []
  rows.push({ label: '酷狗 ID', value: p.userid || '—' })
  rows.push({ label: '昵称', value: p.nickname || '—' })
  if (genderText.value) rows.push({ label: '性别', value: genderText.value })
  if (p.age) rows.push({ label: '年龄', value: `${p.age} 岁` })
  if (p.city) rows.push({ label: '地区', value: p.city })
  if (p.fans !== null && p.fans !== undefined) rows.push({ label: '粉丝', value: String(p.fans) })
  if (p.follows !== null && p.follows !== undefined) rows.push({ label: '关注', value: String(p.follows) })
  return rows
})

function fmtDate(ts?: number | null): string {
  if (!ts) return '—'
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return '—'
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function remainDays(ts?: number | null): string {
  if (!ts) return ''
  const diff = Number(ts) - Date.now()
  if (diff <= 0) return '已到期'
  const days = Math.ceil(diff / 86400000)
  if (days > 3650) return '长期有效'
  return `剩余 ${days} 天`
}

function medalInitial(m: MedalItem): string {
  return (m.name || '章').trim().slice(0, 1)
}

async function load(force = false) {
  if (!user.loggedIn) return
  await Promise.all([user.loadMe(force), user.loadPlaylists(force), user.loadLikes(force)])
}

async function claimVip() {
  if (claiming.value) return
  claiming.value = true
  try {
    const r = await api.claimVip()
    ui.toast(r.message || (r.ok ? '已领取今日概念版 VIP' : '领取失败'), r.ok ? 'success' : 'warning', 3200)
    if (r.ok) {
      await user.loadMe(true)
      await user.loadPlaylists(true)
    }
  } catch (e: any) {
    ui.toast(e?.message || '领取失败，请稍后再试', 'error')
  } finally {
    claiming.value = false
  }
}

onMounted(() => {
  if (user.loggedIn) load(false)
})
</script>

<template>
  <div class="page profile-page">
    <div v-if="!user.loggedIn" class="state-box">
      <span class="state-icon"><UserRound :size="24" /></span>
      <h3>登录后查看个人主页</h3>
      <p>VIP 类型、成长等级、听歌等级和勋章都在酷狗账号里，登录后自动同步。</p>
      <button class="btn btn-primary" type="button" @click="router.push({ name: 'login', query: { redirect: '/profile' } })">
        去登录酷狗账号
      </button>
    </div>

    <template v-else-if="!me && user.meLoading">
      <div class="skeleton sk-hero" />
      <div class="sk-stats">
        <div v-for="n in 4" :key="n" class="skeleton sk-stat" />
      </div>
      <div class="skeleton sk-block" />
    </template>

    <div v-else-if="!me && user.meError" class="state-box">
      <span class="state-icon"><TriangleAlert :size="24" /></span>
      <h3>个人资料没加载出来</h3>
      <p class="selectable">{{ user.meError }}</p>
      <button class="btn btn-primary" type="button" :disabled="user.meLoading" @click="load(true)">
        <RefreshCw :size="15" :class="{ spin: user.meLoading }" />
        重新加载
      </button>
    </div>

    <template v-else-if="me && profile && vip">
      <!-- 头部资料卡 -->
      <section class="pf-hero">
        <div class="pf-hero-bg" :style="heroBgStyle" aria-hidden="true"></div>
        <div class="pf-hero-main">
          <div class="pf-avatar">
            <CoverImage :src="profile.avatar" :alt="profile.nickname" rounded="full" :icon-size="30" />
          </div>
          <div class="pf-identity">
            <div class="pf-name-row">
              <h1 class="pf-name">{{ profile.nickname || '酷狗用户' }}</h1>
              <span class="pf-vip-chip" :class="{ on: vip.isVip }">
                <Crown v-if="vip.isVip" :size="12" />
                {{ vip.isVip ? vip.label : '未开通 VIP' }}
              </span>
              <span v-if="levelNumber !== null" class="pf-level">Lv.{{ levelNumber }}</span>
              <span v-if="vip.level" class="pf-vip-lv">成长 Lv.{{ vip.level }}</span>
            </div>
            <p class="pf-sign">{{ profile.signature || '这个人很懒，还没有写签名。' }}</p>
            <div class="pf-sub-row">
              <span>UID {{ profile.userid }}</span>
              <span v-if="vip.subLabel" class="dot">·</span>
              <span v-if="vip.subLabel">{{ vip.subLabel }}</span>
              <span v-if="vip.expireAt" class="dot">·</span>
              <span v-if="vip.expireAt">会员到期 {{ fmtDate(vip.expireAt) }}（{{ remainDays(vip.expireAt) }}）</span>
            </div>
          </div>
          <div class="pf-hero-actions">
            <button class="btn btn-ghost btn-sm" type="button" :disabled="user.meLoading" @click="load(true)">
              <RefreshCw :size="13" :class="{ spin: user.meLoading }" />
              刷新资料
            </button>
          </div>
        </div>

        <div class="pf-vip-panel" :class="{ active: vip.isVip }">
          <div class="vp-left">
            <span class="vp-kicker">{{ vip.isVip ? '当前会员' : '会员状态' }}</span>
            <strong class="vp-label">{{ vip.isVip ? vip.label : '暂未开通会员' }}</strong>
            <span v-if="vip.subLabel" class="vp-sub">{{ vip.subLabel }}</span>
            <span v-else-if="!vip.isVip" class="vp-sub">概念版每日签到可领免费听权益</span>
          </div>
          <div class="vp-right">
            <template v-if="vip.isVip">
              <div v-if="vip.level" class="vp-metric">
                <em>成长等级</em>
                <b>Lv.{{ vip.level }}</b>
              </div>
              <div v-if="vip.score" class="vp-metric">
                <em>成长值</em>
                <b class="tabular">{{ vip.score }}</b>
              </div>
              <div v-if="vip.expireAt" class="vp-metric">
                <em>有效期至</em>
                <b>{{ fmtDate(vip.expireAt) }}</b>
              </div>
            </template>
            <button
              v-if="!vip.isVip || vip.concept"
              class="btn btn-primary btn-sm vp-claim"
              type="button"
              :disabled="claiming"
              :title="vip.isVip ? '概念版每天可签到领 VIP 权益' : '领取今日概念版 VIP 体验'"
              @click="claimVip"
            >
              <Loader2 v-if="claiming" :size="13" class="spin" />
              <Gift v-else :size="13" />
              {{ claiming ? '领取中…' : '签到领 VIP' }}
            </button>
          </div>
        </div>
      </section>

      <!-- 数据概览 -->
      <section class="pf-stats">
        <div class="stat-card">
          <span class="stat-icon blue"><Music2 :size="17" /></span>
          <div class="stat-body">
            <span class="stat-label">听歌等级</span>
            <span class="stat-value">{{ grade?.p_grade ? `Lv.${grade.p_grade}` : levelNumber !== null ? `Lv.${levelNumber}` : '—' }}</span>
            <span class="stat-note">{{ gradeRemain || '等级随听歌时长增长' }}</span>
          </div>
        </div>
        <div class="stat-card">
          <span class="stat-icon green"><CalendarClock :size="17" /></span>
          <div class="stat-body">
            <span class="stat-label">累计听歌</span>
            <span class="stat-value">{{ listenText }}</span>
            <span class="stat-note">来自酷狗听歌等级统计</span>
          </div>
        </div>
        <button class="stat-card as-btn" type="button" @click="router.push('/library')">
          <span class="stat-icon violet"><Heart :size="17" /></span>
          <div class="stat-body">
            <span class="stat-label">歌单</span>
            <span class="stat-value">{{ createdCount }} <em>自建</em> · {{ collectedCount }} <em>收藏</em></span>
            <span class="stat-note">点开查看我的歌单</span>
          </div>
        </button>
        <div class="stat-card">
          <span class="stat-icon amber"><Award :size="17" /></span>
          <div class="stat-body">
            <span class="stat-label">勋章</span>
            <span class="stat-value">{{ medals.total || medals.received || 0 }} <em>枚</em></span>
            <span class="stat-note">{{ medals.received ? `已展示 ${medals.received} 枚` : '点下方查看勋章墙' }}</span>
          </div>
        </div>
      </section>

      <div class="pf-grid">
        <!-- 会员明细 -->
        <section class="pf-card">
          <header class="pf-card-head">
            <h3><Crown :size="16" /> 会员权益</h3>
            <span class="pf-card-sub">来自酷狗概念版账号体系</span>
          </header>
          <div class="vip-detail-grid">
            <div class="vip-detail" :class="{ on: vip.concept?.active }">
              <div class="vd-top">
                <span class="vd-name">概念版会员</span>
                <span v-if="vip.concept?.active" class="vd-tag on">{{ vip.concept.label }}</span>
                <span v-else class="vd-tag">未开通</span>
              </div>
              <template v-if="vip.concept?.active">
                <p class="vd-line">
                  状态：{{ vip.concept.paid ? '付费会员' : '试用 / 赠送' }}
                  <template v-if="vip.concept.tag"> · {{ vip.concept.tag }}</template>
                  <template v-if="vip.concept.year"> · 年费</template>
                </p>
                <p v-if="vip.concept.level || vip.concept.score" class="vd-line">
                  成长等级：Lv.{{ vip.concept.level || '—' }}
                  <template v-if="vip.concept.score"> · 成长值 {{ vip.concept.score }}</template>
                </p>
                <p v-if="vip.concept.expireAt" class="vd-line">
                  到期：{{ fmtDate(vip.concept.expireAt) }}（{{ remainDays(vip.concept.expireAt) }}）
                </p>
                <p v-if="vip.concept.quota" class="vd-line">每日免费额度：{{ vip.concept.quota }}</p>
              </template>
              <p v-else class="vd-line muted">当前账号没有概念版会员。可以点上面的「签到领 VIP」领取每日权益，或到酷狗概念版 App 里开通。</p>
            </div>

            <div class="vip-detail" :class="{ on: Boolean(vip.main?.active) }">
              <div class="vd-top">
                <span class="vd-name">酷狗主站会员</span>
                <span v-if="vip.main?.active" class="vd-tag gold">{{ vip.main.label }}</span>
                <span v-else class="vd-tag">未开通</span>
              </div>
              <template v-if="vip.main?.active">
                <p class="vd-line">
                  类型：{{ vip.main.label }}
                  <template v-if="vip.main.year"> · 年费</template>
                  <template v-if="vip.main.userType"> · 类型码 {{ vip.main.userType }}</template>
                </p>
                <p v-if="vip.main.level" class="vd-line">会员等级：Lv.{{ vip.main.level }}</p>
                <p v-if="vip.main.expireAt" class="vd-line">到期：{{ fmtDate(vip.main.expireAt) }}（{{ remainDays(vip.main.expireAt) }}）</p>
              </template>
              <p v-else class="vd-line muted">没有查到主站豪华 / 超级 VIP 记录。概念版与主站会员是两套体系，以酷狗官方显示为准。</p>
            </div>
          </div>
          <p v-if="!vip.sourceOk" class="pf-note">
            <ShieldCheck :size="13" />
            会员接口这次没有完整返回，页面按已有字段兜底显示，稍后刷新试试。
          </p>
        </section>

        <!-- 听歌等级 + 个人信息 -->
        <section class="pf-card">
          <header class="pf-card-head">
            <h3><Sparkles :size="16" /> 听歌等级与资料</h3>
            <span class="pf-card-sub">听歌越多，等级越高</span>
          </header>
          <div class="grade-box">
            <div class="gb-head">
              <span class="gb-lv">{{ grade?.p_grade ? `Lv.${grade.p_grade}` : '—' }}</span>
              <div class="gb-info">
                <span class="gb-title">{{ grade?.ok ? '当前听歌等级' : '听歌等级暂时没取到' }}</span>
                <span v-if="grade?.p_current_point !== null && grade?.p_current_point !== undefined" class="gb-points">
                  成长值 {{ grade.p_current_point }}
                  <template v-if="grade?.p_next_grade_point"> / {{ grade.p_next_grade_point }}</template>
                </span>
              </div>
            </div>
            <div v-if="gradeProgress !== null" class="gb-bar" :title="`成长进度 ${gradeProgress}%`">
              <span :style="{ width: gradeProgress + '%' }" />
            </div>
            <p v-if="gradeRemain" class="gb-note">{{ gradeRemain }}</p>
          </div>
          <dl v-if="infoRows.length" class="info-list">
            <div v-for="row in infoRows" :key="row.label" class="info-row">
              <dt>{{ row.label }}</dt>
              <dd class="selectable">{{ row.value }}</dd>
            </div>
          </dl>
        </section>
      </div>

      <!-- 勋章墙 -->
      <section class="pf-card">
        <header class="pf-card-head">
          <h3><Award :size="16" /> 我的勋章</h3>
          <span class="pf-card-sub">
            共 {{ medals.total || medals.received || 0 }} 枚<template v-if="medals.received"> · 已加载 {{ medals.received }} 枚</template>
          </span>
        </header>
        <div v-if="medals.list.length" class="medal-grid">
          <div v-for="m in medals.list" :key="m.id || m.name" class="medal-item" :title="m.desc || m.name">
            <span class="medal-icon">
              <CoverImage :src="m.icon" :alt="m.name" rounded="full" :icon-size="22" />
              <em v-if="m.isNew" class="medal-new">NEW</em>
            </span>
            <span class="medal-name truncate">{{ m.name }}</span>
            <span v-if="m.levelAlias" class="medal-level truncate">{{ m.levelAlias }}</span>
            <span v-else-if="m.desc" class="medal-desc truncate">{{ m.desc }}</span>
            <span v-if="m.expire" class="medal-expire truncate">至 {{ m.expire }}</span>
          </div>
        </div>
        <div v-else class="medal-empty">
          <span class="me-icon"><Award :size="22" /></span>
          <template v-if="(medals.total || 0) > 0">
            <strong>账号共有 {{ medals.total }} 枚勋章</strong>
            <p>勋章明细接口这次没有返回具体列表（有些勋章需要到酷狗概念版里点亮或查看后才会下发数据）。数字总数已经同步过来了，点右上角「刷新资料」可以再试。</p>
          </template>
          <template v-else>
            <strong>还没有勋章</strong>
            <p>在酷狗概念版里多听歌、签到、参与活动就能点亮勋章，点亮后会出现在这里。</p>
          </template>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.profile-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

/* Hero */
.pf-hero {
  position: relative;
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: var(--surface);
  overflow: hidden;
  box-shadow: var(--shadow-sm);
}
.pf-hero-bg {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;
  opacity: 0.14;
  filter: saturate(1.05);
  pointer-events: none;
}
:root[data-theme='dark'] .pf-hero-bg {
  opacity: 0.22;
}
.pf-hero-main {
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 22px 24px 18px;
}
.pf-avatar {
  width: 76px;
  height: 76px;
  border-radius: 50%;
  overflow: hidden;
  flex: none;
  box-shadow: var(--cover-shadow);
  background: var(--surface-3);
}
.pf-identity {
  flex: 1;
  min-width: 0;
}
.pf-name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.pf-name {
  margin: 0;
  font-size: 22px;
  font-weight: 680;
  letter-spacing: -0.01em;
  line-height: 1.3;
  color: var(--text);
}
.pf-vip-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 5px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--text-3);
  background: var(--surface-3);
  flex: none;
}
.pf-vip-chip.on {
  color: #4a3000;
  background: linear-gradient(135deg, #ffe9b0, #f4c150);
  box-shadow: 0 2px 8px -3px rgba(214, 156, 26, 0.55);
}
.pf-level {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 7px;
  border-radius: 5px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--accent-text);
  background: var(--accent-soft);
  flex: none;
}
.pf-vip-lv {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-2);
  flex: none;
}
.pf-sign {
  margin: 5px 0 0;
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.55;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.pf-sub-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-3);
}
.pf-sub-row .dot {
  opacity: 0.6;
}
.pf-hero-actions {
  flex: none;
  align-self: flex-start;
}
.pf-vip-panel {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 0 14px 14px;
  padding: 14px 16px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  background: var(--surface-2);
}
.pf-vip-panel.active {
  border-color: rgba(224, 170, 52, 0.42);
  background: linear-gradient(100deg, rgba(255, 232, 173, 0.34), rgba(255, 255, 255, 0) 58%), var(--surface-2);
}
:root[data-theme='dark'] .pf-vip-panel.active {
  background: linear-gradient(100deg, rgba(224, 170, 52, 0.16), rgba(255, 255, 255, 0) 58%), var(--surface-2);
}
.vp-left {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.vp-kicker {
  font-size: 11px;
  color: var(--text-3);
  letter-spacing: 0.03em;
}
.vp-label {
  font-size: 17px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: 0.005em;
}
.pf-vip-panel.active .vp-label {
  color: #9b6a08;
}
:root[data-theme='dark'] .pf-vip-panel.active .vp-label {
  color: #ffd47a;
}
.vp-sub {
  font-size: 12px;
  color: var(--text-2);
}
.vp-right {
  display: flex;
  align-items: center;
  gap: 22px;
  flex: none;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.vp-metric {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.vp-metric em {
  font-style: normal;
  font-size: 11px;
  color: var(--text-3);
}
.vp-metric b {
  font-size: 13.5px;
  font-weight: 650;
  color: var(--text);
}
.vp-claim {
  flex: none;
}

/* Stats */
.pf-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.stat-card {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 14px 15px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border);
  background: var(--surface);
  text-align: left;
  min-width: 0;
  transition: border-color 0.13s var(--ease), background-color 0.13s var(--ease);
}
.stat-card.as-btn:hover {
  border-color: var(--border-strong, var(--border));
  background: var(--surface-hover);
}
.stat-icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.stat-icon.blue {
  color: var(--accent-text);
  background: var(--accent-soft);
}
.stat-icon.green {
  color: #1c8c5a;
  background: rgba(35, 170, 110, 0.12);
}
:root[data-theme='dark'] .stat-icon.green {
  color: #63d7a3;
}
.stat-icon.violet {
  color: #7b5cd6;
  background: rgba(123, 92, 214, 0.12);
}
:root[data-theme='dark'] .stat-icon.violet {
  color: #b29aff;
}
.stat-icon.amber {
  color: #b07a12;
  background: rgba(224, 170, 52, 0.16);
}
:root[data-theme='dark'] .stat-icon.amber {
  color: #f2c76a;
}
.stat-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.stat-label {
  font-size: 11.5px;
  color: var(--text-3);
}
.stat-value {
  font-size: 17px;
  font-weight: 680;
  color: var(--text);
  line-height: 1.35;
  letter-spacing: -0.005em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stat-value em {
  font-style: normal;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-2);
}
.stat-note {
  font-size: 11.5px;
  color: var(--text-3);
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Cards */
.pf-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: 14px;
  align-items: stretch;
}
.pf-card {
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: var(--surface);
  padding: 18px 20px 20px;
  min-width: 0;
}
.pf-card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 13px;
}
.pf-card-head h3 {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: 15px;
  font-weight: 650;
  color: var(--text);
}
.pf-card-head h3 svg {
  color: var(--accent-text);
}
.pf-card-sub {
  font-size: 11.5px;
  color: var(--text-3);
  flex: none;
}
.vip-detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.vip-detail {
  padding: 12px 13px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-soft);
  background: var(--surface-2);
  min-width: 0;
}
.vip-detail.on {
  border-color: rgba(224, 170, 52, 0.42);
  background: linear-gradient(160deg, rgba(255, 232, 173, 0.22), rgba(255, 255, 255, 0) 64%), var(--surface-2);
}
:root[data-theme='dark'] .vip-detail.on {
  background: linear-gradient(160deg, rgba(224, 170, 52, 0.12), rgba(255, 255, 255, 0) 64%), var(--surface-2);
}
.vd-top {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.vd-name {
  font-size: 13px;
  font-weight: 650;
  color: var(--text);
}
.vd-tag {
  height: 19px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 650;
  color: var(--text-3);
  background: var(--surface-3);
}
.vd-tag.on {
  color: var(--accent-text);
  background: var(--accent-soft);
}
.vd-tag.gold {
  color: #6e4900;
  background: linear-gradient(135deg, #ffe9b0, #f4c150);
}
:root[data-theme='dark'] .vd-tag.gold {
  color: #2b1c00;
}
.vd-line {
  margin: 3px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-2);
}
.vd-line.muted {
  color: var(--text-3);
}
.pf-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 11px 0 0;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--text-3);
}
.pf-note svg {
  flex: none;
  margin-top: 2px;
}

/* Grade */
.grade-box {
  padding: 12px 13px;
  border-radius: var(--radius-lg);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
}
.gb-head {
  display: flex;
  align-items: center;
  gap: 11px;
}
.gb-lv {
  font-size: 24px;
  font-weight: 720;
  letter-spacing: -0.02em;
  color: var(--accent-text);
  line-height: 1;
  flex: none;
}
.gb-info {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.gb-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
}
.gb-points {
  font-size: 11.5px;
  color: var(--text-3);
}
.gb-bar {
  height: 6px;
  margin-top: 10px;
  border-radius: 99px;
  background: var(--surface-3);
  overflow: hidden;
}
.gb-bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 0.25s var(--ease);
}
.gb-note {
  margin: 7px 0 0;
  font-size: 11.5px;
  color: var(--text-3);
}
.info-list {
  margin: 12px 0 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}
.info-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px solid var(--border-soft);
  font-size: 12.5px;
}
.info-row dt {
  color: var(--text-3);
  flex: none;
}
.info-row dd {
  margin: 0;
  color: var(--text);
  font-weight: 500;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Medals */
.medal-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 12px;
}
.medal-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 13px 8px 11px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-soft);
  background: var(--surface-2);
  text-align: center;
  min-width: 0;
  transition: border-color 0.13s var(--ease), transform 0.13s var(--ease);
}
.medal-item:hover {
  border-color: var(--border-strong, var(--border));
  transform: translateY(-1px);
}
.medal-icon {
  position: relative;
  width: 54px;
  height: 54px;
  border-radius: 50%;
  overflow: visible;
  flex: none;
}
.medal-icon :deep(.cover) {
  border-radius: 50%;
  box-shadow: var(--shadow-sm);
}
.medal-new {
  position: absolute;
  top: -3px;
  right: -10px;
  height: 15px;
  padding: 0 4px;
  border-radius: 4px;
  font-style: normal;
  font-size: 8.5px;
  font-weight: 700;
  line-height: 15px;
  letter-spacing: 0.02em;
  color: #fff;
  background: #ff4d6a;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
}
.medal-name {
  width: 100%;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
}
.medal-level {
  width: 100%;
  font-size: 10.5px;
  color: var(--accent-text);
}
.medal-desc {
  width: 100%;
  font-size: 10.5px;
  color: var(--text-3);
}
.medal-expire {
  width: 100%;
  font-size: 10px;
  color: var(--text-3);
  opacity: 0.85;
}
.medal-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 4px;
  padding: 26px 16px 22px;
  border-radius: var(--radius-lg);
  border: 1px dashed var(--border);
  background: var(--surface-2);
}
.me-icon {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-3);
  background: var(--surface-3);
  margin-bottom: 4px;
}
.medal-empty strong {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text);
}
.medal-empty p {
  margin: 0;
  max-width: 460px;
  font-size: 12px;
  line-height: 1.65;
  color: var(--text-3);
}

/* Skeleton */
.sk-hero {
  height: 214px;
  border-radius: var(--radius-xl);
}
.sk-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.sk-stat {
  height: 82px;
  border-radius: var(--radius-lg);
}
.sk-block {
  height: 240px;
  border-radius: var(--radius-xl);
}

@media (max-width: 1180px) {
  .pf-vip-panel {
    flex-direction: column;
    align-items: flex-start;
  }
  .vp-right {
    justify-content: flex-start;
  }
  .pf-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .pf-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 760px) {
  .pf-hero-main {
    flex-wrap: wrap;
    padding: 18px;
  }
  .pf-hero-actions {
    width: 100%;
  }
  .vip-detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .info-list {
    grid-template-columns: minmax(0, 1fr);
  }
  .pf-stats {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>