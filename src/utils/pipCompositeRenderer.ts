import {
  COMPOUND_PRESETS,
  PitStage,
  TimerPhase,
  TimerStatus,
  TireCompound,
} from '../types/study';
import {
  computeCoverDrawRect,
  computeSourceCropPixels,
  FULL_CROP_RECT,
  NormalizedCropRect,
  PipPreset,
} from './pipCropMath';

export interface PipRenderState {
  formattedTimer: string;
  phase: TimerPhase;
  status: TimerStatus;
  playerPitStage: PitStage;
  circuitName: string;
  subject: string;
  compound: TireCompound;
  speedKmh: number;
  gear: string;
  rpm: number;
  throttlePct: number;
  brakePct: number;
  lapNumber: number;
  position: number;
  totalCars: number;
  progressRatio: number;
  distanceToPitKm: number;
  drsActive: boolean;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function getStatusBadge(state: PipRenderState): {
  label: string;
  bg: string;
  fg: string;
  accent: string;
} {
  if (state.status === 'paused') {
    return { label: 'RED FLAG', bg: '#D91616', fg: '#FFFFFF', accent: '#EF4444' };
  }
  if (state.phase === 'yellow') {
    return { label: 'YELLOW FLAG · SC', bg: '#FACC15', fg: '#0B0D12', accent: '#FACC15' };
  }
  if (state.playerPitStage === 'in_box' || state.phase === 'pit') {
    return { label: 'PIT BOX · 0 KM/H', bg: '#FACC15', fg: '#0B0D12', accent: '#38BDF8' };
  }
  if (state.playerPitStage === 'in_lap') {
    return {
      label: `BOX THIS LAP · ${state.distanceToPitKm.toFixed(1)}km`,
      bg: '#38BDF8',
      fg: '#0B0D12',
      accent: '#38BDF8',
    };
  }
  if (state.playerPitStage === 'entering_pit') {
    return { label: 'PIT LANE · 80 KM/H', bg: '#38BDF8', fg: '#0B0D12', accent: '#38BDF8' };
  }
  if (state.playerPitStage === 'exiting_pit') {
    return { label: 'PIT EXIT', bg: '#22C55E', fg: '#0B0D12', accent: '#22C55E' };
  }
  if (state.status === 'running') {
    return { label: 'GREEN FLAG', bg: '#22C55E', fg: '#0B0D12', accent: '#E10600' };
  }
  return { label: 'GRID STANDBY', bg: '#334155', fg: '#F8FAFC', accent: '#64748B' };
}

function drawCroppedTrackBackdrop(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement | null,
  cropRect: NormalizedCropRect,
  width: number,
  height: number
) {
  ctx.fillStyle = '#0D1017';
  ctx.fillRect(0, 0, width, height);

  if (!sourceCanvas || sourceCanvas.width < 4 || sourceCanvas.height < 4) {
    ctx.fillStyle = '#141925';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#64748B';
    ctx.font = '600 13px "Noto Sans JP", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('サーキット映像を同期中...', width / 2, height / 2);
    return;
  }

  const { sx, sy, sw, sh } = computeSourceCropPixels(
    sourceCanvas.width,
    sourceCanvas.height,
    cropRect
  );
  const { dx, dy, dw, dh } = computeCoverDrawRect(sw, sh, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawHudBarDeck(
  ctx: CanvasRenderingContext2D,
  state: PipRenderState,
  width: number,
  height: number
) {
  const badge = getStatusBadge(state);
  const compoundPreset = COMPOUND_PRESETS[state.compound];

  // Matte carbon dark cockpit surface
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#121620');
  bgGrad.addColorStop(1, '#0A0D13');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle top racing-red accent line
  ctx.fillStyle = badge.accent;
  ctx.fillRect(0, 0, width, 3);

  const padX = Math.max(12, Math.round(width * 0.04));
  const topY = Math.max(12, Math.round(height * 0.12));

  // Top row: Status pill + Circuit / Subject + Lap & Pos
  ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
  const badgeTextW = ctx.measureText(badge.label).width;
  const badgeW = Math.min(width * 0.46, badgeTextW + 14);
  const badgeH = 18;
  drawRoundedRect(ctx, padX, topY, badgeW, badgeH, 4);
  ctx.fillStyle = badge.bg;
  ctx.fill();

  ctx.fillStyle = badge.fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge.label, padX + 7, topY + badgeH / 2 + 0.5);

  // Compound dot + Subject
  const metaX = padX + badgeW + 10;
  ctx.beginPath();
  ctx.arc(metaX + 4, topY + badgeH / 2, 4, 0, Math.PI * 2);
  ctx.strokeStyle = compoundPreset.color;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 11px "Noto Sans JP", system-ui, sans-serif';
  const subjectText = state.subject.slice(0, 10);
  ctx.fillText(subjectText, metaX + 13, topY + badgeH / 2 + 0.5);

  // Top-right Position + Lap
  ctx.textAlign = 'right';
  ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(
    `P${state.position}/${state.totalCars} · L${state.lapNumber}`,
    width - padX,
    topY + badgeH / 2 + 0.5
  );

  // Center-left: Big tabular countdown timer
  const centerY = height * 0.56;
  const timerFontSize = Math.max(28, Math.min(44, Math.round(height * 0.34)));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = `700 ${timerFontSize}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillText(state.formattedTimer, padX, centerY);

  // Center-right: Speed + Gear + 12-segment RPM LEDs
  const rightAreaX = width - padX;
  ctx.textAlign = 'right';
  ctx.font = `700 ${Math.max(18, Math.round(height * 0.18))}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillStyle = state.speedKmh === 0 ? '#94A3B8' : '#FFFFFF';
  const speedText = `${state.speedKmh}`;
  ctx.fillText(speedText, rightAreaX - 66, centerY - 6);

  ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('km/h', rightAreaX - 36, centerY - 3);

  // Gear box
  drawRoundedRect(ctx, rightAreaX - 30, centerY - 17, 30, 24, 4);
  ctx.fillStyle = state.gear === 'PIT' ? 'rgba(250, 204, 21, 0.16)' : '#1B2230';
  ctx.fill();
  ctx.strokeStyle = state.gear === 'PIT' ? 'rgba(250, 204, 21, 0.5)' : 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '700 12px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = state.gear === 'PIT' ? '#FACC15' : '#F8FAFC';
  ctx.fillText(state.gear, rightAreaX - 15, centerY - 5);

  // 12-segment RPM LED strip
  const ledCount = 12;
  const ledStripW = Math.min(144, width * 0.36);
  const ledGap = 3;
  const ledW = (ledStripW - ledGap * (ledCount - 1)) / ledCount;
  const ledX0 = rightAreaX - ledStripW;
  const ledY = centerY + 14;
  const lit = Math.max(0, Math.min(ledCount, Math.round(((state.rpm - 4500) / 8000) * ledCount)));

  for (let i = 0; i < ledCount; i++) {
    const active = i < lit;
    const color =
      i < 4 ? '#10B981' : i < 8 ? '#EF4444' : '#A855F7';
    drawRoundedRect(ctx, ledX0 + i * (ledW + ledGap), ledY, ledW, 5, 1.5);
    ctx.fillStyle = active ? color : '#1F2635';
    ctx.fill();
  }

  // Bottom progress rail
  const barY = height - 10;
  const barW = width - padX * 2;
  drawRoundedRect(ctx, padX, barY, barW, 4, 2);
  ctx.fillStyle = '#1E2534';
  ctx.fill();

  const fillW = Math.max(2, Math.round(barW * Math.max(0, Math.min(1, state.progressRatio))));
  drawRoundedRect(ctx, padX, barY, fillW, 4, 2);
  ctx.fillStyle = badge.accent;
  ctx.fill();
}

/**
 * Renders the requested PiP preset onto any target 2D canvas (used for both
 * native OS Video PiP MediaStream and the draggable in-page / Document PiP canvas).
 */
export function renderPipFrame(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement | null,
  preset: PipPreset,
  cropRect: NormalizedCropRect,
  state: PipRenderState,
  width: number,
  height: number
) {
  if (width < 4 || height < 4) return;
  ctx.save();

  if (preset === 'hud_bar') {
    drawHudBarDeck(ctx, state, width, height);
    ctx.restore();
    return;
  }

  const effectiveCrop = preset === 'custom_crop' ? cropRect : FULL_CROP_RECT;
  drawCroppedTrackBackdrop(ctx, sourceCanvas, effectiveCrop, width, height);

  const badge = getStatusBadge(state);
  const pad = Math.max(8, Math.round(Math.min(width, height) * 0.03));

  if (preset === 'circuit_only') {
    // Minimal clean broadcast corner timer badge
    const pillW = 112;
    const pillH = 28;
    const pillX = width - pad - pillW;
    const pillY = pad;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 6);
    ctx.fillStyle = 'rgba(11, 13, 18, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = badge.accent;
    drawRoundedRect(ctx, pillX + 6, pillY + 7, 3, pillH - 14, 1.5);
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 14px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.formattedTimer, pillX + pillW / 2 + 4, pillY + pillH / 2 + 0.5);
    ctx.restore();
    return;
  }

