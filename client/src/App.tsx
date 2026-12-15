import { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  LogOut,
  ExternalLink,
  Server,
  Hash,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Activity,
  Mail,
} from 'lucide-react';
import {
  disconnectSlack,
  getMe,
  getSlackAuthUrl,
  listDispatches,
  listSenders,
  logoutUser,
  searchDispatches,
} from './lib/api';
import type { DispatchRecord, DispatchStatus, SenderIdentity, UserProfile } from './types/dispatch';
import { ComposeModal } from './components/ComposeModal';
import { SenderModal } from './components/SenderModal';

function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function StatusBadge({ status }: { status: DispatchStatus }) {
  const styles: Record<DispatchStatus, string> = {
    SCHEDULED: 'border-amber-200 bg-amber-50 text-amber-800',
    PROCESSING: 'border-blue-200 bg-blue-50 text-blue-800',
    SENT: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    FAILED: 'border-red-200 bg-red-50 text-red-800',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium tracking-tight ${styles[status]}`}
    >
      {status === 'SENT' && <CheckCircle2 className="h-3 w-3" />}
      {status === 'SCHEDULED' && <Clock className="h-3 w-3" />}
      {status === 'FAILED' && <AlertTriangle className="h-3 w-3" />}
      {status === 'PROCESSING' && <RefreshCw className="h-3 w-3 animate-spin" />}
      {status}
    </span>
  );
}

export function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [senders, setSenders] = useState<SenderIdentity[]>([]);
  const [dispatches, setDispatches] = useState<DispatchRecord[]>([]);
  const [activeTab, setActiveTab] = useState<'scheduled' | 'sent'>('scheduled');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchStatus, setSearchStatus] = useState('ALL');
  const [loadingRows, setLoadingRows] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [senderModalOpen, setSenderModalOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const apiBase = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');
  useEffect(() => {
    document.title = 'Outbox Pulse — Built by Krishna Karma';
  }, []);

  const loadSessionAndSenders = useCallback(async () => {
    const profile = await getMe();
    setUser(profile);
    if (profile) {
      const userSenders = await listSenders();
      setSenders(userSenders);
    }
    setAuthLoading(false);
  }, []);

  const loadRows = useCallback(async () => {
    if (!user) return;
    setLoadingRows(true);
    try {
      if (searchQuery.trim() || searchStatus !== 'ALL') {
        const hits = await searchDispatches(searchQuery.trim(), searchStatus);
        setDispatches(hits);
      } else {
        const rows = await listDispatches(activeTab);
        setDispatches(rows);
      }
    } finally {
      setLoadingRows(false);
    }
  }, [user, activeTab, searchQuery, searchStatus]);

  useEffect(() => {
    loadSessionAndSenders();
  }, [loadSessionAndSenders]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => {
      loadRows();
    }, 200);
    return () => clearTimeout(timer);
  }, [user, loadRows]);

  useEffect(() => {
    if (!user || activeTab !== 'scheduled' || searchQuery.trim()) return;
    const interval = setInterval(() => {
      loadRows();
    }, 5000);
    return () => clearInterval(interval);
  }, [user, activeTab, searchQuery, loadRows]);

  const handleConnectSlack = async () => {
    const url = await getSlackAuthUrl();
    window.location.href = url;
  };

  const handleDisconnectSlack = async () => {
    await disconnectSlack();
    await loadSessionAndSenders();
    setBanner('Slack workspace disconnected.');
  };

  const handleLogout = async () => {
    await logoutUser();
    setUser(null);
    setDispatches([]);
    setSenders([]);
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#fafafa] text-xs font-medium text-zinc-500">
        Initializing Outbox Pulse...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col justify-between bg-[#fafafa] px-4">
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-white">
                <Mail className="h-4 w-4" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-zinc-900">Outbox Pulse</span>
            </div>
            <h1 className="text-base font-semibold text-zinc-900">Sign in to Dispatch Console</h1>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">
              Schedule rate-limited outbound batches, monitor BullMQ execution, and receive real-time Slack delivery alerts.
            </p>
            <a href={`${apiBase}/api/auth/google`}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-md bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800"
            >
              Continue with Google
            </a>
          </div>
        </div>

        <footer className="py-5 text-center text-xs text-zinc-500">
          © {new Date().getFullYear()} Outbox Pulse. All Rights Reserved to{' '}
          <span className="font-semibold text-zinc-700">Krishna Karma</span>.
        </footer>
      </div>
    );
  }

  const isSearching = Boolean(searchQuery.trim() || searchStatus !== 'ALL');
  const displayName =
    (user as UserProfile & { name?: string; fullName?: string }).name ||
    (user as UserProfile & { name?: string; fullName?: string }).fullName ||
    user.email.split('@')[0];
  const avatarUrl =
    (user as UserProfile & { avatar?: string; picture?: string; avatarUrl?: string }).avatar ||
    (user as UserProfile & { avatar?: string; picture?: string; avatarUrl?: string }).picture ||
    (user as UserProfile & { avatar?: string; picture?: string; avatarUrl?: string }).avatarUrl;
  const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:4000';

  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa] text-zinc-900">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-900 text-white">
              <Mail className="h-3.5 w-3.5" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-zinc-900">Outbox Pulse</span>
            <span className="hidden rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline-block">
              BullMQ + Elastic
            </span>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={`${apiBase}/admin/queues`}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 md:inline-flex"
            >
              <Activity className="h-3.5 w-3.5 text-zinc-500" />
              Queue Monitor
            </a>

            {user.slackConnected ? (
              <button
                type="button"
                onClick={handleDisconnectSlack}
                title="Click to disconnect Slack"
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                <Hash className="h-3.5 w-3.5" />
                {user.slackTeamName || 'Slack Connected'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConnectSlack}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                <Hash className="h-3.5 w-3.5 text-zinc-500" />
                Connect Slack
              </button>
            )}

            <button
              type="button"
              onClick={() => setSenderModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <Server className="h-3.5 w-3.5 text-zinc-500" />
              Senders ({senders.length})
            </button>

            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Compose New Email
            </button>

            {/* User Avatar + Name + Email + Logout */}
            <div className="ml-1 flex items-center gap-2.5 border-l border-zinc-200 pl-3">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded-full border border-zinc-200 object-cover"
                />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-[11px] font-semibold text-white uppercase">
                  {displayName.slice(0, 2)}
                </div>
              )}
              <div className="hidden text-left leading-tight lg:block">
                <p className="text-xs font-medium text-zinc-900">{displayName}</p>
                <p className="text-[11px] text-zinc-500">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        {banner && (
          <div className="mb-4 flex items-center justify-between rounded-md border border-zinc-200 bg-white px-3.5 py-2 text-xs text-zinc-700 shadow-2xs">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="font-medium text-zinc-400 hover:text-zinc-700"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Controls Bar: Tabs + Elasticsearch Search */}
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="inline-flex rounded-md border border-zinc-200 bg-zinc-100 p-0.5">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchStatus('ALL');
                setActiveTab('scheduled');
              }}
              className={`rounded px-3 py-1 text-xs font-medium transition ${
                !isSearching && activeTab === 'scheduled'
                  ? 'bg-white text-zinc-900 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Scheduled Emails
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchStatus('ALL');
                setActiveTab('sent');
              }}
              className={`rounded px-3 py-1 text-xs font-medium transition ${
                !isSearching && activeTab === 'sent'
                  ? 'bg-white text-zinc-900 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Sent Emails
            </button>
          </div>

          <div className="flex flex-1 items-center gap-2 sm:max-w-md">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search recipient, subject, or body (Elasticsearch)..."
                className="w-full rounded-md border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
              />
            </div>

            <select
              value={searchStatus}
              onChange={(e) => setSearchStatus(e.target.value)}
              className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 focus:border-zinc-900 focus:outline-none"
            >
              <option value="ALL">All Status</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="SENT">Sent</option>
              <option value="FAILED">Failed</option>
            </select>

            <button
              type="button"
              onClick={loadRows}
              title="Refresh"
              className="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingRows ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Dense Tabular Data Table */}
        <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                  <th className="px-4 py-2.5">Recipient</th>
                  <th className="px-4 py-2.5">Subject</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Scheduled For</th>
                  <th className="px-4 py-2.5">Sent At</th>
                  <th className="px-4 py-2.5 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 text-xs">
                {loadingRows && dispatches.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-zinc-500">
                      Loading dispatches...
                    </td>
                  </tr>
                ) : dispatches.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-zinc-500">
                      <div className="mx-auto max-w-xs space-y-2">
                        <p className="font-medium text-zinc-700">
                          {isSearching
                            ? 'No matching dispatches in Elasticsearch'
                            : activeTab === 'scheduled'
                              ? 'Scheduled queue is empty'
                              : 'No sent dispatches recorded yet'}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          {senders.length === 0
                            ? 'Provision a 1-click Ethereal SMTP sender first, then compose an email batch.'
                            : 'Click "Compose New Email" to enqueue rate-limited emails.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  dispatches.map((item) => (
                    <tr key={item.id} className="transition hover:bg-zinc-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs text-zinc-900">
                        {item.recipient_email}
                      </td>
                      <td className="max-w-xs truncate px-4 py-2.5 font-medium text-zinc-800">
                        {item.subject}
                        {item.error_message && (
                          <span className="block truncate font-mono text-[11px] font-normal text-red-600">
                            {item.error_message}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-600 tabular-nums">
                        {formatTimestamp(item.scheduled_for)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-600 tabular-nums">
                        {formatTimestamp(item.sent_at)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {item.preview_url ? (
                          <a
                            href={item.preview_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50"
                          >
                            Preview
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-zinc-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="mt-8 border-t border-zinc-200 bg-white py-4 text-center text-xs text-zinc-500">
        © {new Date().getFullYear()} Outbox Pulse. All Rights Reserved to{' '}
        <span className="font-semibold text-zinc-800">Krishna Karma</span>.
      </footer>

      <ComposeModal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        senders={senders}
        onOpenSenderModal={() => setSenderModalOpen(true)}
        onScheduled={({ scheduledCount, duplicatesSkipped }) => {
          setBanner(
            `Scheduled ${scheduledCount} dispatch${scheduledCount === 1 ? '' : 'es'}${
              duplicatesSkipped > 0 ? ` (${duplicatesSkipped} duplicate skipped)` : ''
            }.`
          );
          setActiveTab('scheduled');
          loadRows();
        }}
      />

      <SenderModal
        open={senderModalOpen}
        onClose={() => setSenderModalOpen(false)}
        senders={senders}
        onSenderCreated={(created) => {
          setSenders((prev) => [created, ...prev]);
          setBanner(`Sender "${created.label}" (${created.smtpUser}) ready.`);
          setSenderModalOpen(false);
        }}
      />
    </div>
  );
}

export default App;