import {
  UserPlus,
  Search,
  Download,
  IndianRupee,
  RefreshCw,
  Edit3,
  Trash2,
  History,
  Phone,
} from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  formatDaysRemainingLabel,
  getDaysBadgeClasses,
} from '../utils/format';
import { downloadCsv } from '../api';
import { getTodayStr } from '../utils/format';

const FILTERS = [
  { id: 'all', label: 'All Members' },
  { id: 'active', label: 'Active' },
  { id: 'expiring_soon', label: 'Expiring Soon (≤5d)' },
  { id: 'expired', label: 'Expired' },
  { id: 'fees_pending', label: 'Fees Pending' },
];

export default function MembersPage({
  members,
  search,
  onSearchChange,
  filter,
  onFilterChange,
  onAddMember,
  onEditMember,
  onDeleteMember,
  onAddPayment,
  onRenewMember,
  onViewMember,
}) {
  function handleExport() {
    downloadCsv('/api/export/members', `gymdesk-members-${getTodayStr()}.csv`);
  }

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Members Register</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Showing {members.length} {members.length === 1 ? 'member' : 'members'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold text-sm hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Excel/CSV
          </button>
          <button
            type="button"
            onClick={onAddMember}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base shadow-md cursor-pointer"
          >
            <UserPlus className="w-5 h-5" />
            Add Member
          </button>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
        <div className="relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by name, WhatsApp number, or plan..."
            className="w-full pl-11 pr-4 py-3 text-base rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onFilterChange(f.id)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                filter === f.id
                  ? 'bg-slate-900 text-white dark:bg-emerald-600'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Member Cards */}
      {members.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-slate-500 dark:text-slate-400">
          No members match your search or filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {members.map((m) => (
            <div
              key={m.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm hover:shadow-md transition"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onViewMember(m.id)}
                      className="text-lg font-extrabold text-slate-900 dark:text-white hover:text-emerald-600 dark:hover:text-emerald-400 text-left cursor-pointer"
                    >
                      {m.full_name}
                    </button>

                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold border ${getDaysBadgeClasses(
                        m.days_remaining
                      )}`}
                    >
                      {formatDaysRemainingLabel(m.days_remaining)}
                    </span>

                    {m.remaining_fee > 0 && (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-red-600 text-white shadow-xs">
                        Fees Pending: {formatCurrency(m.remaining_fee)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Phone className="w-3.5 h-3.5" />
                      {m.whatsapp_number}
                    </span>
                    <span>
                      Plan: <strong className="text-slate-800 dark:text-slate-200">{m.plan_name}</strong> ({m.duration_days}d)
                    </span>
                    <span>
                      {formatDate(m.start_date)} → <strong>{formatDate(m.end_date)}</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <span className="text-slate-600 dark:text-slate-400">
                      Total: <strong className="text-slate-900 dark:text-white">{formatCurrency(m.total_fee)}</strong>
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Paid: <strong>{formatCurrency(m.amount_paid)}</strong>
                    </span>
                    <span
                      className={
                        m.remaining_fee > 0
                          ? 'text-red-600 dark:text-red-400 font-bold'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      Remaining: {formatCurrency(m.remaining_fee)}
                    </span>
                  </div>

                  {m.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                      Note: {m.notes}
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onAddPayment(m)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm cursor-pointer"
                  >
                    <IndianRupee className="w-4 h-4" />
                    Add Payment
                  </button>
                  <button
                    type="button"
                    onClick={() => onRenewMember(m)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Renew
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewMember(m.id)}
                    title="View Payment History"
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-sm cursor-pointer"
                  >
                    <History className="w-4 h-4" />
                    History
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditMember(m)}
                    title="Edit Member"
                    className="p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMember(m)}
                    title="Delete Member"
                    className="p-2.5 rounded-xl border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
