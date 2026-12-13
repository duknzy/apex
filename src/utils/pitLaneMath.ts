import { CircuitDefinition, CircuitPoint, PitStage, TireCompound } from '../types/study';
import { CompiledTrack, RIVAL_GRID, sampleTrackAt } from './circuitMath';

export interface SampledPitPoint {
  x: number;
  y: number;
  tx: number;
  ty: number;
  u: number; // 0..1 along pit lane from entry to exit
}

export interface CompiledPitLane {
  samples: SampledPitPoint[];
  totalArcLength: number;
}

export interface RivalSimState {
  code: string;
  progress: number;
  compound: TireCompound;
  pitStage: PitStage;
  pitU: number; // 0..1 along pit lane
  stallU: number; // assigned garage box position along pit lane
  boxTimerSec: number; // remaining stationary pit service seconds
  nextPitTriggerProgress: number; // progress at which rival gets "box this lap" call
  pitStopsDone: number;
}

// Distinct garage box locations along the pit lane (player YOU uses 0.50)
export const RIVAL_STALL_POSITIONS = [0.34, 0.42, 0.58, 0.66, 0.74] as const;

// Staggered realistic first pit windows (in laps) so rival pit strategy happens naturally during sessions
const INITIAL_PIT_LAPS = [2.6, 0.72, 1.72, 4.5, 3.55] as const;

export function nextStrategyCompound(current: TireCompound): TireCompound {
  if (current === 'soft') return 'medium';
  if (current === 'medium') return 'hard';
  if (current === 'hard') return 'soft';
  return 'medium';
}

export function createInitialRivalStates(): RivalSimState[] {
  return RIVAL_GRID.map((rival, idx) => ({
    code: rival.code,
    progress: rival.initialOffset,
    compound: rival.compound,
    pitStage: 'on_track',
    pitU: 0,
    stallU: RIVAL_STALL_POSITIONS[idx % RIVAL_STALL_POSITIONS.length],
    boxTimerSec: 0,
    nextPitTriggerProgress: INITIAL_PIT_LAPS[idx % INITIAL_PIT_LAPS.length],
    pitStopsDone: 0,
  }));
}

function catmullRomOpen(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Compiles a smooth continuous pit lane curve anchored directly to the main track
 * at circuit.pitEntryT (u = 0) and circuit.pitExitT (u = 1), eliminating any teleport or kink.
 */
export function compilePitLane(
  circuit: CircuitDefinition,
  track: CompiledTrack,
  sampleCount = 80
): CompiledPitLane {
  const entryPt = sampleTrackAt(track, circuit.pitEntryT);
  const exitPt = sampleTrackAt(track, circuit.pitExitT);

  const pts: CircuitPoint[] = [
    { x: entryPt.x, y: entryPt.y },
    ...circuit.pitLanePoints,
    { x: exitPt.x, y: exitPt.y },
  ];

  const rawPoints: CircuitPoint[] = [];
  const segSteps = 16;
  const lastIdx = pts.length - 1;
  for (let i = 0; i < lastIdx; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(lastIdx, i + 2)];
    for (let s = 0; s < segSteps; s++) {
      const u = s / segSteps;
      rawPoints.push({
        x: catmullRomOpen(p0.x, p1.x, p2.x, p3.x, u),
        y: catmullRomOpen(p0.y, p1.y, p2.y, p3.y, u),
      });
    }
  }
  rawPoints.push(pts[lastIdx]);

  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i < rawPoints.length; i++) {
    total += Math.hypot(
      rawPoints[i].x - rawPoints[i - 1].x,
      rawPoints[i].y - rawPoints[i - 1].y
    );
    cumLen.push(total);
  }

  const uniformPts: CircuitPoint[] = [];
  let rawIdx = 0;
  for (let i = 0; i < sampleCount; i++) {
    const target = (i / (sampleCount - 1)) * total;
    while (rawIdx < rawPoints.length - 2 && cumLen[rawIdx + 1] < target) {
      rawIdx++;
    }
    const segStart = cumLen[rawIdx];
    const segEnd = cumLen[rawIdx + 1];
    const frac = segEnd > segStart ? (target - segStart) / (segEnd - segStart) : 0;
    const a = rawPoints[rawIdx];
    const b = rawPoints[rawIdx + 1];
    uniformPts.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
    });
  }

  const samples: SampledPitPoint[] = uniformPts.map((curr, idx) => {
    const prev = uniformPts[Math.max(0, idx - 1)];
    const next = uniformPts[Math.min(uniformPts.length - 1, idx + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    return {
      x: curr.x,
      y: curr.y,
      tx: dx / len,
      ty: dy / len,
      u: idx / (uniformPts.length - 1),
    };
  });

  return { samples, totalArcLength: total };
}

export function samplePitLaneAt(pitLane: CompiledPitLane, uRaw: number): SampledPitPoint {
  const u = Math.max(0, Math.min(1, uRaw));
  const n = pitLane.samples.length;
  const scaled = u * (n - 1);
  const i0 = Math.min(n - 2, Math.floor(scaled));
  const i1 = i0 + 1;
  const frac = scaled - i0;
  const a = pitLane.samples[i0];
  const b = pitLane.samples[i1];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    tx: a.tx + (b.tx - a.tx) * frac,
    ty: a.ty + (b.ty - a.ty) * frac,
    u,
  };
}

/**
 * Returns normalized forward track distance [0..1) from current progress to targetT.
 */
