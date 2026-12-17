require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');

const { db: defaultDb, initOwnerSettings } = require('./db');
const { issueToken, createAuthMiddleware } = require('./middleware/auth');
const { getTodayStr, addDays, getMembershipStatus } = require('./utils/dates');
const { isValidPhone10, isValidEmail } = require('./utils/validation');
const { sendEmail } = require('./services/email');
const { createOtp, verifyOtp } = require('./services/otp');
const {
  notifySuperAdminNewRequest,
  approveOwner,
  rejectOwner,
  processApprovalToken,
} = require('./services/admin');
const {
  getOwnerSettingsMap,
  getDashboardSummaryData,
  getDueRemindersForOwner,
  logReminder,
  runReminderJobForOwner,
} = require('./services/reminders');
const { createDatabaseBackup, listBackups } = require('./services/backup');
const { startScheduler } = require('./services/scheduler');

function createApp(db = defaultDb, { disableRateLimit = false } = {}) {
  const app = express();
  const { requireAuth, requireRole } = createAuthMiddleware(db);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Allow Vite PWA inline/manifest assets cleanly
    })
  );
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json());

  const authLimiter = disableRateLimit
    ? (_req, _res, next) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 30,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: 'Too many requests. Please try again in 15 minutes.' },
      });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'GymDesk', date: getTodayStr() });
  });

  // ==========================================
  // PUBLIC AUTH & REGISTRATION ROUTES
  // ==========================================

  // Step 1 of Registration: submit details -> send email verification OTP
  app.post('/api/auth/request-access', authLimiter, async (req, res) => {
    const { full_name, gym_name, email, mobile_number, password } = req.body || {};

    if (!full_name || !gym_name || !email || !mobile_number || !password) {
      return res.status(400).json({ error: 'All fields are required.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!isValidPhone10(mobile_number)) {
      return res.status(400).json({ error: 'Mobile number must be exactly 10 digits (numbers only).' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = mobile_number.trim();

    const existingEmail = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
    if (existingEmail && existingEmail.status !== 'UNVERIFIED') {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const existingPhone = db.prepare('SELECT * FROM users WHERE mobile_number = ?').get(cleanPhone);
    if (existingPhone && (!existingEmail || existingPhone.id !== existingEmail.id)) {
      return res.status(409).json({ error: 'An account with this mobile number already exists.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    let userId;

    if (existingEmail && existingEmail.status === 'UNVERIFIED') {
      db.prepare(
        `UPDATE users
         SET full_name = ?, gym_name = ?, mobile_number = ?, password_hash = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(full_name.trim(), gym_name.trim(), cleanPhone, passwordHash, existingEmail.id);
      userId = existingEmail.id;
    } else {
      const info = db
        .prepare(
          `INSERT INTO users (role, full_name, gym_name, email, mobile_number, password_hash, email_verified, status)
           VALUES ('OWNER', ?, ?, ?, ?, ?, 0, 'UNVERIFIED')`
        )
        .run(full_name.trim(), gym_name.trim(), cleanEmail, cleanPhone, passwordHash);
      userId = info.lastInsertRowid;
    }

    const otpRes = createOtp(db, userId, 'register_verify');
    if (!otpRes.ok) {
      return res.status(otpRes.status).json({ error: otpRes.error });
    }

    try {
      await sendEmail({
        to: cleanEmail,
        subject: 'GymDesk — Verify Your Email Address',
        text: `Your GymDesk email verification OTP is: ${otpRes.code}. It expires in 5 minutes.`,
        html: `<p>Your GymDesk email verification OTP is: <strong style="font-size:20px;">${otpRes.code}</strong></p><p>It expires in 5 minutes.</p>`,
      });
    } catch (err) {
      return res.status(500).json({ error: `Could not send OTP email: ${err.message}` });
    }

    res.status(201).json({
      ok: true,
      user_id: userId,
      message: 'Verification OTP sent to your email. Please enter it to complete your request.',
    });
  });

  // Step 2 of Registration: verify email OTP -> mark PENDING & notify Super Admin
  app.post('/api/auth/verify-registration-otp', authLimiter, async (req, res) => {
    const { email, otp } = req.body || {};
    if (!email || !otp) {
      return res.status(400).json({ error: 'Email and OTP are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = db.prepare("SELECT * FROM users WHERE email = ? AND role = 'OWNER'").get(cleanEmail);
    if (!user) {
      return res.status(404).json({ error: 'Registration request not found.' });
    }
    if (user.status !== 'UNVERIFIED') {
      return res.status(400).json({ error: 'Email is already verified.' });
    }

    const check = verifyOtp(db, user.id, 'register_verify', otp);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }

    db.prepare(
      "UPDATE users SET email_verified = 1, status = 'PENDING', updated_at = datetime('now') WHERE id = ?"
    ).run(user.id);

    const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    await notifySuperAdminNewRequest(db, updatedUser);

    res.json({
      ok: true,
      status: 'PENDING',
      message: 'Your request has been sent. You will get an email after approval.',
    });
  });

  // Login Step 1: verify email + password -> send 6-digit login OTP
  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
    if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.status === 'UNVERIFIED') {
      return res.status(403).json({ error: 'Please verify your email address first.' });
    }
    if (user.status === 'PENDING') {
      return res.status(403).json({
        error: 'Your account is pending approval from the app administrator.',
      });
    }
    if (user.status === 'REJECTED') {
      return res.status(403).json({
        error: 'Your access request was rejected by the administrator.',
      });
    }
    if (user.status === 'BLOCKED') {
      return res.status(403).json({
        error: 'Your account has been blocked by the administrator.',
      });
    }

    const otpRes = createOtp(db, user.id, 'login_otp');
    if (!otpRes.ok) {
      return res.status(otpRes.status).json({ error: otpRes.error });
    }

    try {
      await sendEmail({
        to: user.email,
        subject: 'GymDesk — Your Login OTP',
        text: `Your GymDesk login OTP is: ${otpRes.code}. It expires in 5 minutes.`,
        html: `<p>Your GymDesk login OTP is: <strong style="font-size:20px;">${otpRes.code}</strong></p><p>It expires in 5 minutes.</p>`,
      });
    } catch (err) {
      return res.status(500).json({ error: `Could not send login OTP email: ${err.message}` });
    }

    res.json({
      ok: true,
      otp_required: true,
      email: user.email,
      message: 'A 6-digit OTP has been sent to your registered email.',
    });
  });

  // Resend OTP (enforces 60-second cooldown)
  app.post('/api/auth/resend-otp', authLimiter, async (req, res) => {
    const { email, purpose = 'login_otp' } = req.body || {};
    if (!email || !['register_verify', 'login_otp'].includes(purpose)) {
      return res.status(400).json({ error: 'Valid email and OTP purpose are required.' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const otpRes = createOtp(db, user.id, purpose);
    if (!otpRes.ok) {
      return res.status(otpRes.status).json({ error: otpRes.error });
    }

    try {
      await sendEmail({
        to: user.email,
        subject: 'GymDesk — Your New OTP',
        text: `Your GymDesk OTP is: ${otpRes.code}. It expires in 5 minutes.`,
        html: `<p>Your GymDesk OTP is: <strong style="font-size:20px;">${otpRes.code}</strong></p><p>It expires in 5 minutes.</p>`,
      });
    } catch (err) {
      return res.status(500).json({ error: `Could not resend OTP email: ${err.message}` });
    }

    res.json({ ok: true, message: 'A new OTP has been sent to your email.' });
  });

  // Login Step 2: verify 6-digit email OTP -> issue JWT
  app.post('/api/auth/verify-login-otp', authLimiter, (req, res) => {
    const { email, otp } = req.body || {};
    if (!email || !otp) {
      return res.status(400).json({ error: 'Email and OTP are required.' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
    if (!user || user.status !== 'APPROVED') {
      return res.status(403).json({ error: 'Account is not approved for login.' });
    }

    const check = verifyOtp(db, user.id, 'login_otp', otp);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }

    const token = issueToken(user);
    res.json({
      token,
      user: {
        id: user.id,
        role: user.role,
        full_name: user.full_name,
        gym_name: user.gym_name,
        email: user.email,
      },
    });
  });

  // Single-use expiring email link handler for Super Admin Approve/Reject
  app.get('/api/admin/email-action', async (req, res) => {
    const { token } = req.query;
    const result = await processApprovalToken(db, token);
    if (!result.ok) {
      return res
        .status(result.status || 400)
        .send(`<h2>Action Failed</h2><p>${result.error}</p>`);
    }
    return res.send(
      `<h2>Success</h2><p>Owner <strong>${result.user.full_name}</strong> (${result.user.gym_name}) is now <strong>${result.user.status}</strong>. An email notification has been sent.</p>`
    );
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  // ==========================================
  // SUPER ADMIN ROUTES (manage owners only)
  // ==========================================
  app.get('/api/admin/owners', requireAuth, requireRole('SUPER_ADMIN'), (_req, res) => {
    const owners = db
      .prepare(
        `SELECT id, full_name, gym_name, email, mobile_number, email_verified, status, created_at, updated_at
         FROM users
         WHERE role = 'OWNER' AND status != 'UNVERIFIED'
         ORDER BY CASE status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END, id DESC`
      )
      .all();
    res.json(owners);
  });

  app.post('/api/admin/owners/:id/approve', requireAuth, requireRole('SUPER_ADMIN'), async (req, res) => {
    const result = await approveOwner(db, Number(req.params.id));
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    res.json({ ok: true, user: result.user });
  });

  app.post('/api/admin/owners/:id/reject', requireAuth, requireRole('SUPER_ADMIN'), async (req, res) => {
    const result = await rejectOwner(db, Number(req.params.id));
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    res.json({ ok: true, user: result.user });
  });

  app.post('/api/admin/owners/:id/block', requireAuth, requireRole('SUPER_ADMIN'), (req, res) => {
    const info = db
      .prepare("UPDATE users SET status = 'BLOCKED', updated_at = datetime('now') WHERE id = ? AND role = 'OWNER'")
      .run(Number(req.params.id));
    if (info.changes === 0) return res.status(404).json({ error: 'Owner not found' });
    res.json({ ok: true, status: 'BLOCKED' });
  });

  app.post('/api/admin/owners/:id/unblock', requireAuth, requireRole('SUPER_ADMIN'), (req, res) => {
    const info = db
      .prepare("UPDATE users SET status = 'APPROVED', updated_at = datetime('now') WHERE id = ? AND role = 'OWNER'")
      .run(Number(req.params.id));
    if (info.changes === 0) return res.status(404).json({ error: 'Owner not found' });
    res.json({ ok: true, status: 'APPROVED' });
  });

  // ==========================================
  // OWNER ROUTES (strictly isolated by owner_id)
  // ==========================================
  app.get('/api/dashboard', requireAuth, requireRole('OWNER'), (req, res) => {
    const settings = getOwnerSettingsMap(db, req.user.id);
    const summary = getDashboardSummaryData(db, req.user.id);
    res.json({
      ...summary,
      gym_name: settings.gym_name || req.user.gym_name || 'GymDesk',
      whatsapp_mode: settings.whatsapp_mode || 'click_to_send',
    });
  });

  app.get('/api/members', requireAuth, requireRole('OWNER'), (req, res) => {
    const { search = '', filter = 'all' } = req.query;
    const today = getTodayStr();
    const rows = db
      .prepare('SELECT * FROM members WHERE owner_id = ? ORDER BY end_date ASC, full_name ASC')
      .all(req.user.id);
    const q = String(search).trim().toLowerCase();

    const enriched = rows
      .map((m) => {
        const statusInfo = getMembershipStatus(m.end_date, today);
        return {
          ...m,
          days_remaining: statusInfo.daysRemaining,
          status: statusInfo.status,
          color: statusInfo.color,
        };
      })
      .filter((m) => {
        if (q) {
          const matchName = m.full_name.toLowerCase().includes(q);
          const matchPhone = m.whatsapp_number.toLowerCase().includes(q);
          const matchPlan = m.plan_name.toLowerCase().includes(q);
          if (!matchName && !matchPhone && !matchPlan) return false;
        }
        if (filter === 'active') return m.days_remaining >= 0;
        if (filter === 'expiring_soon') return m.days_remaining >= 0 && m.days_remaining <= 5;
        if (filter === 'expired') return m.days_remaining < 0;
        if (filter === 'fees_pending') return m.remaining_fee > 0;
        return true;
      });

    res.json(enriched);
  });

  app.get('/api/members/:id', requireAuth, requireRole('OWNER'), (req, res) => {
    const member = db
      .prepare('SELECT * FROM members WHERE id = ? AND owner_id = ?')
      .get(Number(req.params.id), req.user.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });

    const payments = db
      .prepare('SELECT * FROM payments WHERE member_id = ? AND owner_id = ? ORDER BY payment_date DESC, id DESC')
      .all(member.id, req.user.id);

    const statusInfo = getMembershipStatus(member.end_date);
    res.json({
      ...member,
      days_remaining: statusInfo.daysRemaining,
      status: statusInfo.status,
      color: statusInfo.color,
      payments,
    });
  });

  app.post('/api/members', requireAuth, requireRole('OWNER'), (req, res) => {
    const {
      full_name,
      whatsapp_number,
      joining_date,
      plan_name,
      duration_days,
      start_date,
      total_fee,
      amount_paid = 0,
      payment_mode = 'Cash',
      notes = '',
    } = req.body || {};

    if (!full_name || !String(full_name).trim()) {
      return res.status(400).json({ error: 'Member full name is compulsory.' });
    }
    if (!isValidPhone10(whatsapp_number)) {
      return res.status(400).json({ error: 'WhatsApp / mobile number must be exactly 10 digits (numbers only).' });
    }
    if (!plan_name || !duration_days || !start_date) {
      return res.status(400).json({ error: 'Plan, duration, and start date are required.' });
    }

    const cleanPhone = String(whatsapp_number).trim();
    const duplicate = db
      .prepare('SELECT id FROM members WHERE owner_id = ? AND whatsapp_number = ?')
      .get(req.user.id, cleanPhone);
    if (duplicate) {
      return res.status(409).json({ error: 'A member with this 10-digit number already exists in your gym.' });
    }

    const cleanJoinDate = joining_date || start_date;
    const duration = Math.max(1, Number(duration_days));
    const endDate = addDays(start_date, duration);
    const fee = Math.max(0, Number(total_fee || 0));
    const paid = Math.max(0, Number(amount_paid || 0));

    const tx = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO members (
            owner_id, full_name, whatsapp_number, joining_date, plan_name, duration_days,
            start_date, end_date, total_fee, amount_paid, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user.id,
          full_name.trim(),
          cleanPhone,
          cleanJoinDate,
          plan_name,
          duration,
          start_date,
          endDate,
          fee,
          paid,
          notes
        );

      if (paid > 0) {
        db.prepare(
          `INSERT INTO payments (owner_id, member_id, payment_date, amount, mode, notes)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(req.user.id, info.lastInsertRowid, cleanJoinDate, paid, payment_mode, `Initial payment (${plan_name})`);
      }
      return info.lastInsertRowid;
    });

    const memberId = tx();
    const created = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
    const statusInfo = getMembershipStatus(created.end_date);
    res.status(201).json({
      ...created,
      days_remaining: statusInfo.daysRemaining,
      status: statusInfo.status,
      color: statusInfo.color,
    });
  });

  app.put('/api/members/:id', requireAuth, requireRole('OWNER'), (req, res) => {
    const existing = db
      .prepare('SELECT * FROM members WHERE id = ? AND owner_id = ?')
      .get(Number(req.params.id), req.user.id);
    if (!existing) return res.status(404).json({ error: 'Member not found' });

    const {
      full_name = existing.full_name,
      whatsapp_number = existing.whatsapp_number,
      joining_date = existing.joining_date,
      plan_name = existing.plan_name,
      duration_days = existing.duration_days,
      start_date = existing.start_date,
      total_fee = existing.total_fee,
      notes = existing.notes,
    } = req.body || {};

    if (!String(full_name).trim()) {
      return res.status(400).json({ error: 'Member full name is compulsory.' });
    }
    if (!isValidPhone10(whatsapp_number)) {
      return res.status(400).json({ error: 'WhatsApp / mobile number must be exactly 10 digits (numbers only).' });
    }

    const cleanPhone = String(whatsapp_number).trim();
    const duplicate = db
      .prepare('SELECT id FROM members WHERE owner_id = ? AND whatsapp_number = ? AND id != ?')
      .get(req.user.id, cleanPhone, existing.id);
    if (duplicate) {
      return res.status(409).json({ error: 'Another member in your gym already uses this 10-digit number.' });
    }

    const duration = Math.max(1, Number(duration_days));
    const endDate = addDays(start_date, duration);

    db.prepare(
      `UPDATE members
       SET full_name = ?, whatsapp_number = ?, joining_date = ?, plan_name = ?,
           duration_days = ?, start_date = ?, end_date = ?, total_fee = ?, notes = ?,
           updated_at = datetime('now')
       WHERE id = ? AND owner_id = ?`
    ).run(
      full_name.trim(),
      cleanPhone,
      joining_date,
      plan_name,
      duration,
      start_date,
      endDate,
      Math.max(0, Number(total_fee)),
      notes,
      existing.id,
      req.user.id
    );

    const updated = db.prepare('SELECT * FROM members WHERE id = ?').get(existing.id);
    const statusInfo = getMembershipStatus(updated.end_date);
    res.json({
      ...updated,
      days_remaining: statusInfo.daysRemaining,
      status: statusInfo.status,
      color: statusInfo.color,
    });
  });

  app.delete('/api/members/:id', requireAuth, requireRole('OWNER'), (req, res) => {
    const info = db
      .prepare('DELETE FROM members WHERE id = ? AND owner_id = ?')
      .run(Number(req.params.id), req.user.id);
    if (info.changes === 0) return res.status(404).json({ error: 'Member not found' });
    res.json({ ok: true });
  });

  app.post('/api/members/:id/payments', requireAuth, requireRole('OWNER'), (req, res) => {
    const member = db
      .prepare('SELECT * FROM members WHERE id = ? AND owner_id = ?')
      .get(Number(req.params.id), req.user.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });

    const { payment_date = getTodayStr(), amount, mode = 'Cash', notes = '' } = req.body || {};
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      return res.status(400).json({ error: 'Payment amount must be greater than 0' });
    }
    if (!['Cash', 'UPI', 'Card'].includes(mode)) {
      return res.status(400).json({ error: 'Invalid payment mode' });
    }

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO payments (owner_id, member_id, payment_date, amount, mode, notes)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(req.user.id, member.id, payment_date, numericAmount, mode, notes);

      db.prepare(
        `UPDATE members
         SET amount_paid = amount_paid + ?, updated_at = datetime('now')
         WHERE id = ? AND owner_id = ?`
      ).run(numericAmount, member.id, req.user.id);
    });

    tx();

    const updated = db.prepare('SELECT * FROM members WHERE id = ?').get(member.id);
    const payments = db
      .prepare('SELECT * FROM payments WHERE member_id = ? AND owner_id = ? ORDER BY payment_date DESC, id DESC')
      .all(member.id, req.user.id);
    const statusInfo = getMembershipStatus(updated.end_date);

    res.status(201).json({
      ...updated,
      days_remaining: statusInfo.daysRemaining,
      status: statusInfo.status,
      color: statusInfo.color,
      payments,
    });
  });

  app.post('/api/members/:id/renew', requireAuth, requireRole('OWNER'), (req, res) => {
    const member = db
      .prepare('SELECT * FROM members WHERE id = ? AND owner_id = ?')
      .get(Number(req.params.id), req.user.id);
    if (!member) return res.status(404).json({ error: 'Member not found' });

    const {
      plan_name,
      duration_days,
      start_date = getTodayStr(),
      new_fee,
      payment_amount = 0,
      payment_mode = 'Cash',
      notes = '',
    } = req.body || {};

    if (!plan_name || !duration_days || new_fee == null) {
      return res.status(400).json({ error: 'Plan name, duration, and fee are required for renewal' });
    }

    const duration = Math.max(1, Number(duration_days));
    const endDate = addDays(start_date, duration);
    const addedFee = Math.max(0, Number(new_fee));
    const paidNow = Math.max(0, Number(payment_amount || 0));

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE members
         SET plan_name = ?, duration_days = ?, start_date = ?, end_date = ?,
             total_fee = total_fee + ?, amount_paid = amount_paid + ?,
             updated_at = datetime('now')
         WHERE id = ? AND owner_id = ?`
      ).run(plan_name, duration, start_date, endDate, addedFee, paidNow, member.id, req.user.id);

      if (paidNow > 0) {
        db.prepare(
          `INSERT INTO payments (owner_id, member_id, payment_date, amount, mode, notes)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(req.user.id, member.id, start_date, paidNow, payment_mode, notes || `Renewal (${plan_name})`);
      }
    });

    tx();

    const updated = db.prepare('SELECT * FROM members WHERE id = ?').get(member.id);
    const payments = db
      .prepare('SELECT * FROM payments WHERE member_id = ? AND owner_id = ? ORDER BY payment_date DESC, id DESC')
      .all(member.id, req.user.id);
    const statusInfo = getMembershipStatus(updated.end_date);

    res.json({
      ...updated,
      days_remaining: statusInfo.daysRemaining,
      status: statusInfo.status,
      color: statusInfo.color,
      payments,
    });
  });

  app.get('/api/payments', requireAuth, requireRole('OWNER'), (req, res) => {
    const rows = db
      .prepare(
        `SELECT p.*, m.full_name, m.whatsapp_number
         FROM payments p
         JOIN members m ON p.member_id = m.id
         WHERE p.owner_id = ?
         ORDER BY p.payment_date DESC, p.id DESC`
      )
      .all(req.user.id);
    res.json(rows);
  });

  // Reminders (Owner-only)
  app.get('/api/reminders/today', requireAuth, requireRole('OWNER'), (req, res) => {
    const today = getTodayStr();
    const settings = getOwnerSettingsMap(db, req.user.id);
    const { memberReminders, ownerCombinedReminder } = getDueRemindersForOwner(
      db,
      req.user.id,
      today
    );
    const recentLogs = db
      .prepare(
        `SELECT rl.*, m.full_name
         FROM reminder_logs rl
         LEFT JOIN members m ON rl.member_id = m.id
         WHERE rl.owner_id = ?
         ORDER BY rl.id DESC
         LIMIT 50`
      )
      .all(req.user.id);

    res.json({
      date: today,
      whatsapp_mode: settings.whatsapp_mode || 'click_to_send',
      reminders: memberReminders,
      owner_combined_reminder: ownerCombinedReminder,
      logs: recentLogs,
    });
  });

  app.post('/api/reminders/mark-sent', requireAuth, requireRole('OWNER'), (req, res) => {
    const { member_id = null, recipient_type = 'member', reminder_type, message } = req.body || {};
    if (!reminder_type || !message) {
      return res.status(400).json({ error: 'reminder_type and message are required' });
    }
    const today = getTodayStr();
    logReminder(db, {
      ownerId: req.user.id,
      memberId: member_id,
      recipientType: recipient_type,
      reminderType: reminder_type,
      sentDate: today,
      status: 'sent',
      mode: 'click_to_send',
      message,
    });
    res.json({ ok: true });
  });

  app.post('/api/reminders/run-now', requireAuth, requireRole('OWNER'), async (req, res) => {
    const result = await runReminderJobForOwner(db, req.user.id);
    res.json(result);
  });

  // Settings (Owner-only)
  app.get('/api/settings', requireAuth, requireRole('OWNER'), (req, res) => {
    initOwnerSettings(db, req.user.id, req.user.gym_name, req.user.mobile_number);
    const settings = getOwnerSettingsMap(db, req.user.id);
    res.json({
      ...settings,
      plans: JSON.parse(settings.plans || '[]'),
      cloud_api_configured: Boolean(
        process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
      ),
    });
  });

  app.put('/api/settings', requireAuth, requireRole('OWNER'), (req, res) => {
    const payload = req.body || {};
    if (payload.owner_whatsapp && !isValidPhone10(payload.owner_whatsapp)) {
      return res.status(400).json({ error: 'Owner WhatsApp number must be exactly 10 digits.' });
    }

    const upsert = db.prepare(
      'INSERT INTO settings (owner_id, key, value) VALUES (?, ?, ?) ON CONFLICT(owner_id, key) DO UPDATE SET value = excluded.value'
    );

    const tx = db.transaction(() => {
      for (const [key, val] of Object.entries(payload)) {
        if (key === 'cloud_api_configured') continue;
        const serialized = key === 'plans' && typeof val !== 'string' ? JSON.stringify(val) : String(val);
        upsert.run(req.user.id, key, serialized);
      }
    });

    tx();
    const updated = getOwnerSettingsMap(db, req.user.id);
    res.json({
      ...updated,
      plans: JSON.parse(updated.plans || '[]'),
      cloud_api_configured: Boolean(
        process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
      ),
    });
  });

  // Backups
  app.get('/api/backups', requireAuth, (_req, res) => {
    res.json(listBackups());
  });

  app.post('/api/backups', requireAuth, async (_req, res) => {
    const result = await createDatabaseBackup(db);
    res.status(201).json(result);
  });

  // CSV Exports (Owner-only, scoped by owner_id)
  function escapeCsv(val) {
    const str = String(val == null ? '' : val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replaceAll('"', '""')}"`;
    }
    return str;
  }

  app.get('/api/export/members', requireAuth, requireRole('OWNER'), (req, res) => {
    const today = getTodayStr();
    const rows = db
      .prepare('SELECT * FROM members WHERE owner_id = ? ORDER BY full_name ASC')
      .all(req.user.id);
    const headers = [
      'ID',
      'Full Name',
      'WhatsApp Number',
      'Joining Date',
      'Plan',
      'Duration (Days)',
      'Start Date',
      'End Date',
      'Days Remaining',
      'Status',
      'Total Fee',
      'Amount Paid',
      'Remaining Fee',
      'Notes',
    ];

    const lines = [headers.join(',')];
    for (const m of rows) {
      const statusInfo = getMembershipStatus(m.end_date, today);
      lines.push(
        [
          m.id,
          m.full_name,
          m.whatsapp_number,
          m.joining_date,
          m.plan_name,
          m.duration_days,
          m.start_date,
          m.end_date,
          statusInfo.daysRemaining,
          statusInfo.status,
          m.total_fee,
          m.amount_paid,
          m.remaining_fee,
          m.notes,
        ]
          .map(escapeCsv)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gymdesk-members-${today}.csv"`);
    res.send('\uFEFF' + lines.join('\r\n'));
  });

  app.get('/api/export/payments', requireAuth, requireRole('OWNER'), (req, res) => {
    const today = getTodayStr();
    const rows = db
      .prepare(
        `SELECT p.*, m.full_name, m.whatsapp_number
         FROM payments p
         JOIN members m ON p.member_id = m.id
         WHERE p.owner_id = ?
         ORDER BY p.payment_date DESC, p.id DESC`
      )
      .all(req.user.id);

    const headers = ['Payment ID', 'Date', 'Member Name', 'WhatsApp Number', 'Amount', 'Mode', 'Notes'];
    const lines = [headers.join(',')];
    for (const p of rows) {
      lines.push(
        [p.id, p.payment_date, p.full_name, p.whatsapp_number, p.amount, p.mode, p.notes]
          .map(escapeCsv)
          .join(',')
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="gymdesk-payments-${today}.csv"`);
    res.send('\uFEFF' + lines.join('\r\n'));
  });

  // Serve built frontend in production if present (supports both repo-root and server-root deployments)
  const clientDist = path.join(__dirname, '..', 'client', 'dist');
  const serverPublic = path.join(__dirname, 'public');
  const staticDir = fs.existsSync(clientDist) ? clientDist : fs.existsSync(serverPublic) ? serverPublic : null;

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(staticDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.json({
        ok: true,
        app: 'GymDesk API',
        message: 'API is running. To serve the React frontend on Vercel, set Root Directory to empty (repo root).',
      });
    });
  }

  return app;
}

if (require.main === module) {
  const PORT = process.env.PORT || 5000;
  const app = createApp(defaultDb);
  startScheduler(defaultDb);
  app.listen(PORT, () => {
    console.log(`GymDesk server running at http://localhost:${PORT}`);
  });
}

const serverlessApp = createApp(defaultDb);
serverlessApp.createApp = createApp;
module.exports = serverlessApp;
