export type PipPreset = 'circuit_hud' | 'circuit_only' | 'hud_bar' | 'custom_crop';

export interface NormalizedCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PixelCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface FloatingWindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_CROP_RECT: NormalizedCropRect = {
  x: 0.52,
  y: 0.36,
  width: 0.44,
  height: 0.46,
};

export const FULL_CROP_RECT: NormalizedCropRect = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
};

export const MIN_CROP_FRACTION = 0.16;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Converts arbitrary start/end drag coordinates in [0, 1] into a clamped,
 * normalized crop rectangle that enforces a minimum readable width and height.
 */
export function normalizeCropRect(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  minSize = MIN_CROP_FRACTION
): NormalizedCropRect {
  const x1 = clamp01(startX);
  const y1 = clamp01(startY);
  const x2 = clamp01(endX);
  const y2 = clamp01(endY);

  let left = Math.min(x1, x2);
  let top = Math.min(y1, y2);
  let width = Math.abs(x2 - x1);
  let height = Math.abs(y2 - y1);

  const safeMin = Math.max(0.05, Math.min(1, minSize));

  if (width < safeMin) {
    width = safeMin;
    if (left + width > 1) {
      left = Math.max(0, 1 - width);
    }
  }
  if (height < safeMin) {
    height = safeMin;
    if (top + height > 1) {
      top = Math.max(0, 1 - height);
    }
  }

  return {
    x: Number(left.toFixed(4)),
    y: Number(top.toFixed(4)),
    width: Number(Math.min(1 - left, width).toFixed(4)),
    height: Number(Math.min(1 - top, height).toFixed(4)),
  };
}

/**
 * Maps a normalized crop rect [0..1] onto exact integer source canvas pixels.
 */
export function computeSourceCropPixels(
  sourceWidth: number,
  sourceHeight: number,
  cropRect: NormalizedCropRect
): PixelCropRect {
  const safeW = Math.max(1, Math.round(sourceWidth));
  const safeH = Math.max(1, Math.round(sourceHeight));

  const clampedX = clamp01(cropRect.x);
  const clampedY = clamp01(cropRect.y);
  const clampedW = Math.max(0.05, Math.min(1 - clampedX, cropRect.width));
  const clampedH = Math.max(0.05, Math.min(1 - clampedY, cropRect.height));

  const sx = Math.max(0, Math.min(safeW - 1, Math.round(clampedX * safeW)));
  const sy = Math.max(0, Math.min(safeH - 1, Math.round(clampedY * safeH)));
  const sw = Math.max(1, Math.min(safeW - sx, Math.round(clampedW * safeW)));
  const sh = Math.max(1, Math.min(safeH - sy, Math.round(clampedH * safeH)));

  return { sx, sy, sw, sh };
}

/**
 * Computes aspect-preserving cover draw rect inside a destination box.
 */
export function computeCoverDrawRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): { dx: number; dy: number; dw: number; dh: number } {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);

  const scale = Math.max(safeDstW / safeSrcW, safeDstH / safeSrcH);
  const dw = safeSrcW * scale;
  const dh = safeSrcH * scale;
  const dx = (safeDstW - dw) / 2;
  const dy = (safeDstH - dh) / 2;

  return { dx, dy, dw, dh };
}

/**
 * Computes default pixel dimensions for each PiP preset.
 */
export function getDefaultPipSize(
  preset: PipPreset,
  cropRect: NormalizedCropRect = DEFAULT_CROP_RECT,
  sourceAspect = 16 / 9
): { width: number; height: number } {
  if (preset === 'hud_bar') {
    return { width: 390, height: 146 };
  }
  if (preset === 'circuit_only') {
    return { width: 400, height: 226 };
  }
  if (preset === 'custom_crop') {
    const rawAspect = (cropRect.width * sourceAspect) / Math.max(0.05, cropRect.height);
    const clampedAspect = Math.max(0.95, Math.min(2.4, rawAspect));
    const width = 400;
    const height = Math.round(Math.max(170, Math.min(340, width / clampedAspect)));
    return { width, height };
  }
  // circuit_hud
  return { width: 416, height: 256 };
}

/**
 * Clamps a draggable/resizable floating PiP window cleanly inside the viewport.
 */
export function clampFloatingWindowRect(
  rect: FloatingWindowRect,
  viewportWidth: number,
  viewportHeight: number,
  margin = 12
): FloatingWindowRect {
  const maxWidth = Math.max(260, Math.min(680, viewportWidth - margin * 2));
  const maxHeight = Math.max(160, Math.min(540, viewportHeight - margin * 2));

  const width = Math.round(Math.max(260, Math.min(maxWidth, rect.width)));
  const height = Math.round(Math.max(140, Math.min(maxHeight, rect.height)));

  const maxX = Math.max(margin, viewportWidth - width - margin);
  const maxY = Math.max(margin, viewportHeight - height - margin);

  const x = Math.round(Math.max(margin, Math.min(maxX, rect.x)));
  const y = Math.round(Math.max(margin, Math.min(maxY, rect.y)));

  return { x, y, width, height };
}

export function formatCropSummary(cropRect: NormalizedCropRect): string {
  const wPct = Math.round(cropRect.width * 100);
  const hPct = Math.round(cropRect.height * 100);
  return `切り抜き ${wPct}% × ${hPct}%`;
}
