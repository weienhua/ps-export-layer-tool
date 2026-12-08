<template>
  <div class="titlebar" :class="{ 'is-mac': isMac }">
    <div class="titlebar-drag">
      <span class="conn-dot" :class="stateClass" :title="state.message"></span>
      <span class="title">PhotoCraft 图层导出</span>
      <span class="conn-label">{{ statusLabel }}</span>
    </div>

    <div class="titlebar-actions">
      <button class="tb-btn" title="设置" @click="$emit('settings')">⚙</button>
      <button class="tb-btn pin" :class="{ active: pinned }" title="置顶" @click="$emit('toggle-pin')">📌</button>
      <button v-if="!isMac" class="tb-btn" title="最小化" @click="windowAction('minimize')">−</button>
      <button v-if="!isMac" class="tb-btn close" title="关闭" @click="windowAction('close')">×</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  state: any;
  pinned: boolean;
}>();

defineEmits<{
  (e: "settings"): void;
  (e: "toggle-pin"): void;
}>();

const isMac = computed(() => (window as any).__PHOTOCRAFT_PLATFORM__ === "darwin");

const statusLabel = computed(() => {
  const status = props.state && props.state.status;
  if (status === "connected") return "已连接";
  if (status === "connecting") return "连接中";
  if (status === "uncontrolled") return "未受控";
  if (status === "not-running") return "未运行";
  if (status === "not-installed") return "未安装";
  if (status === "error") return "出错";
  return "未连接";
});

const stateClass = computed(() => {
  const status = props.state && props.state.status;
  if (status === "connected") return "connected";
  if (status === "connecting") return "connecting";
  if (status === "uncontrolled") return "warn";
  if (status === "not-running" || status === "disconnected") return "offline";
  return "error";
});

function windowAction(action: string) {
  const host = (window as any).__PHOTOCRAFT_HOST__;
  if (!host) return;
  if (action === "minimize") host.minimize();
  if (action === "close") host.close();
}
</script>

<style scoped>
.titlebar {
  display: flex;
  align-items: center;
  height: 40px;
  min-height: 40px;
  padding: 0 4px;
  -webkit-app-region: drag;
  user-select: none;
}

.titlebar.is-mac {
  padding-left: 76px;
}


.titlebar-drag {
  display: flex;
  align-items: center;
  min-width: 0;
  flex: 1;
  height: 100%;
}

.conn-label {
  margin-left: 6px;
  padding: 1px 5px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.08);
  color: var(--text-muted);
  font-size: 9px;
  flex: none;
}

.title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-main);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.conn-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-right: 7px;
  flex: none;
  background: #7d8592;
}

.conn-dot.connected { background: var(--success); box-shadow: 0 0 6px rgba(69, 194, 124, 0.7); }
.conn-dot.connecting { background: var(--primary); }
.conn-dot.warn { background: #f0a23a; }
.conn-dot.offline { background: #7d8592; }
.conn-dot.error { background: var(--error); }

.titlebar-actions {
  display: flex;
  align-items: center;
  -webkit-app-region: no-drag;
}

.tb-btn {
  width: 26px;
  height: 26px;
  margin-left: 2px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text-secondary);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
}

.tb-btn:hover { background: rgba(255, 255, 255, 0.09); color: var(--text-main); }
.tb-btn.active { color: var(--primary); }
.tb-btn.pin { font-size: 14px; transform: rotate(-18deg); }
.tb-btn.pin.active { filter: drop-shadow(0 0 3px rgba(58, 141, 255, 0.8)); }
.tb-btn.close:hover { background: #c0392b; color: #fff; }
</style>
