/**
 * bridge.ts - 面板与宿主通信的统一入口
 *
 * - CEP：CepHostBridge → CSInterface.evalScript → $.HostScript
 * - PhotoCraft：PhotocraftHostBridge → window.__PHOTOCRAFT_HOST__.invoke → 主进程
 *
 * 组件统一从本文件导入 psBridge，不直接接触 CSInterface 或 preload。
 */

import { createHostBridge } from "./host";
import type { HostBridge, PSResult } from "./host/types";

export { setLogCallback } from "./host/log";
export type { LogCallback } from "./host/log";
export type { PSResult, DocumentInfo, HostBridge, HostKind } from "./host/types";

/**
 * 当前宿主 bridge 单例
 */
export const psBridge: HostBridge = createHostBridge();

/**
 * 当前是否为 PhotoCraft 伴生面板
 */
export function isPhotocraftHost(): boolean {
  return psBridge.kind === "photocraft";
}

/**
 * 当前宿主的显示名（用于面板文案）
 */
export function hostLabel(): string {
  return psBridge.kind === "photocraft" ? "PhotoCraft" : "PS";
}

/**
 * 兼容旧类型名（部分调用方可能把它当类型使用）
 */
export type PSBridge = HostBridge;

export type { PSResult as PSResultType };
