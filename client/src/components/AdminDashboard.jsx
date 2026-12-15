import { useState } from 'react';
import { Check, X, Ban, Unlock, ShieldCheck, Database } from 'lucide-react';
import { apiFetch } from '../api';

export default function AdminDashboard({ owners, backups, onRefresh, onCreateBackup }) {
  const [busyId, setBusyId] = useState(null);
  const [backingUp, setBackingUp] = useState(false);

  const pending = owners.filter((o) => o.status === 'PENDING');
  const others = owners.filter((o) => o.status !== 'PENDING');

  async function handleAction(id, action) {
    setBusyId(id);
    try {
      await apiFetch(`/api/admin/owners/${id}/${action}`, { method: 'POST' });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleBackup() {
    setBackingUp(true);
    try {
      await onCreateBackup();
    } finally {
      setBackingUp(false);
    }
  }

  const statusBadge = {
    PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    APPROVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    REJECTED: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
    BLOCKED: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300',
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-emerald-600" />
            Super Admin — Owner Approvals
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Approve, reject, block, or unblock gym owners. Member data remains private to each owner.
          </p>
        </div>

        <button
          type="button"
          onClick={handleBackup}
          disabled={backingUp}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white font-semibold text-sm cursor-pointer"
        >
          <Database className="w-4 h-4" />
          {backingUp ? 'Backing up...' : `Backup DB (${backups.length})`}
        </button>
      </div>

      {/* Pending Requests */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-bold text-lg">Pending Requests ({pending.length})</h3>
        </div>
        {pending.length === 0 ? (
          <p className="p-8 text-center text-slate-500">No pending registration requests.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pending.map((owner) => (
              <div
                key={owner.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-base text-slate-900 dark:text-white">
                    {owner.full_name} — <span className="text-emerald-600">{owner.gym_name}</span>
                  </div>
                  <div className="text-sm text-slate-500">
                    {owner.email} • {owner.mobile_number}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === owner.id}
                    onClick={() => handleAction(owner.id, 'approve')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === owner.id}
                    onClick={() => handleAction(owner.id, 'reject')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* All Registered Owners */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-bold text-lg">All Gym Owners ({others.length})</h3>
        </div>
        {others.length === 0 ? (
          <p className="p-8 text-center text-slate-500">No approved, rejected, or blocked owners yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {others.map((owner) => (
              <div
                key={owner.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-base text-slate-900 dark:text-white">
                      {owner.full_name} — {owner.gym_name}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        statusBadge[owner.status] || ''
                      }`}
                    >
                      {owner.status}
                    </span>
                  </div>
                  <div className="text-sm text-slate-500">
                    {owner.email} • {owner.mobile_number}
                  </div>
                </div>
                <div className="flex gap-2">
                  {owner.status === 'APPROVED' && (
                    <button
                      type="button"
                      disabled={busyId === owner.id}
                      onClick={() => handleAction(owner.id, 'block')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 font-semibold text-sm cursor-pointer"
                    >
                      <Ban className="w-4 h-4" />
                      Block
                    </button>
                  )}
                  {(owner.status === 'BLOCKED' || owner.status === 'REJECTED') && (
                    <button
                      type="button"
                      disabled={busyId === owner.id}
                      onClick={() => handleAction(owner.id, 'unblock')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-semibold text-sm cursor-pointer"
                    >
                      <Unlock className="w-4 h-4" />
                      {owner.status === 'BLOCKED' ? 'Unblock' : 'Approve'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
