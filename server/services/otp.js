const crypto = require('crypto');

const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const OTP_LOCK_MS = 15 * 60 * 1000; // 15 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_OTP_ATTEMPTS = 3;

function hashSecret(value) {
  const secret = process.env.JWT_SECRET || 'gymdesk-local-dev-secret-2026';
  return crypto.createHmac('sha256', secret).update(String(value)).digest('hex');
}

function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

/**
 * Creates a new hashed OTP for (userId, purpose).
 * Enforces 60-second resend cooldown and 15-minute lock if currently locked.
 */
function createOtp(db, userId, purpose, nowMs = Date.now()) {
  const latest = db
    .prepare(
      `SELECT * FROM otp_codes
       WHERE user_id = ? AND purpose = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(userId, purpose);

  if (latest) {
    if (latest.locked_until && new Date(latest.locked_until).getTime() > nowMs) {
      const waitMin = Math.ceil((new Date(latest.locked_until).getTime() - nowMs) / 60000);
      return {
        ok: false,
        status: 429,
        error: `Too many wrong OTP attempts. Try again in ${waitMin} minute(s).`,
      };
    }

    const createdMs = new Date(latest.created_at + 'Z').getTime();
    // Handle ISO or SQLite datetime format safely
    const createdTs = Number.isNaN(createdMs) ? Date.parse(latest.created_at) : createdMs;
    if (!latest.used && createdTs && nowMs - createdTs < OTP_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (nowMs - createdTs)) / 1000);
      return {
        ok: false,
        status: 429,
        error: `Please wait ${waitSec} second(s) before requesting a new OTP.`,
      };
    }
  }

  // Invalidate previous unused OTPs for this user & purpose
  db.prepare('UPDATE otp_codes SET used = 1 WHERE user_id = ? AND purpose = ? AND used = 0').run(
    userId,
    purpose
  );

  const code = generateOtpCode();
  const codeHash = hashSecret(code);
  const expiresAt = new Date(nowMs + OTP_EXPIRY_MS).toISOString();
  const createdAt = new Date(nowMs).toISOString();

  db.prepare(
    `INSERT INTO otp_codes (user_id, purpose, code_hash, expires_at, attempts, used, created_at)
     VALUES (?, ?, ?, ?, 0, 0, ?)`
  ).run(userId, purpose, codeHash, expiresAt, createdAt);

  return { ok: true, code, expiresAt };
}

/**
 * Verifies an OTP against the latest record for (userId, purpose).
 * Enforces expiry (5 min), single-use, and 3-attempt limit -> 15 min lock.
 */
function verifyOtp(db, userId, purpose, inputCode, nowMs = Date.now()) {
  const record = db
    .prepare(
      `SELECT * FROM otp_codes
       WHERE user_id = ? AND purpose = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(userId, purpose);

  if (!record) {
    return { ok: false, status: 400, error: 'No OTP found. Please request a new OTP.' };
  }

  if (record.locked_until && new Date(record.locked_until).getTime() > nowMs) {
    const waitMin = Math.ceil((new Date(record.locked_until).getTime() - nowMs) / 60000);
    return {
      ok: false,
      status: 429,
      error: `Account locked due to too many wrong OTP attempts. Try again in ${waitMin} minute(s).`,
    };
  }

  if (record.used) {
    return { ok: false, status: 400, error: 'This OTP has already been used. Request a new one.' };
  }

  if (new Date(record.expires_at).getTime() < nowMs) {
    return { ok: false, status: 400, error: 'OTP has expired. Please request a new OTP.' };
  }

  const inputHash = hashSecret(String(inputCode || '').trim());
  if (inputHash !== record.code_hash) {
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= MAX_OTP_ATTEMPTS) {
      const lockedUntil = new Date(nowMs + OTP_LOCK_MS).toISOString();
      db.prepare('UPDATE otp_codes SET attempts = ?, locked_until = ? WHERE id = ?').run(
        nextAttempts,
        lockedUntil,
        record.id
      );
      return {
        ok: false,
        status: 429,
        error: 'Maximum 3 wrong OTP attempts reached. Locked for 15 minutes.',
      };
    }

    db.prepare('UPDATE otp_codes SET attempts = ? WHERE id = ?').run(nextAttempts, record.id);
    const remaining = MAX_OTP_ATTEMPTS - nextAttempts;
    return {
      ok: false,
      status: 400,
      error: `Invalid OTP. ${remaining} attempt(s) remaining.`,
    };
  }

  // Success: mark single-use OTP as used
  db.prepare('UPDATE otp_codes SET used = 1 WHERE id = ?').run(record.id);
  return { ok: true };
}

module.exports = {
  hashSecret,
  createOtp,
  verifyOtp,
  OTP_EXPIRY_MS,
  OTP_LOCK_MS,
  OTP_RESEND_COOLDOWN_MS,
  MAX_OTP_ATTEMPTS,
};
