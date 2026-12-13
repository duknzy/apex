import {
  CircuitDefinition,
  CircuitPoint,
  SectorStatus,
  StandingEntry,
  TelemetrySnapshot,
  TimerPhase,
  TimerStatus,
  TireCompound,
} from '../types/study';

export interface SampledTrackPoint {
  x: number;
  y: number;
  tx: number;
  ty: number;
  angle: number;
  curvature: number;
  t: number;
}

export interface CompiledTrack {
  samples: SampledTrackPoint[];
  totalArcLength: number;
}

export interface RivalProfile {
  code: string;
  name: string;
  teamColor: string;
  accentColor: string;
  compound: TireCompound;
  paceFactor: number; // relative to baseLapSeconds
  initialOffset: number; // starting grid stagger
}

export const RIVAL_GRID: RivalProfile[] = [
  {
    code: 'VER',
    name: 'M. Verstappen',
    teamColor: '#1D4ED8',
    accentColor: '#FACC15',
    compound: 'medium',
    paceFactor: 0.985,
    initialOffset: 0.036,
  },
  {
    code: 'LEC',
    name: 'C. Leclerc',
    teamColor: '#B91C1C',
    accentColor: '#FFFFFF',
    compound: 'soft',
    paceFactor: 0.995,
    initialOffset: 0.024,
  },
  {
    code: 'NOR',
    name: 'L. Norris',
    teamColor: '#F97316',
    accentColor: '#0F172A',
    compound: 'soft',
    paceFactor: 1.005,
    initialOffset: 0.012,
  },
  {
    code: 'HAM',
    name: 'L. Hamilton',
    teamColor: '#94A3B8',
    accentColor: '#14B8A6',
    compound: 'hard',
    paceFactor: 1.018,
    initialOffset: -0.012,
  },
  {
    code: 'ALO',
    name: 'F. Alonso',
    teamColor: '#10B981',
    accentColor: '#BEF264',
    compound: 'medium',
    paceFactor: 1.028,
    initialOffset: -0.024,
  },
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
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

export function compileTrack(
  controlPoints: CircuitPoint[],
  sampleCount = 360
): CompiledTrack {
  const n = controlPoints.length;
  if (n < 3) {
    throw new Error('Circuit requires at least 3 control points.');
  }

  const rawStepsPerSeg = 24;
  const rawPoints: CircuitPoint[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = controlPoints[(i - 1 + n) % n];
    const p1 = controlPoints[i];
    const p2 = controlPoints[(i + 1) % n];
    const p3 = controlPoints[(i + 2) % n];
    for (let s = 0; s < rawStepsPerSeg; s++) {
      const u = s / rawStepsPerSeg;
      rawPoints.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, u),
        y: catmullRom(p0.y, p1.y, p2.y, p3.y, u),
      });
    }
  }

  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 1; i <= rawPoints.length; i++) {
    const a = rawPoints[i - 1];
    const b = rawPoints[i % rawPoints.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cumLen.push(total);
  }

  const uniformPts: CircuitPoint[] = [];
  let rawIdx = 0;
  for (let i = 0; i < sampleCount; i++) {
    const target = (i / sampleCount) * total;
    while (rawIdx < rawPoints.length - 1 && cumLen[rawIdx + 1] < target) {
      rawIdx++;
    }
    const segStart = cumLen[rawIdx];
    const segEnd = cumLen[rawIdx + 1];
    const frac = segEnd > segStart ? (target - segStart) / (segEnd - segStart) : 0;
    const a = rawPoints[rawIdx];
    const b = rawPoints[(rawIdx + 1) % rawPoints.length];
    uniformPts.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
    });
  }

  const samples: SampledTrackPoint[] = [];
  const win = 5;
  for (let i = 0; i < sampleCount; i++) {
    const prev = uniformPts[(i - win + sampleCount) % sampleCount];
    const curr = uniformPts[i];
    const next = uniformPts[(i + win) % sampleCount];

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const angle = Math.atan2(ty, tx);

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const mag1 = Math.hypot(v1x, v1y) || 1;
    const mag2 = Math.hypot(v2x, v2y) || 1;
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
    const turnAngle = Math.acos(dot);
    const curvature = Math.min(1, turnAngle / 0.85);

    samples.push({
      x: curr.x,
      y: curr.y,
      tx,
      ty,
      angle,
      curvature,
      t: i / sampleCount,
    });
  }

  const smoothed = samples.map((s, idx) => {
    let acc = 0;
    const radius = 4;
    for (let k = -radius; k <= radius; k++) {
      acc += samples[(idx + k + sampleCount) % sampleCount].curvature;
    }
    return {
      ...s,
      curvature: acc / (radius * 2 + 1),
    };
  });

  return {
    samples: smoothed,
    totalArcLength: total,
  };
}

