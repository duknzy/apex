import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Camera,
  Check,
  Crop,
  Flag,
  Gauge,
  LayoutGrid,
  Monitor,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  RotateCcw,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  CameraView,
  CircuitId,
  COMPOUND_PRESETS,
  DEFAULT_SUBJECTS,
  PitStage,
  SectorStatus,
  StudySession,
  TelemetrySnapshot,
  TimerPhase,
  TimerStatus,
  TireCompound,
} from '../types/study';
import { CIRCUIT_LIST, CIRCUITS } from '../utils/circuits';
import {
  buildRaceStandings,
  getRaceEngineerMessage,
  RIVAL_GRID,
} from '../utils/circuitMath';
import {
  formatDurationJa,
  formatTimerSeconds,
  validateSessionInput,
} from '../utils/studyStats';
import { soundEngine } from '../utils/soundEngine';
import {
  DEFAULT_CROP_RECT,
  NormalizedCropRect,
  PipPreset,
} from '../utils/pipCropMath';
import { PipRenderState } from '../utils/pipCompositeRenderer';
import { usePictureInPicture } from '../hooks/usePictureInPicture';
import { F1TrackCanvas } from './F1TrackCanvas';
import { PipCropOverlay } from './PipCropOverlay';
import { FloatingPipWindow, PipMiniDeckContent } from './FloatingPipWindow';

interface LiveCockpitViewProps {
  circuitId: CircuitId;
  compound: TireCompound;
  dailyGoalMinutes: number;
  todayMinutes: number;
  bestStintMinutes: number;
  onChangeCircuit: (circuit: CircuitId) => void;
  onChangeCompound: (compound: TireCompound) => void;
  onSaveSession: (session: Omit<StudySession, 'id' | 'ownerId'>) => Promise<void>;
}

const INITIAL_STANDINGS = buildRaceStandings({
  playerProgress: 0,
  playerCompound: 'soft',
  playerInPit: false,
  rivalProgresses: RIVAL_GRID.map((r) => r.initialOffset),
  baseLapSeconds: 42,
});

const INITIAL_TELEMETRY: TelemetrySnapshot = {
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
  position: 4,
  totalCars: 6,
  lastLapTimeText: '--:--.---',
  bestLapTimeText: '--:--.---',
  playerPitStage: 'on_track',
  distanceToPitKm: 0,
  pitEventMessage: null,
  standings: INITIAL_STANDINGS,
};

function sectorColorClass(status: SectorStatus): string {
  if (status === 'purple') return 'bg-purple-500';
  if (status === 'green') return 'bg-emerald-500';
  if (status === 'yellow') return 'bg-amber-400';
  return 'bg-[#262E3F]';
}

