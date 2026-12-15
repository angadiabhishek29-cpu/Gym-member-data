import { useState, useEffect } from 'react';
import { X, IndianRupee, RefreshCw } from 'lucide-react';
import {
  getTodayStr,
  addDaysLocal,
  formatCurrency,
  formatDate,
  formatDaysRemainingLabel,
  getDaysBadgeClasses,
} from '../utils/format';

function ModalShell({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900 z-10">
          <h3 className="text-xl font-bold text-slate-900 dark:text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function MemberFormModal({ member, plans, onSave, onClose }) {
  const today = getTodayStr();
  const defaultPlan = plans[0] || { name: 'Monthly', days: 30, price: 1000 };

  const [fullName, setFullName] = useState(member?.full_name || '');
  const [whatsapp, setWhatsapp] = useState(member?.whatsapp_number || '');
  const [joiningDate, setJoiningDate] = useState(member?.joining_date || today);
  const [planName, setPlanName] = useState(member?.plan_name || defaultPlan.name);
  const [durationDays, setDurationDays] = useState(member?.duration_days || defaultPlan.days);
  const [startDate, setStartDate] = useState(member?.start_date || today);
  const [totalFee, setTotalFee] = useState(member?.total_fee ?? defaultPlan.price);
  const [amountPaid, setAmountPaid] = useState(member?.amount_paid ?? defaultPlan.price);
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [notes, setNotes] = useState(member?.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const endDate = addDaysLocal(startDate, durationDays);
  const remaining = Math.max(0, Number(totalFee || 0) - Number(amountPaid || 0));

  function handlePlanChange(selectedName) {
    setPlanName(selectedName);
    if (selectedName !== 'Custom') {
      const found = plans.find((p) => p.name === selectedName);
      if (found) {
        setDurationDays(found.days);
        setTotalFee(found.price);
        if (!member) setAmountPaid(found.price);
      }
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!fullName.trim()) {
      setError('Full name is compulsory.');
      return;
    }
    if (!/^\d{10}$/.test(whatsapp.trim())) {
      setError('WhatsApp / mobile number must be exactly 10 digits (numbers only).');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        full_name: fullName.trim(),
        whatsapp_number: whatsapp.trim(),
        joining_date: joiningDate,
        plan_name: planName,
        duration_days: Number(durationDays),
        start_date: startDate,
        total_fee: Number(totalFee),
        amount_paid: Number(amountPaid),
        payment_mode: paymentMode,
        notes,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title={member ? 'Edit Member' : 'Add New Member'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Full Name *
          </label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Rahul Sharma"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              10-Digit WhatsApp Number *
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={10}
              required
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value.replace(/\D/g, ''))}
              placeholder="9876543210"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Joining Date *
            </label>
            <input
              type="date"
              required
              value={joiningDate}
              onChange={(e) => setJoiningDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Membership Plan *
            </label>
            <select
              value={planName}
              onChange={(e) => handlePlanChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {plans.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name} ({p.days} days — ₹{p.price})
                </option>
              ))}
              <option value="Custom">Custom Duration</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Duration (Days) *
            </label>
            <input
              type="number"
              min="1"
              required
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Start Date *
            </label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              End Date (Auto)
            </label>
            <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/60 text-slate-800 dark:text-slate-200 font-semibold">
              {formatDate(endDate)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Total Fee (₹) *
            </label>
            <input
              type="number"
              min="0"
              required
              value={totalFee}
              onChange={(e) => setTotalFee(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
          {!member && (
            <>
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Paid Now (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Mode
                </label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                </select>
              </div>
            </>
          )}
        </div>

        {!member && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 text-sm flex justify-between">
            <span className="text-slate-600 dark:text-slate-400">Remaining Fee:</span>
            <strong className={remaining > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600'}>
              {formatCurrency(remaining)}
            </strong>
          </div>
        )}

        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Notes (Optional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Batch timing, medical notes, etc."
            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm font-medium">{error}</div>
        )}

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : member ? 'Save Changes' : 'Add Member'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function PaymentModal({ member, onSave, onClose }) {
  const [amount, setAmount] = useState(member.remaining_fee > 0 ? member.remaining_fee : '');
  const [paymentDate, setPaymentDate] = useState(getTodayStr());
  const [mode, setMode] = useState('UPI');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave(member.id, {
        amount: Number(amount),
        payment_date: paymentDate,
        mode,
        notes,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title={`Add Payment — ${member.full_name}`} onClose={onClose}>
      <div className="mb-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 flex justify-between text-sm">
        <span>Current Pending Fee:</span>
        <strong className="text-red-600 dark:text-red-400 text-base">
          {formatCurrency(member.remaining_fee)}
        </strong>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Amount (₹) *
            </label>
            <input
              type="number"
              min="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-lg font-bold"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Date *
            </label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Payment Mode *
          </label>
          <div className="grid grid-cols-3 gap-2">
            {['Cash', 'UPI', 'Card'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`py-3 rounded-xl font-bold text-sm border transition cursor-pointer ${
                  mode === m
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Notes (Optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Balance cleared"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>

        {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{error}</div>}

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold cursor-pointer"
          >
            <IndianRupee className="w-4 h-4" />
            {saving ? 'Saving...' : 'Record Payment'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function RenewModal({ member, plans, onSave, onClose }) {
  const today = getTodayStr();
  const defaultPlan = plans.find((p) => p.name === member.plan_name) || plans[0] || { name: 'Monthly', days: 30, price: 1000 };
  const suggestedStart = member.days_remaining >= 0 ? member.end_date : today;

  const [planName, setPlanName] = useState(defaultPlan.name);
  const [durationDays, setDurationDays] = useState(defaultPlan.days);
  const [startDate, setStartDate] = useState(suggestedStart);
  const [newFee, setNewFee] = useState(defaultPlan.price);
  const [paymentAmount, setPaymentAmount] = useState(defaultPlan.price);
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const endDate = addDaysLocal(startDate, durationDays);

  function handlePlanChange(name) {
    setPlanName(name);
    if (name !== 'Custom') {
      const found = plans.find((p) => p.name === name);
      if (found) {
        setDurationDays(found.days);
        setNewFee(found.price);
        setPaymentAmount(found.price);
      }
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await onSave(member.id, {
        plan_name: planName,
        duration_days: Number(durationDays),
        start_date: startDate,
        new_fee: Number(newFee),
        payment_amount: Number(paymentAmount || 0),
        payment_mode: paymentMode,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title={`Renew Membership — ${member.full_name}`} onClose={onClose}>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
        Starts a new membership period and adds the new fee while keeping all past payment history.
      </p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold mb-1">New Plan</label>
            <select
              value={planName}
              onChange={(e) => handlePlanChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {plans.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name} ({p.days}d — ₹{p.price})
                </option>
              ))}
              <option value="Custom">Custom</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1">Days</label>
            <input
              type="number"
              min="1"
              required
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-semibold mb-1">New Start Date</label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1">New End Date</label>
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold">
              {formatDate(endDate)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-sm font-semibold mb-1">New Fee (₹)</label>
            <input
              type="number"
              min="0"
              required
              value={newFee}
              onChange={(e) => setNewFee(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1">Paid Now (₹)</label>
            <input
              type="number"
              min="0"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-1">Mode</label>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
            </select>
          </div>
        </div>

        {error && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{error}</div>}

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {saving ? 'Renewing...' : 'Confirm Renewal'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function MemberDetailModal({ member, onClose, onAddPayment, onRenew }) {
  useEffect(() => {}, [member]);
  if (!member) return null;

  return (
    <ModalShell title={member.full_name} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold border ${getDaysBadgeClasses(
              member.days_remaining
            )}`}
          >
            {formatDaysRemainingLabel(member.days_remaining)}
          </span>
          <span className="text-sm text-slate-500">{member.whatsapp_number}</span>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800">
            <div className="text-xs text-slate-500">Total Fee</div>
            <div className="font-bold text-lg">{formatCurrency(member.total_fee)}</div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50">
            <div className="text-xs text-emerald-700 dark:text-emerald-300">Paid</div>
            <div className="font-bold text-lg text-emerald-700 dark:text-emerald-300">
              {formatCurrency(member.amount_paid)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50">
            <div className="text-xs text-red-700 dark:text-red-300">Remaining</div>
            <div className="font-bold text-lg text-red-700 dark:text-red-300">
              {formatCurrency(member.remaining_fee)}
            </div>
          </div>
        </div>

        <div className="text-sm space-y-1 text-slate-600 dark:text-slate-300">
          <div>
            <strong>Plan:</strong> {member.plan_name} ({member.duration_days} days)
          </div>
          <div>
            <strong>Period:</strong> {formatDate(member.start_date)} to {formatDate(member.end_date)}
          </div>
          <div>
            <strong>Joined:</strong> {formatDate(member.joining_date)}
          </div>
          {member.notes && (
            <div>
              <strong>Notes:</strong> {member.notes}
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onAddPayment(member)}
            className="flex-1 py-2.5 rounded-xl bg-sky-600 text-white font-semibold text-sm cursor-pointer"
          >
            + Add Payment
          </button>
          <button
            type="button"
            onClick={() => onRenew(member)}
            className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm cursor-pointer"
          >
            Renew Plan
          </button>
        </div>

        <div>
          <h4 className="font-bold text-sm uppercase tracking-wider text-slate-500 mb-2">
            Payment History ({member.payments?.length || 0})
          </h4>
          {!member.payments || member.payments.length === 0 ? (
            <p className="text-sm text-slate-500">No payments recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {member.payments.map((p) => (
                <div key={p.id} className="p-3 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {formatCurrency(p.amount)} • {p.mode}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatDate(p.payment_date)}
                      {p.notes ? ` — ${p.notes}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