export function sampleTrackAt(track: CompiledTrack, tRaw: number): SampledTrackPoint {
  const t = ((tRaw % 1) + 1) % 1;
  const n = track.samples.length;
  const scaled = t * n;
  const i0 = Math.floor(scaled) % n;
  const i1 = (i0 + 1) % n;
  const frac = scaled - Math.floor(scaled);
  const a = track.samples[i0];
  const b = track.samples[i1];

  let dAngle = b.angle - a.angle;
  while (dAngle > Math.PI) dAngle -= Math.PI * 2;
  while (dAngle < -Math.PI) dAngle += Math.PI * 2;

  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    tx: a.tx + (b.tx - a.tx) * frac,
    ty: a.ty + (b.ty - a.ty) * frac,
    angle: a.angle + dAngle * frac,
    curvature: a.curvature + (b.curvature - a.curvature) * frac,
    t,
  };
}

export function getSectorForProgress(
  t: number,
  sectorSplits: [number, number]
): 1 | 2 | 3 {
  const norm = ((t % 1) + 1) % 1;
  if (norm < sectorSplits[0]) return 1;
  if (norm < sectorSplits[1]) return 2;
  return 3;
}

export function isInDrsZone(t: number, drsZones: Array<[number, number]>): boolean {
  const norm = ((t % 1) + 1) % 1;
  return drsZones.some(([start, end]) => norm >= start && norm <= end);
}

export function getNearestCornerName(
  t: number,
  circuit: CircuitDefinition
): string {
  const norm = ((t % 1) + 1) % 1;
  let bestName = 'ホームストレート';
  let bestDist = 0.085;
  for (const corner of circuit.corners) {
    const rawDiff = Math.abs(norm - corner.t);
    const wrappedDiff = Math.min(rawDiff, 1 - rawDiff);
    if (wrappedDiff < bestDist) {
      bestDist = wrappedDiff;
      bestName = corner.name;
    }
  }
  return bestName;
}

export function speedToGear(speedKmh: number): number {
  if (speedKmh < 82) return 1;
  if (speedKmh < 122) return 2;
  if (speedKmh < 162) return 3;
  if (speedKmh < 204) return 4;
  if (speedKmh < 244) return 5;
  if (speedKmh < 278) return 6;
  if (speedKmh < 306) return 7;
  return 8;
}

