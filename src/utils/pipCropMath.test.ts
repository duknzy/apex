import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampFloatingWindowRect,
  computeCoverDrawRect,
  computeSourceCropPixels,
  formatCropSummary,
  getDefaultPipSize,
  MIN_CROP_FRACTION,
  normalizeCropRect,
} from './pipCropMath';

test('normalizeCropRect handles reverse drags and clamps out-of-bounds input', () => {
  const rect = normalizeCropRect(0.85, 0.75, 0.25, 0.15);
  assert.equal(rect.x, 0.25);
  assert.equal(rect.y, 0.15);
  assert.equal(rect.width, 0.6);
  assert.equal(rect.height, 0.6);

  const clamped = normalizeCropRect(-0.2, 1.3, 0.4, 0.5);
  assert.equal(clamped.x, 0);
  assert.equal(clamped.y, 0.5);
  assert.equal(clamped.width, 0.4);
  assert.equal(clamped.height, 0.5);
});

test('normalizeCropRect enforces minimum crop size near edges', () => {
  const tiny = normalizeCropRect(0.96, 0.95, 0.99, 0.98);
  assert.ok(tiny.width >= MIN_CROP_FRACTION);
  assert.ok(tiny.height >= MIN_CROP_FRACTION);
  assert.ok(tiny.x + tiny.width <= 1.0001);
  assert.ok(tiny.y + tiny.height <= 1.0001);
});

test('computeSourceCropPixels converts normalized rect to safe integer bounds', () => {
  const px = computeSourceCropPixels(1600, 900, {
    x: 0.5,
    y: 0.25,
    width: 0.4,
    height: 0.5,
  });
  assert.deepEqual(px, { sx: 800, sy: 225, sw: 640, sh: 450 });

  const edge = computeSourceCropPixels(1000, 500, {
    x: 0.9,
    y: 0.8,
    width: 0.5,
    height: 0.5,
  });
  assert.equal(edge.sx + edge.sw, 1000);
  assert.equal(edge.sy + edge.sh, 500);
});

test('computeCoverDrawRect preserves aspect ratio and covers target box', () => {
  const wideToSquare = computeCoverDrawRect(800, 400, 200, 200);
  assert.equal(wideToSquare.dw, 400);
  assert.equal(wideToSquare.dh, 200);
  assert.equal(wideToSquare.dx, -100);
  assert.equal(wideToSquare.dy, 0);
});

test('getDefaultPipSize returns compact HUD bar and proportional custom crop dimensions', () => {
  const bar = getDefaultPipSize('hud_bar');
  assert.ok(bar.width > bar.height * 2);

  const tallCrop = getDefaultPipSize('custom_crop', {
    x: 0.1,
    y: 0.1,
    width: 0.25,
    height: 0.6,
  });
  assert.ok(tallCrop.height >= 170 && tallCrop.height <= 340);
});

test('clampFloatingWindowRect keeps dragged/resized window inside viewport bounds', () => {
  const clamped = clampFloatingWindowRect(
    { x: 1300, y: -40, width: 420, height: 260 },
    1440,
    900,
    12
  );
  assert.equal(clamped.x, 1440 - 420 - 12);
  assert.equal(clamped.y, 12);

  const shrunk = clampFloatingWindowRect(
    { x: 10, y: 10, width: 900, height: 800 },
    1024,
    600,
    12
  );
  assert.equal(shrunk.width, 680);
  assert.equal(shrunk.height, 540);
});

test('formatCropSummary formats Japanese crop percentage cleanly', () => {
  assert.equal(
    formatCropSummary({ x: 0.1, y: 0.2, width: 0.48, height: 0.52 }),
    '切り抜き 48% × 52%'
  );
});
