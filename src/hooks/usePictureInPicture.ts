import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  getDefaultPipSize,
  NormalizedCropRect,
  PipPreset,
} from '../utils/pipCropMath';
import { PipRenderState, renderPipFrame } from '../utils/pipCompositeRenderer';

interface DocumentPictureInPictureApi {
  requestWindow: (options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
  }) => Promise<Window>;
  window?: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

export type ActivePipMode = 'none' | 'floating' | 'os_document' | 'os_video';

interface UsePictureInPictureArgs {
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  preset: PipPreset;
  cropRect: NormalizedCropRect;
  renderState: PipRenderState;
}

function copyStylesToPipWindow(targetDoc: Document) {
  Array.from(document.styleSheets).forEach((sheet) => {
    try {
      const rules = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n');
      const style = targetDoc.createElement('style');
      style.textContent = rules;
      targetDoc.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = targetDoc.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      }
    }
  });
}

export function usePictureInPicture({
  sourceCanvasRef,
  preset,
  cropRect,
  renderState,
}: UsePictureInPictureArgs) {
  const [activeMode, setActiveMode] = useState<ActivePipMode>('none');
  const [docPipContainer, setDocPipContainer] = useState<HTMLElement | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const docPipWindowRef = useRef<Window | null>(null);
  const streamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRafRef = useRef<number>(0);
  const streamBgIntervalRef = useRef<number | null>(null);

  const stateRef = useRef(renderState);
  const presetRef = useRef(preset);
  const cropRef = useRef(cropRect);
  stateRef.current = renderState;
  presetRef.current = preset;
  cropRef.current = cropRect;

  const stopVideoStreamResources = useCallback(() => {
    if (streamRafRef.current) {
      window.cancelAnimationFrame(streamRafRef.current);
      streamRafRef.current = 0;
    }
    if (streamBgIntervalRef.current !== null) {
      window.clearInterval(streamBgIntervalRef.current);
      streamBgIntervalRef.current = null;
    }
    const video = streamVideoRef.current;
    if (video) {
      if (document.pictureInPictureElement === video) {
        void document.exitPictureInPicture().catch(() => {});
      }
      const mediaStream = video.srcObject as MediaStream | null;
      mediaStream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      video.remove();
      streamVideoRef.current = null;
    }
    streamCanvasRef.current = null;
  }, []);

  const closeDocPipWindow = useCallback(() => {
    const win = docPipWindowRef.current;
    if (win && !win.closed) {
      win.close();
    }
    docPipWindowRef.current = null;
    setDocPipContainer(null);
  }, []);

  const closePip = useCallback(() => {
    stopVideoStreamResources();
    closeDocPipWindow();
    setFallbackNotice(null);
    setActiveMode('none');
  }, [closeDocPipWindow, stopVideoStreamResources]);

  const openFloatingPip = useCallback((notice: string | null = null) => {
    stopVideoStreamResources();
    closeDocPipWindow();
    setFallbackNotice(notice);
    setActiveMode('floating');
  }, [closeDocPipWindow, stopVideoStreamResources]);

  const drawStreamFrame = useCallback(() => {
    const canvas = streamCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const currentPreset = presetRef.current;
    const currentCrop = cropRef.current;
    const targetLogical =
      currentPreset === 'hud_bar'
        ? { w: 540, h: 196 }
        : currentPreset === 'custom_crop'
          ? (() => {
              const def = getDefaultPipSize('custom_crop', currentCrop);
              const scale = 600 / Math.max(1, def.width);
              return {
                w: Math.round(def.width * scale),
                h: Math.round(def.height * scale),
              };
            })()
          : { w: 640, h: 360 };

    if (canvas.width !== targetLogical.w || canvas.height !== targetLogical.h) {
      canvas.width = targetLogical.w;
      canvas.height = targetLogical.h;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    renderPipFrame(
      ctx,
      sourceCanvasRef.current,
      currentPreset,
      currentCrop,
      stateRef.current,
      targetLogical.w,
      targetLogical.h
    );
  }, [sourceCanvasRef]);

  const launchOsPip = useCallback(
    async (overridePreset?: PipPreset) => {
      if (overridePreset) {
        presetRef.current = overridePreset;
      }
      setFallbackNotice(null);
      stopVideoStreamResources();
      closeDocPipWindow();

      const activePreset = overridePreset ?? presetRef.current;
      const defaultSize = getDefaultPipSize(activePreset, cropRef.current);

      // Tier 1: Real Desktop Interactive Document Picture-in-Picture (Chrome/Edge 116+ top-level)
      const isTopLevel = (() => {
        try {
          return window.self === window.top;
        } catch {
          return false;
        }
      })();

      if (isTopLevel && window.documentPictureInPicture?.requestWindow) {
        try {
          const pipWindow = await window.documentPictureInPicture.requestWindow({
            width: defaultSize.width,
            height: defaultSize.height + 64,
          });
          pipWindow.document.title = 'APEX PACE — PiP';
          pipWindow.document.documentElement.className = 'dark';
          pipWindow.document.body.style.margin = '0';
          pipWindow.document.body.style.background = '#0E121A';
          pipWindow.document.body.style.overflow = 'hidden';
          pipWindow.document.body.style.height = '100vh';
          copyStylesToPipWindow(pipWindow.document);

          const mountNode = pipWindow.document.createElement('div');
          mountNode.style.width = '100%';
          mountNode.style.height = '100vh';
          pipWindow.document.body.appendChild(mountNode);

          docPipWindowRef.current = pipWindow;
          setDocPipContainer(mountNode);
          setActiveMode('os_document');

          pipWindow.addEventListener(
            'pagehide',
            () => {
              docPipWindowRef.current = null;
              setDocPipContainer(null);
              setActiveMode((prev) => (prev === 'os_document' ? 'none' : prev));
            },
            { once: true }
          );
          return;
        } catch {
          // Fall through seamlessly to Video Stream PiP
        }
      }

      // Tier 2: Native OS Video Picture-in-Picture via live composite Canvas MediaStream
      const supportsVideoPip =
        typeof document !== 'undefined' &&
        'pictureInPictureEnabled' in document &&
        Boolean(document.pictureInPictureEnabled);

      if (supportsVideoPip) {
        try {
          const offscreenCanvas = document.createElement('canvas');
          offscreenCanvas.width = 640;
          offscreenCanvas.height = activePreset === 'hud_bar' ? 210 : 360;
          streamCanvasRef.current = offscreenCanvas;
          drawStreamFrame();

          const captureFn = (
            offscreenCanvas as HTMLCanvasElement & {
              captureStream?: (fps?: number) => MediaStream;
            }
          ).captureStream;

          if (typeof captureFn === 'function') {
            const stream = captureFn.call(offscreenCanvas, 30);
            const video = document.createElement('video');
            video.muted = true;
            video.playsInline = true;
            video.autoplay = true;
            video.srcObject = stream;
            video.style.position = 'fixed';
            video.style.width = '1px';
            video.style.height = '1px';
            video.style.opacity = '0';
            video.style.pointerEvents = 'none';
            document.body.appendChild(video);
            streamVideoRef.current = video;

            await video.play();
            await video.requestPictureInPicture();

            setActiveMode('os_video');

            let lastDraw = 0;
            const pump = (now: number) => {
              if (!streamCanvasRef.current) return;
              if (now - lastDraw >= 32) {
                lastDraw = now;
                drawStreamFrame();
              }
              streamRafRef.current = window.requestAnimationFrame(pump);
            };
            streamRafRef.current = window.requestAnimationFrame(pump);

            // Background-tab keepalive so OS PiP timer keeps ticking while working in other apps
            streamBgIntervalRef.current = window.setInterval(() => {
              if (document.hidden && streamCanvasRef.current) {
                drawStreamFrame();
              }
            }, 250);

            video.addEventListener(
              'leavepictureinpicture',
              () => {
                stopVideoStreamResources();
                setActiveMode((prev) => (prev === 'os_video' ? 'none' : prev));
              },
              { once: true }
            );
            return;
          }
        } catch {
          stopVideoStreamResources();
          // Fall through cleanly to Tier 3 draggable floating mini-window
        }
      }

      // Tier 3: Always-works draggable & resizable floating PiP mini-window
      openFloatingPip(
        '現在のブラウザ環境ではOS標準PiPが制限されているため、ページ内ミニ窓で表示しています。別タブで直接開くと他アプリ上にも固定できます。'
      );
    },
    [closeDocPipWindow, drawStreamFrame, openFloatingPip, stopVideoStreamResources]
  );

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopVideoStreamResources();
      closeDocPipWindow();
    };
  }, [closeDocPipWindow, stopVideoStreamResources]);

  return {
    activeMode,
    docPipContainer,
    fallbackNotice,
    launchOsPip,
    openFloatingPip,
    closePip,
  };
}