export function formatLapTimeSeconds(seconds: number): string {
  if (seconds <= 0) return '--:--.---';
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  const whole = Math.floor(rem);
  const ms = Math.floor((rem - whole) * 1000);
  return `${mins}:${String(whole).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function pickFasterLapTime(
  currentBestSec: number | null,
  candidateSec: number
): number {
  if (candidateSec <= 0) return currentBestSec ?? 0;
  if (currentBestSec === null || currentBestSec <= 0) return candidateSec;
  return Math.min(currentBestSec, candidateSec);
}

export function buildRaceStandings(params: {
  playerProgress: number;
  playerCompound: TireCompound;
  playerInPit: boolean;
  rivalProgresses: number[];
  rivalCompounds?: TireCompound[];
  rivalInPits?: boolean[];
  baseLapSeconds: number;
}): StandingEntry[] {
  const {
    playerProgress,
    playerCompound,
    playerInPit,
    rivalProgresses,
    rivalCompounds,
    rivalInPits,
    baseLapSeconds,
  } = params;

  const entries: Array<{
    code: string;
    name: string;
    teamColor: string;
    compound: TireCompound;
    isPlayer: boolean;
    progress: number;
    inPit: boolean;
  }> = [
    {
      code: 'YOU',
      name: 'あなた',
      teamColor: '#E10600',
      compound: playerCompound,
      isPlayer: true,
      progress: playerProgress,
      inPit: playerInPit,
    },
    ...RIVAL_GRID.map((rival, idx) => ({
      code: rival.code,
      name: rival.name,
      teamColor: rival.teamColor,
      compound: rivalCompounds?.[idx] ?? rival.compound,
      isPlayer: false,
      progress: rivalProgresses[idx] ?? rival.initialOffset,
      inPit: rivalInPits?.[idx] ?? false,
    })),
  ];

  entries.sort((a, b) => b.progress - a.progress);
  const leaderProg = entries[0]?.progress ?? 0;

  return entries.map((e, idx) => {
    const diffLaps = Math.max(0, leaderProg - e.progress);
    const diffSec = diffLaps * baseLapSeconds;
    let gapText = 'LEADER';
    if (e.inPit) {
      gapText = 'IN PIT';
    } else if (idx > 0) {
      gapText = diffLaps >= 1 ? `+${Math.floor(diffLaps)} LAP` : `+${diffSec.toFixed(1)}s`;
    }

    return {
      code: e.code,
      name: e.name,
      teamColor: e.teamColor,
      compound: e.compound,
      isPlayer: e.isPlayer,
      position: idx + 1,
      lapNumber: Math.max(1, Math.floor(Math.max(0, e.progress)) + 1),
      gapText,
      inPit: e.inPit,
    };
  });
}

/**
 * Computes realistic F1 telemetry from track curvature, phase, pit stage, and running state.
 * - 'in_lap': Box called; car continues at full race speed until pit entry.
 * - 'entering_pit' / 'exiting_pit': 80 km/h FIA pit-lane speed limiter.
 * - 'in_box': Car is stationary inside the pit box (0 km/h, PIT gear).
 * - Yellow Flag ('yellow'): Controlled Safety Car caution speed (140 km/h, Gear 4, DRS closed).
 */
export function computeTelemetry(params: {
  circuit: CircuitDefinition;
  track: CompiledTrack;
  progress: number;
  phase: TimerPhase;
  status: TimerStatus;
  playerCompound?: TireCompound;
  playerPitStage?: import('../types/study').PitStage;
  distanceToPitKm?: number;
  pitEventMessage?: string | null;
  rivalProgresses?: number[];
  rivalCompounds?: TireCompound[];
  rivalInPits?: boolean[];
  sectorStatuses?: [SectorStatus, SectorStatus, SectorStatus];
  lastLapTimeText?: string;
  bestLapTimeText?: string;
  isStartSequence?: boolean;
}): TelemetrySnapshot {
  const {
    circuit,
    track,
    progress,
    phase,
    status,
    playerCompound = 'soft',
    playerPitStage: explicitPitStage,
    distanceToPitKm = 0,
    pitEventMessage = null,
    rivalProgresses = RIVAL_GRID.map((r) => r.initialOffset),
    rivalCompounds,
    rivalInPits,
    sectorStatuses = ['none', 'none', 'none'],
    lastLapTimeText = '--:--.---',
    bestLapTimeText = '--:--.---',
    isStartSequence = false,
  } = params;

  const playerPitStage =
    explicitPitStage ?? (phase === 'pit' && status !== 'idle' ? 'in_box' : 'on_track');

  const lapProgress = ((progress % 1) + 1) % 1;
  const lapNumber = Math.max(1, Math.floor(Math.max(0, progress)) + 1);
  const distanceKm = Number((Math.max(0, progress) * circuit.lengthKm).toFixed(2));
  const sector = getSectorForProgress(lapProgress, circuit.sectorSplits);
  const baseCornerName = getNearestCornerName(lapProgress, circuit);

  const playerInPitLane =
    status !== 'idle' &&
    (playerPitStage === 'entering_pit' ||
      playerPitStage === 'in_box' ||
      playerPitStage === 'exiting_pit');

  const standings = buildRaceStandings({
    playerProgress: progress,
    playerCompound,
    playerInPit: playerInPitLane,
    rivalProgresses,
    rivalCompounds,
    rivalInPits,
    baseLapSeconds: circuit.baseLapSeconds,
  });
  const playerStanding = standings.find((s) => s.isPlayer);
  const position = playerStanding?.position ?? 4;

  if (isStartSequence) {
    return {
      speedKmh: 0,
      gear: 1,
      rpm: 11200,
      throttle: 82,
      brake: 100,
      sector: 1,
      sectorStatuses,
      drsActive: false,
      lapNumber: 1,
      lapProgress: 0,
      distanceKm: 0,
      cornerName: 'フォーメーション完了・発進待機',
      position,
      totalCars: standings.length,
      lastLapTimeText,
      bestLapTimeText,
      playerPitStage: 'on_track',
      distanceToPitKm: 0,
      pitEventMessage,
      standings,
    };
  }

  if (status === 'idle') {
    return {
      speedKmh: 0,
      gear: 'N',
      rpm: 4100,
      throttle: 0,
      brake: 100,
      sector: 1,
      sectorStatuses: ['none', 'none', 'none'],
      drsActive: false,
      lapNumber: 1,
      lapProgress: 0,
      distanceKm: 0,
      cornerName: 'スターティンググリッド',
      position,
      totalCars: standings.length,
      lastLapTimeText: '--:--.---',
      bestLapTimeText: '--:--.---',
      playerPitStage: 'on_track',
      distanceToPitKm: 0,
      pitEventMessage: null,
      standings,
    };
  }

  if (status === 'paused') {
    return {
      speedKmh: 0,
      gear: 'N',
      rpm: 4200,
      throttle: 0,
      brake: 100,
      sector,
      sectorStatuses,
      drsActive: false,
      lapNumber,
      lapProgress,
      distanceKm,
      cornerName: '赤旗中断（一時停止）',
      position,
      totalCars: standings.length,
      lastLapTimeText,
      bestLapTimeText,
      playerPitStage,
      distanceToPitKm,
      pitEventMessage,
      standings,
    };
  }

  // Pit Box (1-minute quick break): Car is STOPPED completely inside the pit box
  if (playerPitStage === 'in_box') {
    return {
      speedKmh: 0,
      gear: 'PIT',
      rpm: 4300,
      throttle: 0,
      brake: 100,
      sector: 1,
      sectorStatuses,
      drsActive: false,
      lapNumber,
      lapProgress,
      distanceKm,
      cornerName: 'ピットボックス停車中（1分休憩）',
      position,
      totalCars: standings.length,
      lastLapTimeText,
      bestLapTimeText,
      playerPitStage,
      distanceToPitKm: 0,
      pitEventMessage,
      standings,
    };
  }

  // Entering or Exiting Pit Lane: 80 km/h FIA speed limiter
  if (playerPitStage === 'entering_pit' || playerPitStage === 'exiting_pit') {
    const entering = playerPitStage === 'entering_pit';
    return {
      speedKmh: 80,
      gear: 2,
      rpm: entering ? 6800 : 7500,
      throttle: entering ? 18 : 48,
      brake: entering ? 35 : 0,
      sector: 1,
      sectorStatuses,
      drsActive: false,
      lapNumber,
      lapProgress,
      distanceKm,
      cornerName: entering
        ? 'ピットレーン進入中（80 km/h制限）'
        : 'ピットアウト加速（コース合流中）',
      position,
      totalCars: standings.length,
      lastLapTimeText,
      bestLapTimeText,
      playerPitStage,
      distanceToPitKm: 0,
      pitEventMessage,
      standings,
    };
  }

  // Yellow Flag (longer break): Controlled Safety Car pace behind SC
  if (phase === 'yellow') {
    return {
      speedKmh: 140,
      gear: 4,
      rpm: 7600,
      throttle: 38,
      brake: 0,
      sector,
      sectorStatuses: ['yellow', 'yellow', 'yellow'],
      drsActive: false,
      lapNumber,
      lapProgress,
      distanceKm,
      cornerName: 'イエローフラッグ・SC先導中',
      position,
      totalCars: standings.length,
      lastLapTimeText,
      bestLapTimeText,
      playerPitStage: 'on_track',
      distanceToPitKm: 0,
      pitEventMessage,
      standings,
    };
  }

  const currentSample = sampleTrackAt(track, lapProgress);
  const aheadSample = sampleTrackAt(track, lapProgress + 0.03);
  const drsActive = isInDrsZone(lapProgress, circuit.drsZones);

  const speedSpan = circuit.topSpeedKmh - circuit.minCornerSpeedKmh;
  const cornerFactor = Math.pow(currentSample.curvature, 0.72);
  let speedKmh = circuit.topSpeedKmh - speedSpan * cornerFactor;
  if (drsActive) {
    speedKmh = Math.min(circuit.topSpeedKmh + 16, speedKmh + 16);
  }
  speedKmh = Math.round(speedKmh);

  const brakingSoon = aheadSample.curvature > currentSample.curvature + 0.075;
  const brake = brakingSoon
    ? Math.min(100, Math.round((aheadSample.curvature - currentSample.curvature) * 340))
    : 0;
  const throttle =
    brake > 15 ? 0 : Math.max(25, Math.min(100, Math.round((1 - cornerFactor * 0.65) * 100)));
  const gear = speedToGear(speedKmh);

  const gearMinSpeeds = [0, 0, 82, 122, 162, 204, 244, 278, 306];
  const gearMaxSpeeds = [0, 88, 128, 168, 210, 250, 284, 312, 365];
  const bandRatio = Math.max(
    0,
    Math.min(
      1,
      (speedKmh - gearMinSpeeds[gear]) / Math.max(1, gearMaxSpeeds[gear] - gearMinSpeeds[gear])
    )
  );
  const rpm = Math.round(9200 + bandRatio * 3200);

  return {
    speedKmh,
    gear,
    rpm,
    throttle,
    brake,
    sector,
    sectorStatuses,
    drsActive,
    lapNumber,
    lapProgress,
    distanceKm,
    cornerName:
      playerPitStage === 'in_lap'
        ? `BOX THIS LAP · ピット入口まで ${distanceToPitKm.toFixed(1)} km`
        : baseCornerName,
    position,
    totalCars: standings.length,
    lastLapTimeText,
    bestLapTimeText,
    playerPitStage,
    distanceToPitKm,
    pitEventMessage,
    standings,
  };
}

export function getRaceEngineerMessage(params: {
  status: TimerStatus;
  phase: TimerPhase;
  playerPitStage?: import('../types/study').PitStage;
  distanceToPitKm?: number;
  pitEventMessage?: string | null;
  elapsedSeconds: number;
  totalSeconds: number;
  lapNumber: number;
  drsActive: boolean;
  subject: string;
  position: number;
  isStartSequence?: boolean;
}): string {
  const {
    status,
    phase,
    playerPitStage = phase === 'pit' ? 'in_box' : 'on_track',
    distanceToPitKm = 0,
    pitEventMessage = null,
    elapsedSeconds,
    totalSeconds,
    lapNumber,
    drsActive,
    subject,
    position,
    isStartSequence,
  } = params;

  if (isStartSequence) {
    return 'レッドシグナル点灯中…クラッチ準備、回転数を維持してスタートに備えろ！';
  }
  if (status === 'idle') {
    return `グリッド整列完了。「${subject}」のスティント準備OK。スタートでシグナル点灯だ。`;
  }
  if (status === 'paused') {
    return '赤旗一時中断。準備が整ったらリスタートしてラップを再開しよう。';
  }
  if (playerPitStage === 'in_lap') {
    return `ボックス・ボックス！この周ピットに入るぞ。ピット入口まであと ${distanceToPitKm.toFixed(
      1
    )} km、最終コーナー手前から減速して進入だ。`;
  }
  if (playerPitStage === 'entering_pit') {
    return 'ピットレーン進入！ピットリミッター 80 km/h 作動中。クルーがボックスで待機している。';
  }
  if (playerPitStage === 'in_box') {
    return 'ピットボックス停車中（1分休憩）。タイヤ交換＆水分補給を済ませよう。';
  }
  if (playerPitStage === 'exiting_pit') {
    return 'ピット作業完了、グリーンライト！ピットレーンを抜けてコースへ合流しろ！';
  }
  if (phase === 'yellow') {
    return 'イエローフラッグ、セーフティカー出動中。デルタを守って長めの休憩で集中力を回復しよう。';
  }
  if (pitEventMessage) {
    return pitEventMessage;
  }

  const ratio = totalSeconds > 0 ? elapsedSeconds / totalSeconds : 0;
  const remainingSec = Math.max(0, totalSeconds - elapsedSeconds);

  if (elapsedSeconds < 20) {
    return `ライトアウト！グリーンフラッグ、「${subject}」レーススタート。1コーナーを綺麗に抜けよう。`;
  }
  if (remainingSec <= 180 && remainingSec > 0) {
    return `ファイナルラップ圏内（現在P${position}）！残り3分、チェッカーフラッグまでプッシュ！`;
  }
  if (ratio >= 0.48 && ratio <= 0.56) {
    return `レース折り返し（LAP ${lapNumber} · P${position}）。タイヤ温度良好、このまま巡航だ。`;
  }
  if (drsActive) {
    return `DRSオープン！スリップストリームから前車に迫っている。「${subject}」全開でいこう。`;
  }
  return `LAP ${lapNumber} · 現在P${position}。セクタータイム安定、前車とのギャップを詰めている。`;
}
