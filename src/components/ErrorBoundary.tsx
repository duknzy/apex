import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || '予期しないエラーが発生しました。',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0D12] text-[#F1F5F9] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#131720] border border-white/10 rounded-xl p-6 space-y-4">
            <h1 className="text-xl font-bold text-white">
              アプリケーションエラーが発生しました
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              データの読み込みまたは画面の描画中に問題が起きました。再読み込みをお試しください。
            </p>
            <div className="text-xs font-mono text-rose-300 bg-rose-950/40 border border-rose-500/20 rounded-lg p-3 break-all">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full py-2.5 px-4 bg-[#E10600] hover:bg-[#C70500] text-white text-sm font-semibold rounded-lg transition-colors"
            >
              画面を再読み込み
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
