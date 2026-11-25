import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  Copy,
  PanelLeft,
  PanelRight,
  QrCode,
} from 'lucide-react';
import type { SessionSummary } from '../types';
import { StatusGlyph } from './StatusGlyph';

export function TopBar({
  summary,
  sidebarVisible,
  inspectorOpen,
  onToggleDesktopSidebar,
  onBackToMobileInbox,
  onToggleInspector,
  onOpenPairModal,
}: {
  summary: SessionSummary | null;
  sidebarVisible: boolean;
  inspectorOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onBackToMobileInbox: () => void;
  onToggleInspector: () => void;
  onOpenPairModal: () => void;
}) {
  const [copiedPath, setCopiedPath] = useState(false);

  const handleCopyPath = () => {
    if (!summary?.projectPath) return;
    void navigator.clipboard?.writeText(summary.projectPath).then(() => {
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1400);
    });
  };

  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 px-3 sm:px-4 backdrop-blur-md">
      {/* Mobile back button */}
      <button
        type="button"
        onClick={onBackToMobileInbox}
        aria-label="Quay lại danh sách dự án"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] md:hidden"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      {/* Desktop sidebar toggle (shown only when sidebar is collapsed) */}
      {!sidebarVisible && (
        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          title="Hiện thanh bên"
          aria-label="Hiện thanh bên"
          className="hidden md:inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <PanelLeft className="h-4 w-4" />
        </button>
      )}

      {/* Session Breadcrumb */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {summary ? (
          <>
            <StatusGlyph status={summary.status} />
            <span className="hidden sm:inline shrink-0 text-[12.5px] text-[var(--ink-muted)]">
              {summary.projectName}
            </span>
            <span className="hidden sm:inline text-[var(--ink-muted)] opacity-50">/</span>
            <h1 className="truncate text-[13.5px] font-semibold tracking-tight text-[var(--ink-primary)]">
              {summary.title}
            </h1>
          </>
        ) : (
          <span className="text-[13px] font-medium text-[var(--ink-secondary)]">GravityHub</span>
        )}
      </div>

      {/* Right actions */}
      <div className="flex shrink-0 items-center gap-1">
        {summary?.projectPath && (
          <button
            type="button"
            onClick={handleCopyPath}
            title={`Sao chép đường dẫn: ${summary.projectPath}`}
            className="hidden lg:inline-flex max-w-[210px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 py-1 font-mono text-[11px] text-[var(--ink-muted)] transition hover:text-[var(--ink-primary)]"
          >
            <span className="truncate">{summary.projectPath}</span>
            {copiedPath ? (
              <Check className="h-3 w-3 shrink-0 text-[var(--status-success)]" />
            ) : (
              <Copy className="h-3 w-3 shrink-0" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenPairModal}
          title="Kết nối điện thoại (QR)"
          aria-label="Kết nối điện thoại"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] md:hidden"
        >
          <QrCode className="h-4 w-4" />
        </button>

        {summary && (
          <button
            type="button"
            onClick={onToggleInspector}
            title={inspectorOpen ? 'Đóng bảng chi tiết' : 'Mở bảng chi tiết phiên'}
            aria-label="Bật tắt bảng chi tiết phiên"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition ${
              inspectorOpen
                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </header>
  );
}
