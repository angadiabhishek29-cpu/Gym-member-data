const crypto = require('crypto');
const { initOwnerSettings } = require('../db');
const { sendEmail } = require('./email');
const { hashSecret } = require('./otp');

const APPROVAL_TOKEN_EXPIRY_MS = 72 * 60 * 60 * 1000; // 72 hours

function createApprovalTokens(db, userId) {
  const approveRaw = crypto.randomBytes(32).toString('hex');
  const rejectRaw = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + APPROVAL_TOKEN_EXPIRY_MS).toISOString();

  // Invalidate any prior unused tokens for this user
  db.prepare('UPDATE approval_tokens SET used = 1 WHERE user_id = ? AND used = 0').run(userId);

  const insert = db.prepare(
    `INSERT INTO approval_tokens (user_id, action, token_hash, expires_at, used)
     VALUES (?, ?, ?, ?, 0)`
  );
  insert.run(userId, 'approve', hashSecret(approveRaw), expiresAt);
  insert.run(userId, 'reject', hashSecret(rejectRaw), expiresAt);

  return { approveRaw, rejectRaw, expiresAt };
}

async function notifySuperAdminNewRequest(db, ownerUser) {
  const superAdminEmail = (
    process.env.SUPER_ADMIN_EMAIL || 'superadmin@gymdesk.local'
  ).trim().toLowerCase();
  const baseUrl = (process.env.APP_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
  const { approveRaw, rejectRaw } = createApprovalTokens(db, ownerUser.id);

  const approveUrl = `${baseUrl}/api/admin/email-action?token=${approveRaw}`;
  const rejectUrl = `${baseUrl}/api/admin/email-action?token=${rejectRaw}`;

  const subject = `GymDesk: New registration request from ${ownerUser.full_name}`;
  const text = [
    `New registration request: ${ownerUser.full_name}, ${ownerUser.gym_name}, ${ownerUser.email}, ${ownerUser.mobile_number}`,
    '',
    `Approve: ${approveUrl}`,
    `Reject: ${rejectUrl}`,
    '',
    'These links are single-use and expire in 72 hours.',
  ].join('\n');

  const html = `
    <div style="font-family:sans-serif;max-width:560px;margin:auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin-top:0;color:#0f172a;">New GymDesk Registration Request</h2>
      <p>New registration request: <strong>${ownerUser.full_name}</strong>, <strong>${ownerUser.gym_name}</strong>, ${ownerUser.email}, ${ownerUser.mobile_number}</p>
      <div style="margin:24px 0;">
        <a href="${approveUrl}" style="display:inline-block;padding:12px 22px;background:#059669;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;margin-right:10px;">Approve Owner</a>
        <a href="${rejectUrl}" style="display:inline-block;padding:12px 22px;background:#dc2626;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Reject Request</a>
      </div>
      <p style="font-size:12px;color:#64748b;">Links are single-use and expire in 72 hours. You can also manage requests in the GymDesk Super Admin dashboard.</p>
    </div>
  `;

  await sendEmail({ to: superAdminEmail, subject, text, html });
  return { approveUrl, rejectUrl };
}

async function approveOwner(db, userId) {
  const user = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'OWNER'").get(userId);
  if (!user) return { ok: false, status: 404, error: 'Owner account not found' };

  db.prepare(
    "UPDATE users SET status = 'APPROVED', updated_at = datetime('now') WHERE id = ?"
  ).run(user.id);
  db.prepare('UPDATE approval_tokens SET used = 1 WHERE user_id = ? AND used = 0').run(user.id);

  initOwnerSettings(db, user.id, user.gym_name, user.mobile_number);

  const text = `Hello ${user.full_name}, you are now registered on GymDesk for ${user.gym_name}. You can log in with your email now.`;
  await sendEmail({
    to: user.email,
    subject: `GymDesk Approved — Welcome ${user.full_name}!`,
    text,
    html: `<p>${text}</p>`,
  });

  return { ok: true, user: { ...user, status: 'APPROVED' } };
}

async function rejectOwner(db, userId) {
  const user = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'OWNER'").get(userId);
  if (!user) return { ok: false, status: 404, error: 'Owner account not found' };

  db.prepare(
    "UPDATE users SET status = 'REJECTED', updated_at = datetime('now') WHERE id = ?"
  ).run(user.id);
  db.prepare('UPDATE approval_tokens SET used = 1 WHERE user_id = ? AND used = 0').run(user.id);

  const text = `Hello ${user.full_name}, thank you for your interest in GymDesk for ${user.gym_name}. Unfortunately, your access request was not approved at this time.`;
  await sendEmail({
    to: user.email,
    subject: 'GymDesk Access Request Update',
    text,
    html: `<p>${text}</p>`,
  });

  return { ok: true, user: { ...user, status: 'REJECTED' } };
}

async function processApprovalToken(db, rawToken, nowMs = Date.now()) {
  const tokenHash = hashSecret(String(rawToken || '').trim());
  const row = db.prepare('SELECT * FROM approval_tokens WHERE token_hash = ?').get(tokenHash);

  if (!row) {
    return { ok: false, status: 400, error: 'Invalid approval link.' };
  }
  if (row.used) {
    return { ok: false, status: 400, error: 'This approval link has already been used.' };
  }
  if (new Date(row.expires_at).getTime() < nowMs) {
    return { ok: false, status: 400, error: 'This approval link has expired.' };
  }

  db.prepare('UPDATE approval_tokens SET used = 1 WHERE id = ?').run(row.id);

  if (row.action === 'approve') {
    return approveOwner(db, row.user_id);
  }
  return rejectOwner(db, row.user_id);
}

module.exports = {
  createApprovalTokens,
  notifySuperAdminNewRequest,
  approveOwner,
  rejectOwner,
  processApprovalToken,
};
