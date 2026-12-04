import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  ExternalLink,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { HARNESS_ACCENT_CLASS, HarnessIcon } from './HarnessIcon';
import { NativeDialog } from './NativeDialog';
import { useI18n } from '../i18n';
import {
  type CloudRelayDevice,
  type CloudSetupKeyBundle,
  fetchCloudRelayDevices,
  getCurrentCloudDeviceId,
  isCloudRelayMode,
  mintCloudSetupKey,
} from '../lib/basePath';
import { copyTextUniversal } from '../lib/nativeBridge';
import type {
  FleetStatusResponse,
  HubHealthResponse,
  PeerNodeStatus,
  ProviderAccount,
  ProviderKind,
  SavedAntigravityAccount,
} from '../types';

type FleetTab = 'nodes' | 'accounts';

const HARNESS_TABS: { id: ProviderKind; label: string; badge: string }[] = [
  { id: 'antigravity', label: 'Antigravity', badge: 'AGY' },
  { id: 'claude_code', label: 'Claude Code', badge: 'CC' },
  { id: 'codex', label: 'Codex', badge: 'CX' },
  { id: 'open_code', label: 'OpenCode', badge: 'OC' },
  { id: 'neko_core', label: 'Neko Core', badge: 'NK' },
];

const PARALLEL_SLOT_CMD =
  'powershell -ExecutionPolicy Bypass -File .\\tools\\add-account-slot.ps1 -Slot 2 -Port 7421 -Subdomain hub2.your-domain.com';

const PEER_INSTALL_CMDS = {
  win: 'irm https://nekohub.holilihu.online/install.ps1 | iex',
  unix: 'curl -fsSL https://nekohub.holilihu.online/install.sh | sh',
} as const;

function detectDefaultOsTab(): 'win' | 'unix' {
  if (typeof navigator === 'undefined') return 'win';
  const ua = (navigator.userAgent || '').toLowerCase();
  const plat = (navigator.platform || '').toLowerCase();
  if (plat.includes('mac') || ua.includes('mac os') || plat.includes('linux') || ua.includes('linux')) {
    return 'unix';
  }
  return 'win';
}

