import React, { useEffect, useMemo, useRef } from 'react';
import {
  CameraView,
  CircuitId,
  COMPOUND_PRESETS,
  PitStage,
  SectorStatus,
  TelemetrySnapshot,
  TimerPhase,
  TimerStatus,
  TireCompound,
} from '../types/study';
import { CIRCUITS } from '../utils/circuits';
import {
  CompiledTrack,
  compileTrack,
  computeTelemetry,
  formatLapTimeSeconds,
  getSectorForProgress,
  isInDrsZone,
  pickFasterLapTime,
  RIVAL_GRID,
  sampleTrackAt,
} from '../utils/circuitMath';
import {
  CompiledPitLane,
  compilePitLane,
  computePitExitProgress,
  createInitialRivalStates,
  didCrossTrackPoint,
  forwardTrackDelta,
  RIVAL_STALL_POSITIONS,
  RivalSimState,
  samplePitLaneAt,
  stepRivalCar,
} from '../utils/pitLaneMath';

interface F1TrackCanvasProps {
  circuitId: CircuitId;
  compound: TireCompound;
  phase: TimerPhase;
  status: TimerStatus;
  pitRequested: boolean;
  cameraView: CameraView;
  isStartSequence: boolean;
  greenFlagFlash: boolean;
  resetSignal: number;
  onTelemetry: (snapshot: TelemetrySnapshot) => void;
  onPlayerPitStageChange: (stage: PitStage) => void;
  canvasRefExternal?: React.RefObject<HTMLCanvasElement | null>;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

// Module-level cache for preloaded aerial satellite terrain backdrops
const aerialImageCache = new Map<string, HTMLImageElement>();

function getAerialImage(url: string, onLoad: () => void): HTMLImageElement | null {
  if (typeof window === 'undefined') return null;
  let img = aerialImageCache.get(url);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = url;
    aerialImageCache.set(url, img);
  }
  if (img.complete && img.naturalWidth > 0) {
    return img;
  }
  img.addEventListener('load', onLoad, { once: true });
  return null;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number
) {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = width / Math.max(1, height);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
}