  // Top-left live status badge (both circuit_hud and custom_crop)
  ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
  const badgeW = Math.min(width - pad * 2 - 70, ctx.measureText(badge.label).width + 14);
  const badgeH = 18;
  drawRoundedRect(ctx, pad, pad, badgeW, badgeH, 4);
  ctx.fillStyle = badge.bg;
  ctx.fill();
  ctx.fillStyle = badge.fg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badge.label, pad + 7, pad + badgeH / 2 + 0.5);

  // Top-right lap/pos badge
  const posText = `P${state.position}/${state.totalCars} · L${state.lapNumber}`;
  ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
  const posW = ctx.measureText(posText).width + 14;
  drawRoundedRect(ctx, width - pad - posW, pad, posW, 18, 4);
  ctx.fillStyle = 'rgba(11, 13, 18, 0.84)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#F1F5F9';
  ctx.textAlign = 'center';
  ctx.fillText(posText, width - pad - posW / 2, pad + 9.5);

  // Bottom broadcast telemetry HUD strip (translucent dark bar)
  const hudH = Math.max(40, Math.min(50, Math.round(height * 0.21)));
  const hudY = height - hudH;
  const grad = ctx.createLinearGradient(0, hudY - 12, 0, height);
  grad.addColorStop(0, 'rgba(11, 13, 18, 0)');
  grad.addColorStop(0.28, 'rgba(11, 13, 18, 0.88)');
  grad.addColorStop(1, 'rgba(11, 13, 18, 0.96)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, hudY - 12, width, hudH + 12);

  // Thin top border + progress bar on HUD strip
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fillRect(0, hudY, width, 1.5);
  ctx.fillStyle = badge.accent;
  ctx.fillRect(0, hudY, Math.round(width * Math.max(0, Math.min(1, state.progressRatio))), 2);

  const rowY = hudY + hudH / 2 + 1;

  // Timer on left
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.max(18, Math.min(24, Math.round(hudH * 0.48)))}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.formattedTimer, pad + 2, rowY);

  // Speed + Gear on right
  ctx.textAlign = 'right';
  ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = state.speedKmh === 0 ? '#94A3B8' : '#F8FAFC';
  ctx.fillText(`${state.speedKmh} km/h`, width - pad - 38, rowY);

  drawRoundedRect(ctx, width - pad - 30, rowY - 10, 28, 20, 4);
  ctx.fillStyle = state.gear === 'PIT' ? 'rgba(250, 204, 21, 0.18)' : 'rgba(30, 38, 54, 0.95)';
  ctx.fill();
  ctx.strokeStyle = state.gear === 'PIT' ? 'rgba(250, 204, 21, 0.5)' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = '700 10.5px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = state.gear === 'PIT' ? '#FACC15' : '#F8FAFC';
  ctx.fillText(state.gear, width - pad - 16, rowY + 0.5);

  ctx.restore();
}
