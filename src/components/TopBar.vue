<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeft, ChevronRight, LogIn, Search, X } from 'lucide-vue-next'
import { greetingByHour } from '@/utils/format'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const router = useRouter()
const user = useUserStore()

const keyword = ref('')
const greet = greetingByHour()

watch(
  () => route.query.q,
  (q) => {
    if (route.name === 'search') keyword.value = typeof q === 'string' ? q : ''
  },
  { immediate: true }
)

function submit() {
  const q = keyword.value.trim()
  if (!q) return
  router.push({ name: 'search', query: { q, type: 'song' } })
}

function clear() {
  keyword.value = ''
  document.getElementById('global-search')?.focus()
}

onMounted(() => {
  if (route.name !== 'search') keyword.value = ''
})
</script>

<template>
  <header class="topbar">
    <div class="history-btns">
      <button class="icon-btn" type="button" title="后退" @click="router.back()">
        <ChevronLeft :size="19" />
      </button>
      <button class="icon-btn" type="button" title="前进" @click="router.forward()">
        <ChevronRight :size="19" />
      </button>
    </div>

    <form class="search-box" role="search" @submit.prevent="submit">
      <Search :size="16" class="search-icon" />
      <input
        id="global-search"
        v-model="keyword"
        type="text"
        placeholder="搜索歌曲、歌手或歌单"
        autocomplete="off"
        spellcheck="false"
        aria-label="搜索"
      />
      <button v-if="keyword" class="search-clear" type="button" title="清空" @click="clear">
        <X :size="14" />
      </button>
      <kbd v-else class="search-kbd">Ctrl K</kbd>
    </form>

    <div class="topbar-right">
      <RouterLink
        v-if="!user.loggedIn"
        class="btn btn-primary btn-sm"
        :to="{ name: 'login', query: { redirect: route.fullPath } }"
      >
        <LogIn :size="14" />
        登录
      </RouterLink>
      <span v-else class="greet truncate" :title="user.user?.nickname">
        {{ greet }}，{{ user.user?.nickname || '酷狗用户' }}
      </span>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  height: var(--topbar-h);
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 22px 0 16px;
  background: var(--topbar-bg);
  border-bottom: 1px solid var(--border);
  user-select: none;
}
.history-btns {
  display: flex;
  gap: 2px;
  flex: none;
}
.search-box {
  position: relative;
  display: flex;
  align-items: center;
  width: min(420px, 46vw);
  height: 34px;
  margin-left: 4px;
  padding: 0 8px 0 11px;
  gap: 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  transition: border-color 0.13s var(--ease), box-shadow 0.13s var(--ease), background-color 0.13s var(--ease);
}
.search-box:hover {
  border-color: var(--border-strong);
}
.search-box:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
  background: var(--surface);
}
.search-icon {
  color: var(--text-3);
  flex: none;
}
.search-box:focus-within .search-icon {
  color: var(--accent-text);
}
.search-box input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text);
  font-size: 13.5px;
  font-family: inherit;
}
.search-box input::placeholder {
  color: var(--text-3);
}
.search-clear {
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: var(--text-3);
  flex: none;
}
.search-clear:hover {
  background: var(--surface-3);
  color: var(--text);
}
.search-kbd {
  flex: none;
  height: 20px;
  padding: 0 6px;
  display: inline-flex;
  align-items: center;
  font-family: inherit;
  font-size: 10.5px;
  color: var(--text-3);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-bottom-width: 2px;
  border-radius: 4px;
  letter-spacing: 0.02em;
}
.topbar-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.greet {
  font-size: 13px;
  color: var(--text-2);
  max-width: 220px;
}
</style>