function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fillStyle: string,
  strokeStyle = 'rgba(7, 10, 16, 0.92)',
  lineWidth = 3.2
) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fillStyle;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawPitCrew(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  suitColor: string,
  scale = 1
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  const crewOffsets = [
    [-9, -11.5],
    [-9, 11.5],
    [8, -11.5],
    [8, 11.5],
    [18.5, 0], // Front jack
  ];
  crewOffsets.forEach(([cx, cy], cIdx) => {
    ctx.fillStyle = cIdx === 4 ? '#FACC15' : suitColor;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0B0D12';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  });
  ctx.restore();
}

function drawF1Car(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  bodyColor: string,
  accentColor: string,
  tireRingColor: string,
  drsOpen: boolean,
  isBraking: boolean,
  pitFlash: boolean
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Soft realistic ground contact drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
  ctx.beginPath();
  ctx.ellipse(-0.5, 2.6, 17.5, 7.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rear wing assembly
  ctx.fillStyle = '#0D1119';
  ctx.fillRect(-16.5, -7, 4.8, 14);
  ctx.fillStyle = drsOpen ? '#22C55E' : bodyColor;
  ctx.fillRect(-15.8, -6.1, 2.4, 12.2);

  // Rear wide Pirelli slick tires
  ctx.fillStyle = '#14171F';
  ctx.beginPath();
  ctx.roundRect(-12.5, -8.8, 6.2, 3.6, 1);
  ctx.roundRect(-12.5, 5.2, 6.2, 3.6, 1);
  ctx.fill();
  ctx.fillStyle = tireRingColor;
  ctx.fillRect(-10.8, -8.7, 2.5, 1.0);
  ctx.fillRect(-10.8, 7.7, 2.5, 1.0);

  // Sculpted carbon floor undertray
  ctx.fillStyle = '#11151F';
  ctx.beginPath();
  ctx.moveTo(6, -4.4);
  ctx.lineTo(-10.5, -5.6);
  ctx.lineTo(-12.5, -3.2);
  ctx.lineTo(-12.5, 3.2);
  ctx.lineTo(-10.5, 5.6);
  ctx.lineTo(6, 4.4);
  ctx.closePath();
  ctx.fill();

  // Aerodynamic tapered chassis & sidepods
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.moveTo(16.2, 0);
  ctx.lineTo(8, -2.2);
  ctx.lineTo(3, -5.5);
  ctx.lineTo(-9.5, -4.9);
  ctx.lineTo(-13.8, -2.1);
  ctx.lineTo(-13.8, 2.1);
  ctx.lineTo(-9.5, 4.9);
  ctx.lineTo(3, 5.5);
  ctx.lineTo(8, 2.2);
  ctx.closePath();
  ctx.fill();

  // Subtle metallic specular sheen along engine cover & nose
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(4, -1.3);
  ctx.lineTo(-10, -1.1);
  ctx.lineTo(-10, 0.4);
  ctx.lineTo(4, 0.6);
  ctx.closePath();
  ctx.fill();

  // Livery accent stripe
  ctx.fillStyle = accentColor;
  ctx.fillRect(6.5, -1.1, 6.2, 2.2);
  ctx.fillRect(0.5, -4.8, 2.2, 1.4);
  ctx.fillRect(0.5, 3.4, 2.2, 1.4);

  // Cockpit opening
  ctx.fillStyle = '#090C12';
  ctx.beginPath();
  ctx.ellipse(-1.2, 0, 4.3, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Driver helmet
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(-1.8, 0, 1.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-0.8, -1.1, 1.1, 2.2);

  // Halo hoop
  ctx.strokeStyle = '#1E2430';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(-0.5, 0, 2.9, -Math.PI * 0.65, Math.PI * 0.65);
  ctx.stroke();

  // Front tires
  ctx.fillStyle = '#14171F';
  ctx.beginPath();
  ctx.roundRect(5.2, -8.3, 5.5, 3.1, 1);
  ctx.roundRect(5.2, 5.2, 5.5, 3.1, 1);
  ctx.fill();
  ctx.fillStyle = tireRingColor;
  ctx.fillRect(6.6, -8.2, 2.2, 0.9);
  ctx.fillRect(6.6, 7.3, 2.2, 0.9);

  // Multi-element front wing
  ctx.fillStyle = '#131722';
  ctx.beginPath();
  ctx.moveTo(15.6, -6.8);
  ctx.lineTo(12.2, -7.6);
  ctx.lineTo(11.4, -7.2);
  ctx.lineTo(11.4, 7.2);
  ctx.lineTo(12.2, 7.6);
  ctx.lineTo(15.6, 6.8);
  ctx.lineTo(14.5, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accentColor;
  ctx.fillRect(12.3, -6.4, 1.6, 12.8);

  // Rear ERS / braking / pit limiter rain light
  if (pitFlash || isBraking || drsOpen) {
    ctx.fillStyle = pitFlash ? '#FACC15' : isBraking ? '#EF4444' : '#22C55E';
    ctx.beginPath();
    ctx.arc(-16.8, 0, isBraking ? 2.2 : 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawSafetyCar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  scale: number,
  flashOn: boolean
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.beginPath();
  ctx.ellipse(0, 2.5, 16.5, 7.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#10B981';
  ctx.beginPath();
  ctx.roundRect(-13.5, -5.8, 27, 11.6, 3.6);
  ctx.fill();

  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.roundRect(-6.2, -4.2, 11.2, 8.4, 2);
  ctx.fill();

  ctx.fillStyle = flashOn ? '#FACC15' : '#92400E';
  ctx.fillRect(-1.5, -4.6, 3.2, 9.2);
  if (flashOn) {
    ctx.fillStyle = 'rgba(250, 204, 21, 0.38)';
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(12.2, -4.6, 1.9, 2.2);
  ctx.fillRect(12.2, 2.4, 1.9, 2.2);

  ctx.restore();
}

function drawGrandstand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  angle: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  ctx.fillStyle = 'rgba(7, 10, 16, 0.5)';
  ctx.fillRect(-w / 2 + 4, -h / 2 + 4, w, h);

  ctx.fillStyle = '#475569';
  ctx.fillRect(-w / 2, -h / 2, w, h);

  const roofGrad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  roofGrad.addColorStop(0, '#D1D5DB');
  roofGrad.addColorStop(0.55, '#9CA3AF');
  roofGrad.addColorStop(1, '#64748B');
  ctx.fillStyle = roofGrad;
  ctx.fillRect(-w / 2 + 1, -h / 2 + 1, w - 2, h * 0.72);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.lineWidth = 0.8;
  const bayCount = Math.max(4, Math.floor(w / 10));
  for (let i = 1; i < bayCount; i++) {
    const bx = -w / 2 + (w / bayCount) * i;
    ctx.beginPath();
    ctx.moveTo(bx, -h / 2 + 1);
    ctx.lineTo(bx, h / 2 - 1);
    ctx.stroke();
  }

  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(-w / 2 + 1, h / 2 - h * 0.25, w - 2, h * 0.22);

  ctx.restore();
}

function drawPaddockComplex(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  angle: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  ctx.fillStyle = 'rgba(71, 80, 96, 0.88)';
  ctx.beginPath();
  ctx.roundRect(-w / 2 - 6, -h / 2 - 5, w + 12, h + 10, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const buildingH = Math.max(9, h * 0.3);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fillRect(-w / 2 + 3, h / 2 - buildingH + 3, w, buildingH);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(-w / 2, h / 2 - buildingH, w, buildingH);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(-w / 2 + 2, h / 2 - buildingH + 2, w - 4, buildingH * 0.45);

  const truckColors = [
    '#E2E8F0',
    '#DC2626',
    '#1D4ED8',
    '#F8FAFC',
    '#F97316',
    '#CBD5E1',
    '#0F766E',
    '#E2E8F0',
  ];
  const cols = Math.max(5, Math.floor(w / 14));
  for (let i = 0; i < cols; i++) {
    const tx = -w / 2 + 5 + i * ((w - 10) / cols);
    const ty = -h / 2 + 3;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(tx + 1.5, ty + 1.5, 6, 12);
    ctx.fillStyle = truckColors[i % truckColors.length];
    ctx.fillRect(tx, ty, 6, 12);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(tx + 0.8, ty + 9.2, 4.4, 2.2);
  }

  ctx.restore();
}

function drawSuzukaFerrisWheel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();

  ctx.fillStyle = 'rgba(203, 213, 225, 0.16)';
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.18, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(7, 10, 16, 0.52)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(cx + 5, cy + 5, radius, 0, Math.PI * 2);
  ctx.stroke();

  const spokes = 20;
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.68)';
  ctx.lineWidth = 0.8;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(220, 38, 38, 0.85)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.7, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.36, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const gx = cx + Math.cos(a) * (radius + 1.2);
    const gy = cy + Math.sin(a) * (radius + 1.2);
    ctx.fillStyle = i % 2 === 0 ? '#F8FAFC' : '#DC2626';
    ctx.beginPath();
    ctx.arc(gx, gy, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function getBroadcastSegmentColor(
  t: number,
  drsZones: Array<[number, number]>,
  sectorSplits: [number, number],
  activePhase: TimerPhase
): string {
  if (activePhase === 'yellow') return '#FACC15';
  if (isInDrsZone(t, drsZones)) return '#22C55E';
  if (t < sectorSplits[0]) {
    return t < 0.14 ? '#FACC15' : '#EF4444';
  }
  if (t < sectorSplits[1]) {
    return '#38BDF8';
  }
  return '#C084FC';
}

function renderStaticTrackLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  circuitId: CircuitId,
  track: CompiledTrack,
  pitLane: CompiledPitLane,
  activePhase: TimerPhase,
  highlightPitLane: boolean,
  aerialImg: HTMLImageElement | null
) {
  const circuit = CIRCUITS[circuitId];
  const padX = Math.max(26, width * 0.04);
  const padY = Math.max(24, height * 0.055);
  const drawW = width - padX * 2;
  const drawH = height - padY * 2;
  const mapX = (nx: number) => padX + nx * drawW;
  const mapY = (ny: number) => padY + ny * drawH;

  // 1. Aerial Satellite Terrain Backdrop
  if (aerialImg) {
    drawCoverImage(ctx, aerialImg, width, height);
    const grade = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.25,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78
    );
    grade.addColorStop(0, 'rgba(8, 12, 18, 0.14)');
    grade.addColorStop(1, 'rgba(7, 10, 16, 0.42)');
    ctx.fillStyle = grade;
    ctx.fillRect(0, 0, width, height);
  } else {
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#1B2A1E');
    bgGrad.addColorStop(1, '#121A14');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);
  }

  const traceTrackPath = (startT = 0, endT = 1) => {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < track.samples.length; i++) {
      const pt = track.samples[i];
      if (pt.t >= startT && pt.t <= endT) {
        const px = mapX(pt.x);
        const py = mapY(pt.y);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
    }
    if (startT <= 0 && endT >= 1) {
      ctx.closePath();
    }
  };

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 2. Soft integrated circuit clearing along track
  traceTrackPath();
  ctx.strokeStyle = 'rgba(42, 62, 46, 0.52)';
  ctx.lineWidth = 44;
  ctx.stroke();

  // 3. Gravel Traps
  for (const gz of circuit.gravelZones) {
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < track.samples.length; i++) {
      const pt = track.samples[i];
      if (pt.t >= gz.tStart && pt.t <= gz.tEnd) {
        const nx = -pt.ty * gz.side;
        const ny = pt.tx * gz.side;
        const gx = mapX(pt.x) + nx * (11 + gz.width * 0.4);
        const gy = mapY(pt.y) + ny * (11 + gz.width * 0.4);
        if (!started) {
          ctx.moveTo(gx, gy);
          started = true;
        } else {
          ctx.lineTo(gx, gy);
        }
      }
    }
    ctx.strokeStyle = 'rgba(184, 172, 146, 0.86)';
    ctx.lineWidth = gz.width;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(128, 118, 96, 0.45)';
    ctx.lineWidth = gz.width * 0.45;
    ctx.setLineDash([2, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 4. Painted FIA Runoff Aprons
  ctx.lineWidth = 28;
  ctx.strokeStyle =
    circuitId === 'monaco'
      ? 'rgba(51, 65, 85, 0.52)'
      : 'rgba(26, 118, 94, 0.65)';
  for (let i = 0; i < track.samples.length; i++) {
    const pt = track.samples[i];
    if (pt.curvature > 0.25) {
      const next = track.samples[(i + 1) % track.samples.length];
      ctx.beginPath();
      ctx.moveTo(mapX(pt.x), mapY(pt.y));
      ctx.lineTo(mapX(next.x), mapY(next.y));
      ctx.stroke();
    }
  }

  // 5. Paddock Complex, Grandstands & Suzuka Ferris Wheel
  drawPaddockComplex(
    ctx,
    mapX(circuit.paddock.x),
    mapY(circuit.paddock.y),
    circuit.paddock.w * (width / 820),
    circuit.paddock.h * (height / 430),
    circuit.paddock.angle
  );

  for (const gs of circuit.grandstands) {
    drawGrandstand(
      ctx,
      mapX(gs.x),
      mapY(gs.y),
      gs.w * (width / 820),
      gs.h * (height / 430),
      gs.angle
    );
  }

  if (circuit.ferrisWheel) {
    drawSuzukaFerrisWheel(
      ctx,
      mapX(circuit.ferrisWheel.x),
      mapY(circuit.ferrisWheel.y),
      circuit.ferrisWheel.radius * Math.min(width / 820, height / 430)
    );
  }

  // 6. Connected Pit Entry -> Pit Lane -> Pit Exit Asphalt Curve
  if (pitLane.samples.length >= 2) {
    ctx.beginPath();
    pitLane.samples.forEach((pt, idx) => {
      const px = mapX(pt.x);
      const py = mapY(pt.y);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    // Outer pit-wall border
    ctx.strokeStyle = 'rgba(10, 14, 22, 0.72)';
    ctx.lineWidth = 12.5;
    ctx.stroke();

    // Pit lane guide edge (highlighted gold when player is boxing/in pit)
    ctx.strokeStyle = highlightPitLane
      ? 'rgba(250, 204, 21, 0.92)'
      : 'rgba(203, 213, 225, 0.58)';
    ctx.lineWidth = 9.8;
    ctx.stroke();

    // Pit lane tarmac
    ctx.strokeStyle = '#242933';
    ctx.lineWidth = 7.4;
    ctx.stroke();

    // Subtle yellow pit speed-limit guide line
    ctx.strokeStyle = highlightPitLane
      ? 'rgba(250, 204, 21, 0.85)'
      : 'rgba(250, 204, 21, 0.35)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Subtle painted team pit stalls for rivals
    for (const stallU of RIVAL_STALL_POSITIONS) {
      const sp = samplePitLaneAt(pitLane, stallU);
      const ang = Math.atan2(sp.ty * drawH, sp.tx * drawW);
      ctx.save();
      ctx.translate(mapX(sp.x), mapY(sp.y));
      ctx.rotate(ang);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
      ctx.lineWidth = 0.9;
      ctx.strokeRect(-10, -5, 20, 10);
      ctx.restore();
    }

    // Player's Center PIT BOX (u = 0.50)
    const youBox = samplePitLaneAt(pitLane, 0.5);
    const boxAng = Math.atan2(youBox.ty * drawH, youBox.tx * drawW);
    ctx.save();
    ctx.translate(mapX(youBox.x), mapY(youBox.y));
    ctx.rotate(boxAng);
    ctx.fillStyle = highlightPitLane
      ? 'rgba(250, 204, 21, 0.28)'
      : 'rgba(15, 23, 42, 0.45)';
    ctx.fillRect(-14, -6.5, 28, 13);
    ctx.strokeStyle = highlightPitLane ? '#FACC15' : 'rgba(241, 245, 249, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-14, -6.5, 28, 13);
    ctx.restore();
  }

  // Helper to paint multi-layer asphalt along main track
  const paintTarmac = (startT = 0, endT = 1) => {
    traceTrackPath(startT, endT);
    ctx.strokeStyle = 'rgba(10, 14, 22, 0.68)';
    ctx.lineWidth = 23.5;
    ctx.stroke();

    traceTrackPath(startT, endT);
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.8)';
    ctx.lineWidth = 19.2;
    ctx.stroke();

    traceTrackPath(startT, endT);
    ctx.strokeStyle = '#2B303A';
    ctx.lineWidth = 16.4;
    ctx.stroke();

    traceTrackPath(startT, endT);
    ctx.strokeStyle = 'rgba(15, 18, 25, 0.55)';
    ctx.lineWidth = 6.5;
    ctx.stroke();
  };

  // 7. Main Tarmac Loop
  paintTarmac(0, 1);

  // 8. Alternating Red & White FIA Apex Kerbs
  ctx.lineWidth = 3.2;
  for (let i = 0; i < track.samples.length; i++) {
    const pt = track.samples[i];
    if (pt.curvature > 0.21) {
      const next = track.samples[(i + 1) % track.samples.length];
      const nx = -pt.ty;
      const ny = pt.tx;
      const offset = 9.4;
      const isRed = Math.floor(i / 2) % 2 === 0;
      ctx.strokeStyle = isRed ? '#E10600' : '#F8FAFC';

      ctx.beginPath();
      ctx.moveTo(mapX(pt.x) + nx * offset, mapY(pt.y) + ny * offset);
      ctx.lineTo(mapX(next.x) + nx * offset, mapY(next.y) + ny * offset);
      ctx.stroke();

      if (pt.curvature > 0.34) {
        ctx.beginPath();
        ctx.moveTo(mapX(pt.x) - nx * offset, mapY(pt.y) - ny * offset);
        ctx.lineTo(mapX(next.x) - nx * offset, mapY(next.y) - ny * offset);
        ctx.stroke();
      }
    }
  }

  // 9. True Overpass Bridge (Suzuka)
  if (circuit.overpassRange) {
    const [oStart, oEnd] = circuit.overpassRange;
    ctx.save();
    ctx.translate(4, 6);
    traceTrackPath(oStart, oEnd);
    ctx.strokeStyle = 'rgba(5, 8, 14, 0.72)';
    ctx.lineWidth = 25;
    ctx.stroke();
    ctx.restore();

    traceTrackPath(oStart, oEnd);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 22.5;
    ctx.stroke();

    paintTarmac(oStart, oEnd);
  }

  // 10. Monaco Coastal Tunnel Roof
  if (circuit.tunnelRange) {
    const [tStart, tEnd] = circuit.tunnelRange;
    traceTrackPath(tStart, tEnd);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
    ctx.lineWidth = 21;
    ctx.stroke();
    traceTrackPath(tStart, tEnd);
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.82)';
    ctx.lineWidth = 17;
    ctx.stroke();
    traceTrackPath(tStart, tEnd);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.32)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 11. Broadcast Colored Sector & DRS Inner Ribbon
  ctx.lineWidth = 2.8;
  for (let i = 0; i < track.samples.length; i++) {
    const pt = track.samples[i];
    const next = track.samples[(i + 1) % track.samples.length];
    const nx = -pt.ty;
    const ny = pt.tx;
    const ribbonOffset = -5.2;
    ctx.strokeStyle = getBroadcastSegmentColor(
      pt.t,
      circuit.drsZones,
      circuit.sectorSplits,
      activePhase
    );
    ctx.beginPath();
    ctx.moveTo(mapX(pt.x) + nx * ribbonOffset, mapY(pt.y) + ny * ribbonOffset);
    ctx.lineTo(mapX(next.x) + nx * ribbonOffset, mapY(next.y) + ny * ribbonOffset);
    ctx.stroke();
  }

  // 12. Starting Grid Boxes
  for (let g = 0; g < 6; g++) {
    const gridT = 1 - 0.012 - g * 0.011;
    const pt = sampleTrackAt(track, gridT);
    const px = mapX(pt.x);
    const py = mapY(pt.y);
    const ang = Math.atan2(pt.ty * drawH, pt.tx * drawW);
    const lateral = g % 2 === 0 ? -3.4 : 3.4;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.6)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(3.5, lateral - 2.1);
    ctx.lineTo(6.2, lateral - 2.1);
    ctx.lineTo(6.2, lateral + 2.1);
    ctx.lineTo(3.5, lateral + 2.1);
    ctx.stroke();
    ctx.restore();
  }

  // 13. Checkered Start/Finish Line & Sector S2/S3 Dividers
  const sectorColors = ['#E10600', '#38BDF8', '#C084FC'];
  const splitTs = [0, circuit.sectorSplits[0], circuit.sectorSplits[1]];
  splitTs.forEach((splitT, sIdx) => {
    const pt = sampleTrackAt(track, splitT);
    const px = mapX(pt.x);
    const py = mapY(pt.y);
    const nx = -pt.ty;
    const ny = pt.tx;

    if (sIdx === 0) {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.atan2(pt.ty * drawH, pt.tx * drawW));
      for (let r = -3; r < 3; r++) {
        for (let c = 0; c < 2; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#FFFFFF' : '#090C12';
          ctx.fillRect(c * 3 - 3, r * 3, 3, 3);
        }
      }
      ctx.restore();
    } else {
      ctx.strokeStyle = sectorColors[sIdx];
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(px - nx * 13, py - ny * 13);
      ctx.lineTo(px + nx * 13, py + ny * 13);
      ctx.stroke();
    }
  });

  // 14. Pink SPEED TRAP Marker Dot
  const stPt = sampleTrackAt(track, circuit.speedTrapT);
  const stX = mapX(stPt.x) - stPt.ty * 15;
  const stY = mapY(stPt.y) + stPt.tx * 15;
  ctx.fillStyle = '#EC4899';
  ctx.beginPath();
  ctx.arc(stX, stY, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

export const F1TrackCanvas: React.FC<F1TrackCanvasProps> = ({
  circuitId,
  compound,
  phase,
  status,
  pitRequested,
  cameraView,
  isStartSequence,
  greenFlagFlash,
  resetSignal,
  onTelemetry,
  onPlayerPitStageChange,
  canvasRefExternal,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticLayerRef = useRef<HTMLCanvasElement | null>(null);
  const staticKeyRef = useRef<string>('');
  const redrawTriggerRef = useRef<() => void>(() => {});

  const compiledTrack = useMemo<CompiledTrack>(() => {
    return compileTrack(CIRCUITS[circuitId].controlPoints, 340);
  }, [circuitId]);

  const compiledPitLane = useMemo<CompiledPitLane>(() => {
    return compilePitLane(CIRCUITS[circuitId], compiledTrack, 80);
  }, [circuitId, compiledTrack]);

  const propsRef = useRef({
    circuitId,
    compound,
    phase,
    status,
    pitRequested,
    cameraView,
    isStartSequence,
    greenFlagFlash,
    compiledTrack,
    compiledPitLane,
    onTelemetry,
    onPlayerPitStageChange,
  });

  propsRef.current = {
    circuitId,
    compound,
    phase,
    status,
    pitRequested,
    cameraView,
    isStartSequence,
    greenFlagFlash,
    compiledTrack,
    compiledPitLane,
    onTelemetry,
    onPlayerPitStageChange,
  };

  // Mutable simulation state (never causes 60Hz React state updates)
  const simRef = useRef({
    progress: 0,
    playerPitStage: 'on_track' as PitStage,
    playerPitU: 0,
    rivals: createInitialRivalStates() as RivalSimState[],
    safetyCarProgress: 0.06,
    sparks: [] as SparkParticle[],
    lastFrameMs: 0,
    lastPaintMs: 0,
    lastEmitMs: 0,
    camX: -1,
    camY: -1,
    camZoom: 1,
    lastSector: 1 as 1 | 2 | 3,
    sectorStatuses: ['none', 'none', 'none'] as [SectorStatus, SectorStatus, SectorStatus],
    lapStartMs: 0,
    lastLapTimeText: '--:--.---',
    bestLapSeconds: null as number | null,
    bestLapTimeText: '--:--.---',
    pitEventMessage: null as string | null,
    pitEventUntilMs: 0,
  });

  const setPlayerPitStage = (nextStage: PitStage) => {
    if (simRef.current.playerPitStage !== nextStage) {
      simRef.current.playerPitStage = nextStage;
      propsRef.current.onPlayerPitStageChange(nextStage);
    }
  };

  // Respond smoothly to pitRequested toggle (NO teleport!)
  useEffect(() => {
    const sim = simRef.current;
    if (pitRequested) {
      if (sim.playerPitStage === 'on_track') {
        if (sim.progress <= 0.002) {
          // If starting fresh from grid, smoothly enter pit lane entrance (no instant teleport)
          sim.playerPitU = 0;
          setPlayerPitStage('entering_pit');
        } else {
          // BOX THIS LAP: continue naturally around circuit until pitEntryT!
          setPlayerPitStage('in_lap');
        }
      } else if (sim.playerPitStage === 'exiting_pit') {
        // Re-requested while still exiting -> box on next lap
        setPlayerPitStage('in_lap');
      }
    } else {
      if (sim.playerPitStage === 'in_lap') {
        // Cancel box call before reaching pit entry -> stay on track!
        setPlayerPitStage('on_track');
      } else if (
        sim.playerPitStage === 'in_box' ||
        sim.playerPitStage === 'entering_pit'
      ) {
        // Smoothly drive out of the pit box along pit exit lane!
        setPlayerPitStage('exiting_pit');
      }
    }
    redrawTriggerRef.current();
  }, [pitRequested]);

  // Reset positions cleanly on explicit reset or circuit switch
  useEffect(() => {
    simRef.current.progress = 0;
    simRef.current.playerPitStage = 'on_track';
    simRef.current.playerPitU = 0;
    simRef.current.rivals = createInitialRivalStates();
    simRef.current.safetyCarProgress = 0.06;
    simRef.current.sparks = [];
    simRef.current.camX = -1;
    simRef.current.camY = -1;
    simRef.current.lastSector = 1;
    simRef.current.sectorStatuses = ['none', 'none', 'none'];
    simRef.current.lapStartMs = 0;
    simRef.current.lastLapTimeText = '--:--.---';
    simRef.current.bestLapSeconds = null;
    simRef.current.bestLapTimeText = '--:--.---';
    simRef.current.pitEventMessage = null;
    simRef.current.pitEventUntilMs = 0;

    propsRef.current.onPlayerPitStageChange('on_track');

    const snap = computeTelemetry({
      circuit: CIRCUITS[propsRef.current.circuitId],
      track: propsRef.current.compiledTrack,
      progress: 0,
      phase: propsRef.current.phase,
      status: propsRef.current.status,
      playerCompound: propsRef.current.compound,
      playerPitStage: 'on_track',
      distanceToPitKm: 0,
      pitEventMessage: null,
      rivalProgresses: simRef.current.rivals.map((r) => r.progress),
      rivalCompounds: simRef.current.rivals.map((r) => r.compound),
      rivalInPits: simRef.current.rivals.map(() => false),
      sectorStatuses: simRef.current.sectorStatuses,
      lastLapTimeText: '--:--.---',
      bestLapTimeText: '--:--.---',
      isStartSequence: propsRef.current.isStartSequence,
    });
    propsRef.current.onTelemetry(snap);
    redrawTriggerRef.current();
  }, [resetSignal, circuitId]);

  // Wake renderer whenever visual props change
  useEffect(() => {
    redrawTriggerRef.current();
  }, [compound, phase, status, cameraView, isStartSequence, greenFlagFlash]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = container.clientWidth || 780;
    let height = container.clientHeight || 430;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;
    let loopActive = false;

    const invalidateStaticAndRedraw = () => {
      staticKeyRef.current = '';
      startLoop();
    };

    const ensureStaticLayer = (
      cId: CircuitId,
      track: CompiledTrack,
      pitLane: CompiledPitLane,
      activePhase: TimerPhase,
      highlightPitLane: boolean
    ): HTMLCanvasElement => {
      const circuit = CIRCUITS[cId];
      const aerialImg = getAerialImage(circuit.aerialImageUrl, invalidateStaticAndRedraw);
      const imgReady = aerialImg ? 'img' : 'fallback';
      const key = `${cId}:${activePhase}:${highlightPitLane ? 'pit' : 'std'}:${imgReady}:${width}:${height}:${dpr}`;
      if (!staticLayerRef.current) {
        staticLayerRef.current = document.createElement('canvas');
      }
      if (staticKeyRef.current !== key) {
        const off = staticLayerRef.current;
        off.width = Math.floor(width * dpr);
        off.height = Math.floor(height * dpr);
        const offCtx = off.getContext('2d');
        if (offCtx) {
          offCtx.save();
          offCtx.scale(dpr, dpr);
          offCtx.clearRect(0, 0, width, height);
          renderStaticTrackLayer(
            offCtx,
            width,
            height,
            cId,
            track,
            pitLane,
            activePhase,
            highlightPitLane,
            aerialImg
          );
          offCtx.restore();
        }
        staticKeyRef.current = key;
      }
      return staticLayerRef.current;
    };

    const resizeCanvas = () => {
      if (!container || !canvas) return;
      if (container.clientWidth < 10 || container.clientHeight < 10) return;
      width = Math.max(280, container.clientWidth);
      height = Math.max(240, container.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      staticKeyRef.current = '';
      startLoop();
    };

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const drawFrame = (nowMs: number) => {
      const sim = simRef.current;
      const {
        circuitId: cId,
        compound: activeCompound,
        phase: activePhase,
        status: activeStatus,
        pitRequested: activePitReq,
        cameraView: activeCam,
        isStartSequence: startingLights,
        greenFlagFlash: greenFlash,
        compiledTrack: track,
        compiledPitLane: pitLane,
        onTelemetry: emitTelemetry,
      } = propsRef.current;

      // Battery-friendly ~30fps cap while running
      if (
        sim.lastPaintMs > 0 &&
        nowMs - sim.lastPaintMs < 30 &&
        (activeStatus === 'running' || startingLights)
      ) {
        rafId = window.requestAnimationFrame(drawFrame);
        return;
      }

      const dt =
        sim.lastFrameMs > 0 ? Math.min(0.1, (nowMs - sim.lastFrameMs) / 1000) : 0.032;
      sim.lastFrameMs = nowMs;
      sim.lastPaintMs = nowMs;

      if (sim.pitEventMessage && nowMs > sim.pitEventUntilMs) {
        sim.pitEventMessage = null;
      }

      const circuit = CIRCUITS[cId];
      const motionFactor = prefersReducedMotion ? 0.35 : 1;

      // Advance simulation according to race phase & natural pit-lane physics
      if (activeStatus === 'running' && !startingLights) {
        if (sim.lapStartMs === 0) sim.lapStartMs = nowMs;

        if (activePhase === 'yellow') {
          // YELLOW FLAG (Long break): Safety Car leads tightly bunched train at ~44% caution speed
          const scSpeed = 0.44 * motionFactor;
          sim.safetyCarProgress += (dt / circuit.baseLapSeconds) * scSpeed;

          // If player was exiting pit lane, finish pit exit cleanly before joining SC train
          if (sim.playerPitStage === 'exiting_pit') {
            sim.playerPitU += 0.25 * dt * motionFactor;
            if (sim.playerPitU >= 1) {
              sim.playerPitU = 0;
              sim.progress = computePitExitProgress(
                sim.progress,
                circuit.pitEntryT,
                circuit.pitExitT
              );
              setPlayerPitStage('on_track');
            }
          } else {
            const targetPlayer = sim.safetyCarProgress - 0.025;
            sim.progress +=
              (targetPlayer - sim.progress) * Math.min(1, dt * 1.4) +
              (dt / circuit.baseLapSeconds) * scSpeed * 0.25;
          }

          // Bunch rivals behind Safety Car (finish any active pit exit smoothly)
          sim.rivals.forEach((rival, idx) => {
            if (rival.pitStage === 'entering_pit' || rival.pitStage === 'in_box' || rival.pitStage === 'exiting_pit') {
              stepRivalCar({
                rival,
                rivalPaceFactor: RIVAL_GRID[idx].paceFactor,
                playerProgress: sim.progress,
                playerInPit: false,
                circuit,
                track,
                dt,
                motionFactor,
                allowNewPitCalls: false,
              });
            } else {
              rival.pitStage = 'on_track';
              const slotOffset = 0.045 + idx * 0.018;
              const target = sim.safetyCarProgress - slotOffset;
              rival.progress += (target - rival.progress) * Math.min(1, dt * 1.5);
            }
          });
        } else {
          // ACTIVE RACING / NATURAL PIT ENTRY, STOP & EXIT
          const pitLaneSpeedU = 0.22 * motionFactor;

          if (sim.playerPitStage === 'on_track' || sim.playerPitStage === 'in_lap') {
            const curSample = sampleTrackAt(track, sim.progress);
            const speedMultiplier = 0.56 + (1 - curSample.curvature) * 0.74;
            const prevProg = sim.progress;
            const prevLapIdx = Math.floor(prevProg);
            const nextProg =
              prevProg + (dt / circuit.baseLapSeconds) * speedMultiplier * motionFactor;

            // Check natural pit entry crossing when BOX THIS LAP was requested!
            if (
              sim.playerPitStage === 'in_lap' &&
              didCrossTrackPoint(prevProg, nextProg, circuit.pitEntryT)
            ) {
              sim.progress = Math.floor(Math.max(0, prevProg)) + circuit.pitEntryT;
              if (sim.progress < prevProg) sim.progress += 1;
              sim.playerPitU = 0;
              setPlayerPitStage('entering_pit');
            } else {
              sim.progress = nextProg;

              // Sector timing & realistic F1 lap timer
              const curSector = getSectorForProgress(sim.progress, circuit.sectorSplits);
              if (curSector !== sim.lastSector) {
                const finishedIdx = sim.lastSector - 1;
                const roll = (Math.floor(sim.progress * 7) + finishedIdx) % 3;
                sim.sectorStatuses[finishedIdx] =
                  roll === 0 ? 'purple' : roll === 1 ? 'green' : 'yellow';
                if (curSector === 1 && Math.floor(sim.progress) > prevLapIdx) {
                  const benchmarkSec =
                    circuit.id === 'monaco'
                      ? 74.2
                      : circuit.id === 'monza'
                        ? 81.4
                        : circuit.id === 'silverstone'
                          ? 88.6
                          : 91.2;
                  const lapSec =
                    benchmarkSec + (Math.sin(sim.progress * 11.7) + 1) * 0.75;
                  sim.lastLapTimeText = formatLapTimeSeconds(lapSec);
                  sim.bestLapSeconds = pickFasterLapTime(sim.bestLapSeconds, lapSec);
                  sim.bestLapTimeText = formatLapTimeSeconds(sim.bestLapSeconds);
                  sim.lapStartMs = nowMs;
                }
                sim.lastSector = curSector;
              }
            }
          } else if (sim.playerPitStage === 'entering_pit') {
            // Smooth 80 km/h pit lane approach into the center PIT BOX (u = 0.50)
            sim.playerPitU += pitLaneSpeedU * dt;
            if (sim.playerPitU >= 0.5) {
              sim.playerPitU = 0.5;
              setPlayerPitStage('in_box');
            }
          } else if (sim.playerPitStage === 'in_box') {
            // Completely STATIONARY at u = 0.50 inside PIT BOX (0 km/h)
            sim.playerPitU = 0.5;
          } else if (sim.playerPitStage === 'exiting_pit') {
            // Smooth 80 km/h pit exit merging back onto the main straight at pitExitT
            sim.playerPitU += pitLaneSpeedU * 1.12 * dt;
            if (sim.playerPitU >= 1) {
              sim.playerPitU = 0;
              sim.progress = computePitExitProgress(
                sim.progress,
                circuit.pitEntryT,
                circuit.pitExitT
              );
              setPlayerPitStage('on_track');
            }
          }

          // Advance all 5 Rival F1 Cars — including their own realistic tire-strategy pit stops!
          const playerIsInPitLane =
            sim.playerPitStage === 'entering_pit' ||
            sim.playerPitStage === 'in_box' ||
            sim.playerPitStage === 'exiting_pit';

          sim.rivals.forEach((rival, idx) => {
            const res = stepRivalCar({
              rival,
              rivalPaceFactor: RIVAL_GRID[idx].paceFactor,
              playerProgress: sim.progress,
              playerInPit: playerIsInPitLane,
              circuit,
              track,
              dt,
              motionFactor,
              allowNewPitCalls: true,
            });
            if (res.eventMessage) {
              sim.pitEventMessage = res.eventMessage;
              sim.pitEventUntilMs = nowMs + 6500;
            }
          });

          sim.safetyCarProgress =
            Math.max(sim.progress, ...sim.rivals.map((r) => r.progress)) + 0.04;
        }
      }

      const distToPitNorm =
        sim.playerPitStage === 'in_lap'
          ? forwardTrackDelta(sim.progress, circuit.pitEntryT)
          : 0;
      const distanceToPitKm = Number((distToPitNorm * circuit.lengthKm).toFixed(2));

      const rivalInPits = sim.rivals.map(
        (r) =>
          r.pitStage === 'entering_pit' ||
          r.pitStage === 'in_box' ||
          r.pitStage === 'exiting_pit'
      );

      const telemetry = computeTelemetry({
        circuit,
        track,
        progress: sim.progress,
        phase: activePhase,
        status: activeStatus,
        playerCompound: activeCompound,
        playerPitStage: sim.playerPitStage,
        distanceToPitKm,
        pitEventMessage: sim.pitEventMessage,
        rivalProgresses: sim.rivals.map((r) => r.progress),
        rivalCompounds: sim.rivals.map((r) => r.compound),
        rivalInPits,
        sectorStatuses: [...sim.sectorStatuses] as [
          SectorStatus,
          SectorStatus,
          SectorStatus,
        ],
        lastLapTimeText: sim.lastLapTimeText,
        bestLapTimeText: sim.bestLapTimeText,
        isStartSequence: startingLights,
      });

      if (nowMs - sim.lastEmitMs >= 160 || activeStatus !== 'running') {
        sim.lastEmitMs = nowMs;
        emitTelemetry(telemetry);
      }

      const padX = Math.max(26, width * 0.04);
      const padY = Math.max(24, height * 0.055);
      const drawW = width - padX * 2;
      const drawH = height - padY * 2;
      const mapX = (nx: number) => padX + nx * drawW;
      const mapY = (ny: number) => padY + ny * drawH;

      // Player car world position (on track OR smoothly along pit lane / stationary in box)
      let carX: number;
      let carY: number;
      let carAngle: number;
      const playerOnPitPath =
        sim.playerPitStage === 'entering_pit' ||
        sim.playerPitStage === 'in_box' ||
        sim.playerPitStage === 'exiting_pit';

      if (playerOnPitPath && activeStatus !== 'idle') {
        const pitSample = samplePitLaneAt(pitLane, sim.playerPitU);
        carX = mapX(pitSample.x);
        carY = mapY(pitSample.y);
        carAngle = Math.atan2(pitSample.ty * drawH, pitSample.tx * drawW);
      } else {
        const mainSample = sampleTrackAt(track, sim.progress);
        carX = mapX(mainSample.x);
        carY = mapY(mainSample.y);
        carAngle = Math.atan2(mainSample.ty * drawH, mainSample.tx * drawW);
      }

      // Smooth camera interpolation (Overview vs Chase)
      const targetZoom = activeCam === 'chase' ? 2.4 : 1.0;
      const lookAheadX =
        activeCam === 'chase' && sim.playerPitStage !== 'in_box'
          ? Math.cos(carAngle) * 28
          : 0;
      const lookAheadY =
        activeCam === 'chase' && sim.playerPitStage !== 'in_box'
          ? Math.sin(carAngle) * 28
          : 0;
      const targetCamX = activeCam === 'chase' ? carX + lookAheadX : width / 2;
      const targetCamY = activeCam === 'chase' ? carY + lookAheadY : height / 2;

      if (sim.camX < 0 || sim.camY < 0) {
        sim.camX = targetCamX;
        sim.camY = targetCamY;
        sim.camZoom = targetZoom;
      } else {
        const lerpFactor = Math.min(1, dt * 8);
        sim.camZoom += (targetZoom - sim.camZoom) * lerpFactor;
        sim.camX += (targetCamX - sim.camX) * lerpFactor;
        sim.camY += (targetCamY - sim.camY) * lerpFactor;
      }

      // Titanium floor sparks on high-speed straights
      if (
        activeStatus === 'running' &&
        !startingLights &&
        activePhase === 'focus' &&
        !playerOnPitPath &&
        telemetry.speedKmh > 290 &&
        !prefersReducedMotion &&
        Math.random() < 0.5
      ) {
        const backX = carX - Math.cos(carAngle) * 14;
        const backY = carY - Math.sin(carAngle) * 14;
        sim.sparks.push({
          x: backX + (Math.random() - 0.5) * 4,
          y: backY + (Math.random() - 0.5) * 4,
          vx: -Math.cos(carAngle) * (35 + Math.random() * 48),
          vy: -Math.sin(carAngle) * (35 + Math.random() * 48),
          life: 1,
        });
      }

      for (let i = sim.sparks.length - 1; i >= 0; i--) {
        const sp = sim.sparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt * 3.2;
        if (sp.life <= 0) sim.sparks.splice(i, 1);
      }

      const highlightPitLane =
        activePitReq ||
        sim.playerPitStage === 'entering_pit' ||
        sim.playerPitStage === 'in_box' ||
        sim.playerPitStage === 'exiting_pit';

      const staticLayer = ensureStaticLayer(
        cId,
        track,
        pitLane,
        activePhase,
        highlightPitLane
      );

      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = '#0D1017';
      ctx.fillRect(0, 0, width, height);

      // Apply Camera Transform
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(sim.camZoom, sim.camZoom);
      ctx.translate(-sim.camX, -sim.camY);

      // Blit pre-rendered aerial satellite + circuit + connected pit lane
      ctx.drawImage(staticLayer, 0, 0, width, height);

      // Trackside FIA Marshal LED Panels
      const flashTick = Math.floor(nowMs / 320) % 2 === 0;
      const marshalPositions = [0.08, 0.24, 0.42, 0.58, 0.74, 0.9];
      marshalPositions.forEach((mt) => {
        const pt = sampleTrackAt(track, mt);
        const nx = -pt.ty;
        const ny = pt.tx;
        const mx = mapX(pt.x) + nx * 16;
        const my = mapY(pt.y) + ny * 16;

        let panelColor = 'rgba(15, 23, 42, 0.78)';
        let glowColor: string | null = null;
        if (activePhase === 'yellow' && activeStatus === 'running') {
          panelColor = flashTick ? '#FACC15' : '#854D0E';
          if (flashTick) glowColor = 'rgba(250, 204, 21, 0.42)';
        } else if (greenFlash) {
          panelColor = '#22C55E';
          glowColor = 'rgba(34, 197, 94, 0.42)';
        } else if (activeStatus === 'paused') {
          panelColor = '#EF4444';
          glowColor = 'rgba(239, 68, 68, 0.35)';
        }

        if (glowColor) {
          ctx.fillStyle = glowColor;
          ctx.beginPath();
          ctx.arc(mx, my, 8.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = panelColor;
        ctx.fillRect(mx - 3.2, my - 2.2, 6.4, 4.4);
      });

      // Active racing trail behind player car (only while on track)
      if (
        activeStatus !== 'idle' &&
        !startingLights &&
        activePhase !== 'yellow' &&
        !playerOnPitPath
      ) {
        const trailSegments = 18;
        for (let i = 0; i < trailSegments; i++) {
          const t0 = sim.progress - (i / trailSegments) * 0.065;
          const t1 = sim.progress - ((i + 1) / trailSegments) * 0.065;
          const p0 = sampleTrackAt(track, t0);
          const p1 = sampleTrackAt(track, t1);
          const alpha = (1 - i / trailSegments) * 0.65;
          ctx.strokeStyle =
            sim.playerPitStage === 'in_lap'
              ? `rgba(56, 189, 248, ${alpha})`
              : telemetry.drsActive
                ? `rgba(34, 197, 94, ${alpha})`
                : `rgba(225, 6, 0, ${alpha})`;
          ctx.lineWidth = 3.2 * (1 - i / trailSegments) + 0.8;
          ctx.beginPath();
          ctx.moveTo(mapX(p0.x), mapY(p0.y));
          ctx.lineTo(mapX(p1.x), mapY(p1.y));
          ctx.stroke();
        }
      }

      // Sparks
      for (const sp of sim.sparks) {
        ctx.fillStyle = `rgba(251, 191, 36, ${Math.max(0, sp.life)})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Safety Car on track during Yellow Flag break
      if (activePhase === 'yellow' && activeStatus !== 'idle') {
        const scSample = sampleTrackAt(track, sim.safetyCarProgress);
        const scAngle = Math.atan2(scSample.ty * drawH, scSample.tx * drawW);
        drawSafetyCar(
          ctx,
          mapX(scSample.x),
          mapY(scSample.y),
          scAngle,
          activeCam === 'chase' ? 1.05 : 0.88,
          flashTick
        );
      }

      // 5 Rival F1 Cars (both on track AND pitting smoothly into their own pit stalls!)
      const rivalPitCallouts: Array<{ code: string; x: number; y: number; inBox: boolean }> = [];

      sim.rivals.forEach((rival, idx) => {
        const profile = RIVAL_GRID[idx];
        const isOnPitPath =
          rival.pitStage === 'entering_pit' ||
          rival.pitStage === 'in_box' ||
          rival.pitStage === 'exiting_pit';

        let rx: number;
        let ry: number;
        let rAngle: number;
        let rBraking = false;

        if (isOnPitPath) {
          const ps = samplePitLaneAt(pitLane, rival.pitU);
          rx = mapX(ps.x);
          ry = mapY(ps.y);
          rAngle = Math.atan2(ps.ty * drawH, ps.tx * drawW);
          rivalPitCallouts.push({
            code: rival.code,
            x: rx,
            y: ry,
            inBox: rival.pitStage === 'in_box',
          });

          // Draw rival team pit crew while rival car is stopped in its pit stall!
          if (rival.pitStage === 'in_box') {
            drawPitCrew(ctx, rx, ry, rAngle, profile.teamColor, 0.85);
          }
        } else {
          const rSample = sampleTrackAt(track, rival.progress);
          const rAhead = sampleTrackAt(track, rival.progress + 0.03);
          rBraking =
            activeStatus === 'running' &&
            activePhase !== 'yellow' &&
            rAhead.curvature > rSample.curvature + 0.08;
          rAngle = Math.atan2(rSample.ty * drawH, rSample.tx * drawW);
          const lateralShift = (idx % 2 === 0 ? -1 : 1) * 2.3;
          rx = mapX(rSample.x) - rSample.ty * lateralShift;
          ry = mapY(rSample.y) + rSample.tx * lateralShift;
        }

        drawF1Car(
          ctx,
          rx,
          ry,
          rAngle,
          activeCam === 'chase' ? 1.0 : 0.82,
          profile.teamColor,
          profile.accentColor,
          COMPOUND_PRESETS[rival.compound].color,
          false,
          rBraking,
          isOnPitPath && flashTick
        );
      });

      // Player's Pit Crew Mechanics around stationary car in PIT BOX
      if (sim.playerPitStage === 'in_box' && activeStatus !== 'idle') {
        drawPitCrew(ctx, carX, carY, carAngle, '#F8FAFC', 1);
      }

      // Player's Primary F1 Car
      const compoundColor = COMPOUND_PRESETS[activeCompound].color;
      const pitBlink =
        playerOnPitPath && Math.floor(nowMs / 350) % 2 === 0;
      drawF1Car(
        ctx,
        carX,
        carY,
        carAngle,
        activeCam === 'chase' ? 1.18 : 0.94,
        '#E10600',
        '#FFFFFF',
        compoundColor,
        telemetry.drsActive,
        telemetry.brake > 30 && !playerOnPitPath && activePhase !== 'yellow',
        pitBlink
      );

      ctx.restore(); // End Camera Transform

      // Screen-space crisp broadcast vector labels
      const toScreenX = (wx: number) => width / 2 + (wx - sim.camX) * sim.camZoom;
      const toScreenY = (wy: number) => height / 2 + (wy - sim.camY) * sim.camZoom;

      // 1. Official FIA Numbered Turn Circles (1..18)
      if (width >= 420 || activeCam === 'chase') {
        ctx.font = '700 8.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const tn of circuit.turnNumbers) {
          const pt = sampleTrackAt(track, tn.t);
          const nx = -pt.ty * tn.side;
          const ny = pt.tx * tn.side;
          const dist = tn.dist ?? 19;
          const sx = toScreenX(mapX(pt.x) + nx * dist);
          const sy = toScreenY(mapY(pt.y) + ny * dist);
          if (sx > 12 && sx < width - 12 && sy > 36 && sy < height - 28) {
            ctx.fillStyle = 'rgba(13, 17, 25, 0.88)';
            ctx.beginPath();
            ctx.arc(sx, sy, 7.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(241, 245, 249, 0.72)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = '#FFFFFF';
            ctx.fillText(String(tn.num), sx, sy + 0.5);
          }
        }
        ctx.textBaseline = 'alphabetic';
      }

      // 2. DRS ZONE 1 & SPEED TRAP broadcast tags
      if (width >= 460 || activeCam === 'chase') {
        const drsPt = sampleTrackAt(track, circuit.drsLabelT);
        const drsSx = toScreenX(mapX(drsPt.x) - drsPt.ty * -15);
        const drsSy = toScreenY(mapY(drsPt.y) + drsPt.tx * -15);
        if (drsSx > 36 && drsSx < width - 36 && drsSy > 40 && drsSy < height - 30) {
          const drsText = activePhase === 'yellow' ? 'DRS OFF' : 'DRS ZONE 1';
          ctx.fillStyle = 'rgba(11, 15, 24, 0.78)';
          ctx.fillRect(drsSx - 30, drsSy - 7, 60, 13);
          ctx.fillStyle = activePhase === 'yellow' ? '#FACC15' : '#4ADE80';
          ctx.font = '700 8px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(drsText, drsSx, drsSy + 2.5);
        }

        const stPt = sampleTrackAt(track, circuit.speedTrapT);
        const stSx = toScreenX(mapX(stPt.x) - stPt.ty * 29);
        const stSy = toScreenY(mapY(stPt.y) + stPt.tx * 29);
        if (stSx > 40 && stSx < width - 40 && stSy > 40 && stSy < height - 24) {
          ctx.fillStyle = 'rgba(226, 200, 232, 0.88)';
          ctx.fillRect(stSx - 32, stSy - 6.5, 64, 13);
          ctx.fillStyle = '#1E1B2E';
          ctx.font = '700 8px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('SPEED TRAP', stSx, stSy + 2.5);
        }
      }

      // 3. Sector S2 / S3 labels
      const sectorColors = ['#E10600', '#38BDF8', '#D8B4FE'];
      [circuit.sectorSplits[0], circuit.sectorSplits[1]].forEach((splitT, idx) => {
        const pt = sampleTrackAt(track, splitT);
        const nx = -pt.ty;
        const ny = pt.tx;
        const sx = toScreenX(mapX(pt.x) + nx * 21);
        const sy = toScreenY(mapY(pt.y) + ny * 21);
        if (sx > 14 && sx < width - 14 && sy > 36 && sy < height - 20) {
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          drawOutlinedText(ctx, `S${idx + 2}`, sx, sy + 3, sectorColors[idx + 1]);
        }
      });

      // 4. Japanese Corner Names
      ctx.font = '700 11px "Noto Sans JP", sans-serif';
      ctx.textAlign = 'center';
      for (const corner of circuit.corners) {
        const pt = sampleTrackAt(track, corner.t);
        const sx = toScreenX(mapX(pt.x) + corner.offsetX);
        const sy = toScreenY(mapY(pt.y) + corner.offsetY);
        if (sx > 28 && sx < width - 28 && sy > 44 && sy < height - 26) {
          drawOutlinedText(ctx, corner.name, sx, sy, '#F8FAFC');
        }
      }

      // 5. Suzuka Ferris Wheel Label
      if (circuit.ferrisWheel) {
        const fwSx = toScreenX(mapX(circuit.ferrisWheel.x));
        const fwSy = toScreenY(
          mapY(circuit.ferrisWheel.y) +
            circuit.ferrisWheel.radius * Math.min(width / 820, height / 430) +
            14
        );
        if (fwSx > 24 && fwSx < width - 24 && fwSy > 40 && fwSy < height - 6) {
          ctx.font = '700 11px "Noto Sans JP", sans-serif';
          ctx.textAlign = 'center';
          drawOutlinedText(ctx, '観覧車', fwSx, fwSy, '#FFFFFF');
        }
      }

      // 6. PIT BOX label when player is entering/in pit
      if (highlightPitLane && pitLane.samples.length >= 2) {
        const midPit = samplePitLaneAt(pitLane, 0.5);
        const sx = toScreenX(mapX(midPit.x));
        const sy = toScreenY(mapY(midPit.y)) + 18 * Math.min(1.3, sim.camZoom);
        if (sx > 20 && sx < width - 20 && sy > 24 && sy < height - 10) {
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          drawOutlinedText(ctx, 'PIT BOX', sx, sy, '#FACC15');
        }
      }

      // 7. Rival Pit Stop Live Callout Badges (e.g. "LEC · PIT")
      for (const rc of rivalPitCallouts) {
        const rsx = toScreenX(rc.x);
        const rsy = toScreenY(rc.y);
        const label = rc.inBox ? `${rc.code} · STOP` : `${rc.code} · PIT`;
        const w = 58;
        ctx.fillStyle = 'rgba(11, 15, 24, 0.9)';
        ctx.fillRect(rsx - w / 2, rsy - 24, w, 13);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1;
        ctx.strokeRect(rsx - w / 2, rsy - 24, w, 13);
        ctx.fillStyle = '#BAE6FD';
        ctx.font = '700 8px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, rsx, rsy - 14.5);
      }

      // 8. YOU & SC Driver Tags
      const youSx = toScreenX(carX);
      const youSy = toScreenY(carY);
      if (activeCam === 'overview' || playerOnPitPath || sim.playerPitStage === 'in_lap') {
        const tagLabel =
          sim.playerPitStage === 'in_box'
            ? 'YOU · STOP'
            : sim.playerPitStage === 'entering_pit'
              ? 'YOU · PIT IN'
              : sim.playerPitStage === 'exiting_pit'
                ? 'YOU · PIT OUT'
                : sim.playerPitStage === 'in_lap'
                  ? 'YOU · BOX'
                  : 'YOU';
        const tagW =
          sim.playerPitStage === 'on_track'
            ? 36
            : sim.playerPitStage === 'in_lap'
              ? 60
              : 72;
        const borderColor =
          sim.playerPitStage === 'in_box'
            ? '#FACC15'
            : playerOnPitPath || sim.playerPitStage === 'in_lap'
              ? '#38BDF8'
              : '#E10600';
        ctx.fillStyle = 'rgba(11, 13, 18, 0.92)';
        ctx.fillRect(youSx - tagW / 2, youSy - 26, tagW, 15);
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(youSx - tagW / 2, youSy - 26, tagW, 15);
        ctx.fillStyle =
          sim.playerPitStage === 'in_box'
            ? '#FEF08A'
            : sim.playerPitStage === 'on_track'
              ? '#FFFFFF'
              : '#BAE6FD';
        ctx.font = '700 8.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(tagLabel, youSx, youSy - 15.5);
      }

      if (activePhase === 'yellow' && activeStatus !== 'idle') {
        const scSample = sampleTrackAt(track, sim.safetyCarProgress);
        const scSx = toScreenX(mapX(scSample.x));
        const scSy = toScreenY(mapY(scSample.y));
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(scSx - 14, scSy - 24, 28, 13);
        ctx.fillStyle = '#0B0D12';
        ctx.font = '700 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('SC', scSx, scSy - 14.5);
      }

      // Speed lines in chase view at >250 km/h
      if (
        activeCam === 'chase' &&
        activeStatus === 'running' &&
        !startingLights &&
        activePhase !== 'yellow' &&
        !playerOnPitPath &&
        telemetry.speedKmh > 250 &&
        !prefersReducedMotion
      ) {
        const intensity = Math.min(1, (telemetry.speedKmh - 250) / 90);
        ctx.strokeStyle = `rgba(255, 255, 255, ${intensity * 0.16})`;
        ctx.lineWidth = 1.2;
        const seed = Math.floor(nowMs / 50);
        for (let i = 0; i < 8; i++) {
          const ang = ((i * 45 + seed * 19) % 360) * (Math.PI / 180);
          const r1 = Math.min(width, height) * 0.42;
          const r2 = r1 + 24 + intensity * 22;
          ctx.beginPath();
          ctx.moveTo(
            width / 2 + Math.cos(ang) * r1,
            height / 2 + Math.sin(ang) * r1
          );
          ctx.lineTo(
            width / 2 + Math.cos(ang) * r2,
            height / 2 + Math.sin(ang) * r2
          );
          ctx.stroke();
        }
      }

      ctx.restore();

      const cameraSettled =
        Math.abs(sim.camZoom - targetZoom) < 0.01 &&
        Math.abs(sim.camX - targetCamX) < 0.5 &&
        Math.abs(sim.camY - targetCamY) < 0.5;

      if (
        activeStatus === 'running' ||
        startingLights ||
        greenFlash ||
        !cameraSettled ||
        sim.sparks.length > 0
      ) {
        rafId = window.requestAnimationFrame(drawFrame);
      } else {
        loopActive = false;
      }
    };

    const startLoop = () => {
      if (loopActive) return;
      loopActive = true;
      simRef.current.lastFrameMs = 0;
      rafId = window.requestAnimationFrame(drawFrame);
    };

    redrawTriggerRef.current = startLoop;

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(container);

    return () => {
      loopActive = false;
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid="f1-track-viewport"
      data-status={status}
      data-phase={phase}
      data-pit-stage={simRef.current.playerPitStage}
      data-circuit={circuitId}
      data-camera={cameraView}
      className="relative w-full h-[270px] sm:h-[400px] lg:h-[450px] bg-[#0D1017] overflow-hidden select-none"
    >
      <canvas
        ref={(el) => {
          canvasRef.current = el;
          if (canvasRefExternal) {
            canvasRefExternal.current = el;
          }
        }}
        className="block w-full h-full"
        aria-label="F1サーキット空撮走行アニメーション"
      />
    </div>
  );
};
