import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Laptop, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!showGuideModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuideModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuideModal]);

  // Hide automatically when already running as an installed standalone Web App
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuideModal(false);
      }
      return;
    }
    setCopiedUrl(false);
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2400);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="Webアプリとしてインストール"
        className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#161B26] hover:bg-[#1E2534] border border-white/15 text-xs font-medium text-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-[#E10600]" />
        <span>アプリ化</span>
      </button>

      {showGuideModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-title"
            onClick={() => setShowGuideModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl bg-[#131720] border border-white/15 shadow-2xl overflow-hidden"
            >
              {/* Header */}
              <div className="carbon-header flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="/pwa-192x192.png"
                    alt="APEX PACE アプリアイコン"
                    className="w-10 h-10 rounded-lg border border-white/15 shrink-0"
                  />
                  <div className="min-w-0">
                    <h2
                      id="pwa-install-title"
                      className="font-display text-base font-bold text-white truncate"
                    >
                      Webアプリとして開く（PWA）
                    </h2>
                    <p className="text-[11px] text-slate-400 truncate">
                      独立ウィンドウ起動・オフラインキャッシュ対応
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuideModal(false)}
                  aria-label="閉じる"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4 text-xs text-slate-300 leading-relaxed">
                {isInIframe && (
                  <div className="p-3 rounded-lg bg-[#E10600]/10 border border-[#E10600]/35 text-slate-200 space-y-2">
                    <p className="font-medium text-white">
                      プレビュー枠内ではブラウザのインストール機能が制限されます
                    </p>
                    <p className="text-[11px] text-slate-300">
                      このアプリのURLをブラウザの新しいタブで直接開くと、PCのデスクトップアプリやホーム画面にインストールできます。
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1D2434] hover:bg-[#273046] border border-white/15 text-xs font-medium text-white transition-colors cursor-pointer"
                    >
                      {copiedUrl ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>URLをコピーしました</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-300" />
                          <span>アプリURLをコピー</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {isIOS ? (
                  <div className="p-3.5 rounded-lg bg-[#0B0D12] border border-white/10 space-y-2">
                    <div className="flex items-center gap-2 font-semibold text-white">
                      <Smartphone className="w-4 h-4 text-[#E10600]" />
                      <span>iPhone / iPad（Safari）での手順</span>
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-slate-300">
                      <li>Safari 画面下部の「共有」ボタンをタップ</li>
                      <li>メニューから「ホーム画面に追加」を選択</li>
                      <li>右上の「追加」をタップして完了</li>
                    </ol>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="p-3.5 rounded-lg bg-[#0B0D12] border border-white/10 space-y-1.5">
                      <div className="flex items-center gap-2 font-semibold text-white">
                        <Laptop className="w-4 h-4 text-[#E10600]" />
                        <span>PC（Chrome / Edge）でのインストール</span>
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-slate-300">
                        <li>アドレスバー右端の「インストール」アイコンをクリック</li>
                        <li>「インストール」を選ぶと独立したアプリウィンドウで起動します</li>
                      </ol>
                    </div>

                    <div className="p-3.5 rounded-lg bg-[#0B0D12] border border-white/10 space-y-1.5">
                      <div className="flex items-center gap-2 font-semibold text-white">
                        <Smartphone className="w-4 h-4 text-sky-400" />
                        <span>Mac Safari / スマホの場合</span>
                      </div>
                      <p className="text-slate-300">
                        Mac Safari はメニューの「ファイル」→「Dockに追加」、iPhone/Android はブラウザの共有メニューから「ホーム画面に追加」でアプリとして開けます。
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setShowGuideModal(false)}
                    className="px-4 py-2 rounded-lg bg-[#1D2434] hover:bg-[#273046] text-xs font-medium text-white transition-colors cursor-pointer"
                  >
                    閉じる
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="pwa-offline-indicator"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-[#0B0D12] shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>オフラインモード — キャッシュデータで動作中</span>
    </div>
  );
};
