<template>
  <div v-if="open" class="settings-backdrop" @click.self="$emit('close')">
    <div class="settings-drawer">
      <div class="settings-head">
        <span>设置</span>
        <button class="btn btn-sm" @click="$emit('close')">关闭</button>
      </div>

      <div class="settings-section">
        <div class="settings-label">PhotoCraft</div>
        <div class="settings-row">
          <span class="muted">{{ state.status }}</span>
          <span class="muted">{{ state.port ? "端口 " + state.port : "" }}</span>
        </div>
        <div class="settings-hint">{{ state.message }}</div>
        <div class="settings-actions">
          <button class="btn btn-sm" @click="$emit('retry')">重新连接</button>
          <button class="btn btn-sm btn-primary" @click="$emit('launch')">启动 PhotoCraft</button>
        </div>
        <button class="btn btn-sm select-program" @click="$emit('select-program')">选择 PhotoCraft 程序…</button>
        <div v-if="state.executablePath" class="settings-path">{{ state.executablePath }}</div>
      </div>

      <div class="settings-section">
        <div class="settings-label">窗口</div>
        <div class="settings-row">
          <label class="radio"><input type="checkbox" :checked="pinned" @change="$emit('toggle-pin')" /> 置顶</label>
          <span class="muted">自动记住窗口大小和位置</span>
        </div>
      </div>

      <div class="settings-section" v-if="paths">
        <div class="settings-label">数据目录</div>
        <div class="settings-path">{{ paths.presetFile || paths.dataDir }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  open: boolean;
  state: any;
  pinned: boolean;
  paths?: any;
}>();

defineEmits<{
  (e: "close"): void;
  (e: "retry"): void;
  (e: "launch"): void;
  (e: "select-program"): void;
  (e: "toggle-pin"): void;
}>();
</script>

<style scoped>
.select-program { margin-top: 8px; }
.settings-backdrop {
  -webkit-app-region: no-drag;
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  justify-content: flex-end;
  background: rgba(0, 0, 0, 0.35);
}

.settings-drawer {
  width: 300px;
  max-width: 92vw;
  height: 100%;
  overflow-y: auto;
  padding: 14px;
  background: var(--bg-card);
  border-left: 1px solid var(--border);
  box-shadow: -8px 0 24px rgba(0, 0, 0, 0.35);
}

.settings-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
}

.settings-section {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.settings-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-secondary);
  margin-bottom: 7px;
}

.settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.settings-hint {
  font-size: 10px;
  line-height: 1.5;
  color: var(--text-muted);
}

.settings-actions {
  display: flex;
  margin-top: 8px;
}

.settings-actions .btn + .btn { margin-left: 6px; }

.muted { color: var(--text-muted); font-size: 10px; }

.radio {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  color: var(--text-secondary);
  cursor: pointer;
}

.radio input { margin-right: 4px; }

.settings-path {
  font-size: 10px;
  line-height: 1.5;
  color: var(--text-muted);
  word-break: break-all;
}
</style>
