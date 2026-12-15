import { Download } from 'lucide-react';
import { downloadCsv } from '../api';
import { formatCurrency, formatDate, getTodayStr } from '../utils/format';

export default function PaymentsReportPage({ payments }) {
  const total = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Payments Report</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {payments.length} transactions • Total: <strong>{formatCurrency(total)}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => downloadCsv('/api/export/payments', `gymdesk-payments-${getTodayStr()}.csv`)}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white font-bold text-sm cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Export Payments CSV
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="p-3.5 font-semibold">Date</th>
                <th className="p-3.5 font-semibold">Member</th>
                <th className="p-3.5 font-semibold">Amount</th>
                <th className="p-3.5 font-semibold">Mode</th>
                <th className="p-3.5 font-semibold">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">
                    No payments recorded yet.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="p-3.5 whitespace-nowrap">{formatDate(p.payment_date)}</td>
                    <td className="p-3.5 font-bold text-slate-900 dark:text-white">
                      {p.full_name}
                      <div className="text-xs font-normal text-slate-500">{p.whatsapp_number}</div>
                    </td>
                    <td className="p-3.5 font-bold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(p.amount)}
                    </td>
                    <td className="p-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800">
                        {p.mode}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-500">{p.notes || '—'}</td>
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
