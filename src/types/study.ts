export type CircuitId = 'suzuka' | 'monaco' | 'monza' | 'silverstone';

export type TireCompound = 'soft' | 'medium' | 'hard' | 'custom';

export type TimerPhase = 'focus' | 'pit' | 'yellow';

export type TimerStatus = 'idle' | 'running' | 'paused';

export type CameraView = 'overview' | 'chase';

export type AppTab = 'cockpit' | 'telemetry' | 'logs' | 'goals';

export interface CompoundPreset {
  id: TireCompound;
  label: string;
  shortCode: string;
  focusMinutes: number;
  pitMinutes: number; // Always 1-minute quick pit stop
  yellowMinutes: number; // Longer Yellow Flag / Safety Car break
  color: string;
  description: string;
}

export interface CircuitPoint {
  x: number;
  y: number;
}

export interface CornerMarker {
  name: string;
  t: number; // 0..1 normalized track progress
  offsetX: number;
  offsetY: number;
}

export interface TurnNumberMarker {
  num: number;
  t: number;
  side: 1 | -1; // normal side relative to track tangent
  dist?: number; // px offset from centerline
}

export interface GrandstandSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number; // radians
}

export interface PaddockSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
}

export interface GravelZoneSpec {
  tStart: number;
  tEnd: number;
  side: 1 | -1;
  width: number;
}

export type PitStage =
  | 'on_track'
  | 'in_lap'
  | 'entering_pit'
  | 'in_box'
  | 'exiting_pit';

export interface CircuitDefinition {
  id: CircuitId;
  nameJa: string;
  nameEn: string;
  country: string;
  lengthKm: number;
  baseLapSeconds: number;
  topSpeedKmh: number;
  minCornerSpeedKmh: number;
  sectorSplits: [number, number];
  drsZones: Array<[number, number]>;
  controlPoints: CircuitPoint[];
  pitLanePoints: CircuitPoint[];
  pitEntryT: number;
  pitExitT: number;
  corners: CornerMarker[];
  turnNumbers: TurnNumberMarker[];
  aerialImageUrl: string;
  speedTrapT: number;
  drsLabelT: number;
  grandstands: GrandstandSpec[];
  paddock: PaddockSpec;
  gravelZones: GravelZoneSpec[];
  overpassRange?: [number, number];
  tunnelRange?: [number, number];
  ferrisWheel?: { x: number; y: number; radius: number };
}

export interface StandingEntry {
  code: string;
  name: string;
  teamColor: string;
  compound: TireCompound;
  isPlayer: boolean;
  position: number;
  lapNumber: number;
  gapText: string; // 'LEADER', '+0.4s', 'IN PIT'
  inPit: boolean;
}

export type SectorStatus = 'none' | 'purple' | 'green' | 'yellow';

export interface TelemetrySnapshot {
  speedKmh: number;
  gear: number | 'PIT' | 'N';
  rpm: number; // 4000..12500
  throttle: number; // 0..100
  brake: number; // 0..100
  sector: 1 | 2 | 3;
  sectorStatuses: [SectorStatus, SectorStatus, SectorStatus];
  drsActive: boolean;
  lapNumber: number;
  lapProgress: number; // 0..1
  distanceKm: number;
  cornerName: string;
  position: number;
  totalCars: number;
  lastLapTimeText: string;
  bestLapTimeText: string;
  playerPitStage: PitStage;
  distanceToPitKm: number;
  pitEventMessage: string | null;
  standings: StandingEntry[];
}

export interface StudySession {
  id: string;
  ownerId: string;
  subject: string;
  memo: string;
  circuit: CircuitId;
  compound: TireCompound;
  durationMinutes: number;
  laps: number;
  distanceKm: number;
  rating: number; // 1..5
  status: 'completed' | 'aborted';
  startedAtIso: string;
}

export interface StudyGoal {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  targetMinutes: number;
  completedMinutes: number;
  status: 'active' | 'completed';
}

export interface UserPreferences {
  displayName: string;
  dailyGoalMinutes: number;
  preferredCircuit: CircuitId;
  preferredCompound: TireCompound;
}

export const COMPOUND_PRESETS: Record<TireCompound, CompoundPreset> = {
  soft: {
    id: 'soft',
    label: 'SOFT',
    shortCode: 'S',
    focusMinutes: 25,
    pitMinutes: 1,
    yellowMinutes: 5,
    color: '#E10600',
    description: '25分集中 / ピット1分 / 黄旗5分',
  },
  medium: {
    id: 'medium',
    label: 'MEDIUM',
    shortCode: 'M',
    focusMinutes: 50,
    pitMinutes: 1,
    yellowMinutes: 10,
    color: '#EAB308',
    description: '50分集中 / ピット1分 / 黄旗10分',
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    shortCode: 'H',
    focusMinutes: 90,
    pitMinutes: 1,
    yellowMinutes: 15,
    color: '#E2E8F0',
    description: '90分集中 / ピット1分 / 黄旗15分',
  },
  custom: {
    id: 'custom',
    label: 'CUSTOM',
    shortCode: 'C',
    focusMinutes: 40,
    pitMinutes: 1,
    yellowMinutes: 8,
    color: '#38BDF8',
    description: '自由設定 / ピット1分 / 黄旗8分',
  },
};

export const DEFAULT_SUBJECTS = [
  '数学',
  '英語',
  'プログラミング',
  '資格試験',
  '物理',
  '論文・読書',
] as const;

export const SUBJECT_COLORS: Record<string, string> = {
  数学: '#E10600',
  英語: '#38BDF8',
  プログラミング: '#22C55E',
  資格試験: '#EAB308',
  物理: '#A855F7',
  '論文・読書': '#F97316',
};
