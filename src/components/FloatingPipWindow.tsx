import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Crop,
  GripHorizontal,
  Pause,
  PictureInPicture2,
  Play,
  Wrench,
  X,
} from 'lucide-react';
import { PitStage, TimerPhase, TimerStatus } from '../types/study';
import {
  clampFloatingWindowRect,
  FloatingWindowRect,
  getDefaultPipSize,
  NormalizedCropRect,
  PipPreset,
} from '../utils/pipCropMath';
import { PipRenderState, renderPipFrame } from '../utils/pipCompositeRenderer';

export interface PipDeckProps {
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  preset: PipPreset;
  cropRect: NormalizedCropRect;
  renderState: PipRenderState;
  status: TimerStatus;
  phase: TimerPhase;
  playerPitStage: PitStage;
  pitRequested: boolean;
  onChangePreset: (preset: PipPreset) => void;
  onStartCropSelect?: () => void;
  onLaunchOsPip?: () => void;
  onToggleStartPause: () => void;
  onTogglePit: () => void;
  onToggleYellow: () => void;
  onClose: () => void;
  isOsDocPip?: boolean;
  notice?: string | null;
}

const PRESET_TABS: Array<{ id: PipPreset; label: string }> = [
  { id: 'circuit_hud', label: 'コース+計器' },
  { id: 'custom_crop', label: '切り抜き' },
  { id: 'hud_bar', label: 'タイマーのみ' },
];

