<template>
  <div ref="containerRef" class="container" @click="handleContainerClick">
    <div class="header card">
      <h1>PS 图层导出工具</h1>
      <DocInfo />
      <div v-if="isPhotoCraft" class="pc-file-row">
        <button class="btn btn-sm" @click="openPsd" :disabled="opening">打开 PSD</button>
        <button class="btn btn-sm" @click="detectCurrent(false)" :disabled="detecting || opening">检测当前文档</button>
        <button class="btn btn-sm topmost-btn" :class="{ active: topmost }" @click="toggleTopmost">{{ topmost ? '取消置顶' : '置顶' }}</button>
        <label class="follow-toggle"><input type="checkbox" v-model="followCurrent" />跟随</label>
        <span class="pc-file-hint">{{ pcHint }}</span>
      </div>
    </div>

    <TabBar v-model="activeTab" />

    <!-- 文字导出 Tab -->
    <BatchExportTab v-if="activeTab === 'batch'" />

    <!-- 统一导出 Tab -->
    <LayersExportTab v-else-if="activeTab === 'layers'" />

    <!-- 自由导出 Tab -->
    <FreeExportTab v-else-if="activeTab === 'free'" />

    <StatusBar :message="statusMsg" :isError="statusError" />
    <DebugPanel />
    <Toast ref="toastRef" />
  </div>
</template>

<script setup lang="ts">
import { ref, provide, computed, watch, onMounted, onUnmounted } from "vue";
import DocInfo from "./components/DocInfo.vue";
import StatusBar from "./components/StatusBar.vue";
import DebugPanel from "./components/DebugPanel.vue";
import Toast from "./components/Toast.vue";
import TabBar from "./components/TabBar.vue";
import BatchExportTab from "./components/BatchExportTab.vue";
import LayersExportTab from "./components/LayersExportTab.vue";
import FreeExportTab from "./components/FreeExportTab.vue";

// 状态管理
const statusMsg = ref("就绪");
const statusError = ref(false);
import { getSetting, setSetting } from "./composables/settings";

const activeTab = ref(getSetting("activeTab", "batch"));

const isPhotoCraft = typeof window !== "undefined" && (!!(window as any).photocraftHost || !!(window as any).__pcHttpHost);
const opening = ref(false);
const detecting = ref(false);
const autoDetectTried = ref(false);
const followCurrent = ref(getSetting("followCurrent", true));
const topmost = ref(false);
const pcHint = ref("在 PhotoCraft 伴生面板中打开一个 PSD 开始");
let lastFollowPath = "";
let followTimer: number | null = null;
watch(followCurrent, function (val) { setSetting("followCurrent", val); });

async function openPsd() {
  if (opening.value) return;
  opening.value = true;
  try {
    var host = (window as any).photocraftHost || (window as any).__pcHttpHost;
    var res;
    if ((window as any).photocraftHost) {
      res = await host.openFile();
    } else {
      var filePath = window.prompt("输入 PSD 文件完整路径", "");
      if (!filePath) return;
      res = await host.openFile(filePath.trim());
    }
    if (res && res.success) {
      pcHint.value = "已打开: " + (res.data && res.data.path ? res.data.path : "");
      statusMsg.value = "文档已打开";
      statusError.value = false;
      followCurrent.value = false;
    } else if (res && res.error && res.error !== "取消") {
      pcHint.value = res.error;
      statusMsg.value = res.error;
      statusError.value = true;
    }
  } catch (e) {
    pcHint.value = String(e);
  } finally {
    opening.value = false;
  }
}

async function toggleTopmost() {
  var host = (window as any).photocraftHost || (window as any).__pcHttpHost;
  if (!host) return;
  var next = !topmost.value;
  try {
    var res;
    if (typeof host.setAlwaysOnTop === "function") res = await host.setAlwaysOnTop(next);
    else res = await host.invoke("setAlwaysOnTop", [next]);
    if (res && res.success) {
      topmost.value = next;
      pcHint.value = next ? "窗口已置顶" : "已取消置顶";
      statusError.value = false;
    } else {
      pcHint.value = (res && res.error) || "置顶失败";
      statusError.value = true;
    }
  } catch (e) {
    pcHint.value = String(e);
    statusError.value = true;
  }
}

