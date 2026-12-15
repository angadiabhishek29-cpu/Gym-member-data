import { useState, useEffect } from 'react';
import { Save, Database, CheckCircle2, Sun, Moon } from 'lucide-react';

export default function SettingsPage({
  settings,
  backups,
  onSaveSettings,
  onCreateBackup,
  theme,
  onToggleTheme,
}) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [backingUp, setBackingUp] = useState(false);

  useEffect(() => {
    if (settings) {
      setForm({
        gym_name: settings.gym_name || '',
        owner_whatsapp: settings.owner_whatsapp || '',
        reminder_time: settings.reminder_time || '09:00',
        reminder_days_before: Number(settings.reminder_days_before || 2),
        whatsapp_mode: settings.whatsapp_mode || 'click_to_send',
        template_member_before_expiry: settings.template_member_before_expiry || '',
        template_owner_before_expiry: settings.template_owner_before_expiry || '',
        template_member_expiry_day: settings.template_member_expiry_day || '',
        template_owner_expiry_day: settings.template_owner_expiry_day || '',
        plans: settings.plans || [],
      });
    }
  }, [settings]);

  if (!form) return <div className="p-8 text-center text-slate-500">Loading settings...</div>;

  function updatePlan(index, field, value) {
    const next = [...form.plans];
    next[index] = {
      ...next[index],
      [field]: field === 'name' ? value : Number(value),
    };
    setForm({ ...form, plans: next });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setSavedMsg('');
    if (!/^\d{10}$/.test(form.owner_whatsapp.trim())) {
      setErrorMsg('Owner WhatsApp number must be exactly 10 digits (numbers only).');
      return;
    }

    setSaving(true);
    try {
      await onSaveSettings({
        ...form,
        owner_whatsapp: form.owner_whatsapp.trim(),
        reminder_days_before: String(form.reminder_days_before),
      });
      setSavedMsg('Settings saved!');
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleBackupNow() {
    setBackingUp(true);
    try {
      await onCreateBackup();
    } finally {
      setBackingUp(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Settings</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure gym details, WhatsApp mode, message templates, plans, and backups
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-sm cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* General */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
          <h3 className="font-bold text-lg text-slate-900 dark:text-white">Gym &amp; Schedule</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold mb-1">Gym Name</label>
              <input
                type="text"
                value={form.gym_name}
                onChange={(e) => setForm({ ...form, gym_name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">
                Owner 10-Digit WhatsApp Number
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={form.owner_whatsapp}
                onChange={(e) =>
                  setForm({ ...form, owner_whatsapp: e.target.value.replace(/\D/g, '') })
                }
                placeholder="9876543210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Daily Reminder Time</label>
              <input
                type="time"
                value={form.reminder_time}
                onChange={(e) => setForm({ ...form, reminder_time: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold mb-1">Days Before Expiry to Remind</label>
              <input
                type="number"
                min="1"
                max="30"
                value={form.reminder_days_before}
                onChange={(e) => setForm({ ...form, reminder_days_before: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>
        </section>

        {/* WhatsApp Mode */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
          <h3 className="font-bold text-lg text-slate-900 dark:text-white">WhatsApp Sending Mode</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label
              className={`p-4 rounded-xl border-2 cursor-pointer transition ${
                form.whatsapp_mode === 'click_to_send'
                  ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <input
                type="radio"
                name="whatsapp_mode"
                value="click_to_send"
                checked={form.whatsapp_mode === 'click_to_send'}
                onChange={(e) => setForm({ ...form, whatsapp_mode: e.target.value })}
                className="mr-2 accent-emerald-600"
              />
              <strong>Click-to-Send (wa.me)</strong>
              <p className="text-xs text-slate-500 mt-1">
                Opens WhatsApp with pre-filled text in 1 tap from Today&apos;s Reminders.
              </p>
            </label>

            <label
              className={`p-4 rounded-xl border-2 cursor-pointer transition ${
                form.whatsapp_mode === 'cloud_api'
                  ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <input
                type="radio"
                name="whatsapp_mode"
                value="cloud_api"
                checked={form.whatsapp_mode === 'cloud_api'}
                onChange={(e) => setForm({ ...form, whatsapp_mode: e.target.value })}
                className="mr-2 accent-emerald-600"
              />
              <strong>WhatsApp Business Cloud API (Meta)</strong>
              <p className="text-xs text-slate-500 mt-1">
                Automatic sending at {form.reminder_time}.{' '}
                {settings.cloud_api_configured ? (
                  <span className="text-emerald-600 font-semibold">API keys detected in .env</span>
                ) : (
                  <span className="text-amber-600 font-semibold">Set keys in server/.env</span>
                )}
              </p>
            </label>
          </div>
        </section>

        {/* Message Templates */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
          <div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">
              WhatsApp Message Templates
            </h3>
            <p className="text-xs text-slate-500">
              Placeholders: {'{name}'}, {'{phone}'}, {'{end_date}'}, {'{days}'}, {'{remaining}'},{' '}
              {'{gym_name}'}
            </p>
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">
              Case A — To Member (Ends in {form.reminder_days_before} days)
            </label>
            <textarea
              rows={2}
              value={form.template_member_before_expiry}
              onChange={(e) =>
                setForm({ ...form, template_member_before_expiry: e.target.value })
              }
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">
              Case A — To Owner (Ends in {form.reminder_days_before} days)
            </label>
            <textarea
              rows={2}
              value={form.template_owner_before_expiry}
              onChange={(e) =>
                setForm({ ...form, template_owner_before_expiry: e.target.value })
              }
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">
              Case B — To Member (Ends Today)
            </label>
            <textarea
              rows={2}
              value={form.template_member_expiry_day}
              onChange={(e) => setForm({ ...form, template_member_expiry_day: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">
              Case B — To Owner (Ends Today)
            </label>
            <textarea
              rows={2}
              value={form.template_owner_expiry_day}
              onChange={(e) => setForm({ ...form, template_owner_expiry_day: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
        </section>

        {/* Plans & Prices */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm">
          <h3 className="font-bold text-lg text-slate-900 dark:text-white">
            Plans &amp; Default Prices
          </h3>
          <div className="space-y-2">
            {form.plans.map((p, idx) => (
              <div key={p.id || idx} className="grid grid-cols-3 gap-3 items-center">
                <input
                  type="text"
                  value={p.name}
                  onChange={(e) => updatePlan(idx, 'name', e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold"
                />
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min="1"
                    value={p.days}
                    onChange={(e) => updatePlan(idx, 'days', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                  <span className="text-xs text-slate-500">days</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-slate-500">₹</span>
                  <input
                    type="number"
                    min="0"
                    value={p.price}
                    onChange={(e) => updatePlan(idx, 'price', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm font-medium">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center gap-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base shadow-md cursor-pointer disabled:opacity-60"
          >
            <Save className="w-5 h-5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
          {savedMsg && (
            <span className="inline-flex items-center gap-1.5 text-emerald-600 font-semibold text-sm">
              <CheckCircle2 className="w-4 h-4" />
              {savedMsg}
            </span>
          )}
        </div>
      </form>

      {/* Backups */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">Database Backups</h3>
            <p className="text-xs text-slate-500">
              Automatic daily backup runs at 11:55 PM into <code>server/backups/</code>
            </p>
          </div>
          <button
            type="button"
            onClick={handleBackupNow}
            disabled={backingUp}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white font-semibold text-sm cursor-pointer"
          >
            <Database className="w-4 h-4" />
            {backingUp ? 'Backing up...' : 'Backup Now'}
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
          {backups.length === 0 ? (
            <p className="text-slate-500 py-2">No backups created yet.</p>
          ) : (
            backups.slice(0, 5).map((b) => (
              <div key={b.fileName} className="py-2 flex justify-between text-slate-600 dark:text-slate-300">
                <span className="font-mono text-xs">{b.fileName}</span>
                <span className="text-xs text-slate-400">{Math.round(b.sizeBytes / 1024)} KB</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