export const PipMiniDeckContent: React.FC<PipDeckProps> = ({
  sourceCanvasRef,
  preset,
  cropRect,
  renderState,
  status,
  phase,
  playerPitStage,
  pitRequested,
  onChangePreset,
  onStartCropSelect,
  onLaunchOsPip,
  onToggleStartPause,
  onTogglePit,
  onToggleYellow,
  onClose,
  isOsDocPip = false,
  notice,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(renderState);
  const presetRef = useRef(preset);
  const cropRef = useRef(cropRect);

  stateRef.current = renderState;
  presetRef.current = preset;
  cropRef.current = cropRect;

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastDrawMs = 0;

    const tick = (now: number) => {
      // Smooth 30fps mirror keeps CPU usage ultra-low while motion stays fluid
      if (now - lastDrawMs >= 32) {
        lastDrawMs = now;
        const rect = canvas.getBoundingClientRect();
        const cssW = Math.max(120, Math.round(rect.width));
        const cssH = Math.max(80, Math.round(rect.height));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderPipFrame(
          ctx,
          sourceCanvasRef.current,
          presetRef.current,
          cropRef.current,
          stateRef.current,
          cssW,
          cssH
        );
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [sourceCanvasRef]);

  const pitLabel =
    playerPitStage === 'in_box' || phase === 'pit'
      ? 'ピットアウト'
      : playerPitStage === 'in_lap' || pitRequested
        ? '要請解除'
        : playerPitStage === 'entering_pit'
          ? '進入中'
          : playerPitStage === 'exiting_pit'
            ? '合流中'
            : 'ピット';

  return (
    <div className="flex flex-col h-full w-full bg-[#0E121A] text-[#F1F5F9] select-none overflow-hidden">
      {/* Compact Preset Switcher Bar */}
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#131823] border-b border-white/10 shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          {PRESET_TABS.map((tab) => {
            const active = preset === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangePreset(tab.id)}
                className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#E10600] text-white'
                    : 'bg-[#0B0E14] text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isOsDocPip && onStartCropSelect && (
            <button
              type="button"
              onClick={onStartCropSelect}
              title="切り抜き範囲を変更"
              aria-label="切り抜き範囲を変更"
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Crop className="w-3.5 h-3.5" />
            </button>
          )}
          {!isOsDocPip && onLaunchOsPip && (
            <button
              type="button"
              onClick={onLaunchOsPip}
              title="OS ピクチャインピクチャ（他アプリ上にも表示）"
              aria-label="OS ピクチャインピクチャで開く"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1B2232] hover:bg-[#252E42] border border-white/12 text-[10px] text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <PictureInPicture2 className="w-3 h-3 text-[#E10600]" />
              <span>OS PiP</span>
            </button>
          )}
          {isOsDocPip && (
            <button
              type="button"
              onClick={onClose}
              aria-label="ミニウィンドウを閉じる"
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Live Cropped Composite Canvas */}
      <div className="relative flex-1 min-h-0 bg-[#0B0D12]">
        <canvas
          ref={previewCanvasRef}
          data-testid="pip-live-canvas"
          className="block w-full h-full"
          aria-label="切り出しPiPライブモニター"
        />
      </div>

      {/* Optional subtle fallback hint */}
      {notice && (
        <div className="px-2.5 py-1 bg-[#141A26] border-t border-white/10 text-[10px] text-slate-300 leading-snug shrink-0">
          {notice}
        </div>
      )}

      {/* Quick Race & Focus Controls */}
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#121620] border-t border-white/10 shrink-0">
        <button
          type="button"
          onClick={onToggleStartPause}
          className={`flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            status === 'running'
              ? 'bg-[#1D2434] hover:bg-[#273046] border border-white/12 text-white'
              : 'bg-[#E10600] hover:bg-[#C60500] text-white'
          }`}
        >
          {status === 'running' ? (
            <>
              <Pause className="w-3 h-3" />
              <span>一時停止</span>
            </>
          ) : (
            <>
              <Play className="w-3 h-3 fill-current" />
              <span>開始</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onTogglePit}
          disabled={playerPitStage === 'entering_pit' || playerPitStage === 'exiting_pit'}
          className={`flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
            playerPitStage !== 'on_track' || phase === 'pit' || pitRequested
              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
              : 'bg-[#181E2B] hover:bg-[#21293A] border-white/10 text-slate-200'
          }`}
        >
          <Wrench className="w-3 h-3" />
          <span>{pitLabel}</span>
        </button>

        <button
          type="button"
          onClick={onToggleYellow}
          className={`flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
            phase === 'yellow'
              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
              : 'bg-[#181E2B] hover:bg-[#21293A] border-white/10 text-slate-200'
          }`}
        >
          <AlertTriangle className="w-3 h-3 text-amber-400" />
          <span>{phase === 'yellow' ? '再開' : '黄旗'}</span>
        </button>
      </div>
    </div>
  );
};

interface FloatingPipWindowProps extends Omit<PipDeckProps, 'isOsDocPip'> {}

export const FloatingPipWindow: React.FC<FloatingPipWindowProps> = (props) => {
  const { preset, cropRect, onClose } = props;

  const [rect, setRect] = useState<FloatingWindowRect>(() => {
    const def = getDefaultPipSize(preset, cropRect);
    const totalH = def.height + 92; // header + preset bar + controls
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    return clampFloatingWindowRect(
      {
        x: vw - def.width - 24,
        y: vh - totalH - 24,
        width: def.width,
        height: totalH,
      },
      vw,
      vh
    );
  });

  const dragRef = useRef<{
    mode: 'move' | 'resize';
    startClientX: number;
    startClientY: number;
    startRect: FloatingWindowRect;
  } | null>(null);

  // Smoothly adapt mini-window height when switching between HUD bar and circuit presets
  const prevPresetRef = useRef<PipPreset>(preset);
  useEffect(() => {
    if (prevPresetRef.current === preset) return;
    prevPresetRef.current = preset;
    const def = getDefaultPipSize(preset, cropRect);
    const nextH = def.height + 92;
    setRect((prev) =>
      clampFloatingWindowRect(
        {
          ...prev,
          width: Math.max(280, Math.min(540, prev.width)),
          height: nextH,
        },
        window.innerWidth,
        window.innerHeight
      )
    );
  }, [preset, cropRect]);

  useEffect(() => {
    const handleWindowResize = () => {
      setRect((prev) =>
        clampFloatingWindowRect(prev, window.innerWidth, window.innerHeight)
      );
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  const beginDrag = (mode: 'move' | 'resize', e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    dragRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: rect,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    const candidate: FloatingWindowRect =
      drag.mode === 'move'
        ? {
            ...drag.startRect,
            x: drag.startRect.x + dx,
            y: drag.startRect.y + dy,
          }
        : {
            ...drag.startRect,
            width: drag.startRect.width + dx,
            height: drag.startRect.height + dy,
          };

    setRect(
      clampFloatingWindowRect(candidate, window.innerWidth, window.innerHeight)
    );
  };

  const endDrag = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <aside
      data-testid="floating-pip-window"
      data-preset={preset}
      aria-label="APEX PACE ピクチャインピクチャ ミニウィンドウ"
      style={{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      }}
      className="fixed z-50 rounded-xl border border-white/20 bg-[#0E121A] shadow-[0_18px_50px_rgba(0,0,0,0.72)] overflow-hidden flex flex-col"
    >
      {/* Draggable Carbon Title Bar */}
      <div
        data-testid="floating-pip-drag-handle"
        onPointerDown={(e) => beginDrag('move', e)}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="carbon-header flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/12 cursor-grab active:cursor-grabbing shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="font-display text-xs font-bold tracking-wider text-white whitespace-nowrap">
            APEX <span className="text-[#E10600]">PACE</span>
          </span>
          <span className="text-[10px] font-mono text-slate-400 truncate">
            MINI PiP
          </span>
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
          aria-label="ミニウィンドウを閉じる"
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Live Mini Deck Body */}
      <div className="flex-1 min-h-0">
        <PipMiniDeckContent {...props} />
      </div>

      {/* Bottom-Right Resize Grip */}
      <div
        data-testid="floating-pip-resize-handle"
        onPointerDown={(e) => beginDrag('resize', e)}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        aria-hidden="true"
        title="ドラッグしてサイズ変更"
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-0.5"
      >
        <span className="block w-2 h-2 border-r-2 border-b-2 border-white/35 rounded-br-[2px]" />
      </div>
    </aside>,
    document.body
  );
};
