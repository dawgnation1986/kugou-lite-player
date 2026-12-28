<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Crown, Disc3, Heart, Library, LogIn, RefreshCw, UserRound } from 'lucide-vue-next'
import CoverImage from '@/components/CoverImage.vue'
import PlaylistCard from '@/components/PlaylistCard.vue'
import { useUserStore } from '@/stores/user'
import { useUiStore } from '@/stores/ui'

const router = useRouter()
const user = useUserStore()
const ui = useUiStore()

const tab = ref<'created' | 'collected'>('created')

const created = computed(() => user.createdPlaylists)
const collected = computed(() => user.collectedPlaylists)
const currentList = computed(() => (tab.value === 'created' ? created.value : collected.value))
const loading = computed(() => user.playlistsLoading && !user.playlists.length)

const levelText = computed(() => {
  const lv = user.user?.level
  return lv ? `Lv.${lv}` : ''
})

function goLogin() {
  router.push({ name: 'login', query: { redirect: '/library' } })
}

async function refresh() {
  if (!user.loggedIn) return
  await user.loadPlaylists(true)
  ui.toast('歌单已刷新', 'success', 1600)
}

onMounted(() => {
  if (user.loggedIn) user.loadPlaylists()
})
</script>

<template>
  <div class="page library-view">
    <!-- 未登录 -->
    <div v-if="!user.loggedIn" class="guest-panel">
      <span class="state-icon"><Library :size="26" /></span>
      <h2>登录后查看你的歌单</h2>
      <p>用酷狗概念版扫码或手机号登录，就能把账号里创建和收藏的歌单、红心歌曲同步到这里，点开就能听。</p>
      <div class="guest-actions">
        <button class="btn btn-primary btn-lg" type="button" @click="goLogin">
          <LogIn :size="16" />
          去登录
        </button>
        <RouterLink to="/" class="btn btn-ghost btn-lg">先随便逛逛</RouterLink>
      </div>
    </div>

    <template v-else>
      <!-- 用户信息条 -->
      <section class="profile-card">
        <div class="pf-avatar">
          <CoverImage :src="user.user?.avatar || ''" :alt="user.user?.nickname || '头像'" rounded="full" :icon-size="26" />
        </div>
        <div class="pf-info">
          <div class="pf-name-row">
            <h1 class="pf-name truncate">{{ user.user?.nickname || '酷狗用户' }}</h1>
            <span v-if="levelText" class="chip">{{ levelText }}</span>
            <span v-if="user.user?.vipType" class="badge-vip"><Crown :size="9" />VIP</span>
          </div>
          <p class="pf-sign truncate selectable">
            {{ user.user?.signature || '这个人很低调，还没有写签名' }}
          </p>
        </div>
        <div class="pf-stats">
          <div class="pf-stat">
            <b class="tabular">{{ created.length }}</b>
            <span>自建歌单</span>
          </div>
          <div class="pf-stat">
            <b class="tabular">{{ collected.length }}</b>
            <span>收藏歌单</span>
          </div>
        </div>
      </section>

      <!-- tabs -->
      <div class="lib-tabs" role="tablist">
        <button class="lib-tab" :class="{ active: tab === 'created' }" type="button" role="tab" @click="tab = 'created'">
          <UserRound :size="15" />
          创建的歌单
          <span class="tab-count tabular">{{ created.length }}</span>
        </button>
        <button class="lib-tab" :class="{ active: tab === 'collected' }" type="button" role="tab" @click="tab = 'collected'">
          <Heart :size="15" />
          收藏的歌单
          <span class="tab-count tabular">{{ collected.length }}</span>
        </button>
        <button class="icon-btn refresh-btn" type="button" title="刷新歌单" :disabled="user.playlistsLoading" @click="refresh">
          <RefreshCw :size="16" :class="{ spin: user.playlistsLoading }" />
        </button>
      </div>

      <!-- 加载骨架 -->
      <div v-if="loading" class="pl-grid">
        <div v-for="n in 5" :key="n" class="pl-sk">
          <div class="skeleton pl-sk-cover" />
          <div class="skeleton pl-sk-line" :style="{ width: `${52 + ((n * 11) % 30)}%` }" />
          <div class="skeleton pl-sk-line sm" style="width: 36%" />
        </div>
      </div>

      <!-- 歌单网格 -->
      <div v-else-if="currentList.length" class="pl-grid">
        <PlaylistCard v-for="p in currentList" :key="`${p.listid || p.gid || p.id}`" :playlist="p" :show-author="tab === 'collected'" />
      </div>

      <div v-else class="state-box">
        <span class="state-icon">
          <Heart v-if="tab === 'collected'" :size="24" />
          <Disc3 v-else :size="24" />
        </span>
        <h3>{{ tab === 'created' ? '你还没有创建歌单' : '还没有收藏别人的歌单' }}</h3>
        <p v-if="tab === 'created'">在酷狗概念版 App 里新建一个歌单，回到这里点右上角刷新就能看到它。</p>
        <p v-else>在酷狗概念版里收藏喜欢的歌单，这里会自动同步过来。</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.guest-panel {
  max-width: 560px;
  margin: 40px auto 0;
  padding: 36px 32px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-sm);
}
.guest-panel h2 {
  margin: 4px 0 0;
  font-size: 19px;
  font-weight: 650;
}
.guest-panel p {
  margin: 8px 0 0;
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--text-2);
}
.guest-actions {
  display: flex;
  gap: 10px;
  margin-top: 20px;
}

