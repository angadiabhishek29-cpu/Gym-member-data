const { getTodayStr, getDaysRemaining } = require('../utils/dates');
const {
  buildWaMeLink,
  renderTemplate,
  buildMemberTemplateVars,
  sendWhatsAppMessage,
} = require('./whatsapp');

function getOwnerSettingsMap(db, ownerId) {
  const rows = db.prepare('SELECT key, value FROM settings WHERE owner_id = ?').all(ownerId);
  const map = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

function getDashboardSummaryData(db, ownerId, referenceDate = getTodayStr()) {
  const settings = getOwnerSettingsMap(db, ownerId);
  const reminderDays = Math.max(1, Number(settings.reminder_days_before || 2));
  const members = db
    .prepare('SELECT * FROM members WHERE owner_id = ? ORDER BY end_date ASC, full_name ASC')
    .all(ownerId);

  const activeMembers = [];
  const expiredMembers = [];
  const highlightedExpiringMembers = []; // ends in N days or today
  const pendingFeeMembers = [];
  let totalPendingAmount = 0;

  for (const m of members) {
    const daysRemaining = getDaysRemaining(m.end_date, referenceDate);
    const enriched = { ...m, days_remaining: daysRemaining };

    if (daysRemaining < 0) {
      expiredMembers.push(enriched);
    } else {
      activeMembers.push(enriched);
      if (daysRemaining === reminderDays || daysRemaining === 0) {
        highlightedExpiringMembers.push(enriched);
      }
    }

    if (m.remaining_fee > 0) {
      pendingFeeMembers.push(enriched);
      totalPendingAmount += Number(m.remaining_fee || 0);
    }
  }

  const monthPrefix = referenceDate.slice(0, 7);

  const todayCollectionRow = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE owner_id = ? AND payment_date = ?')
    .get(ownerId, referenceDate);

  const monthCollectionRow = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE owner_id = ? AND payment_date LIKE ?')
    .get(ownerId, `${monthPrefix}%`);

  const newJoiningsRow = db
    .prepare('SELECT COUNT(*) AS count FROM members WHERE owner_id = ? AND joining_date LIKE ?')
    .get(ownerId, `${monthPrefix}%`);

  return {
    date: referenceDate,
    reminder_days_before: reminderDays,
    total_members: members.length,
    active_count: activeMembers.length,
    expired_count: expiredMembers.length,
    highlighted_expiring_count: highlightedExpiringMembers.length,
    pending_fee_count: pendingFeeMembers.length,
    total_pending_amount: Math.round(totalPendingAmount),
    today_collection: Math.round(todayCollectionRow.total || 0),
    month_collection: Math.round(monthCollectionRow.total || 0),
    new_joinings_month: newJoiningsRow.count || 0,
    active_members: activeMembers,
    expired_members: expiredMembers,
    highlighted_expiring_members: highlightedExpiringMembers,
    pending_fee_members: pendingFeeMembers,
  };
}

/**
 * Computes reminders ONLY for:
 * - Case A: ends in exactly `reminder_days_before` (default 2) days
 * - Case B: ends today (0 days remaining)
 * Returns { memberReminders, ownerCombinedReminder }
 * If nobody matches Case A or B, ownerCombinedReminder is null (nothing sent to owner!).
 */
function getDueRemindersForOwner(db, ownerId, referenceDate = getTodayStr()) {
  const settings = getOwnerSettingsMap(db, ownerId);
  const reminderDays = Math.max(1, Number(settings.reminder_days_before || 2));

  const members = db
    .prepare('SELECT * FROM members WHERE owner_id = ? ORDER BY end_date ASC, full_name ASC')
    .all(ownerId);

  const logs = db
    .prepare('SELECT * FROM reminder_logs WHERE owner_id = ? AND sent_date = ?')
    .all(ownerId, referenceDate);

  const memberLogMap = new Map();
  let ownerCombinedLog = null;
  for (const log of logs) {
    if (log.recipient_type === 'owner' && log.member_id === null) {
      ownerCombinedLog = log;
    } else {
      memberLogMap.set(`${log.member_id}:${log.reminder_type}`, log);
    }
  }

  const memberReminders = [];
  const ownerLines = [];

  for (const member of members) {
    const daysRemaining = getDaysRemaining(member.end_date, referenceDate);
    const vars = buildMemberTemplateVars(member, settings, daysRemaining);

    if (daysRemaining === reminderDays) {
      const memberMsg = renderTemplate(settings.template_member_before_expiry, vars);
      const ownerLine = renderTemplate(settings.template_owner_before_expiry, vars);
      const existingLog = memberLogMap.get(`${member.id}:before_expiry`);

      memberReminders.push({
        member_id: member.id,
        full_name: member.full_name,
        whatsapp_number: member.whatsapp_number,
        end_date: member.end_date,
        days_remaining: daysRemaining,
        remaining_fee: member.remaining_fee,
        reminder_type: 'before_expiry',
        label: `Ends in ${reminderDays} days`,
        message: memberMsg,
        wa_me_link: buildWaMeLink(member.whatsapp_number, memberMsg),
        sent: Boolean(existingLog && existingLog.status === 'sent'),
        log: existingLog || null,
      });
      ownerLines.push(ownerLine);
    } else if (daysRemaining === 0) {
      const memberMsg = renderTemplate(settings.template_member_expiry_day, vars);
      const ownerLine = renderTemplate(settings.template_owner_expiry_day, vars);
      const existingLog = memberLogMap.get(`${member.id}:expiry_day`);

      memberReminders.push({
        member_id: member.id,
        full_name: member.full_name,
        whatsapp_number: member.whatsapp_number,
        end_date: member.end_date,
        days_remaining: daysRemaining,
        remaining_fee: member.remaining_fee,
        reminder_type: 'expiry_day',
        label: 'Ends today',
        message: memberMsg,
        wa_me_link: buildWaMeLink(member.whatsapp_number, memberMsg),
        sent: Boolean(existingLog && existingLog.status === 'sent'),
        log: existingLog || null,
      });
      ownerLines.push(ownerLine);
    }
  }

  let ownerCombinedReminder = null;
  if (ownerLines.length > 0 && settings.owner_whatsapp) {
    const combinedMessage = ownerLines.join('\n');
    ownerCombinedReminder = {
      owner_whatsapp: settings.owner_whatsapp,
      member_count: ownerLines.length,
      message: combinedMessage,
      wa_me_link: buildWaMeLink(settings.owner_whatsapp, combinedMessage),
      sent: Boolean(ownerCombinedLog && ownerCombinedLog.status === 'sent'),
      log: ownerCombinedLog || null,
    };
  }

  return { memberReminders, ownerCombinedReminder };
}

function logReminder(
  db,
  { ownerId, memberId = null, recipientType, reminderType, sentDate, status, mode, message, errorMessage = '' }
) {
  if (memberId === null) {
    const existing = db
      .prepare(
        `SELECT id FROM reminder_logs
         WHERE owner_id = ? AND member_id IS NULL AND recipient_type = ? AND reminder_type = ? AND sent_date = ?`
      )
      .get(ownerId, recipientType, reminderType, sentDate);

    if (existing) {
      db.prepare(
        'UPDATE reminder_logs SET status = ?, mode = ?, message = ?, error_message = ? WHERE id = ?'
      ).run(status, mode, message, errorMessage, existing.id);
      return;
    }
    db.prepare(
      `INSERT INTO reminder_logs (owner_id, member_id, recipient_type, reminder_type, sent_date, status, mode, message, error_message)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`
    ).run(ownerId, recipientType, reminderType, sentDate, status, mode, message, errorMessage);
    return;
  }

  db.prepare(
    `INSERT INTO reminder_logs (owner_id, member_id, recipient_type, reminder_type, sent_date, status, mode, message, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(owner_id, member_id, recipient_type, reminder_type, sent_date)
     DO UPDATE SET status = excluded.status, mode = excluded.mode, message = excluded.message, error_message = excluded.error_message`
  ).run(ownerId, memberId, recipientType, reminderType, sentDate, status, mode, message, errorMessage);
}

/**
 * Runs the reminder job for a single approved owner.
 * Sends NOTHING to the owner if nobody matches Case A or B.
 * Sends ONE combined message to the owner if >= 1 member matches.
 */
async function runReminderJobForOwner(
  db,
  ownerId,
  { referenceDate = getTodayStr(), sendFn = sendWhatsAppMessage } = {}
) {
  const settings = getOwnerSettingsMap(db, ownerId);
  const mode = settings.whatsapp_mode || 'click_to_send';
  const { memberReminders, ownerCombinedReminder } = getDueRemindersForOwner(
    db,
    ownerId,
    referenceDate
  );

  const results = {
    owner_id: ownerId,
    date: referenceDate,
    mode,
    total_due_members: memberReminders.length,
    member_sent_count: 0,
    owner_sent: false,
    skipped_count: 0,
    failed_count: 0,
  };

  if (mode !== 'cloud_api') {
    results.skipped_count = memberReminders.length;
    return results;
  }

  for (const item of memberReminders) {
    if (item.log && item.log.status === 'sent') {
      results.skipped_count += 1;
      continue;
    }

    const sendRes = await sendFn({
      to: item.whatsapp_number,
      message: item.message,
      mode: 'cloud_api',
    });

    if (sendRes.ok) {
      logReminder(db, {
        ownerId,
        memberId: item.member_id,
        recipientType: 'member',
        reminderType: item.reminder_type,
        sentDate: referenceDate,
        status: 'sent',
        mode: 'cloud_api',
        message: item.message,
      });
      results.member_sent_count += 1;
    } else {
      logReminder(db, {
        ownerId,
        memberId: item.member_id,
        recipientType: 'member',
        reminderType: item.reminder_type,
        sentDate: referenceDate,
        status: 'failed',
        mode: 'cloud_api',
        message: item.message,
        errorMessage: sendRes.error || 'Send failed',
      });
      results.failed_count += 1;
    }
  }

  // Send ONE combined message to owner ONLY if >= 1 member matched Case A or B
  if (ownerCombinedReminder && (!ownerCombinedReminder.log || ownerCombinedReminder.log.status !== 'sent')) {
    const ownerRes = await sendFn({
      to: ownerCombinedReminder.owner_whatsapp,
      message: ownerCombinedReminder.message,
      mode: 'cloud_api',
    });

    if (ownerRes.ok) {
      logReminder(db, {
        ownerId,
        memberId: null,
        recipientType: 'owner',
        reminderType: 'owner_combined',
        sentDate: referenceDate,
        status: 'sent',
        mode: 'cloud_api',
        message: ownerCombinedReminder.message,
      });
      results.owner_sent = true;
    } else {
      logReminder(db, {
        ownerId,
        memberId: null,
        recipientType: 'owner',
        reminderType: 'owner_combined',
        sentDate: referenceDate,
        status: 'failed',
        mode: 'cloud_api',
        message: ownerCombinedReminder.message,
        errorMessage: ownerRes.error || 'Send failed',
      });
      results.failed_count += 1;
    }
  }

  return results;
}

module.exports = {
  getOwnerSettingsMap,
  getDashboardSummaryData,
  getDueRemindersForOwner,
  logReminder,
  runReminderJobForOwner,
};
