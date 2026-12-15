import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('SQUAD_NET UI error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#141417] p-6 font-mono text-[#F4F4F5]">
          <div className="w-full max-w-lg border border-red-500/60 bg-[#18181B] p-5 shadow-2xl">
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-red-400">
              [ ОШИБКА ИНТЕРФЕЙСА SQUAD_NET ]
            </div>
            <p className="mb-4 break-words text-xs text-[#A1A1AA]">
              {this.state.error.message || 'Неизвестная ошибка рендера'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="border border-[#84CC16] bg-[#84CC16] px-4 py-2 text-xs font-bold text-[#141417] hover:bg-[#a3e635]"
            >
              [ ПЕРЕЗАГРУЗИТЬ ОКНО ]
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
