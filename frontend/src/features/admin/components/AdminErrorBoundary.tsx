import React from "react";

interface AdminErrorBoundaryProps {
  children: React.ReactNode;
}

interface AdminErrorBoundaryState {
  failed: boolean;
  error?: Error;
}

export class AdminErrorBoundary extends React.Component<AdminErrorBoundaryProps, AdminErrorBoundaryState> {
  state: AdminErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(error: Error): AdminErrorBoundaryState {
    return { failed: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error("AdminErrorBoundary caught error:", error, errorInfo);
  }

  render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-2 p-space-md rounded-2xl border border-error/20 bg-error/5 text-body-sm text-on-surface"
      >
        <p className="flex items-center gap-2 font-semibold text-error">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
            error
          </span>
          Trang này gặp lỗi khi hiển thị.
        </p>
        {this.state.error && (
          <div className="w-full p-3 rounded-xl bg-error/10 border border-error/20 font-mono text-body-xs text-error space-y-1 overflow-x-auto">
            <div className="font-bold">{this.state.error.name}: {this.state.error.message}</div>
            {this.state.error.stack && (
              <pre className="text-[11px] whitespace-pre-wrap opacity-80">{this.state.error.stack}</pre>
            )}
          </div>
        )}
        <p className="text-on-surface-variant">Các mục khác trong thanh bên vẫn dùng được. Bạn có thể thử hiển thị lại.</p>
        <button
          type="button"
          onClick={() => this.setState({ failed: false, error: undefined })}
          className="underline font-semibold cursor-pointer text-primary"
        >
          Thử lại
        </button>
      </div>
    );
  }
}
