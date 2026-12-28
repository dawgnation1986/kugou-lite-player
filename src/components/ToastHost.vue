<script setup lang="ts">
import { CheckCircle2, Info, TriangleAlert, XCircle } from 'lucide-vue-next'
import { useUiStore } from '@/stores/ui'

defineProps<{ raised?: boolean }>()
const ui = useUiStore()

const icons = {
  success: CheckCircle2,
  info: Info,
  warning: TriangleAlert,
  error: XCircle,
}
</script>

<template>
  <Teleport to="body">
    <div class="toast-host" :class="{ raised }" aria-live="polite">
      <TransitionGroup name="toast">
        <button v-for="t in ui.toasts" :key="t.id" class="toast" :class="t.type" type="button" @click="ui.dismissToast(t.id)">
          <component :is="icons[t.type]" :size="16" :stroke-width="2" class="toast-icon" />
          <span class="toast-text">{{ t.message }}</span>
        </button>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-host {
  position: fixed;
  left: 50%;
  bottom: 26px;
  transform: translateX(-50%);
  z-index: 2000;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  width: min(92vw, 520px);
}
.toast-host.raised {
  bottom: calc(var(--player-h) + 18px);
}
.toast {
  pointer-events: auto;
  display: inline-flex;
  align-items: flex-start;
  gap: 8px;
  max-width: 100%;
  padding: 9px 14px;
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-md);
  font-size: 13px;
  line-height: 1.45;
  text-align: left;
  cursor: pointer;
}
.toast-icon {
  flex: none;
  margin-top: 1px;
  color: var(--accent-text);
}
.toast.success .toast-icon {
  color: var(--success);
}
.toast.warning .toast-icon {
  color: var(--warning);
}
.toast.error .toast-icon {
  color: var(--danger);
}
.toast-text {
  min-width: 0;
  word-break: break-word;
}
.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s var(--ease), transform 0.2s var(--ease);
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>