import { useCallback, useRef, useState } from 'react';
import { ChevronDown, QrCode, RefreshCw, Settings } from 'lucide-react';
import { useDismissible } from '../../hooks/useDismissible';
import { isNativeIosApp, openNativeHostSwitcher } from '../../lib/nativeBridge';
import type { HubHealthResponse } from '../../types';

export function HostStatusFooter({
  health,
  wsConnected,
  syncing = false,
  totalSessions,
  activeSessions,
  onOpenSettings,
  onOpenPairModal,
  onSync,
}: {
  health: HubHealthResponse | null;
  wsConnected: boolean;
  syncing?: boolean;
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
    <div className="shrink-0 bg-[var(--bg-sidebar)] px-2 pt-1.5 pb-[max(12px,env(safe-area-inset-bottom))] space-y-1.5">
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Settings"
        className="gh-pressable-subtle flex h-[34px] w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[13px] text-[var(--ink-secondary)] hover:bg-[var(--bg-sidebar-hover)] hover:text-[var(--ink-primary)]"
      >
        <Settings strokeWidth={1.75} className="h-[15px] w-[15px] shrink-0 text-[var(--ink-muted)]" />
        <span>Settings</span>
      </button>

      <div ref={hostRef} className="relative">
        <button
          type="button"
          aria-expanded={hostMenuOpen}
          onClick={() => setHostMenuOpen((v) => !v)}
          className={`gh-pressable-subtle flex h-[36px] w-full items-center gap-2.5 rounded-[9px] border px-3 text-left text-[13px] ${
            hostMenuOpen
              ? 'border-[var(--border-strong)] bg-[var(--bg-sidebar-btn)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-host-pill)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-sidebar-btn)]'
          }`}
        >
          <span
            className={`h-[7px] w-[7px] shrink-0 rounded-full ${
              wsConnected
                ? 'bg-[var(--status-online-dot)] ring-2 ring-[var(--status-online-dot)]/20'
                : 'animate-pulse bg-[var(--status-error)] ring-2 ring-[var(--status-error)]/25'
            }`}
          />
          <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink-primary)]">
            {hostLabel}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-transform duration-200 ease-[var(--ease-out-expo)] ${
              hostMenuOpen ? 'rotate-180 text-[var(--ink-primary)]' : ''
            }`}
          />
        </button>

        {hostMenuOpen && (
          <div className="gh-popover-up absolute inset-x-0 bottom-full mb-1.5 z-40 rounded-xl bg-[var(--bg-elevated)] p-2.5 shadow-[var(--shadow-popover)] text-[12px] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-medium text-[var(--ink-primary)]">{hostLabel}</span>
              <span
                className={`shrink-0 font-mono text-[10.5px] ${
                  wsConnected ? 'text-[var(--status-online-dot)]' : 'text-[var(--status-error)]'
                }`}
              >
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
                  if (!openNativeHostSwitcher()) {
                    onOpenPairModal();
                  }
                }}
                className="gh-pressable flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-hover)]/60 py-1.5 text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>{isNativeIosApp() ? 'Đổi máy chủ' : 'Cài iOS / QR'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSync();
                  closeHostMenu();
                }}
                className="gh-pressable flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-hover)]/60 py-1.5 text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>Đồng bộ</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
