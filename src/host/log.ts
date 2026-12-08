/**
 * 面板通信日志（CEP 与 PhotoCraft 共用）
 */

export type LogCallback = (type: "send" | "receive" | "error", data: any) => void;

let logCallback: LogCallback | null = null;

export function setLogCallback(callback: LogCallback | null): void {
  logCallback = callback;
}

export function logComm(type: "send" | "receive" | "error", data: any): void {
  if (logCallback) {
    try {
      logCallback(type, data);
    } catch (e) {
      /* 日志失败不影响业务 */
    }
  }
}
