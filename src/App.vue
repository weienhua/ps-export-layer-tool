<template>
  <div ref="containerRef" class="container" :class="{ 'photocraft-app': isPhotocraft }" @click="handleContainerClick">
    <div v-if="isPhotocraft" ref="pcTopRef" class="pc-top">
      <TitleBar
        :state="hostState"
        :pinned="pinned"
        @settings="settingsOpen = true"
        @toggle-pin="togglePin"
      />
      <ConnectionBanner
        :state="hostState"
        :busy="launching"
        @launch="launchPhotocraft"
        @retry="retryConnect"
        @settings="settingsOpen = true"
      />
    </div>

    <div class="app-body">
      <div class="header card">
        <h1 v-if="!isPhotocraft">PS 图层导出工具</h1>
        <DocInfo />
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
    </div>

    <SettingsDrawer
      v-if="isPhotocraft"
      :open="settingsOpen"
      :state="hostState"
      :mode="windowMode"
      :pinned="pinned"
      :paths="hostPaths"
      @close="settingsOpen = false"
      @retry="retryConnect"
      @launch="launchPhotocraft"
      @mode="setWindowMode"
      @toggle-pin="togglePin"
      @import-presets="importPresets"
      @export-presets="exportPresets"
    />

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
import TitleBar from "./components/TitleBar.vue";
import ConnectionBanner from "./components/ConnectionBanner.vue";
import SettingsDrawer from "./components/SettingsDrawer.vue";
import { isPhotocraftHost } from "./bridge";
import { getSetting, setSetting } from "./composables/settings";
import { useExportPreset } from "./composables/useExportPreset";

const isPhotocraft = isPhotocraftHost();
const host = (window as any).__PHOTOCRAFT_HOST__;
const hostPaths = (window as any).__PHOTOCRAFT_PATHS__ || null;

// 状态管理
const statusMsg = ref("就绪");
const statusError = ref(false);
const activeTab = ref(getSetting("activeTab", "batch"));
const hostState = ref<any>({ status: "disconnected", message: "正在检测 PhotoCraft…" });
const settingsOpen = ref(false);
const launching = ref(false);
const pinned = ref(getSetting("photocraftPinned", true));
const windowMode = ref(getSetting("photocraftWindowMode", "dock"));

watch(activeTab, function (val) { setSetting("activeTab", val); });

// 响应式紧凑模式（容器宽度 < 360px 时启用简写标签）
const containerRef = ref<HTMLElement | null>(null);
const pcTopRef = ref<HTMLElement | null>(null);
const uiCompact = ref(false);
let compactObserver: ResizeObserver | null = null;
let topObserver: ResizeObserver | null = null;
provide("uiCompact", computed(() => uiCompact.value));

// Toast provider
const toastRef = ref<InstanceType<typeof Toast>>();
provide("showToast", (msg: string, isError = false) => {
  toastRef.value?.showToast(msg, isError);
});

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

function showToast(msg: string, isError = false) {
  toastRef.value?.showToast(msg, isError);
}

function applyTheme(state: any) {
  if (!isPhotocraft) return;
  const dark = state && state.themeDark === false ? false : true;
  if (dark) document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", "light");
}

async function refreshState() {
  if (!host) return;
  try {
    hostState.value = await host.getState();
    applyTheme(hostState.value);
  } catch (e: any) {
    hostState.value = { status: "error", message: String(e && e.message ? e.message : e) };
  }
}

async function retryConnect() {
  if (!host) return;
  try {
    hostState.value = await host.connect();
    applyTheme(hostState.value);
  } catch (e: any) {
    hostState.value = { status: "error", message: String(e && e.message ? e.message : e) };
  }
}

async function launchPhotocraft() {
  if (!host || launching.value) return;
  launching.value = true;
  try {
    hostState.value = await host.launch();
    applyTheme(hostState.value);
    if (hostState.value.status === "connected") showToast("PhotoCraft 已连接");
    else showToast(hostState.value.message || "启动失败", true);
  } catch (e: any) {
    showToast(String(e && e.message ? e.message : e), true);
  } finally {
    launching.value = false;
  }
}

function togglePin() {
  pinned.value = !pinned.value;
  setSetting("photocraftPinned", pinned.value);
  if (host) host.setAlwaysOnTop(pinned.value);
}

function setWindowMode(mode: string) {
  windowMode.value = mode;
  setSetting("photocraftWindowMode", mode);
  if (host) host.setWindowMode(mode);
}

async function importPresets() {
  const result = await useExportPreset().importFromCep();
  if (result.success) showToast("已导入 " + (result.imported || 0) + " 个预设");
  else if (result.error !== "用户取消") showToast(result.error || "导入失败", true);
}

async function exportPresets() {
  const result = await useExportPreset().exportToFile();
  if (result.success) showToast("预设已导出");
  else if (result.error !== "用户取消") showToast(result.error || "导出失败", true);
}

onMounted(async () => {
  if (containerRef.value) {
    compactObserver = new ResizeObserver(function () {
      uiCompact.value = (containerRef.value as HTMLElement).clientWidth < 360;
    });
    compactObserver.observe(containerRef.value);
    uiCompact.value = containerRef.value.clientWidth < 360;
  }

  if (isPhotocraft && host) {
    document.documentElement.classList.add("photocraft-shell");
    if (pcTopRef.value) {
      topObserver = new ResizeObserver(function () {
        const h = pcTopRef.value ? pcTopRef.value.getBoundingClientRect().height : 0;
        document.documentElement.style.setProperty("--pc-top-height", Math.ceil(h) + "px");
      });
      topObserver.observe(pcTopRef.value);
    }
    const platform = (window as any).__PHOTOCRAFT_PLATFORM__;
    if (platform) document.documentElement.setAttribute("data-platform", platform);
    host.onState(function (state: any) {
      hostState.value = state;
      applyTheme(state);
    });
    host.setAlwaysOnTop(pinned.value);
    host.setWindowMode(windowMode.value);
    await useExportPreset().load();
    await refreshState();
    // 自动尝试连接已发布/已保存的连接；未运行只显示启动按钮
    if (hostState.value.status !== "connected" && hostState.value.status !== "connecting") {
      await retryConnect();
    }
  }
});

onUnmounted(() => {
  if (compactObserver) { compactObserver.disconnect(); compactObserver = null; }
  if (topObserver) { topObserver.disconnect(); topObserver = null; }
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

.app-body > * + * {
  margin-top: 10px;
}
</style>
