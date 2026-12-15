import { useState } from 'react';
import { MessageCircle, CheckCircle2, Play, Clock } from 'lucide-react';
import { apiFetch } from '../api';
import { formatDate } from '../utils/format';

export default function RemindersPage({ data, onRefresh }) {
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState(null);

  if (!data) {
    return <div className="p-8 text-center text-slate-500">Loading today&apos;s reminders...</div>;
  }

  async function handleMarkSent(item, recipientType = 'member') {
    await apiFetch('/api/reminders/mark-sent', {
      method: 'POST',
      body: JSON.stringify({
        member_id: recipientType === 'owner' ? null : item.member_id,
        recipient_type: recipientType,
        reminder_type: recipientType === 'owner' ? 'owner_combined' : item.reminder_type,
        message: item.message,
      }),
    });
    onRefresh();
  }

  async function handleRunNow() {
    setRunning(true);
    setRunResult(null);
    try {
      const res = await apiFetch('/api/reminders/run-now', { method: 'POST' });
      setRunResult(res);
      onRefresh();
    } finally {
      setRunning(false);
    }
  }

  const ownerCombined = data.owner_combined_reminder;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            Today&apos;s Reminders
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {formatDate(data.date)} • Only memberships ending in 2 days or today • Mode:{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {data.whatsapp_mode === 'cloud_api'
                ? 'WhatsApp Business Cloud API (Auto)'
                : 'Click-to-Send (wa.me)'}
            </strong>
          </p>
        </div>

        {data.whatsapp_mode === 'cloud_api' && (
          <button
            type="button"
            onClick={handleRunNow}
            disabled={running}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm cursor-pointer disabled:opacity-60"
          >
            <Play className="w-4 h-4" />
            {running ? 'Sending...' : 'Run Auto-Reminders Now'}
          </button>
        )}
      </div>

      {runResult && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-900 dark:text-emerald-200">
          Job completed: <strong>{runResult.member_sent_count}</strong> member message(s) sent,{' '}
          owner alert: <strong>{runResult.owner_sent ? 'Sent' : 'Not needed / skipped'}</strong>,{' '}
          <strong>{runResult.failed_count}</strong> failed.
        </div>
      )}

      {/* Owner Combined Alert (only if >= 1 member matches) */}
      {ownerCombined && (
        <div className="bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl border-2 border-amber-300 dark:border-amber-700 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="font-extrabold text-amber-900 dark:text-amber-200 text-base">
                Combined Owner Alert ({ownerCombined.member_count}{' '}
                {ownerCombined.member_count === 1 ? 'member' : 'members'})
              </h3>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                Sent to owner number (+91 {ownerCombined.owner_whatsapp})
              </p>
            </div>
            {ownerCombined.sent ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Sent Today
              </span>
            ) : (
              <a
                href={ownerCombined.wa_me_link}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => handleMarkSent(ownerCombined, 'owner')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm"
              >
                <MessageCircle className="w-4 h-4" />
                Send Owner Alert on WhatsApp
              </a>
            )}
          </div>
          <pre className="whitespace-pre-wrap font-sans text-sm bg-white dark:bg-slate-900 p-3 rounded-xl border border-amber-200 dark:border-amber-800 text-slate-800 dark:text-slate-200">
            {ownerCombined.message}
          </pre>
        </div>
      )}

      {/* Member Reminders List */}
      <div className="space-y-3">
        {data.reminders.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-slate-500">
            No memberships ending today or in 2 days! Nothing will be sent to you or your members.
          </div>
        ) : (
          data.reminders.map((item) => (
            <div
              key={`${item.member_id}-${item.reminder_type}`}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-lg text-slate-900 dark:text-white">
                    {item.full_name}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    {item.label}
                  </span>
                  {item.sent ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Sent Today
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      <Clock className="w-3.5 h-3.5" />
                      Pending
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">+91 {item.whatsapp_number}</p>
                <p className="text-sm bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                  {item.message}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 shrink-0">
                <a
                  href={item.wa_me_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    if (!item.sent) handleMarkSent(item, 'member');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                  {item.sent ? 'Open WhatsApp Again' : 'Send on WhatsApp'}
                </a>
                {!item.sent && (
                  <button
                    type="button"
                    onClick={() => handleMarkSent(item, 'member')}
                    className="px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Mark Sent
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Recent Logs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-bold text-lg text-slate-900 dark:text-white">
            Reminder Log History
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="p-3 font-semibold">Date</th>
                <th className="p-3 font-semibold">Recipient</th>
                <th className="p-3 font-semibold">Member</th>
                <th className="p-3 font-semibold">Type</th>
                <th className="p-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No reminders logged yet.
                  </td>
                </tr>
              ) : (
                data.logs.map((log) => (
                  <tr key={log.id}>
                    <td className="p-3 whitespace-nowrap">{formatDate(log.sent_date)}</td>
                    <td className="p-3 uppercase text-xs font-bold">{log.recipient_type}</td>
                    <td className="p-3 font-semibold">{log.full_name || 'Combined Owner Alert'}</td>
                    <td className="p-3">{log.reminder_type}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                          log.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
