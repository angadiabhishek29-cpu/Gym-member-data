const cron = require('node-cron');
const { getOwnerSettingsMap, runReminderJobForOwner } = require('./reminders');
const { createDatabaseBackup } = require('./backup');

let minuteTask = null;
let backupTask = null;
let lastRanMinuteKey = new Map(); // ownerId -> "YYYY-MM-DD HH:MM"

function getCurrentHHMM(now = new Date()) {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function getCurrentDateStr(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function stopScheduler() {
  if (minuteTask) {
    minuteTask.stop();
    minuteTask = null;
  }
  if (backupTask) {
    backupTask.stop();
    backupTask = null;
  }
}

function startScheduler(db) {
  stopScheduler();

  // Check every minute so each approved owner's custom reminder_time is honored
  minuteTask = cron.schedule('* * * * *', async () => {
    const now = new Date();
    const currentHHMM = getCurrentHHMM(now);
    const todayStr = getCurrentDateStr(now);
    const runKey = `${todayStr} ${currentHHMM}`;

    try {
      const owners = db
        .prepare("SELECT id FROM users WHERE role = 'OWNER' AND status = 'APPROVED'")
        .all();

      for (const owner of owners) {
        const settings = getOwnerSettingsMap(db, owner.id);
        const targetTime = settings.reminder_time || '09:00';
        if (targetTime === currentHHMM && lastRanMinuteKey.get(owner.id) !== runKey) {
          lastRanMinuteKey.set(owner.id, runKey);
          const res = await runReminderJobForOwner(db, owner.id, { referenceDate: todayStr });
          console.log(`[Scheduler] Owner #${owner.id} reminder job:`, res);
        }
      }
    } catch (err) {
      console.error('[Scheduler] Reminder tick error:', err);
    }
  });

  // Daily automatic database backup at 23:55
  backupTask = cron.schedule('55 23 * * *', async () => {
    try {
      const res = await createDatabaseBackup(db);
      console.log(`[Scheduler] Daily DB backup created: ${res.fileName}`);
    } catch (err) {
      console.error('[Scheduler] Daily DB backup error:', err);
    }
  });

  console.log('[Scheduler] Active — Per-owner reminder check every minute + Daily backup at 23:55');
}

module.exports = {
  startScheduler,
  stopScheduler,
};
