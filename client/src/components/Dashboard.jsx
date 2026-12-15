import { useState } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  AlertTriangle,
  IndianRupee,
  CalendarPlus,
  Wallet,
} from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  formatDaysRemainingLabel,
  getDaysBadgeClasses,
} from '../utils/format';

export default function Dashboard({ data, onNavigateMembers, onOpenMember }) {
  const [activeTab, setActiveTab] = useState('expiring');

  if (!data) {
    return (
      <div className="p-8 text-center text-slate-500 dark:text-slate-400">
        Loading daily dashboard...
      </div>
    );
  }

  const statCards = [
    {
      label: 'Total Members',
      value: data.total_members,
      icon: Users,
      color: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
      onClick: () => onNavigateMembers('all'),
    },
    {
      label: 'Active Members',
      value: data.active_count,
      icon: UserCheck,
      color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
      onClick: () => onNavigateMembers('active'),
    },
    {
      label: 'Expired Members',
      value: data.expired_count,
      icon: UserX,
      color: 'bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300',
      onClick: () => onNavigateMembers('expired'),
    },
    {
      label: `Ends Today / ${data.reminder_days_before}d`,
      value: data.highlighted_expiring_count,
      icon: AlertTriangle,
      highlight: data.highlighted_expiring_count > 0,
      color: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
      onClick: () => setActiveTab('expiring'),
    },
    {
      label: `Pending Fees (${data.pending_fee_count})`,
      value: formatCurrency(data.total_pending_amount),
      icon: Wallet,
      color: 'bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300',
      onClick: () => onNavigateMembers('fees_pending'),
    },
    {
      label: "Today's Collection",
      value: formatCurrency(data.today_collection),
      icon: IndianRupee,
      color: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
    },
    {
      label: "This Month's Collection",
      value: formatCurrency(data.month_collection),
      icon: IndianRupee,
      color: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
    },
    {
      label: 'New Joinings (Month)',
      value: data.new_joinings_month,
      icon: CalendarPlus,
      color: 'bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300',
    },
  ];

  const tabs = [
    {
      id: 'expiring',
      label: `Ending Today or in ${data.reminder_days_before}d (${data.highlighted_expiring_count})`,
      list: data.highlighted_expiring_members,
      empty: `No memberships ending today or in ${data.reminder_days_before} days.`,
    },
    {
      id: 'pending',
      label: `Fees Pending (${data.pending_fee_count})`,
      list: data.pending_fee_members,
      empty: 'No pending fees! All members are paid up.',
    },
    {
      id: 'active',
      label: `Active (${data.active_count})`,
      list: data.active_members,
      empty: 'No active members.',
    },
    {
      id: 'expired',
      label: `Expired (${data.expired_count})`,
      list: data.expired_members,
      empty: 'No expired memberships.',
    },
  ];

  const currentTab = tabs.find((t) => t.id === activeTab) || tabs[0];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
          Today&apos;s Overview
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {formatDate(data.date)} • {data.gym_name}
        </p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className={`text-left p-4 rounded-2xl border transition shadow-sm ${
                card.highlight
                  ? 'border-amber-400 ring-2 ring-amber-400/40 bg-amber-50/70 dark:bg-amber-950/40'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              } ${card.onClick ? 'hover:shadow-md cursor-pointer' : 'cursor-default'}`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <span className={`p-2 rounded-xl ${card.color}`}>
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                {card.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Highlight Banner */}
      {data.highlighted_expiring_count > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-700 flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-bold text-amber-900 dark:text-amber-200 text-base">
              {data.highlighted_expiring_count}{' '}
              {data.highlighted_expiring_count === 1 ? 'membership' : 'memberships'} ending today or in{' '}
              {data.reminder_days_before} days!
            </h3>
            <p className="text-sm text-amber-800 dark:text-amber-300">
              {data.highlighted_expiring_members.map((m) => m.full_name).join(', ')}
            </p>
          </div>
        </div>
      )}

      {/* Member Lists */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-800 p-2 gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white dark:bg-emerald-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[460px] overflow-y-auto">
          {currentTab.list.length === 0 ? (
            <p className="p-8 text-center text-slate-500 dark:text-slate-400">
              {currentTab.empty}
            </p>
          ) : (
            currentTab.list.map((member) => (
              <div
                key={member.id}
                onClick={() => onOpenMember(member.id)}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900 dark:text-white text-base">
                      {member.full_name}
                    </span>
                    {member.remaining_fee > 0 && (
                      <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">
                        Fees Pending: {formatCurrency(member.remaining_fee)}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {member.whatsapp_number} • {member.plan_name} • Ends{' '}
                    {formatDate(member.end_date)}
                  </p>
                </div>
                <span
                  className={`self-start sm:self-center px-3 py-1 rounded-full text-xs font-bold border ${getDaysBadgeClasses(
                    member.days_remaining
                  )}`}
                >
                  {formatDaysRemainingLabel(member.days_remaining)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
