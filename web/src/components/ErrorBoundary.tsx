import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  resetKey?: string | null;
  label?: string;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * Granular React 19 Error Boundary that isolates render failures (e.g. malformed log
 * artifacts) without crashing the surrounding GravityHub workspace.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Lỗi hiển thị không mong đợi',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[GravityHub ErrorBoundary${this.props.label ? `:${this.props.label}` : ''}]`, error, info.componentStack);
  }

  componentDidUpdate(prevProps: Props): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="mx-auto my-8 max-w-md rounded-2xl border border-[var(--status-error)]/30 bg-[var(--status-error-bg)] p-5 text-[var(--ink-primary)] space-y-3">
        <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[var(--status-error)]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Không thể hiển thị {this.props.label || 'khung này'}</span>
        </div>
        <p className="font-mono text-[11.5px] text-[var(--ink-secondary)] break-words">
          {this.state.message}
        </p>
        <button
          type="button"
          onClick={() => this.setState({ hasError: false, message: '' })}
          className="gh-pressable inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Thử tải lại</span>
        </button>
      </div>
    );
  }
}
