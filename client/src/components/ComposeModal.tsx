import React, { useRef, useState } from 'react';
import { X, Send, Clock, Users, AlertCircle, Upload, FileText } from 'lucide-react';
import { scheduleBatchDispatch } from '../lib/api';
import type { SenderIdentity } from '../types/dispatch';

interface ComposeModalProps {
  open: boolean;
  onClose: () => void;
  senders: SenderIdentity[];
  onScheduled: (summary: { scheduledCount: number; duplicatesSkipped: number }) => void;
  onOpenSenderModal: () => void;
}

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

export const ComposeModal: React.FC<ComposeModalProps> = ({
  open,
  onClose,
  senders,
  onScheduled,
  onOpenSenderModal,
}) => {
  const [senderId, setSenderId] = useState<string>(senders[0]?.id || '');
  const [recipientsRaw, setRecipientsRaw] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [startTime, setStartTime] = useState('');
  const [delaySeconds, setDelaySeconds] = useState('5');
  const [hourlyLimit, setHourlyLimit] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!senderId && senders.length > 0) {
      setSenderId(senders[0].id);
    }
  }, [senders, senderId]);

  if (!open) return null;

  const parsedRecipients = Array.from(
    new Set(
      (recipientsRaw.match(EMAIL_REGEX) || []).map((email) => email.trim().toLowerCase())
    )
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    try {
      const content = await file.text();
      const extracted = Array.from(
        new Set((content.match(EMAIL_REGEX) || []).map((email) => email.trim().toLowerCase()))
      );

      if (extracted.length === 0) {
        setError(`No valid email addresses found in "${file.name}".`);
        return;
      }

      const combined = Array.from(new Set([...parsedRecipients, ...extracted]));
      setRecipientsRaw(combined.join(', '));
      setUploadedFileName(`${file.name} (${extracted.length} detected)`);
    } catch {
      setError('Could not read the uploaded file. Please upload a valid .csv or .txt file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!senderId) {
      setError('Select or provision a sender identity first.');
      return;
    }
    if (parsedRecipients.length === 0) {
      setError('Enter or upload at least one valid recipient email address.');
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setError('Subject and message body are required.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await scheduleBatchDispatch({
        senderId,
        recipients: parsedRecipients,
        subject: subject.trim(),
        body: body.trim(),
        startTime: startTime ? new Date(startTime).toISOString() : undefined,
        delayBetweenSeconds: delaySeconds !== '' ? Number(delaySeconds) : undefined,
        hourlyLimit: hourlyLimit !== '' ? Number(hourlyLimit) : undefined,
      });

      setRecipientsRaw('');
      setUploadedFileName(null);
      setSubject('');
      setBody('');
      setStartTime('');
      onScheduled({
        scheduledCount: result.scheduledCount,
        duplicatesSkipped: result.duplicatesSkipped,
      });
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to schedule dispatch batch.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[1px]">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Compose New Email Batch</h2>
            <p className="text-xs text-zinc-500">
              Idempotent BullMQ execution with per-sender rate limits and cadence spacing
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-700">Sender Identity</label>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSenderModal();
                }}
                className="text-xs font-medium text-zinc-600 underline hover:text-zinc-900"
              >
                + Add / Provision Sender
              </button>
            </div>
            {senders.length === 0 ? (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                No sender configured. Click "+ Add / Provision Sender" to generate a 1-click Ethereal SMTP identity.
              </div>
            ) : (
              <select
                value={senderId}
                onChange={(e) => setSenderId(e.target.value)}
                className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
              >
                {senders.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} — {s.smtpUser} (Max {s.hourlyLimit}/hr)
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-zinc-700">
                Recipients (type or upload CSV/TXT)
              </label>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                >
                  <Upload className="h-3 w-3" />
                  Upload CSV / TXT
                </button>

                <span className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 tabular-nums">
                  <Users className="h-3 w-3 text-zinc-500" />
                  {parsedRecipients.length} email{parsedRecipients.length === 1 ? '' : 's'} detected
                </span>
              </div>
            </div>

            {uploadedFileName && (
              <div className="mb-1.5 inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800">
                <FileText className="h-3 w-3" />
                <span>Loaded: {uploadedFileName}</span>
              </div>
            )}

            <textarea
              rows={2}
              value={recipientsRaw}
              onChange={(e) => setRecipientsRaw(e.target.value)}
              placeholder="alex@company.com, priya@domain.org or upload a .csv / .txt lead file"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">Subject Line</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Q4 Infrastructure Audit & Rollout Schedule"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-700">Message Body</label>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your plain-text or HTML email content..."
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-md border border-zinc-200 bg-zinc-50 p-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-medium text-zinc-700">
                <Clock className="h-3 w-3 text-zinc-500" />
                Start Time (Local)
              </label>
              <input
                type="datetime-local"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 tabular-nums focus:border-zinc-900 focus:outline-none"
              />
              <span className="mt-0.5 block text-[11px] text-zinc-400">Blank = dispatch now</span>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Spacing Between Emails (sec)
              </label>
              <input
                type="number"
                min={0}
                value={delaySeconds}
                onChange={(e) => setDelaySeconds(e.target.value)}
                className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 tabular-nums focus:border-zinc-900 focus:outline-none"
              />
              <span className="mt-0.5 block text-[11px] text-zinc-400">Staggers batch jobs</span>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-700">
                Hourly Cap Override
              </label>
              <input
                type="number"
                min={1}
                value={hourlyLimit}
                onChange={(e) => setHourlyLimit(e.target.value)}
                placeholder="Default sender cap"
                className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 tabular-nums placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
              />
              <span className="mt-0.5 block text-[11px] text-zinc-400">Optional rate limit</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || senders.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting
                ? 'Queueing...'
                : `Schedule ${parsedRecipients.length || ''} Dispatch${parsedRecipients.length === 1 ? '' : 'es'}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};