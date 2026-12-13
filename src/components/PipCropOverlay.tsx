import React, { useRef, useState } from 'react';
import { Check, Crop, Maximize2, PictureInPicture2, X } from 'lucide-react';
import {
  formatCropSummary,
  FULL_CROP_RECT,
  NormalizedCropRect,
  normalizeCropRect,
} from '../utils/pipCropMath';

interface PipCropOverlayProps {
  cropRect: NormalizedCropRect;
  onChangeCropRect: (next: NormalizedCropRect) => void;
  onConfirmFloating: () => void;
  onConfirmOsPip: () => void;
  onCancel: () => void;
}

export const PipCropOverlay: React.FC<PipCropOverlayProps> = ({
  cropRect,
  onChangeCropRect,
  onConfirmFloating,
  onConfirmOsPip,
  onCancel,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const getNormalizedPoint = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = (clientX - rect.left) / Math.max(1, rect.width);
    const y = (clientY - rect.top) / Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    dragStartRef.current = pt;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    const next = normalizeCropRect(
      dragStartRef.current.x,
      dragStartRef.current.y,
      pt.x,
      pt.y
    );
    onChangeCropRect(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const leftPct = cropRect.x * 100;
  const topPct = cropRect.y * 100;
  const widthPct = cropRect.width * 100;
  const heightPct = cropRect.height * 100;
  const rightPct = Math.max(0, 100 - leftPct - widthPct);
  const bottomPct = Math.max(0, 100 - topPct - heightPct);

  return (
    <div
      ref={containerRef}
      data-testid="pip-crop-overlay"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="absolute inset-0 z-20 cursor-crosshair select-none touch-none"
      role="region"
      aria-label="PiP切り抜き範囲の選択"
    >
      {/* 4 Darkened Mask Bands around the bright cropped selection */}
      <div
        className="pointer-events-none absolute top-0 left-0 right-0 bg-[#06080D]/68"
        style={{ height: `${topPct}%` }}
      />
      <div
        className="pointer-events-none absolute bottom-0 left-0 right-0 bg-[#06080D]/68"
        style={{ height: `${bottomPct}%` }}
      />
      <div
        className="pointer-events-none absolute left-0 bg-[#06080D]/68"
        style={{ top: `${topPct}%`, height: `${heightPct}%`, width: `${leftPct}%` }}
      />
      <div
        className="pointer-events-none absolute right-0 bg-[#06080D]/68"
        style={{ top: `${topPct}%`, height: `${heightPct}%`, width: `${rightPct}%` }}
      />

      {/* Crisp Racing-Red Selection Frame */}
      <div
        data-testid="pip-crop-selection"
        className="pointer-events-none absolute border-2 border-[#E10600] shadow-[0_0_0_1px_rgba(255,255,255,0.22)]"
        style={{
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${widthPct}%`,
          height: `${heightPct}%`,
        }}
      >
        {/* Subtle rule-of-thirds viewfinder guides */}
        <div className="absolute inset-x-0 top-1/3 border-t border-white/15" />
        <div className="absolute inset-x-0 top-2/3 border-t border-white/15" />
        <div className="absolute inset-y-0 left-1/3 border-l border-white/15" />
        <div className="absolute inset-y-0 left-2/3 border-l border-white/15" />

        {/* Corner viewfinder brackets */}
        <span className="absolute -top-1 -left-1 w-3.5 h-3.5 border-t-[3px] border-l-[3px] border-white" />
        <span className="absolute -top-1 -right-1 w-3.5 h-3.5 border-t-[3px] border-r-[3px] border-white" />
        <span className="absolute -bottom-1 -left-1 w-3.5 h-3.5 border-b-[3px] border-l-[3px] border-white" />
        <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 border-b-[3px] border-r-[3px] border-white" />

        {/* Live Crop Size Label */}
        <div className="absolute -top-7 left-0 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#0B0D12]/92 border border-white/15 text-[10px] font-mono text-white whitespace-nowrap shadow">
          <Crop className="w-3 h-3 text-[#E10600]" />
          <span>{formatCropSummary(cropRect)}</span>
        </div>
      </div>

      {/* Top Instruction Pill */}
      <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-md bg-[#0B0D12]/90 border border-white/15 text-xs text-slate-200 whitespace-nowrap shadow-lg">
        {isDragging
          ? 'ドラッグ中… 切り出したいエリアで指を離してください'
          : 'コース上をドラッグして切り抜く範囲を選択'}
      </div>

      {/* Bottom Interactive Confirmation Toolbar */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-wrap sm:flex-nowrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0D12]/95 border border-white/20 shadow-2xl backdrop-blur-sm max-w-[96%]"
      >
        <button
          type="button"
          onClick={onConfirmOsPip}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E10600] hover:bg-[#C60500] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
        >
          <PictureInPicture2 className="w-3.5 h-3.5" />
          <span>OS PiPで切り出す</span>
        </button>

        <button
          type="button"
          onClick={onConfirmFloating}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1D2434] hover:bg-[#273046] border border-white/15 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>ミニ窓で切り出す</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeCropRect(FULL_CROP_RECT)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#131720] hover:bg-[#1C2230] border border-white/10 text-slate-300 text-xs transition-colors cursor-pointer whitespace-nowrap"
        >
          <Maximize2 className="w-3 h-3" />
          <span>全体に戻す</span>
        </button>

        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-slate-400 hover:text-white text-xs transition-colors cursor-pointer whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" />
          <span>キャンセル</span>
        </button>
      </div>
    </div>
  );
};