export function FleetModal({
  open,
  health,
  initialProviderAccounts,
  onClose,
  onToast,
  onAccountsChanged,
  onFleetChanged,
}: {
  open: boolean;
  health?: HubHealthResponse | null;
  initialProviderAccounts?: ProviderAccount[];
  onClose: () => void;
  onToast?: (msg: string, kind?: 'info' | 'error') => void;
  onAccountsChanged?: () => void;
  onFleetChanged?: () => void;
}) {
  const { locale, m } = useI18n();
  const [tab, setTab] = useState<FleetTab>('nodes');
  const [addingHarness, setAddingHarness] = useState<ProviderKind | null>(null);
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [addDeviceMode, setAddDeviceMode] = useState<'new' | 'existing'>('new');
  const [cloudDevices, setCloudDevices] = useState<CloudRelayDevice[]>([]);
  const [cloudSetupKey, setCloudSetupKey] = useState<CloudSetupKeyBundle | null>(null);
  const [mintingCloudKey, setMintingCloudKey] = useState(false);
  const [cloudOsTab, setCloudOsTab] = useState<'win' | 'unix'>(() => detectDefaultOsTab());
  const [peerOsTab, setPeerOsTab] = useState<'win' | 'unix'>(() => detectDefaultOsTab());
  const cloudMode = isCloudRelayMode();
  const currentCloudId = getCurrentCloudDeviceId();
  const [loading, setLoading] = useState(false);
  const [fleet, setFleet] = useState<FleetStatusResponse | null>(() =>
    health
      ? {
          selfNode: {
            id: 'self',
            label: health.nodeLabel || health.hostname || 'This machine',
            origin: typeof window !== 'undefined' ? window.location.origin : '',
            isSelf: true,
            online: true,
            accountEmail: health.accountEmail,
            activeSessions: health.activeSessions,
            totalSessions: health.totalSessions,
            providers: health.providers,
          },
          peers: [],
        }
      : null
  );
  const [accounts, setAccounts] = useState<SavedAntigravityAccount[]>([]);
  const [providerAccounts, setProviderAccounts] = useState<ProviderAccount[]>(
    () => initialProviderAccounts ?? []
  );
  const [nekoProfiles, setNekoProfiles] = useState<string[]>([]);
  const [keyringPresent, setKeyringPresent] = useState<boolean>(() =>
    Boolean(health?.agyAvailable)
  );

  // Add per-harness nick form
  const [nickLabel, setNickLabel] = useState('');
  const [nickEmail, setNickEmail] = useState('');
  const [nickProfile, setNickProfile] = useState('zai');
  const [savingNick, setSavingNick] = useState(false);
  const [lastLoginCmd, setLastLoginCmd] = useState<string | null>(null);

  // Add Peer form
  const [pairUrl, setPairUrl] = useState('');
  const [peerLabel, setPeerLabel] = useState('');
  const [peerGroup, setPeerGroup] = useState('');
  const [addingPeer, setAddingPeer] = useState(false);
  const [testingPeer, setTestingPeer] = useState(false);
  const [peerTestResult, setPeerTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Snapshot account form
  const [accLabel, setAccLabel] = useState('');
  const [accEmail, setAccEmail] = useState('');
  const [savingAcc, setSavingAcc] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedPeerCmd, setCopiedPeerCmd] = useState(false);
  const [copiedSelfLink, setCopiedSelfLink] = useState(false);

  const handleCopySelfPairUrl = async () => {
    try {
      const pairing = await api.pairInfo();
      const base = pairing.publicOrigin || pairing.lanOrigin || window.location.origin;
      const url = `${base.replace(/\/$/, '')}/#token=${pairing.token}`;
      await copyTextUniversal(url);
      setCopiedSelfLink(true);
      onToast?.(m.mobilePair.copyPairLink, 'info');
      window.setTimeout(() => setCopiedSelfLink(false), 1800);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to copy pair link', 'error');
    }
  };

  // Hydrate initial modal state instantaneously when parent health/accounts arrive asynchronously
  useEffect(() => {
    if (initialProviderAccounts && initialProviderAccounts.length > 0) {
      setProviderAccounts((cur) => (cur.length === 0 ? initialProviderAccounts : cur));
    }
  }, [initialProviderAccounts]);

  useEffect(() => {
    if (!health) return;
    setKeyringPresent((cur) => cur || Boolean(health.agyAvailable));
    setFleet((cur) =>
      cur ?? {
        selfNode: {
          id: 'self',
          label: health.nodeLabel || health.hostname || 'This machine',
          origin: typeof window !== 'undefined' ? window.location.origin : '',
          isSelf: true,
          online: true,
          accountEmail: health.accountEmail,
          activeSessions: health.activeSessions,
          totalSessions: health.totalSessions,
          providers: health.providers,
        },
        peers: [],
      }
    );
  }, [health]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    let firstErr: unknown = null;
    await Promise.allSettled([
      api
        .listProviderAccounts()
        .then((provAccRes) => {
          setProviderAccounts(provAccRes.accounts);
          setNekoProfiles(provAccRes.nekoProfiles ?? []);
        })
        .catch((err) => {
          firstErr ??= err;
        }),
      api
        .listAccounts()
        .then((accRes) => {
          setAccounts(accRes.accounts);
          setKeyringPresent(accRes.keyringPresent);
        })
        .catch((err) => {
          firstErr ??= err;
        }),
      api
        .fleetStatus()
        .then((fleetRes) => {
          setFleet(fleetRes);
        })
        .catch((err) => {
          firstErr ??= err;
        }),
      cloudMode
        ? fetchCloudRelayDevices()
            .then((devs) => setCloudDevices(devs))
            .catch(() => undefined)
        : Promise.resolve(),
    ]);
    if (firstErr) {
      onToast?.(firstErr instanceof Error ? firstErr.message : 'Failed to load fleet status', 'error');
    }
    setLoading(false);
  }, [onToast, cloudMode]);

  useEffect(() => {
    if (!open) return;
    void loadAll();
  }, [open, loadAll]);

  if (!open) return null;

  const handleTestPeer = async (explicitUrl?: string) => {
    const candidate = (explicitUrl ?? pairUrl).trim();
    if (!candidate || testingPeer) return;
    setTestingPeer(true);
    setPeerTestResult(null);
    try {
      const res = await api.fleetTestPeer({ pairUrl: candidate });
      if (!peerLabel.trim() && res.label) {
        setPeerLabel(res.label);
      }
      setPeerTestResult({
        ok: true,
        message: m.fleet.testSuccess(res.label || res.hostname, res.latencyMs),
      });
    } catch (err) {
      setPeerTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection failed',
      });
    } finally {
      setTestingPeer(false);
    }
  };

  const handleAddPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairUrl.trim() || addingPeer) return;
    setAddingPeer(true);
    try {
      await api.fleetAddPeer({
        pairUrl: pairUrl.trim(),
        label: peerLabel.trim() || undefined,
        machineGroup: peerGroup.trim() || undefined,
      });
      setPairUrl('');
      setPeerLabel('');
      setPeerGroup('');
      setPeerTestResult(null);
      await loadAll();
      onFleetChanged?.();
      onToast?.(m.common.saved, 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to add node', 'error');
    } finally {
      setAddingPeer(false);
    }
  };

  const handleDeletePeer = async (id: string) => {
    setBusyId(id);
    try {
      await api.fleetDeletePeer(id);
      await loadAll();
      onFleetChanged?.();
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to remove node', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accLabel.trim() || savingAcc) return;
    setSavingAcc(true);
    try {
      await api.snapshotAccount({
        label: accLabel.trim(),
        email: accEmail.trim() || undefined,
      });
      setAccLabel('');
      setAccEmail('');
      setAddingHarness(null);
      await loadAll();
      onToast?.(m.common.saved, 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Snapshot failed', 'error');
    } finally {
      setSavingAcc(false);
    }
  };

  const handleActivateAccount = async (id: string) => {
    setBusyId(id);
    try {
      const res = await api.activateAccount(id);
      await loadAll();
      onToast?.(res.message || m.common.saved, 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Activation failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAccount = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteAccount(id);
      await loadAll();
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyCmd = () => {
    void copyTextUniversal(PARALLEL_SLOT_CMD);
    setCopiedCmd(true);
    window.setTimeout(() => setCopiedCmd(false), 1600);
  };

  const handleAddProviderNick = async (e: React.FormEvent, provider: ProviderKind) => {
    e.preventDefault();
    if (!nickLabel.trim() || savingNick) return;
    setSavingNick(true);
    try {
      const res = await api.createProviderAccount({
        provider,
        label: nickLabel.trim(),
        email: nickEmail.trim() || undefined,
        profileName: provider === 'neko_core' ? nickProfile.trim() || undefined : undefined,
        activate: true,
      });
      setNickLabel('');
      setNickEmail('');
      setAddingHarness(null);
      setLastLoginCmd(res.loginCommand || null);
      await loadAll();
      onAccountsChanged?.();
      onToast?.(m.common.saved, 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to create account', 'error');
    } finally {
      setSavingNick(false);
    }
  };

  const handleActivateProviderNick = async (id: string) => {
    setBusyId(id);
    try {
      await api.activateProviderAccount(id);
      await loadAll();
      onAccountsChanged?.();
      onToast?.(m.common.saved, 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Activation failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProviderNick = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteProviderAccount(id);
      await loadAll();
      onAccountsChanged?.();
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const antigravityDisplayCount = accounts.length > 0 ? accounts.length : keyringPresent ? 1 : 0;
  const nonAgyAccountsCount = providerAccounts.filter((a) => a.provider !== 'antigravity').length;
  const totalVaultCount = antigravityDisplayCount + nonAgyAccountsCount;

  const renderNodeCard = (node: PeerNodeStatus) => {
    const availableProviders = (node.providers ?? []).filter((p) => p.available);
    return (
      <div
        key={node.id}
        data-fleet-node={node.id}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  node.online ? 'bg-[var(--status-online-dot)]' : 'bg-[var(--status-error)]'
                }`}
              />
              <span className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                {node.label}
              </span>
              {node.isSelf && (
                <span className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                  {m.fleet.thisNodeBadge}
                </span>
              )}
              {node.tierName && (
                <span className="rounded-md bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                  {node.tierName}
                </span>
              )}
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--ink-muted)]">
              {node.origin}
              {node.accountEmail ? ` · ${node.accountEmail}` : ''}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {node.isSelf ? (
              <button
                type="button"
                data-copy-self-pair-url
                onClick={() => void handleCopySelfPairUrl()}
                className="gh-pressable inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              >
                {copiedSelfLink ? (
                  <Check className="h-3 w-3 text-[var(--status-online-dot)]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedSelfLink ? m.common.copied : m.mobilePair.copyPairLink}</span>
              </button>
            ) : (
              <>
                <a
                  href={node.origin}
                  target="_blank"
                  rel="noreferrer"
                  className="gh-pressable inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{m.fleet.openNode}</span>
                </a>
                <button
                  type="button"
                  disabled={busyId === node.id}
                  onClick={() => void handleDeletePeer(node.id)}
                  aria-label={m.fleet.removeNode}
                  title={m.fleet.removeNode}
                  className="gh-pressable inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-muted)] hover:border-[var(--status-error)]/40 hover:text-[var(--status-error)] disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] tabular-nums text-[var(--ink-secondary)]">
          <span className={node.online ? 'text-[var(--status-online-dot)]' : 'text-[var(--status-error)]'}>
            {node.online ? m.fleet.onlineBadge : m.fleet.offlineBadge}
            {node.online && typeof node.latencyMs === 'number' && !node.isSelf
              ? ` · ${node.latencyMs}ms`
              : ''}
          </span>
          <span>{m.fleet.activeShort(node.activeSessions)}</span>
          <span>{m.fleet.sessionsShort(node.totalSessions)}</span>
          {typeof node.calls5h === 'number' && <span>{m.fleet.calls5hShort(node.calls5h)}</span>}
          {typeof node.quota5hPct === 'number' && (
            <span className="font-medium text-[var(--ink-primary)]">
              {m.fleet.quota5hShort(node.quota5hPct)}
            </span>
          )}
        </div>

        {availableProviders.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {availableProviders.map((prov) => (
              <span
                key={prov.provider}
                title={prov.binaryPath || prov.name}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 px-2 py-0.5 text-[10.5px] text-[var(--ink-secondary)]"
              >
                <HarnessIcon
                  provider={prov.provider}
                  size={12}
                  className={HARNESS_ACCENT_CLASS[prov.provider]}
                />
                <span className="font-medium text-[var(--ink-primary)]">{prov.name}</span>
                {prov.version && (
                  <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                    {prov.version.split(' ')[0]}
                  </span>
                )}
              </span>
            ))}
          </div>
        )}

        {node.error && (
          <div className="rounded-lg bg-[var(--status-error-bg)] px-2.5 py-1.5 text-[11px] text-[var(--status-error)]">
            {node.error}
          </div>
        )}
      </div>
    );
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      ariaLabel={m.fleet.title}
      align="bottom-sheet"
      dataAttrs={{ 'data-fleet-modal': '' }}
      panelClassName="w-full sm:w-[min(680px,calc(100vw-2rem))] max-h-[92dvh] overflow-hidden rounded-t-2xl sm:rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-[var(--shadow-modal)]"
    >
      <div className="flex max-h-[92dvh] w-full flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 sm:px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 shrink-0 text-[var(--ink-primary)]" />
              <h2 className="truncate text-[15px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                {m.fleet.title}
              </h2>
            </div>
            <p className="mt-0.5 text-[12px] text-[var(--ink-muted)]">{m.fleet.subtitle}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              title={m.fleet.refresh}
              className="gh-pressable inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 text-[12px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{m.fleet.refresh}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={m.common.close}
              className="gh-pressable inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label={m.fleet.title}
          className="flex items-center gap-1 border-b border-[var(--border-subtle)] px-4 sm:px-5 py-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'nodes'}
            data-fleet-tab="nodes"
            onClick={() => setTab('nodes')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              tab === 'nodes'
                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Server className="h-3.5 w-3.5" />
            <span>{m.fleet.tabNodes}</span>
            {fleet && (
              <span className="text-[11px] font-semibold tabular-nums text-[var(--ink-muted)]">
                {1 + fleet.peers.length}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'accounts'}
            data-fleet-tab="accounts"
            onClick={() => setTab('accounts')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
              tab === 'accounts'
                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{m.fleet.tabAccounts}</span>
            <span className="text-[11px] font-semibold tabular-nums text-[var(--ink-muted)]">
              {totalVaultCount}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="gh-scroll-hints min-h-0 flex-1 overflow-y-auto px-4 sm:px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
          {tab === 'nodes' ? (
            <>
              {loading && !fleet ? (
                <div className="flex items-center justify-center py-10 text-[13px] text-[var(--ink-muted)]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {m.fleet.refresh}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {fleet && renderNodeCard(fleet.selfNode)}
                  {cloudMode &&
                    cloudDevices
                      .filter((d) => d.id !== currentCloudId)
                      .map((dev) => (
                        <div
                          key={dev.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  dev.online
                                    ? 'bg-[var(--status-online-dot)]'
                                    : 'bg-[var(--ink-muted)]/45'
                                }`}
                              />
                              <span className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                                {dev.name}
                              </span>
                              <span className="rounded-md bg-[var(--bg-active)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                                Cloud
                              </span>
                            </div>
                            <div className="mt-1 text-[11.5px] text-[var(--ink-muted)]">
                              {dev.online
                                ? m.fleet.onlineBadge
                                : m.fleet.offlineBadge}{' '}
                              · {dev.os} ({dev.arch}) · v{dev.version}
                            </div>
                          </div>
                          {dev.online && (
                            <a
                              href={`/d/${encodeURIComponent(dev.id)}/`}
                              className="gh-pressable inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
                            >
                              <span>{locale === 'vi' ? 'Chuyển sang máy này' : 'Switch to device'}</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      ))}
                  {fleet?.peers.map((peer) => renderNodeCard(peer))}
                </div>
              )}

              {/* Calm Collapsible Add Second Device Card */}
              <div
                data-add-device-flow
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 overflow-hidden"
              >
                <button
                  type="button"
                  data-toggle-add-device
                  aria-expanded={showAddDevice}
                  onClick={() => {
                    const next = !showAddDevice;
                    setShowAddDevice(next);
                    if (next && cloudMode && !cloudSetupKey) {
                      void mintCloudSetupKey().then((k) => {
                        if (k) setCloudSetupKey(k);
                      });
                    }
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left transition-colors hover:bg-[var(--bg-hover)]/60"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-primary)]">
                      <Plus className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate text-[13px] font-medium text-[var(--ink-primary)]">
                      {m.fleet.addPeerTitle}
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[var(--ink-muted)] transition-transform duration-200 ${
                      showAddDevice ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showAddDevice && cloudMode && (
                  <div className="border-t border-[var(--border-subtle)] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[var(--ink-primary)]">
                        {locale === 'vi'
                          ? 'Dán 1 lệnh này trên máy tính mới — tự cài & tự nối vào tài khoản Cloud'
                          : 'Run this 1 command on your new computer — installs & pairs automatically'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div
                          role="tablist"
                          aria-label={locale === 'vi' ? 'Chọn hệ điều hành' : 'Choose OS'}
                          className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-[11px] font-medium"
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={cloudOsTab === 'win'}
                            onClick={() => setCloudOsTab('win')}
                            className={`rounded-md px-2 py-0.5 ${
                              cloudOsTab === 'win'
                                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            Windows
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={cloudOsTab === 'unix'}
                            onClick={() => setCloudOsTab('unix')}
                            className={`rounded-md px-2 py-0.5 ${
                              cloudOsTab === 'unix'
                                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                                : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            macOS / Linux
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={mintingCloudKey}
                          onClick={() => {
                            setMintingCloudKey(true);
                            void mintCloudSetupKey()
                              .then((k) => {
                                if (k) setCloudSetupKey(k);
                              })
                              .finally(() => setMintingCloudKey(false));
                          }}
                          title={locale === 'vi' ? 'Tạo lệnh một lần mới' : 'Generate fresh one-time command'}
                          className="gh-pressable inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-45"
                        >
                          <RefreshCw className={`h-3 w-3 ${mintingCloudKey ? 'animate-spin' : ''}`} />
                          <span>{locale === 'vi' ? 'Tạo mới' : 'Renew'}</span>
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
                      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-[var(--ink-secondary)]">
                        {cloudSetupKey
                          ? cloudOsTab === 'win'
                            ? cloudSetupKey.windowsCmd
                            : cloudSetupKey.unixCmd
                          : locale === 'vi'
                            ? 'Đang tạo lệnh một lần…'
                            : 'Generating one-time command…'}
                      </code>
                      <button
                        type="button"
                        disabled={!cloudSetupKey}
                        onClick={() => {
                          if (!cloudSetupKey) return;
                          const cmd =
                            cloudOsTab === 'win' ? cloudSetupKey.windowsCmd : cloudSetupKey.unixCmd;
                          void copyTextUniversal(cmd);
                          setCopiedPeerCmd(true);
                          window.setTimeout(() => setCopiedPeerCmd(false), 1600);
                        }}
                        className="gh-pressable inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] disabled:opacity-45"
                      >
                        {copiedPeerCmd ? (
                          <Check className="h-3 w-3 text-[var(--status-online-dot)]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedPeerCmd ? m.common.copied : m.fleet.copyCmd}</span>
                      </button>
                    </div>
                  </div>
                )}

                {showAddDevice && !cloudMode && (
                  <div className="border-t border-[var(--border-subtle)] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11.5px] text-[var(--ink-muted)]">
                        {locale === 'vi'
                          ? 'Điều khiển chung nhiều máy từ một màn hình'
                          : 'Control multiple computers from one screen'}
                      </span>
                      <div
                        role="tablist"
                        aria-label={m.fleet.addPeerTitle}
                        className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-[11px] font-medium"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={addDeviceMode === 'new'}
                          data-add-device-mode="new"
                          onClick={() => setAddDeviceMode('new')}
                          className={`rounded-md px-2 py-0.5 transition-colors ${
                            addDeviceMode === 'new'
                              ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {locale === 'vi' ? 'Cài máy mới' : 'New laptop'}
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={addDeviceMode === 'existing'}
                          data-add-device-mode="existing"
                          onClick={() => setAddDeviceMode('existing')}
                          className={`rounded-md px-2 py-0.5 transition-colors ${
                            addDeviceMode === 'existing'
                              ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {locale === 'vi' ? 'Đã có liên kết' : 'Have Pair URL'}
                        </button>
                      </div>
                    </div>

                    {/* Step 1 (shown in 'new' mode): Branded 1-Line Auto-Installer (Windows + macOS/Linux) */}
                    {addDeviceMode === 'new' && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--ink-primary)]">
                            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--bg-active)] font-mono text-[10.5px] font-semibold text-[var(--ink-primary)]">
                              1
                            </span>
                            <Terminal className="h-3.5 w-3.5 shrink-0 opacity-75" />
                            <span>{m.fleet.twoLaptopTitle}</span>
                          </div>
                          <div
                            role="tablist"
                            aria-label={locale === 'vi' ? 'Hệ điều hành máy mới' : 'New machine OS'}
                            className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-[10.5px] font-medium"
                          >
                            <button
                              type="button"
                              role="tab"
                              aria-selected={peerOsTab === 'win'}
                              onClick={() => setPeerOsTab('win')}
                              className={`rounded-md px-2 py-0.5 ${
                                peerOsTab === 'win'
                                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                                  : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              Windows
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={peerOsTab === 'unix'}
                              onClick={() => setPeerOsTab('unix')}
                              className={`rounded-md px-2 py-0.5 ${
                                peerOsTab === 'unix'
                                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                                  : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              macOS / Linux
                            </button>
                          </div>
                        </div>
                        <p className="pl-7 text-[11.5px] leading-relaxed text-[var(--ink-muted)]">
                          {m.fleet.twoLaptopDesc}
                        </p>
                        <div className="ml-7 flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
                          <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-[var(--ink-secondary)]">
                            {PEER_INSTALL_CMDS[peerOsTab]}
                          </code>
                          <button
                            type="button"
                            data-copy-peer-install
                            onClick={() => {
                              void copyTextUniversal(PEER_INSTALL_CMDS[peerOsTab]);
                              setCopiedPeerCmd(true);
                              window.setTimeout(() => setCopiedPeerCmd(false), 1600);
                            }}
                            className="gh-pressable inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                          >
                            {copiedPeerCmd ? (
                              <Check className="h-3 w-3 text-[var(--status-online-dot)]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{copiedPeerCmd ? m.common.copied : m.fleet.copyCmd}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Step 2 (or direct input in 'existing' mode): Paste Pair URL & Auto-Detect */}
                    <form
                      onSubmit={(e) => void handleAddPeer(e)}
                      className={
                        addDeviceMode === 'new'
                          ? 'border-t border-[var(--border-subtle)] pt-3 space-y-2'
                          : 'space-y-2'
                      }
                    >
                      {addDeviceMode === 'new' && (
                        <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--ink-primary)]">
                          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--bg-active)] font-mono text-[10.5px] font-semibold text-[var(--ink-primary)]">
                            2
                          </span>
                          <span>
                            {locale === 'vi'
                              ? 'Dán liên kết ghép nối từ máy thứ 2 vào đây'
                              : 'Paste the Pair URL from your second computer'}
                          </span>
                        </div>
                      )}
                      <div className={addDeviceMode === 'new' ? 'pl-7 space-y-2' : 'space-y-2'}>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <div className="relative min-w-0 flex-1">
                            <input
                              type="url"
                              name="pairUrl"
                              spellCheck={false}
                              autoCapitalize="none"
                              enterKeyHint="done"
                              aria-label={m.fleet.pairUrlPlaceholder}
                              value={pairUrl}
                              onChange={(e) => {
                                const v = e.target.value;
                                setPairUrl(v);
                                if (/^https?:\/\/.+#token=\S+/i.test(v.trim())) {
                                  void handleTestPeer(v.trim());
                                }
                              }}
                              placeholder={m.fleet.pairUrlPlaceholder}
                              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 pr-14 font-mono text-[16px] sm:text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.readText().then((raw) => {
                                  const cleaned = raw.trim();
                                  if (!cleaned) return;
                                  setPairUrl(cleaned);
                                  if (/^https?:\/\/.+#token=\S+/i.test(cleaned)) {
                                    void handleTestPeer(cleaned);
                                  }
                                });
                              }}
                              title={m.pairing.pasteBtn}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-[var(--link)] hover:bg-[var(--bg-hover)]"
                            >
                              <ClipboardPaste className="h-3 w-3" />
                              <span>{m.pairing.pasteBtn}</span>
                            </button>
                          </div>
                          <button
                            type="submit"
                            disabled={!pairUrl.trim() || addingPeer}
                            className="gh-pressable inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-45"
                          >
                            {testingPeer || addingPeer ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Plus className="h-3.5 w-3.5" />
                            )}
                            <span>{addingPeer ? m.fleet.addingPeer : m.fleet.addPeerBtn}</span>
                          </button>
                        </div>

                        {/* Progressive Disclosure: optional alias/group + manual test appear only once a URL is entered */}
                        {pairUrl.trim().length > 0 && (
                          <div className="gh-popover-down space-y-2 pt-0.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={peerLabel}
                                onChange={(e) => setPeerLabel(e.target.value)}
                                placeholder={m.fleet.labelPlaceholder}
                                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                              />
                              <input
                                type="text"
                                value={peerGroup}
                                onChange={(e) => setPeerGroup(e.target.value)}
                                placeholder={m.fleet.groupPlaceholder}
                                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                              />
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                data-test-peer-btn
                                disabled={testingPeer}
                                onClick={() => void handleTestPeer()}
                                className="gh-pressable inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-45"
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                <span>{testingPeer ? m.fleet.testingPeer : m.fleet.testPeerBtn}</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {peerTestResult && (
                          <div
                            className={`rounded-lg px-2.5 py-1.5 text-[11.5px] ${
                              peerTestResult.ok
                                ? 'border border-[var(--status-online-dot)]/30 bg-[var(--status-online-dot)]/10 text-[var(--status-online-dot)]'
                                : 'bg-[var(--status-error-bg)] text-[var(--status-error)]'
                            }`}
                          >
                            {peerTestResult.message}
                          </div>
                        )}
                      </div>
                    </form>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Unified 1-Screen Overview of All 5 AI Harnesses — Zero Sub-Tabs, Progressive Inline Add */}
              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 overflow-hidden" data-vault-unified-list>
                {HARNESS_TABS.map((ht) => {
                  const isAgy = ht.id === 'antigravity';
                  const isAdding = addingHarness === ht.id;
                  const provInfo = (fleet?.selfNode.providers ?? health?.providers ?? []).find(
                    (p) => p.provider === ht.id
                  );
                  const isInstalled = isAgy ? keyringPresent : Boolean(provInfo?.available ?? true);
                  const provAccs = isAgy
                    ? []
                    : providerAccounts.filter((a) => a.provider === ht.id);
                  const activeProvAcc = provAccs.find((a) => a.active) ?? provAccs[0];

                  const primaryIdentity = isAgy
                    ? keyringPresent
                      ? health?.userDisplayName || health?.accountEmail || 'Antigravity'
                      : m.fleet.keyringMissing
                    : activeProvAcc?.label ||
                      (locale === 'vi' ? 'Mặc định trên máy' : 'Local default');

                  const secondaryDetail = isAgy
                    ? keyringPresent
                      ? health?.accountTier?.name || health?.accountEmail || null
                      : null
                    : activeProvAcc?.email || activeProvAcc?.profileName || null;

                  const hasMultiple = isAgy ? accounts.length > 0 : provAccs.length > 1;

                  return (
                    <div key={ht.id} data-vault-row={ht.id} className="px-3.5 py-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] ${
                              isInstalled ? HARNESS_ACCENT_CLASS[ht.id] : 'text-[var(--ink-muted)]/45'
                            }`}
                          >
                            <HarnessIcon provider={ht.id} size={15} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                                {ht.label}
                              </span>
                              {isInstalled && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-online-dot)]/12 px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--status-online-dot)]">
                                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-online-dot)]" />
                                  {m.fleet.activeAccountBadge}
                                </span>
                              )}
                              {isAgy && keyringPresent && health?.accountTier?.name && (
                                <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--ink-secondary)]">
                                  {health.accountTier.name}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 truncate text-[11.5px] text-[var(--ink-muted)]">
                              {primaryIdentity}
                              {!isAgy && secondaryDetail ? ` · ${secondaryDetail}` : ''}
                              {isAgy && keyringPresent && health?.accountEmail && health?.userDisplayName
                                ? ` · ${health.accountEmail}`
                                : ''}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-vault-add-trigger={ht.id}
                          disabled={isAgy && !keyringPresent}
                          onClick={() => {
                            if (isAdding) {
                              setAddingHarness(null);
                            } else {
                              setAddingHarness(ht.id);
                              setLastLoginCmd(null);
                            }
                          }}
                          className={`gh-pressable inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors disabled:opacity-40 ${
                            isAdding
                              ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {isAdding ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          <span>
                            {isAdding
                              ? m.common.cancel
                              : isAgy
                                ? locale === 'vi'
                                  ? 'Lưu bản sao'
                                  : 'Save copy'
                                : locale === 'vi'
                                  ? 'Thêm'
                                  : 'Add'}
                          </span>
                        </button>
                      </div>

                      {/* Extra Saved Accounts (shown only when user actually has multiple accounts) */}
                      {hasMultiple && (
                        <div className="pl-10 space-y-1.5">
                          {isAgy
                            ? accounts.map((acc) => (
                                <div
                                  key={acc.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate text-[12px] font-medium text-[var(--ink-primary)]">
                                        {acc.label}
                                      </span>
                                      {acc.active && (
                                        <span className="rounded bg-[var(--status-online-dot)]/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-online-dot)]">
                                          {m.fleet.activeAccountBadge}
                                        </span>
                                      )}
                                      {acc.tierName && (
                                        <span className="text-[10.5px] text-[var(--ink-muted)]">
                                          · {acc.tierName}
                                        </span>
                                      )}
                                    </div>
                                    {acc.email && (
                                      <div className="truncate text-[10.5px] text-[var(--ink-muted)]">
                                        {acc.email}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    {!acc.active && (
                                      <button
                                        type="button"
                                        disabled={busyId === acc.id}
                                        onClick={() => void handleActivateAccount(acc.id)}
                                        className="gh-pressable rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
                                      >
                                        {m.fleet.activateAccountBtn}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={busyId === acc.id}
                                      onClick={() => void handleDeleteAccount(acc.id)}
                                      aria-label={m.fleet.deleteAccountBtn}
                                      className="gh-pressable inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error)]"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>
                              ))
                            : provAccs.map((acc) => (
                                <div
                                  key={acc.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate text-[12px] font-medium text-[var(--ink-primary)]">
                                        {acc.label}
                                      </span>
                                      {acc.active && (
                                        <span className="rounded bg-[var(--status-online-dot)]/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-online-dot)]">
                                          {m.fleet.activeAccountBadge}
                                        </span>
                                      )}
                                      {acc.profileName && (
                                        <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                                          {acc.profileName}
                                        </span>
                                      )}
                                    </div>
                                    {acc.email && (
                                      <div className="truncate text-[10.5px] text-[var(--ink-muted)]">
                                        {acc.email}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    {!acc.active && (
                                      <button
                                        type="button"
                                        disabled={busyId === acc.id}
                                        onClick={() => void handleActivateProviderNick(acc.id)}
                                        className="gh-pressable rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
                                      >
                                        {m.fleet.useNickBtn}
                                      </button>
                                    )}
                                    {!acc.isDefault && (
                                      <button
                                        type="button"
                                        disabled={busyId === acc.id}
                                        onClick={() => void handleDeleteProviderNick(acc.id)}
                                        aria-label={m.fleet.deleteAccountBtn}
                                        className="gh-pressable inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error)]"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                        </div>
                      )}

                      {/* Progressive Inline Add Form — revealed ONLY when user clicks + Thêm on this harness */}
                      {isAdding &&
                        (isAgy ? (
                          <form
                            onSubmit={(e) => void handleSnapshot(e)}
                            className="gh-popover-down ml-0 sm:ml-10 flex flex-col sm:flex-row gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 p-2.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={accLabel}
                              onChange={(e) => setAccLabel(e.target.value)}
                              placeholder={m.fleet.accountLabelPlaceholder}
                              className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                            />
                            <input
                              type="email"
                              value={accEmail}
                              onChange={(e) => setAccEmail(e.target.value)}
                              placeholder={m.fleet.accountEmailPlaceholder}
                              className="sm:w-36 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                            />
                            <button
                              type="submit"
                              disabled={!accLabel.trim() || !keyringPresent || savingAcc}
                              className="gh-pressable inline-flex shrink-0 items-center justify-center gap-1 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-45"
                            >
                              <span>
                                {savingAcc
                                  ? m.fleet.savingSnapshot
                                  : locale === 'vi'
                                    ? 'Lưu'
                                    : 'Save'}
                              </span>
                            </button>
                          </form>
                        ) : (
                          <form
                            onSubmit={(e) => void handleAddProviderNick(e, ht.id)}
                            className="gh-popover-down ml-0 sm:ml-10 flex flex-col sm:flex-row gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 p-2.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={nickLabel}
                              onChange={(e) => setNickLabel(e.target.value)}
                              placeholder={m.fleet.nickLabelPlaceholder}
                              className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                            />
                            {ht.id === 'neko_core' ? (
                              <select
                                value={nickProfile}
                                onChange={(e) => setNickProfile(e.target.value)}
                                className="sm:w-32 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-[12px] text-[var(--ink-primary)] outline-none"
                              >
                                {(nekoProfiles.length > 0
                                  ? nekoProfiles
                                  : ['zai', 'chatgpt', 'claude', 'grok', 'deepseek', 'kimi', 'gemini']
                                ).map((p) => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="email"
                                value={nickEmail}
                                onChange={(e) => setNickEmail(e.target.value)}
                                placeholder={m.fleet.accountEmailPlaceholder}
                                className="sm:w-36 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                              />
                            )}
                            <button
                              type="submit"
                              disabled={!nickLabel.trim() || savingNick}
                              className="gh-pressable inline-flex shrink-0 items-center justify-center gap-1 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-45"
                            >
                              <span>{m.common.add}</span>
                            </button>
                          </form>
                        ))}
                    </div>
                  );
                })}
              </div>

              {lastLoginCmd && (
                <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3 space-y-1.5">
                  <div className="text-[11.5px] font-medium text-[var(--ink-secondary)]">
                    {m.fleet.loginCmdHint}
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11.5px] text-[var(--ink-primary)]">
                      {lastLoginCmd}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextUniversal(lastLoginCmd);
                        onToast?.(m.common.copied, 'info');
                      }}
                      className="gh-pressable shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--ink-primary)]"
                    >
                      {m.fleet.copyCmd}
                    </button>
                  </div>
                </div>
              )}

              {/* Quiet Advanced Disclosure at bottom */}
              {keyringPresent && (
                <details className="group rounded-xl border border-[var(--border-subtle)]/70 bg-[var(--bg-canvas)]/35 px-3.5 py-2.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5 opacity-75" />
                      <span>{m.fleet.parallelSlotTitle}</span>
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-open:rotate-180" />
                  </summary>
                  <div className="mt-2.5 space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                    <p className="text-[11.5px] text-[var(--ink-muted)]">
                      {m.fleet.parallelSlotDesc}
                    </p>
                    <div className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
                      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-[var(--ink-secondary)]">
                        {PARALLEL_SLOT_CMD}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyCmd}
                        className="gh-pressable inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        {copiedCmd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedCmd ? m.common.copied : m.fleet.copyCmd}</span>
                      </button>
                    </div>
                  </div>
                </details>
              )}
            </>
          )}
        </div>
      </div>
    </NativeDialog>
  );
}