export const LiveCockpitView: React.FC<LiveCockpitViewProps> = ({
  circuitId,
  compound,
  dailyGoalMinutes,
  todayMinutes,
  onChangeCircuit,
  onChangeCompound,
  onSaveSession,
}) => {
  const [subject, setSubject] = useState<string>(DEFAULT_SUBJECTS[0]);
  const [customSubject, setCustomSubject] = useState<string>('');
  const [memo, setMemo] = useState<string>('');
  const [customMinutes, setCustomMinutes] = useState<number>(40);

  const [phase, setPhase] = useState<TimerPhase>('focus');
  const [status, setStatus] = useState<TimerStatus>('idle');
  const [pitRequested, setPitRequested] = useState<boolean>(false);
  const [playerPitStage, setPlayerPitStage] = useState<PitStage>('on_track');
  const [cameraView, setCameraView] = useState<CameraView>('overview');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [soundVolume, setSoundVolume] = useState<number>(0.3);

  const targetFocusSeconds =
    (compound === 'custom'
      ? Math.max(5, Math.min(180, customMinutes))
      : COMPOUND_PRESETS[compound].focusMinutes) * 60;
  const targetPitSeconds = COMPOUND_PRESETS[compound].pitMinutes * 60; // Always 60s (1 min)
  const targetYellowSeconds = COMPOUND_PRESETS[compound].yellowMinutes * 60; // Long break (5/10/15/8m)

  const [remainingSeconds, setRemainingSeconds] = useState<number>(targetFocusSeconds);
  const [focusedSeconds, setFocusedSeconds] = useState<number>(0);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [startLightsLit, setStartLightsLit] = useState<number>(0);
  const [isStartSequence, setIsStartSequence] = useState<boolean>(false);
  const [greenFlagFlash, setGreenFlagFlash] = useState<boolean>(false);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);

  // Partial-page Picture-in-Picture & Crop State
  const trackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipMenuRef = useRef<HTMLDivElement | null>(null);
  const [pipMenuOpen, setPipMenuOpen] = useState<boolean>(false);
  const [pipPreset, setPipPreset] = useState<PipPreset>('circuit_hud');
  const [cropRect, setCropRect] = useState<NormalizedCropRect>(DEFAULT_CROP_RECT);
  const [isSelectingCrop, setIsSelectingCrop] = useState<boolean>(false);

  // Save Modal State
  const [showSaveModal, setShowSaveModal] = useState<boolean>(false);
  const [saveRating, setSaveRating] = useState<number>(5);
  const [saveMemo, setSaveMemo] = useState<string>('');
  const [saveDurationMinutes, setSaveDurationMinutes] = useState<number>(25);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const startedAtRef = useRef<string>(new Date().toISOString());
  const startTimersRef = useRef<number[]>([]);
  const effectiveSubject = customSubject.trim() || subject;

  const clearStartSequenceTimers = () => {
    startTimersRef.current.forEach((id) => window.clearTimeout(id));
    startTimersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearStartSequenceTimers();
      soundEngine.stopHum();
    };
  }, []);

  // Keep timer duration synced when idle and preset changes
  useEffect(() => {
    if (status === 'idle') {
      if (phase === 'focus') setRemainingSeconds(targetFocusSeconds);
      else if (phase === 'pit') setRemainingSeconds(targetPitSeconds);
      else setRemainingSeconds(targetYellowSeconds);
    }
  }, [targetFocusSeconds, targetPitSeconds, targetYellowSeconds, phase, status]);

  // Update Web Audio engine hum with live RPM (quiet when stopped in pit box!)
  useEffect(() => {
    soundEngine.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    soundEngine.setVolume(soundVolume);
  }, [soundVolume]);

  useEffect(() => {
    const engineRunning =
      soundEnabled &&
      ((status === 'running' && playerPitStage !== 'in_box') || isStartSequence);
    soundEngine.updateTelemetry(telemetry.rpm, engineRunning);
  }, [telemetry.rpm, status, playerPitStage, soundEnabled, isStartSequence]);

  // 1-second authoritative study timer tick
  useEffect(() => {
    if (status !== 'running' || isStartSequence) return;
    const intervalId = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          if (phase === 'focus') {
            soundEngine.playChime('finish');
            setStatus('paused');
            const mins = Math.max(1, Math.round((focusedSeconds + 1) / 60));
            setSaveDurationMinutes(mins);
            setSaveMemo(memo);
            setShowSaveModal(true);
            return 0;
          } else {
            // Pit (1m) or Yellow Flag break finished -> smoothly exit pit / green flag!
            soundEngine.playChime('start');
            if (phase === 'pit') {
              setPitRequested(false);
            }
            setPhase('focus');
            setGreenFlagFlash(true);
            const t = window.setTimeout(() => setGreenFlagFlash(false), 1800);
            startTimersRef.current.push(t);
            const nextRem = Math.max(60, targetFocusSeconds - focusedSeconds);
            return nextRem;
          }
        }
        return prev - 1;
      });
      if (phase === 'focus') {
        setFocusedSeconds((prev) => prev + 1);
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [status, isStartSequence, phase, focusedSeconds, memo, targetFocusSeconds]);

  const triggerGreenFlash = () => {
    setGreenFlagFlash(true);
    const id = window.setTimeout(() => setGreenFlagFlash(false), 1800);
    startTimersRef.current.push(id);
  };

  const prevPitStageRef = useRef<PitStage>('on_track');

  useEffect(() => {
    setPitRequested(false);
    setPlayerPitStage('on_track');
    prevPitStageRef.current = 'on_track';
  }, [circuitId]);

  const handlePlayerPitStageChange = (nextStage: PitStage) => {
    const prevStage = prevPitStageRef.current;
    prevPitStageRef.current = nextStage;
    setPlayerPitStage(nextStage);

    if (nextStage === 'in_box' && prevStage !== 'in_box') {
      // Car has smoothly glided down pit lane and stopped in PIT BOX -> start 1-minute pit break!
      setPhase('pit');
      setRemainingSeconds(targetPitSeconds);
      soundEngine.playChime('pit');
    } else if (nextStage === 'on_track' && prevStage === 'exiting_pit') {
      // Merged cleanly back onto main track from pit exit
      triggerGreenFlash();
    }
  };

  const handleStart = () => {
    setSavedNotice(null);
    clearStartSequenceTimers();

    if (status === 'idle' && phase === 'focus') {
      startedAtRef.current = new Date().toISOString();
      // Authentic F1 sequential 5-red-light start gantry -> Lights Out!
      setIsStartSequence(true);
      setStatus('running');
      setStartLightsLit(1);
      [2, 3, 4, 5].forEach((n, idx) => {
        const id = window.setTimeout(() => setStartLightsLit(n), (idx + 1) * 230);
        startTimersRef.current.push(id);
      });
      const goId = window.setTimeout(() => {
        setStartLightsLit(0);
        setIsStartSequence(false);
        triggerGreenFlash();
        soundEngine.playChime('start');
      }, 1250);
      startTimersRef.current.push(goId);
      return;
    }

    setIsStartSequence(false);
    setStartLightsLit(0);
    setStatus('running');
    triggerGreenFlash();
    soundEngine.playChime('start');
  };

  const handlePause = () => {
    clearStartSequenceTimers();
    setIsStartSequence(false);
    setStartLightsLit(0);
    setStatus('paused');
  };

  const handleReset = () => {
    clearStartSequenceTimers();
    setIsStartSequence(false);
    setStartLightsLit(0);
    setGreenFlagFlash(false);
    setPitRequested(false);
    setPlayerPitStage('on_track');
    setStatus('idle');
    setPhase('focus');
    setFocusedSeconds(0);
    setRemainingSeconds(targetFocusSeconds);
    setResetSignal((n) => n + 1);
  };

  const handleTogglePit = () => {
    clearStartSequenceTimers();
    setIsStartSequence(false);
    setStartLightsLit(0);

    if (pitRequested || playerPitStage === 'in_box' || playerPitStage === 'entering_pit') {
      if (playerPitStage === 'in_lap') {
        // Cancel "BOX THIS LAP" before reaching pit entry -> continue racing cleanly
        setPitRequested(false);
        return;
      }
      // Pit out -> smoothly accelerate out of pit box and merge onto main straight
      setPitRequested(false);
      setPhase('focus');
      setRemainingSeconds(Math.max(60, targetFocusSeconds - focusedSeconds));
      setStatus('running');
      soundEngine.playChime('start');
    } else {
      // Request "BOX THIS LAP": car drives naturally from current track position to pit entry!
      if (status === 'idle') startedAtRef.current = new Date().toISOString();
      if (phase === 'yellow') {
        setPhase('focus');
        setRemainingSeconds(Math.max(60, targetFocusSeconds - focusedSeconds));
      }
      setPitRequested(true);
      setStatus('running');
      soundEngine.playChime('pit');
    }
  };

  const handleToggleYellow = () => {
    clearStartSequenceTimers();
    setIsStartSequence(false);
    setStartLightsLit(0);
    setPitRequested(false);

    if (phase === 'yellow') {
      // Green flag restart -> back to full focus pace
      setPhase('focus');
      setRemainingSeconds(Math.max(60, targetFocusSeconds - focusedSeconds));
      setStatus('running');
      triggerGreenFlash();
      soundEngine.playChime('start');
    } else {
      // Deploy Yellow Flag / Safety Car for longer break
      if (status === 'idle') startedAtRef.current = new Date().toISOString();
      setPhase('yellow');
      setRemainingSeconds(targetYellowSeconds);
      setStatus('running');
      soundEngine.playChime('pit');
    }
  };

  const handleOpenFinishModal = () => {
    clearStartSequenceTimers();
    setIsStartSequence(false);
    setStartLightsLit(0);
    setStatus('paused');
    const mins = Math.max(
      1,
      Math.round(focusedSeconds / 60) || Math.round(targetFocusSeconds / 60)
    );
    setSaveDurationMinutes(mins);
    setSaveMemo(memo);
    setSaveError(null);
    setShowSaveModal(true);
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    const validation = validateSessionInput({
      subject: effectiveSubject,
      memo: saveMemo,
      durationMinutes: saveDurationMinutes,
      rating: saveRating,
      circuit: circuitId,
      compound,
    });

    if (!validation.ok) {
      setSaveError(validation.error);
      return;
    }

    setIsSaving(true);
    try {
      const laps = Math.max(
        1,
        telemetry.lapNumber > 1
          ? telemetry.lapNumber
          : Math.round(
              (validation.sanitized.durationMinutes * 60) /
                CIRCUITS[circuitId].baseLapSeconds
            )
      );
      const distanceKm =
        telemetry.distanceKm > 0.5
          ? telemetry.distanceKm
          : Number((laps * CIRCUITS[circuitId].lengthKm).toFixed(1));

      await onSaveSession({
        subject: validation.sanitized.subject,
        memo: validation.sanitized.memo,
        circuit: circuitId,
        compound,
        durationMinutes: validation.sanitized.durationMinutes,
        laps,
        distanceKm,
        rating: validation.sanitized.rating,
        status: 'completed',
        startedAtIso: startedAtRef.current,
      });

      setShowSaveModal(false);
      setMemo('');
      handleReset();
      setSavedNotice(
        `${validation.sanitized.subject}（${validation.sanitized.durationMinutes}分 / ${distanceKm}km）を記録しました。`
      );
    } catch {
      setSaveError('記録の保存に失敗しました。もう一度お試しください。');
    } finally {
      setIsSaving(false);
    }
  };

  const circuit = CIRCUITS[circuitId];
  const currentTotalSeconds =
    phase === 'focus'
      ? targetFocusSeconds
      : phase === 'pit'
        ? targetPitSeconds
        : targetYellowSeconds;

  const progressPercent =
    currentTotalSeconds > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(((currentTotalSeconds - remainingSeconds) / currentTotalSeconds) * 100)
          )
        )
      : 0;

  const pipRenderState: PipRenderState = useMemo(
    () => ({
      formattedTimer: formatTimerSeconds(remainingSeconds),
      phase,
      status,
      playerPitStage,
      circuitName: circuit.nameJa,
      subject: effectiveSubject,
      compound,
      speedKmh: telemetry.speedKmh,
      gear: String(telemetry.gear),
      rpm: telemetry.rpm,
      throttlePct: telemetry.throttle,
      brakePct: telemetry.brake,
      lapNumber: telemetry.lapNumber,
      position: telemetry.position,
      totalCars: telemetry.totalCars,
      progressRatio: progressPercent / 100,
      distanceToPitKm: telemetry.distanceToPitKm,
      drsActive: telemetry.drsActive,
    }),
    [
      remainingSeconds,
      phase,
      status,
      playerPitStage,
      circuit.nameJa,
      effectiveSubject,
      compound,
      telemetry.speedKmh,
      telemetry.gear,
      telemetry.rpm,
      telemetry.throttle,
      telemetry.brake,
      telemetry.lapNumber,
      telemetry.position,
      telemetry.totalCars,
      progressPercent,
      telemetry.distanceToPitKm,
      telemetry.drsActive,
    ]
  );

  const {
    activeMode: activePipMode,
    docPipContainer,
    fallbackNotice: pipFallbackNotice,
    launchOsPip,
    openFloatingPip,
    closePip,
  } = usePictureInPicture({
    sourceCanvasRef: trackCanvasRef,
    preset: pipPreset,
    cropRect,
    renderState: pipRenderState,
  });

  // Close PiP popover on outside click or Escape key
  useEffect(() => {
    if (!pipMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (pipMenuRef.current && !pipMenuRef.current.contains(e.target as Node)) {
        setPipMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPipMenuOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pipMenuOpen]);

  const handleToggleStartPause = () => {
    if (status === 'running') {
      handlePause();
    } else {
      handleStart();
    }
  };

  const handleEnterCropSelection = () => {
    setPipMenuOpen(false);
    setCameraView('overview');
    setPipPreset('custom_crop');
    setIsSelectingCrop(true);
  };

  const handleConfirmCropFloating = () => {
    setPipPreset('custom_crop');
    setIsSelectingCrop(false);
    openFloatingPip(null);
  };

  const handleConfirmCropOsPip = () => {
    setPipPreset('custom_crop');
    setIsSelectingCrop(false);
    void launchOsPip('custom_crop');
  };

  const engineerMessage = useMemo(
    () =>
      getRaceEngineerMessage({
        status,
        phase,
        playerPitStage,
        distanceToPitKm: telemetry.distanceToPitKm,
        pitEventMessage: telemetry.pitEventMessage,
        elapsedSeconds: currentTotalSeconds - remainingSeconds,
        totalSeconds: currentTotalSeconds,
        lapNumber: telemetry.lapNumber,
        drsActive: telemetry.drsActive,
        subject: effectiveSubject,
        position: telemetry.position,
        isStartSequence,
      }),
    [
      status,
      phase,
      playerPitStage,
      telemetry.distanceToPitKm,
      telemetry.pitEventMessage,
      currentTotalSeconds,
      remainingSeconds,
      telemetry.lapNumber,
      telemetry.drsActive,
      telemetry.position,
      effectiveSubject,
      isStartSequence,
    ]
  );

  const rpmLitCount = Math.max(
    0,
    Math.min(12, Math.round(((telemetry.rpm - 4500) / 8000) * 12))
  );

  const liveTodayMinutes = todayMinutes + Math.floor(focusedSeconds / 60);
  const dailyGoalPercent = Math.min(
    100,
    Math.round((liveTodayMinutes / Math.max(1, dailyGoalMinutes)) * 100)
  );

  const phaseLabel =
    playerPitStage === 'in_box' || phase === 'pit'
      ? 'ピットイン（1分休憩）'
      : playerPitStage === 'in_lap'
        ? 'ピット要請'
        : playerPitStage === 'entering_pit'
          ? 'ピットレーン進入中'
          : playerPitStage === 'exiting_pit'
            ? 'ピットアウト合流中'
            : phase === 'yellow'
              ? `イエローフラッグ（${COMPOUND_PRESETS[compound].yellowMinutes}分休憩）`
              : '集中スティント';

  const statusLabel = isStartSequence
    ? 'シグナル点灯'
    : status === 'running'
      ? playerPitStage === 'in_box'
        ? 'ピット停車中'
        : playerPitStage === 'entering_pit'
          ? '80km/h制限'
          : playerPitStage === 'exiting_pit'
            ? 'コース合流'
            : playerPitStage === 'in_lap'
              ? `入口まで ${telemetry.distanceToPitKm.toFixed(1)}km`
              : phase === 'yellow'
                ? 'SC先導中'
                : 'レース走行中'
      : status === 'paused'
        ? '赤旗一時停止'
        : 'グリッド待機';

  return (
    <div className="space-y-6">
      {savedNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-4 px-4 py-3 bg-[#131720] border border-emerald-500/40 rounded-lg text-sm text-emerald-200"
        >
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{savedNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setSavedNotice(null)}
            className="text-xs text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            閉じる
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6 items-stretch">
        {/* LEFT COLUMN: Pit Wall Focus Control Console */}
        <section
          aria-label="集中タイマーとスティント設定"
          className="bg-[#131720] border border-white/10 rounded-xl p-5 flex flex-col justify-between gap-5"
        >
          <div className="space-y-4">
            {/* Timer Display & F1 5-Light Starting Gantry */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
                  <span
                    className={`font-medium truncate ${
                      phase === 'yellow'
                        ? 'text-amber-300'
                        : phase === 'pit' || playerPitStage !== 'on_track'
                          ? 'text-sky-300'
                          : 'text-slate-200'
                    }`}
                  >
                    {phaseLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">{statusLabel}</span>
                </div>

                {/* F1 5 Starting Lights */}
                <div
                  className="flex items-center gap-1.5 shrink-0"
                  aria-label="スタートシグナル"
                >
                  {[1, 2, 3, 4, 5].map((light) => {
                    const isLit =
                      startLightsLit >= light ||
                      (status === 'idle' && light <= 1);
                    const isGreen = greenFlagFlash && !isStartSequence;
                    return (
                      <span
                        key={light}
                        className={`w-2.5 h-2.5 rounded-full border transition-colors duration-150 ${
                          isGreen
                            ? 'bg-emerald-500 border-emerald-300'
                            : isLit
                              ? 'bg-[#E10600] border-[#FF4D4D]'
                              : 'bg-[#1E2430] border-white/15'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="py-3 border-y border-white/10 text-center">
                <div
                  data-testid="timer-display"
                  className={`font-mono tabular-nums text-5xl sm:text-6xl font-bold tracking-tight leading-none ${
                    phase === 'yellow'
                      ? 'text-amber-300'
                      : phase === 'pit'
                        ? 'text-sky-200'
                        : 'text-white'
                  }`}
                >
                  {formatTimerSeconds(remainingSeconds)}
                </div>
                <div className="mt-3 w-full h-1.5 bg-[#1E2430] rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      phase === 'yellow'
                        ? 'bg-amber-400'
                        : phase === 'pit'
                          ? 'bg-sky-400'
                          : 'bg-[#E10600]'
                    }`}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums text-slate-400">
                  <span>進捗 {progressPercent}%</span>
                  <span>
                    累計集中 {Math.floor(focusedSeconds / 60)}分{focusedSeconds % 60}秒
                  </span>
                </div>
              </div>
            </div>

            {/* Primary & Break Controls (1-min Pit Stop + Longer Yellow Flag Break) */}
            <div className="space-y-2.5">
              {status !== 'running' ? (
                <button
                  type="button"
                  onClick={handleStart}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-[#E10600] hover:bg-[#C70500] text-white font-semibold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{status === 'paused' ? '再開' : '開始'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePause}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-[#1E2430] hover:bg-[#272F40] text-white border border-white/15 font-semibold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Pause className="w-4 h-4" />
                  <span>一時停止</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleTogglePit}
                  disabled={playerPitStage === 'exiting_pit'}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed ${
                    pitRequested || playerPitStage === 'in_box' || playerPitStage === 'entering_pit'
                      ? 'bg-sky-500/20 border-sky-400/60 text-sky-100'
                      : 'bg-[#181D29] hover:bg-[#222938] text-slate-200 border-white/10'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>
                    {playerPitStage === 'in_box'
                      ? 'ピットアウト'
                      : playerPitStage === 'entering_pit'
                        ? 'ピット進入中…'
                        : playerPitStage === 'exiting_pit'
                          ? 'コース合流中…'
                          : playerPitStage === 'in_lap'
                            ? 'ピット要請解除'
                            : 'ピット (1分)'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleYellow}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                    phase === 'yellow'
                      ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                      : 'bg-[#181D29] hover:bg-[#222938] text-slate-200 border-white/10'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>
                    {phase === 'yellow'
                      ? 'グリーン復帰'
                      : `黄旗休憩 (${COMPOUND_PRESETS[compound].yellowMinutes}分)`}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleOpenFinishModal}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-[#181D29] hover:bg-[#222938] text-slate-200 border border-white/10 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Flag className="w-3.5 h-3.5 text-emerald-400" />
                <span>終了して記録</span>
              </button>

              <div className="flex items-center justify-between pt-0.5">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer py-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>リセット</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((v) => !v)}
                    aria-label={soundEnabled ? 'エンジン音をオフにする' : 'エンジン音をオンにする'}
                    className={`inline-flex items-center gap-1.5 text-xs transition-colors cursor-pointer py-1 ${
                      soundEnabled ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {soundEnabled ? (
                      <Volume2 className="w-3.5 h-3.5 text-[#E10600]" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                    <span>{soundEnabled ? '走行音 ON' : '走行音 OFF'}</span>
                  </button>
                  {soundEnabled && (
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={soundVolume}
                      onChange={(e) => setSoundVolume(Number(e.target.value))}
                      aria-label="走行音の音量"
                      className="w-16 accent-[#E10600]"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Tire Compound Preset Selector */}
            <div className="space-y-2 pt-3 border-t border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">
                  タイヤコンパウンド
                </span>
                <span className="text-[11px] text-slate-400 truncate">
                  {COMPOUND_PRESETS[compound].description}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {(['soft', 'medium', 'hard', 'custom'] as TireCompound[]).map((cId) => {
                  const preset = COMPOUND_PRESETS[cId];
                  const active = compound === cId;
                  return (
                    <button
                      key={cId}
                      type="button"
                      onClick={() => onChangeCompound(cId)}
                      disabled={status === 'running'}
                      className={`py-2 px-2 rounded-lg border text-center transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#1D2332] border-white/30 text-white'
                          : 'bg-[#0F131C] border-white/8 text-slate-400 hover:text-white hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full border-2 shrink-0"
                          style={{ borderColor: preset.color }}
                        />
                        <span className="text-xs font-display font-semibold">
                          {preset.shortCode}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                        {cId === 'custom' ? `${customMinutes}m` : `${preset.focusMinutes}m`}
                      </div>
                    </button>
                  );
                })}
              </div>

              {compound === 'custom' && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="custom-minutes" className="text-xs text-slate-400">
                    カスタム集中時間（分）
                  </label>
                  <input
                    id="custom-minutes"
                    type="number"
                    min={5}
                    max={180}
                    value={customMinutes}
                    disabled={status === 'running'}
                    onChange={(e) =>
                      setCustomMinutes(Math.max(5, Math.min(180, Number(e.target.value) || 25)))
                    }
                    className="w-24 px-2.5 py-1.5 bg-[#0B0D12] border border-white/15 rounded-md text-right font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#E10600]"
                  />
                </div>
              )}
            </div>

            {/* Subject & Study Task Input */}
            <div className="space-y-2.5 pt-3 border-t border-white/10">
              <label className="block text-xs font-medium text-slate-300">
                学習科目・タスク
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {DEFAULT_SUBJECTS.map((subj) => {
                  const selected = subject === subj && customSubject.trim() === '';
                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => {
                        setSubject(subj);
                        setCustomSubject('');
                      }}
                      className={`py-1.5 px-1.5 rounded-md text-[11px] sm:text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        selected
                          ? 'bg-[#E10600]/15 border-[#E10600]/70 text-white'
                          : 'bg-[#0F131C] border-white/8 text-slate-400 hover:text-white'
                      }`}
                    >
                      {subj}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                maxLength={40}
                placeholder="その他の科目名（任意）"
                aria-label="その他の科目名"
                className="w-full px-3 py-2 bg-[#0B0D12] border border-white/10 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
              />

              <input
                type="text"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                maxLength={200}
                placeholder="勉強内容メモ（例：微積 第4章）"
                aria-label="今回の勉強内容"
                className="w-full px-3 py-2 bg-[#0B0D12] border border-white/10 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
              />
            </div>
          </div>

          {/* Today's Progress Footer inside Console */}
          <div className="pt-3 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">今日の目標進捗</span>
              <span className="font-mono tabular-nums text-slate-200">
                {formatDurationJa(liveTodayMinutes)} / {formatDurationJa(dailyGoalMinutes)}（{dailyGoalPercent}%）
              </span>
            </div>
            <div className="w-full h-1.5 bg-[#1E2430] rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${dailyGoalPercent}%` }}
              />
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Live F1 Circuit Stage + Telemetry + Broadcast Timing Tower */}
        <section
          aria-label="ライブサーキットとテレメトリー"
          className="order-first lg:order-none bg-[#131720] border border-white/10 rounded-xl overflow-hidden flex flex-col justify-between"
        >
          {/* Carbon-Fiber Stage Toolbar: Circuit Tabs + Camera Mode */}
          <div className="carbon-header px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex items-center gap-1 bg-[#0B0D12]/80 px-1.5 py-1 rounded-lg border border-white/12 overflow-x-auto"
              role="tablist"
              aria-label="サーキット選択"
            >
              {CIRCUIT_LIST.map((c) => {
                const active = circuitId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onChangeCircuit(c.id)}
                    className={`relative px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-white font-semibold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {c.nameJa
                      .replace('・サーキット', '')
                      .replace('サーキット', '')
                      .replace('市街地コース', '')}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-2 right-2 bottom-0.5 h-[2px] bg-[#E10600] rounded-full"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-[#0B0D12]/80 p-1 rounded-lg border border-white/12">
                <button
                  type="button"
                  onClick={() => setCameraView('overview')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    cameraView === 'overview'
                      ? 'bg-[#1E2430] text-white border border-white/10'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>サーキット全景</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCameraView('chase')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    cameraView === 'chase'
                      ? 'bg-[#1E2430] text-white border border-white/10'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>オンボード追従</span>
                </button>
              </div>

              {/* Partial-Page Picture-in-Picture Launcher */}
              <div ref={pipMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={pipMenuOpen}
                  aria-haspopup="dialog"
                  onClick={() => setPipMenuOpen((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activePipMode !== 'none' || isSelectingCrop
                      ? 'bg-[#E10600]/20 border-[#E10600]/65 text-white'
                      : 'bg-[#0B0D12]/85 hover:bg-[#181E2B] border-white/15 text-slate-200'
                  }`}
                >
                  <PictureInPicture2
                    className={`w-3.5 h-3.5 ${
                      activePipMode !== 'none' ? 'text-[#E10600]' : 'text-slate-300'
                    }`}
                  />
                  <span>{activePipMode !== 'none' ? 'PiP 表示中' : '切り出しPiP'}</span>
                </button>

                {pipMenuOpen && (
                  <div
                    role="dialog"
                    aria-label="切り出しピクチャインピクチャ設定"
                    className="absolute right-0 top-full mt-2 w-[324px] z-30 rounded-xl bg-[#11151E] border border-white/15 shadow-[0_18px_48px_rgba(0,0,0,0.75)] p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-white">
                          画面の一部を切り出して表示
                        </div>
                        <div className="text-[11px] text-slate-400">
                          PC作業しながら隅にF1走行＆タイマーを固定
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPipMenuOpen(false)}
                        aria-label="メニューを閉じる"
                        className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* 4 Preset / Crop Choices */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          {
                            id: 'circuit_hud',
                            label: 'コース＋タイマー',
                            sub: '全景と計器',
                            icon: Monitor,
                          },
                          {
                            id: 'hud_bar',
                            label: 'タイマー＋計器',
                            sub: '超コンパクト',
                            icon: Gauge,
                          },
                          {
                            id: 'circuit_only',
                            label: 'コース全景のみ',
                            sub: '走行重視',
                            icon: LayoutGrid,
                          },
                          {
                            id: 'custom_crop',
                            label: '範囲を切り抜き',
                            sub: 'ドラッグ選択',
                            icon: Crop,
                          },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const selected = pipPreset === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              if (opt.id === 'custom_crop') {
                                handleEnterCropSelection();
                              } else {
                                setPipPreset(opt.id);
                              }
                            }}
                            className={`text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#1D2434] border-[#E10600]/70 text-white'
                                : 'bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-xs font-medium">
                              <Icon className="w-3.5 h-3.5 text-[#E10600] shrink-0" />
                              <span className="truncate">{opt.label}</span>
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-400">
                              {opt.sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Launch Buttons */}
                    <div className="space-y-1.5 pt-1 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          setPipMenuOpen(false);
                          void launchOsPip(pipPreset);
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#E10600] hover:bg-[#C60500] text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <PictureInPicture2 className="w-3.5 h-3.5" />
                        <span>OS PiPで出す（他アプリ上に固定）</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPipMenuOpen(false);
                          openFloatingPip(null);
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#1A202D] hover:bg-[#242C3D] border border-white/12 text-slate-100 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <Monitor className="w-3.5 h-3.5 text-sky-400" />
                        <span>ミニ窓で浮かせる（ドラッグ移動）</span>
                      </button>

                      {activePipMode !== 'none' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPipMenuOpen(false);
                            closePip();
                          }}
                          className="w-full py-1.5 text-[11px] text-slate-400 hover:text-white transition-colors cursor-pointer"
                        >
                          表示中のPiPを閉じる
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Aerial Satellite Track Canvas Viewport */}
          <div className="relative">
            <F1TrackCanvas
              circuitId={circuitId}
              compound={compound}
              phase={phase}
              status={status}
              pitRequested={pitRequested}
              cameraView={cameraView}
              isStartSequence={isStartSequence}
              greenFlagFlash={greenFlagFlash}
              resetSignal={resetSignal}
              onTelemetry={setTelemetry}
              onPlayerPitStageChange={handlePlayerPitStageChange}
              canvasRefExternal={trackCanvasRef}
            />

            {/* Interactive Drag-to-Crop Region Selector */}
            {isSelectingCrop && (
              <PipCropOverlay
                cropRect={cropRect}
                onChangeCropRect={setCropRect}
                onConfirmFloating={handleConfirmCropFloating}
                onConfirmOsPip={handleConfirmCropOsPip}
                onCancel={() => setIsSelectingCrop(false)}
              />
            )}

            {/* Top-Left Broadcast Circuit Caption & Integrated FIA Race Control Pill */}
            <div className="pointer-events-none absolute top-3 left-3 sm:left-4 flex items-center gap-2 bg-[#0B0D12]/82 backdrop-blur-sm px-3 py-1.5 rounded-md border border-white/15 max-w-[calc(100%-148px)] shadow-md">
              <span className="font-display font-bold text-xs sm:text-sm text-white whitespace-nowrap truncate">
                {circuit.nameJa}
              </span>
              <span className="hidden sm:inline text-xs font-mono tabular-nums text-slate-300 whitespace-nowrap">
                {circuit.lengthKm.toFixed(3)} km
              </span>
              <span aria-hidden="true" className="hidden md:inline text-slate-500">
                ·
              </span>
              <span
                className={`hidden md:inline text-xs truncate font-medium ${
                  status === 'paused'
                    ? 'text-rose-400'
                    : phase === 'yellow'
                      ? 'text-amber-300'
                      : playerPitStage !== 'on_track'
                        ? 'text-sky-300'
                        : 'text-slate-200'
                }`}
              >
                {telemetry.cornerName}
              </span>

              {(status === 'paused' ||
                phase === 'yellow' ||
                playerPitStage !== 'on_track' ||
                isStartSequence ||
                greenFlagFlash) && (
                <>
                  <span aria-hidden="true" className="hidden lg:inline text-slate-600">
                    |
                  </span>
                  <span
                    data-testid="race-control-banner"
                    className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-wider whitespace-nowrap shrink-0 ${
                      status === 'paused'
                        ? 'bg-[#D91616] text-white'
                        : phase === 'yellow'
                          ? 'bg-amber-400 text-[#0B0D12]'
                          : playerPitStage === 'in_box'
                            ? 'bg-amber-400 text-[#0B0D12]'
                            : playerPitStage === 'in_lap' || playerPitStage === 'entering_pit'
                              ? 'bg-sky-500 text-[#0B0D12]'
                              : playerPitStage === 'exiting_pit'
                                ? 'bg-emerald-500 text-[#0B0D12]'
                                : isStartSequence
                                  ? 'bg-[#E10600] text-white'
                                  : 'bg-emerald-500 text-[#0B0D12]'
                    }`}
                  >
                    {status === 'paused'
                      ? 'SESSION SUSPENDED - RED FLAG'
                      : phase === 'yellow'
                        ? 'YELLOW FLAG - SAFETY CAR'
                        : playerPitStage === 'in_lap'
                          ? 'BOX THIS LAP - ピット進入待機'
                          : playerPitStage === 'entering_pit'
                            ? 'PIT LANE - 80 KM/H LIMITER'
                            : playerPitStage === 'in_box'
                              ? 'BOX BOX - PIT STOP (0 KM/H)'
                              : playerPitStage === 'exiting_pit'
                                ? 'PIT EXIT - コース合流中'
                                : isStartSequence
                                  ? 'STARTING SEQUENCE - LIGHTS ON'
                                  : 'GREEN FLAG - TRACK CLEAR'}
                  </span>
                </>
              )}
            </div>

            {/* Top-Right Broadcast Position & Lap Readout */}
            <div className="pointer-events-none absolute top-3 right-3 sm:right-4 bg-[#0B0D12]/82 backdrop-blur-sm px-3 py-1.5 rounded-md border border-white/15 font-mono tabular-nums text-xs text-slate-200 whitespace-nowrap flex items-center gap-2 shadow-md">
              <span className="text-[#EF4444] font-bold">
                P{telemetry.position}/{telemetry.totalCars}
              </span>
              <span className="text-slate-600">|</span>
              <span>
                LAP <span className="text-white font-bold text-sm">{telemetry.lapNumber}</span>
              </span>
            </div>

            {/* Bottom-Left Sector S1/S2/S3 & LAST / BEST Lap Timing Bar */}
            <div className="pointer-events-none hidden sm:flex items-center gap-3 absolute bottom-3 left-4 bg-[#0B0D12]/82 backdrop-blur-sm px-3 py-1.5 rounded-md border border-white/15 text-[11px] font-mono tabular-nums shadow-md">
              <div className="flex items-center gap-2">
                {([0, 1, 2] as const).map((sIdx) => (
                  <span key={sIdx} className="flex items-center gap-1.5 text-slate-200 font-semibold">
                    <span>S{sIdx + 1}</span>
                    <span
                      className={`inline-block w-4 h-1.5 rounded-[1px] ${sectorColorClass(
                        telemetry.sectorStatuses[sIdx]
                      )}`}
                    />
                  </span>
                ))}
              </div>
              <span className="text-slate-600">|</span>
              <span className="text-slate-400">
                LAST <span className="text-slate-100">{telemetry.lastLapTimeText}</span>
              </span>
              <span className="text-slate-400">
                BEST <span className="text-purple-300">{telemetry.bestLapTimeText}</span>
              </span>
            </div>
          </div>

          {/* Live Physics Telemetry Strip (Bilingual Broadcast Styling) */}
          <div className="grid grid-cols-2 sm:grid-cols-6 border-t border-white/10 divide-x divide-y sm:divide-y-0 divide-white/10 bg-[#12151E]">
            <div className="px-3.5 py-3">
              <div className="text-[11px] text-slate-400 whitespace-nowrap">速度 / SPEED</div>
              <div
                data-testid="telemetry-speed"
                className="mt-1 font-mono tabular-nums text-2xl font-bold text-white leading-none"
              >
                {telemetry.speedKmh}
                <span className="ml-1 text-[11px] font-normal text-slate-400">km/h</span>
              </div>
            </div>

            <div className="px-3.5 py-3">
              <div className="text-[11px] text-slate-400 whitespace-nowrap">ギア / GEAR</div>
              <div
                data-testid="telemetry-gear"
                className="mt-1 font-mono tabular-nums text-2xl font-bold text-white leading-none"
              >
                {telemetry.gear}
              </div>
            </div>

            {/* RPM Shift Lights + Throttle / Brake Pedal Telemetry */}
            <div className="px-3.5 py-2.5 col-span-2 space-y-2">
              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>回転数 (RPM)</span>
                  <span className="font-mono tabular-nums text-slate-100 font-semibold">
                    {telemetry.rpm.toLocaleString()}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-1" aria-hidden="true">
                  {Array.from({ length: 12 }).map((_, idx) => {
                    const active = idx < rpmLitCount;
                    const color =
                      status === 'running' && phase === 'focus'
                        ? idx < 4
                          ? 'bg-emerald-400'
                          : idx < 8
                            ? 'bg-[#E10600]'
                            : 'bg-purple-500'
                        : 'bg-slate-200';
                    return (
                      <span
                        key={idx}
                        className={`h-2 flex-1 rounded-[3px] ${
                          active ? color : 'bg-[#232938]'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-[10px] font-mono tabular-nums">
                <div className="space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>THR</span>
                    <span className="text-emerald-400 font-semibold">{telemetry.throttle}%</span>
                  </div>
                  <div className="h-1 bg-[#232938] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${telemetry.throttle}%` }}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>BRK</span>
                    <span className="text-rose-400 font-semibold">{telemetry.brake}%</span>
                  </div>
                  <div className="h-1 bg-[#232938] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#E10600]"
                      style={{ width: `${telemetry.brake}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="px-3.5 py-3">
              <div className="text-[11px] text-slate-400 whitespace-nowrap">走行距離 / DISTANCE</div>
              <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-white leading-none">
                {telemetry.distanceKm.toFixed(1)}
                <span className="ml-1 text-[11px] font-normal text-slate-400">km</span>
              </div>
            </div>

            <div className="px-3.5 py-3">
              <div className="text-[11px] text-slate-400">DRS</div>
              <div
                className={`mt-1.5 font-mono text-sm font-bold tracking-wide ${
                  phase === 'yellow'
                    ? 'text-amber-400'
                    : telemetry.drsActive
                      ? 'text-emerald-400'
                      : 'text-slate-300'
                }`}
              >
                {phase === 'yellow'
                  ? 'DISABLED'
                  : telemetry.drsActive
                    ? 'OPEN'
                    : 'STANDBY'}
              </div>
            </div>
          </div>

          {/* Engineer Radio & Broadcast 6-Car Live Timing Tower */}
          <div className="grid grid-cols-1 md:grid-cols-[1.15fr_1fr] border-t border-white/10 divide-y md:divide-y-0 md:divide-x divide-white/10 bg-[#131720]">
            {/* Team Radio */}
            <div className="px-4 py-3.5 flex items-start gap-3">
              <Radio className="w-4 h-4 text-[#E10600] mt-0.5 shrink-0" />
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-medium text-slate-400">
                  レースエンジニア無線
                </div>
                <p className="text-sm text-slate-100 leading-relaxed">
                  {engineerMessage}
                </p>
              </div>
            </div>

            {/* Authentic FIA Broadcast Live Timing Tower (6 Cars) */}
            <div className="px-4 py-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-400 font-medium">
                <span>ライブ順位表（全6台）</span>
                <span className="font-mono text-[11px]">GAP / TIRE</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono tabular-nums">
                {telemetry.standings.map((entry) => {
                  const tirePreset = COMPOUND_PRESETS[entry.compound];
                  return (
                    <div
                      key={entry.code}
                      className={`flex items-center justify-between py-0.5 ${
                        entry.isPlayer
                          ? 'text-white font-semibold'
                          : 'text-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="w-3.5 text-[11px] text-slate-400">
                          {entry.position}
                        </span>
                        <span
                          className="w-1 h-3 rounded-[1px] shrink-0"
                          style={{ backgroundColor: entry.teamColor }}
                        />
                        <span className="truncate">{entry.code}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0 text-[11px]">
                        <span
                          className={
                            entry.inPit
                              ? 'text-sky-300 font-semibold'
                              : entry.position === 1
                                ? 'text-amber-300'
                                : 'text-slate-400'
                          }
                        >
                          {entry.gapText}
                        </span>
                        <span
                          className="font-bold"
                          style={{ color: tirePreset.color }}
                        >
                          {tirePreset.shortCode}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Save Session Modal */}
      {showSaveModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-session-title"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmSave}
            className="w-full max-w-md bg-[#131720] border border-white/15 rounded-xl p-6 space-y-5"
          >
            <div>
              <h2 id="save-session-title" className="text-lg font-bold text-white">
                チェッカーフラッグ — 走行記録を保存
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {circuit.nameJa} · {effectiveSubject} · {COMPOUND_PRESETS[compound].label}
              </p>
            </div>

            {saveError && (
              <div
                role="alert"
                className="px-3 py-2 bg-rose-950/50 border border-rose-500/40 rounded-lg text-xs text-rose-200"
              >
                {saveError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="save-duration-input"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  集中時間（分）
                </label>
                <input
                  id="save-duration-input"
                  type="number"
                  min={1}
                  max={600}
                  required
                  value={saveDurationMinutes}
                  onChange={(e) => setSaveDurationMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#E10600]"
                />
              </div>

              <div>
                <label
                  htmlFor="save-memo-input"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  学習メモ・振り返り
                </label>
                <input
                  id="save-memo-input"
                  type="text"
                  maxLength={200}
                  value={saveMemo}
                  onChange={(e) => setSaveMemo(e.target.value)}
                  placeholder="取り組んだ範囲や気づき"
                  className="w-full px-3 py-2 bg-[#0B0D12] border border-white/15 rounded-lg text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-white/30"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  集中度評価（1〜5）
                </span>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setSaveRating(star)}
                      className={`py-2 rounded-lg font-mono text-sm font-semibold border transition-colors cursor-pointer ${
                        saveRating === star
                          ? 'bg-[#E10600] border-[#E10600] text-white'
                          : 'bg-[#0B0D12] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {star}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowSaveModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white bg-[#1A202C] rounded-lg transition-colors cursor-pointer"
              >
                キャンセル
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#E10600] hover:bg-[#C70500] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSaving ? '保存中...' : '記録を保存'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Draggable & Resizable In-Page Floating PiP Mini-Window (persists across tabs) */}
      {activePipMode === 'floating' && (
        <FloatingPipWindow
          sourceCanvasRef={trackCanvasRef}
          preset={pipPreset}
          cropRect={cropRect}
          renderState={pipRenderState}
          status={status}
          phase={phase}
          playerPitStage={playerPitStage}
          pitRequested={pitRequested}
          onChangePreset={setPipPreset}
          onStartCropSelect={handleEnterCropSelection}
          onLaunchOsPip={() => void launchOsPip(pipPreset)}
          onToggleStartPause={handleToggleStartPause}
          onTogglePit={handleTogglePit}
          onToggleYellow={handleToggleYellow}
          onClose={closePip}
          notice={pipFallbackNotice}
        />
      )}

      {/* Real Desktop OS Document Picture-in-Picture Portal (Chrome/Edge 116+ top-level) */}
      {activePipMode === 'os_document' &&
        docPipContainer &&
        createPortal(
          <PipMiniDeckContent
            sourceCanvasRef={trackCanvasRef}
            preset={pipPreset}
            cropRect={cropRect}
            renderState={pipRenderState}
            status={status}
            phase={phase}
            playerPitStage={playerPitStage}
            pitRequested={pitRequested}
            onChangePreset={setPipPreset}
            onToggleStartPause={handleToggleStartPause}
            onTogglePit={handleTogglePit}
            onToggleYellow={handleToggleYellow}
            onClose={closePip}
            isOsDocPip
          />,
          docPipContainer
        )}
    </div>
  );
};
