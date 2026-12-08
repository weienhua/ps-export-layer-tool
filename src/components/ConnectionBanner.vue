<template>
  <div v-if="visible" class="conn-banner" :class="tone">
    <div class="conn-text">
      <div class="conn-title">{{ title }}</div>
      <div class="conn-message">{{ state.message }}</div>
      <div v-if="status === 'uncontrolled'" class="conn-message">请先保存文档并关闭 PhotoCraft，再通过面板启动。</div>
    </div>
    <div class="conn-actions">
      <button v-if="status === 'not-installed'" class="btn btn-sm btn-primary" :disabled="busy" @click="$emit('select-program')">选择 PhotoCraft 程序…</button>
      <button v-if="canLaunch" class="btn btn-sm btn-primary" :disabled="busy" @click="$emit('launch')">
        {{ busy ? "启动中…" : "启动 PhotoCraft" }}
      </button>
      <button v-if="canRetry" class="btn btn-sm" :disabled="busy" @click="$emit('retry')">重试</button>
      <button v-if="canSettings" class="btn btn-sm" @click="$emit('settings')">设置</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  state: any;
  busy: boolean;
}>();

defineEmits<{
  (e: "select-program"): void;
  (e: "launch"): void;
  (e: "retry"): void;
  (e: "settings"): void;
}>();

const status = computed(() => (props.state && props.state.status) || "disconnected");
const visible = computed(() => status.value !== "connected");
const canLaunch = computed(() => status.value === "not-running");
const canRetry = computed(() => status.value === "uncontrolled" || status.value === "error" || status.value === "disconnected");
const canSettings = computed(() => status.value === "uncontrolled" || status.value === "not-installed");

const tone = computed(() => {
  if (status.value === "uncontrolled" || status.value === "not-running") return "warn";
  if (status.value === "error" || status.value === "not-installed") return "error";
  return "info";
});

const title = computed(() => {
  if (status.value === "not-running") return "PhotoCraft 未运行";
  if (status.value === "uncontrolled") return "PhotoCraft 正在运行，但尚未受控";
  if (status.value === "not-installed") return "未找到 PhotoCraft";
  if (status.value === "connecting") return "正在连接 PhotoCraft";
  if (status.value === "error") return "连接失败";
  return "等待 PhotoCraft";
});
</script>

<style scoped>
.conn-banner {
  display: flex;
  align-items: center;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-input);
}

.conn-banner.warn { border-color: rgba(240, 162, 58, 0.55); }
.conn-banner.error { border-color: rgba(255, 107, 107, 0.55); }

.conn-text { flex: 1; min-width: 0; }
.conn-title { font-size: 12px; font-weight: 600; color: var(--text-main); }
.conn-message { margin-top: 3px; font-size: 11px; line-height: 1.5; color: var(--text-muted); }

.conn-actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  margin-left: 10px;
}

.conn-actions .btn + .btn { margin-top: 5px; }
</style>
