export const DEFAULT_WINDOW_WIDTH = 368;
export const MIN_WINDOW_WIDTH = 75;
export const MIN_WINDOW_HEIGHT = 75;

export interface WindowBounds { x: number; y: number; width: number; height: number; }

/** Restore on a remaining monitor; never leave the title bar off-screen. */
export function restoreWindowBounds(saved: unknown, areas: WindowBounds[]): WindowBounds {
  const primary = areas[0];
  const b = saved as WindowBounds;
  const valid = b && [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width > 0 && b.height > 0;
  if (!valid) {
    const width = Math.min(DEFAULT_WINDOW_WIDTH, primary.width);
    return { x: primary.x + primary.width - width, y: primary.y, width, height: primary.height };
  }
  let area = primary;
  let bestOverlap = 0;
  for (const candidate of areas) {
    const overlap = Math.max(0, Math.min(b.x + b.width, candidate.x + candidate.width) - Math.max(b.x, candidate.x))
      * Math.max(0, Math.min(b.y + b.height, candidate.y + candidate.height) - Math.max(b.y, candidate.y));
    if (overlap > bestOverlap) { bestOverlap = overlap; area = candidate; }
  }
  const width = Math.round(Math.min(area.width, Math.max(MIN_WINDOW_WIDTH, b.width)));
  const height = Math.round(Math.min(area.height, Math.max(MIN_WINDOW_HEIGHT, b.height)));
  return {
    x: Math.round(Math.min(area.x + area.width - width, Math.max(area.x, b.x))),
    y: Math.round(Math.min(area.y + area.height - height, Math.max(area.y, b.y))),
    width, height,
  };
}
