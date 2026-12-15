/**
 * Timezone-safe YYYY-MM-DD date utilities for GymDesk.
 * All date comparisons use UTC midnight of calendar dates to avoid DST/timezone drift.
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Returns today's local calendar date as YYYY-MM-DD.
 */
function getTodayStr(now = new Date()) {
  const y = now.getFullYear();
  const m = pad2(now.getMonth() + 1);
  const d = pad2(now.getDate());
  return `${y}-${m}-${d}`;
}

/**
 * Parses a YYYY-MM-DD string into UTC midnight timestamp (ms).
 */
function toUtcMidnightMs(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') {
    throw new Error(`Invalid date string: ${dateStr}`);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new Error(`Expected YYYY-MM-DD date string, got: ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day);
}

/**
 * Formats a UTC midnight timestamp (ms) back to YYYY-MM-DD.
 */
function fromUtcMidnightMs(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * Adds `days` calendar days to a YYYY-MM-DD date string.
 */
function addDays(dateStr, days) {
  const ms = toUtcMidnightMs(dateStr);
  const nextMs = ms + Number(days) * 86400000;
  return fromUtcMidnightMs(nextMs);
}

/**
 * Calculates whole days remaining from `referenceDateStr` (defaults to today)
 * until `endDateStr`.
 * > 0: days left
 * = 0: expires today
 * < 0: expired N days ago
 */
function getDaysRemaining(endDateStr, referenceDateStr = getTodayStr()) {
  const endMs = toUtcMidnightMs(endDateStr);
  const refMs = toUtcMidnightMs(referenceDateStr);
  return Math.round((endMs - refMs) / 86400000);
}

/**
 * Returns status and color category for a member's end date.
 * - green: > 5 days remaining
 * - orange: 0 to 5 days remaining
 * - red: < 0 days remaining (expired)
 */
function getMembershipStatus(endDateStr, referenceDateStr = getTodayStr()) {
  const daysRemaining = getDaysRemaining(endDateStr, referenceDateStr);
  if (daysRemaining < 0) {
    return { status: 'expired', color: 'red', daysRemaining };
  }
  if (daysRemaining <= 5) {
    return { status: 'expiring_soon', color: 'orange', daysRemaining };
  }
  return { status: 'active', color: 'green', daysRemaining };
}

/**
 * Formats YYYY-MM-DD into a human-friendly date like "15 Dec 2026".
 */
function formatDisplayDate(dateStr) {
  const ms = toUtcMidnightMs(dateStr);
  const d = new Date(ms);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

module.exports = {
  getTodayStr,
  toUtcMidnightMs,
  fromUtcMidnightMs,
  addDays,
  getDaysRemaining,
  getMembershipStatus,
  formatDisplayDate,
};
