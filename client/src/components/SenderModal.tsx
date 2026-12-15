import React, { useState } from 'react';
import { X, Server, Sparkles, AlertCircle } from 'lucide-react';
import { createCustomSender, provisionEtherealSender } from '../lib/api';
import type { SenderIdentity } from '../types/dispatch';

interface SenderModalProps {
  open: boolean;
  onClose: () => void;
  senders: SenderIdentity[];
  onSenderCreated: (sender: SenderIdentity) => void;
}

export const SenderModal: React.FC<SenderModalProps> = ({
  open,
  onClose,
  senders,
  onSenderCreated,
}) => {
  const [mode, setMode] = useState<'ethereal' | 'custom'>('ethereal');
  const [label, setLabel] = useState('');
  const [smtpHost, setSmtpHost] = useState('smtp.ethereal.email');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [hourlyLimit, setHourlyLimit] = useState('50');
  const [minDelayMs, setMinDelayMs] = useState('2000');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleProvisionEthereal = async () => {
    setError(null);
    setLoading(true);
    try {
      const created = await provisionEtherealSender(label.trim() || undefined);
      setLabel('');
      onSenderCreated(created);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to provision Ethereal account.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!label.trim() || !smtpUser.trim() || !smtpPass.trim()) {
      setError('Label, SMTP User, and SMTP Password are required.');
      return;
    }
    setLoading(true);
    try {
      const created = await createCustomSender({
        label: label.trim(),
        smtpHost: smtpHost.trim(),
        smtpPort: Number(smtpPort || 587),
        smtpUser: smtpUser.trim(),
        smtpPass: smtpPass.trim(),
        hourlyLimit: Number(hourlyLimit || 50),
        minDelayMs: Number(minDelayMs || 2000),
      });
      setLabel('');
      setSmtpUser('');
      setSmtpPass('');
      onSenderCreated(created);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to save custom SMTP sender.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-lg border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-zinc-700" />
            <h2 className="text-sm font-semibold text-zinc-900">Sender Identities & Rate Limits</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {senders.length > 0 && (
            <div className="mb-4">
              <div className="mb-1.5 text-xs font-medium text-zinc-500">Active Senders</div>
              <div className="divide-y divide-zinc-200 rounded-md border border-zinc-200 bg-zinc-50">
                {senders.map((s) => (
                  <div key={s.id} className="flex items-center justify-between px-3 py-2 text-xs">
                    <div>
                      <div className="font-medium text-zinc-900">{s.label}</div>
                      <div className="font-mono text-[11px] text-zinc-500">{s.smtpUser}</div>
                    </div>
                    <div className="text-right font-mono text-[11px] text-zinc-600 tabular-nums">
                      <div>{s.hourlyLimit}/hr</div>
                      <div>{s.minDelayMs}ms gap</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mb-4 flex rounded-md border border-zinc-200 bg-zinc-100 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setMode('ethereal')}
              className={`flex-1 rounded py-1.5 transition ${
                mode === 'ethereal'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              1-Click Ethereal Sandbox
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`flex-1 rounded py-1.5 transition ${
                mode === 'custom'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Custom SMTP
            </button>
          </div>

          {error && (
            <div className="mb-3 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'ethereal' ? (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  Identity Label (Optional)
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Primary Outbound Sandbox"
                  className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
                />
              </div>
              <p className="text-xs text-zinc-500">
                Automatically generates verified Ethereal Mail SMTP credentials so every sent dispatch produces a live browser preview URL.
              </p>
              <button
                type="button"
                disabled={loading}
                onClick={handleProvisionEthereal}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {loading ? 'Provisioning SMTP...' : 'Generate Ethereal Sender'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreateCustom} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">Label</label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Engineering Alerts"
                  className="w-full rounded-md border border-zinc-300 px-3 py-1.5 text-sm focus:border-zinc-900 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="mb-1 block text-xs font-medium text-zinc-700">SMTP Host</label>
                  <input
                    type="text"
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    className="w-full rounded-md border border-zinc-300 px-3 py-1.5 font-mono text-xs focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Port</label>
                  <input
                    type="number"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                    className="w-full rounded-md border border-zinc-300 px-3 py-1.5 font-mono text-xs tabular-nums focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">SMTP User</label>
                  <input
                    type="text"
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    className="w-full rounded-md border border-zinc-300 px-3 py-1.5 font-mono text-xs focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">SMTP Pass</label>
                  <input
                    type="password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    className="w-full rounded-md border border-zinc-300 px-3 py-1.5 font-mono text-xs focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Hourly Limit</label>
                  <input
                    type="number"
                    value={hourlyLimit}
                    onChange={(e) => setHourlyLimit(e.target.value)}
                    className="w-full rounded-md border border-zinc-300 px-3 py-1.5 text-xs tabular-nums focus:border-zinc-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Min Delay (ms)</label>
                  <input
                    type="number"
                    value={minDelayMs}
                    onChange={(e) => setMinDelayMs(e.target.value)}
                    className="w-full rounded-md border border-zinc-300 px-3 py-1.5 text-xs tabular-nums focus:border-zinc-900 focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-md bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                {loading ? 'Saving...' : 'Save Custom Sender'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};