export function forwardTrackDelta(currentProgress: number, targetT: number): number {
  const cur = ((currentProgress % 1) + 1) % 1;
  const tgt = ((targetT % 1) + 1) % 1;
  return (tgt - cur + 1) % 1;
}

/**
 * Checks whether advancing monotonically from prevProgress to nextProgress
 * crossed the normalized track coordinate targetT (handling 1.0 -> 0.0 wrap).
 */
export function didCrossTrackPoint(
  prevProgress: number,
  nextProgress: number,
  targetT: number
): boolean {
  const step = nextProgress - prevProgress;
  if (step <= 0) return false;
  if (step >= 1) return true;
  const distBefore = forwardTrackDelta(prevProgress, targetT);
  return distBefore === 0 || distBefore <= step;
}

/**
 * Maps a pit exit crossing cleanly onto the next continuous lap progress coordinate
 * so lap counters and gap standings remain accurate after leaving the pits.
 */
export function computePitExitProgress(
  progressAtPitEntry: number,
  pitEntryT: number,
  pitExitT: number
): number {
  const lapBase = Math.floor(Math.max(0, progressAtPitEntry));
  // If pit entry is near the end of the lap (>0.5) and exit is after start/finish (<0.5),
  // the car crossed the start/finish line inside the pit lane -> advance to next lap!
  const crossedFinish = pitEntryT > 0.5 && pitExitT < 0.5;
  return lapBase + (crossedFinish ? 1 : 0) + pitExitT;
}

export interface RivalStepResult {
  eventMessage: string | null;
}

/**
 * Advances a single rival car's pit strategy and track/pit motion for one simulation frame.
 */
export function stepRivalCar(params: {
  rival: RivalSimState;
  rivalPaceFactor: number;
  playerProgress: number;
  playerInPit: boolean;
  circuit: CircuitDefinition;
  track: CompiledTrack;
  dt: number;
  motionFactor: number;
  allowNewPitCalls: boolean;
}): RivalStepResult {
  const {
    rival,
    rivalPaceFactor,
    playerProgress,
    playerInPit,
    circuit,
    track,
    dt,
    motionFactor,
    allowNewPitCalls,
  } = params;

  let eventMessage: string | null = null;
  const pitLaneSpeedU = 0.21 * motionFactor; // ~2.4s entry, ~2.4s exit at 80 km/h limiter

  if (rival.pitStage === 'on_track' || rival.pitStage === 'in_lap') {
    const rSample = sampleTrackAt(track, rival.progress);
    const rSpeedMult = 0.56 + (1 - rSample.curvature) * 0.74;
    const gapToPlayer = rival.progress - playerProgress;
    // Gentle slipstream keeps field racing closely when player is on track
    const packPull = playerInPit
      ? 0
      : Math.max(-0.075, Math.min(0.075, -gapToPlayer * 0.45));
    const pace = 1 / rivalPaceFactor + packPull;
    const prevProg = rival.progress;
    const nextProg =
      prevProg + (dt / circuit.baseLapSeconds) * rSpeedMult * pace * motionFactor;

    // Trigger natural "box this lap" call when reaching tire stint window
    if (
      rival.pitStage === 'on_track' &&
      allowNewPitCalls &&
      nextProg >= rival.nextPitTriggerProgress
    ) {
      rival.pitStage = 'in_lap';
    }

    if (
      rival.pitStage === 'in_lap' &&
      didCrossTrackPoint(prevProg, nextProg, circuit.pitEntryT)
    ) {
      rival.progress = Math.floor(Math.max(0, prevProg)) + circuit.pitEntryT;
      if (rival.progress < prevProg) rival.progress += 1;
      rival.pitStage = 'entering_pit';
      rival.pitU = 0;
      eventMessage = `${rival.code} がピットレーンへ進入！タイヤ交換を実施します。`;
    } else {
      rival.progress = nextProg;
    }
    return { eventMessage };
  }

  if (rival.pitStage === 'entering_pit') {
    rival.pitU += pitLaneSpeedU * dt;
    if (rival.pitU >= rival.stallU) {
      rival.pitU = rival.stallU;
      rival.pitStage = 'in_box';
      // Realistic F1 stationary pit stop time: ~2.6s to 3.4s
      rival.boxTimerSec = 2.6 + ((rival.pitStopsDone * 0.3 + rival.stallU) % 0.8);
    }
    return { eventMessage };
  }

  if (rival.pitStage === 'in_box') {
    rival.boxTimerSec -= dt;
    if (rival.boxTimerSec <= 0) {
      const nextComp = nextStrategyCompound(rival.compound);
      rival.compound = nextComp;
      rival.pitStopsDone += 1;
      rival.pitStage = 'exiting_pit';
      const compLabel =
        nextComp === 'soft' ? 'SOFT' : nextComp === 'medium' ? 'MEDIUM' : 'HARD';
      eventMessage = `${rival.code} ピット作業完了（${compLabel}装着）— ピットアウト！`;
    }
    return { eventMessage };
  }

  if (rival.pitStage === 'exiting_pit') {
    rival.pitU += pitLaneSpeedU * dt;
    if (rival.pitU >= 1) {
      rival.pitU = 0;
      rival.pitStage = 'on_track';
      rival.progress = computePitExitProgress(
        rival.progress,
        circuit.pitEntryT,
        circuit.pitExitT
      );
      // Schedule next stint pit stop 3.6–4.8 laps later
      rival.nextPitTriggerProgress = rival.progress + 3.6 + rival.stallU * 1.4;
    }
  }

  return { eventMessage };
}