.profile-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 22px;
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
  margin-bottom: 20px;
}
.pf-avatar {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  overflow: hidden;
  flex: none;
  box-shadow: var(--shadow-sm);
}
.pf-info {
  min-width: 0;
  flex: 1;
}
.pf-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.pf-name {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  letter-spacing: -0.01em;
  min-width: 0;
}
.badge-vip {
  gap: 2px;
  padding: 0 4px;
}
.pf-sign {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--text-3);
  max-width: 560px;
}
.pf-stats {
  display: flex;
  align-items: center;
  gap: 22px;
  flex: none;
  padding-left: 22px;
  border-left: 1px solid var(--border-soft);
}
.pf-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}
.pf-stat b {
  font-size: 19px;
  font-weight: 650;
  line-height: 1.2;
}
.pf-stat span {
  font-size: 11.5px;
  color: var(--text-3);
}

.lib-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--border-soft);
  margin-bottom: 18px;
}
.lib-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 14px;
  margin-bottom: -1px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-2);
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  transition: color 0.13s var(--ease), background-color 0.13s var(--ease);
}
.lib-tab:hover {
  color: var(--text);
  background: var(--surface-hover);
}
.lib-tab.active {
  color: var(--accent-text);
  font-weight: 600;
}
.lib-tab.active::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--accent);
}
.tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 18px;
  padding: 0 5px;
  border-radius: 99px;
  font-size: 11px;
  font-weight: 500;
  color: var(--text-2);
  background: var(--surface-3);
}
.lib-tab.active .tab-count {
  color: var(--accent-text);
  background: var(--accent-soft);
}
.refresh-btn {
  margin-left: auto;
}

.pl-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 20px;
}
.pl-sk {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.pl-sk-cover {
  width: 100%;
  aspect-ratio: 1 / 1;
  border-radius: var(--radius-lg);
}
.pl-sk-line {
  height: 13px;
  border-radius: 3px;
}
.pl-sk-line.sm {
  height: 10px;
}
@media (max-width: 1280px) {
  .pl-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@media (max-width: 900px) {
  .pl-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .profile-card {
    flex-wrap: wrap;
  }
  .pf-stats {
    width: 100%;
    padding-left: 0;
    padding-top: 12px;
    border-left: 0;
    border-top: 1px solid var(--border-soft);
    justify-content: flex-start;
  }
}
</style>