async function followLoop() {
  if (!isPhotoCraft || !followCurrent.value) {
    followTimer = window.setTimeout(followLoop, 3000);
    return;
  }
  var host = (window as any).photocraftHost || (window as any).__pcHttpHost;
  try {
    var res = await host.invoke("detectPhotoCraftDocument", []);
    if (res && res.success && res.data && res.data.connected) {
      var doc = res.data;
      var key = doc.path || doc.name || "";
      if (key && key !== lastFollowPath) {
        lastFollowPath = key;
        pcHint.value = "已跟随当前文档（内置导出）: " + (doc.name || "");
        statusMsg.value = "已跟随 PhotoCraft 当前文档";
        statusError.value = false;
      }
    }
  } catch (e) { /* ignore */ }
  followTimer = window.setTimeout(followLoop, 3000);
}

async function detectCurrent(silent: boolean) {  if (!isPhotoCraft || detecting.value) return;
  var host = (window as any).photocraftHost || (window as any).__pcHttpHost;
  detecting.value = true;
  try {
    var res = await host.invoke("detectPhotoCraftDocument", []);
    if (res && res.success && res.data && res.data.connected) {
      var doc = res.data;
      pcHint.value = "已连接当前文档（内置导出）: " + (doc.name || "") + (doc.saved ? "" : "（未保存）");
      statusMsg.value = "已连接 PhotoCraft 当前文档";
      statusError.value = false;
      lastFollowPath = doc.path || doc.name || "";
    } else if (!silent) {
      pcHint.value = (res && res.error) || "未检测到 PhotoCraft 控制通道";
      statusMsg.value = pcHint.value;
      statusError.value = true;
    }
  } catch (e) {
    if (!silent) pcHint.value = String(e);
  } finally {
    detecting.value = false;
  }
}

watch(activeTab, function (val) { setSetting("activeTab", val); });

// 响应式紧凑模式（容器宽度 < 360px 时启用简写标签）
const containerRef = ref<HTMLElement | null>(null);
const uiCompact = ref(false);
let compactObserver: ResizeObserver | null = null;
provide("uiCompact", computed(() => uiCompact.value));

function handleStatus(msg: string, isError = false) {
  statusMsg.value = msg;
  statusError.value = isError;
}

function handleContainerClick(e: MouseEvent) {
  const target = e.target as HTMLElement;
  if (target.tagName === "BUTTON" || target.closest("button")) {
    const btn = target.tagName === "BUTTON" ? target : target.closest("button");
    (btn as HTMLElement)?.blur();
  }
}

// Toast provider
const toastRef = ref<InstanceType<typeof Toast>>();
provide("showToast", (msg: string, isError = false) => {
  toastRef.value?.showToast(msg, isError);
});

onMounted(() => {
  if (containerRef.value) {
    compactObserver = new ResizeObserver(function () {
      uiCompact.value = (containerRef.value as HTMLElement).clientWidth < 360;
    });
    compactObserver.observe(containerRef.value);
    uiCompact.value = containerRef.value.clientWidth < 360;
  }
});

onMounted(function () {
  if (isPhotoCraft && !autoDetectTried.value) {
    autoDetectTried.value = true;
    setTimeout(function () { detectCurrent(true); }, 800);
    followTimer = window.setTimeout(followLoop, 3000);
  }
});

onUnmounted(() => {
  if (compactObserver) { compactObserver.disconnect(); compactObserver = null; }
  if (followTimer) { clearTimeout(followTimer); followTimer = null; }
});
</script>

<style scoped>
.header {
  margin-bottom: 0;
}

.header h1 {
  font-size: 15px;
  font-weight: 600;
  color: #fff;
  letter-spacing: 0.2px;
}

.pc-file-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 8px;
}
.pc-file-row > * + * { margin-left: 8px; }
.pc-file-row .btn { margin-top: 4px; }
.topmost-btn.active {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}
.follow-toggle {
  display: inline-flex;
  align-items: center;
  margin-top: 4px;
  font-size: 10px;
  color: var(--text-muted);
  white-space: nowrap;
  cursor: pointer;
}
.follow-toggle input { margin-right: 4px; }
.pc-file-hint {
  flex: 1;
  min-width: 120px;
  margin-top: 4px;
  font-size: 10px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

</style>
