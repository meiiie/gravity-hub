import { useCallback, useRef, useState } from 'react';
import { ChevronDown, QrCode, RefreshCw, Settings } from 'lucide-react';
import { useDismissible } from '../../hooks/useDismissible';
import type { HubHealthResponse } from '../../types';

export function HostStatusFooter({
  health,
  wsConnected,
  totalSessions,
  activeSessions,
  onOpenSettings,
  onOpenPairModal,
  onSync,
}: {
  health: HubHealthResponse | null;
  wsConnected: boolean;
  totalSessions: number;
  activeSessions: number;
  onOpenSettings: () => void;
  onOpenPairModal: () => void;
  onSync: () => void;
}) {
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const closeHostMenu = useCallback(() => setHostMenuOpen(false), []);
  useDismissible(hostMenuOpen, closeHostMenu, hostRef);

  const hostLabel = health?.hostname || 'gravity-host';

  return (
    <div className="shrink-0 border-t border-[var(--border-subtle)] p-2 space-y-1.5">
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Settings"
        className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-[12.5px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
      >
        <Settings className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        <span>Settings</span>
      </button>

      <div ref={hostRef} className="relative">
        <button
          type="button"
          onClick={() => setHostMenuOpen((v) => !v)}
          className="flex h-9 w-full items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-composer)] px-2.5 text-left text-[12px] transition hover:border-[var(--border-strong)]"
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              wsConnected ? 'bg-[var(--status-success)]' : 'bg-[var(--status-error)]'
            }`}
          />
          <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink-primary)]">
            {hostLabel}
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        </button>

        {hostMenuOpen && (
          <div className="gh-popover-in absolute inset-x-0 bottom-full mb-1.5 z-40 rounded-xl bg-[var(--bg-elevated)] p-2.5 shadow-[var(--shadow-popover)] text-[12px] space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--ink-primary)]">{hostLabel}</span>
              <span className="font-mono text-[10.5px] text-[var(--status-success)]">
                {wsConnected ? 'Online' : 'Reconnecting'}
              </span>
            </div>
            <div className="space-y-1 text-[11.5px] text-[var(--ink-muted)] tabular-nums">
              <div className="flex justify-between">
                <span>Engine</span>
                <span className="font-mono text-[var(--ink-secondary)]">
                  agy {health?.agyVersion ?? '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Phiên quản lý</span>
                <span className="font-mono text-[var(--ink-secondary)]">
                  {totalSessions} ({activeSessions} chạy)
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  closeHostMenu();
                  onOpenPairModal();
                }}
                className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-hover)]/60 py-1.5 text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <QrCode className="h-3 w-3" />
                <span>Mã QR</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  closeHostMenu();
                  onSync();
                }}
                className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-hover)]/60 py-1.5 text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Đồng bộ</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
