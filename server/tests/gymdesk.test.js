const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');

const { initDatabase, ensureSuperAdmin, initOwnerSettings } = require('../db');
const { createApp } = require('../index');
const { setCustomMailer } = require('../services/email');
const { createOtp, verifyOtp, OTP_EXPIRY_MS } = require('../services/otp');
const { addDays, getDaysRemaining, getMembershipStatus } = require('../utils/dates');
const { runReminderJobForOwner } = require('../services/reminders');

async function startTestServer(db) {
  const app = createApp(db, { disableRateLimit: true });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return { server, baseUrl };
}

async function jsonReq(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

function createApprovedOwner(db, { name, gym, email, phone, password = 'Password123!' }) {
  const hash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare(
      `INSERT INTO users (role, full_name, gym_name, email, mobile_number, password_hash, email_verified, status)
       VALUES ('OWNER', ?, ?, ?, ?, ?, 1, 'APPROVED')`
    )
    .run(name, gym, email, phone, hash);
  const ownerId = info.lastInsertRowid;
  initOwnerSettings(db, ownerId, gym, phone);
  return ownerId;
}

async function loginWithOtp(baseUrl, sentEmails, email, password) {
  sentEmails.length = 0;
  const step1 = await jsonReq(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(step1.status, 200);
  const otpMail = sentEmails.find((m) => m.to === email);
  assert.ok(otpMail, 'Login OTP email should be sent');
  const match = /\b(\d{6})\b/.exec(otpMail.text);
  assert.ok(match, 'OTP should be 6 digits');

  const step2 = await jsonReq(baseUrl, '/api/auth/verify-login-otp', {
    method: 'POST',
    body: { email, otp: match[1] },
  });
  assert.equal(step2.status, 200);
  return step2.data.token;
}

test('(a)(b)(c)(e) Registration 10-digit validation, pending login block, approval email, and OTP login', async () => {
  const db = initDatabase(':memory:');
  ensureSuperAdmin(db);
  const sentEmails = [];
  setCustomMailer(async (msg) => {
    sentEmails.push(msg);
    return { ok: true };
  });

  const { server, baseUrl } = await startTestServer(db);
  try {
    // (a) Reject wrong mobile numbers on registration
    for (const badPhone of ['123456789', '12345678901', '+919876543210', '98765abc10']) {
      const badRes = await jsonReq(baseUrl, '/api/auth/request-access', {
        method: 'POST',
        body: {
          full_name: 'Test Owner',
          gym_name: 'Test Gym',
          email: 'badphone@test.com',
          mobile_number: badPhone,
          password: 'Password123!',
        },
      });
      assert.equal(badRes.status, 400, `Expected 400 for phone "${badPhone}"`);
    }

    // Valid registration
    const regRes = await jsonReq(baseUrl, '/api/auth/request-access', {
      method: 'POST',
      body: {
        full_name: 'Suresh Verma',
        gym_name: 'Titan Gym',
        email: 'suresh@titan.in',
        mobile_number: '9811122233',
        password: 'Password123!',
      },
    });
    assert.equal(regRes.status, 201);

    const regOtpMail = sentEmails.find((m) => m.to === 'suresh@titan.in');
    const regOtp = /\b(\d{6})\b/.exec(regOtpMail.text)[1];

    sentEmails.length = 0;
    const verifyReg = await jsonReq(baseUrl, '/api/auth/verify-registration-otp', {
      method: 'POST',
      body: { email: 'suresh@titan.in', otp: regOtp },
    });
    assert.equal(verifyReg.status, 200);
    assert.equal(verifyReg.data.status, 'PENDING');

    // (b) Pending user cannot log in
    const pendingLogin = await jsonReq(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'suresh@titan.in', password: 'Password123!' },
    });
    assert.equal(pendingLogin.status, 403);
    assert.match(pendingLogin.data.error, /pending approval/i);

    // Super admin received email with approve link
    const adminMail = sentEmails.find((m) => m.subject.includes('New registration request'));
    assert.ok(adminMail, 'Super admin should receive registration request email');
    const approveMatch = /Approve:\s*(http[^\s]+)/.exec(adminMail.text);
    assert.ok(approveMatch, 'Approval link should be in email');
    const approvePath = new URL(approveMatch[1]).pathname + new URL(approveMatch[1]).search;

    // (e) Approval triggers "you are registered" email
    sentEmails.length = 0;
    const approveRes = await jsonReq(baseUrl, approvePath);
    assert.equal(approveRes.status, 200);
    const welcomeMail = sentEmails.find((m) => m.to === 'suresh@titan.in');
    assert.ok(welcomeMail, 'Owner should receive approval email');
    assert.match(
      welcomeMail.text,
      /Hello Suresh Verma, you are now registered on GymDesk for Titan Gym\. You can log in with your email now\./
    );

    // (c) Login fails without correct email OTP, succeeds with correct OTP
    sentEmails.length = 0;
    const loginStep1 = await jsonReq(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'suresh@titan.in', password: 'Password123!' },
    });
    assert.equal(loginStep1.status, 200);

    const wrongOtpRes = await jsonReq(baseUrl, '/api/auth/verify-login-otp', {
      method: 'POST',
      body: { email: 'suresh@titan.in', otp: '000000' },
    });
    assert.equal(wrongOtpRes.status, 400);

    const loginOtpMail = sentEmails.find((m) => m.to === 'suresh@titan.in');
    const loginOtp = /\b(\d{6})\b/.exec(loginOtpMail.text)[1];
    const goodOtpRes = await jsonReq(baseUrl, '/api/auth/verify-login-otp', {
      method: 'POST',
      body: { email: 'suresh@titan.in', otp: loginOtp },
    });
    assert.equal(goodOtpRes.status, 200);
    assert.ok(goodOtpRes.data.token);

    // (a) Also verify 10-digit phone validation when adding a member
    const badMember = await jsonReq(baseUrl, '/api/members', {
      method: 'POST',
      token: goodOtpRes.data.token,
      body: {
        full_name: 'Member One',
        whatsapp_number: '98765',
        plan_name: 'Monthly',
        duration_days: 30,
        start_date: '2026-12-15',
        total_fee: 1000,
      },
    });
    assert.equal(badMember.status, 400);
    assert.match(badMember.data.error, /10 digits/);
  } finally {
    setCustomMailer(null);
    server.close();
    db.close();
  }
});

test('(d) OTP expiry (5 min) and attempt limit (3 wrong attempts -> 15 min lock)', () => {
  const db = initDatabase(':memory:');
  const ownerId = createApprovedOwner(db, {
    name: 'OTP Tester',
    gym: 'OTP Gym',
    email: 'otp@gym.in',
    phone: '9800000011',
  });

  const t0 = Date.UTC(2026, 11, 15, 10, 0, 0);
  const created = createOtp(db, ownerId, 'login_otp', t0);
  assert.equal(created.ok, true);

  // Expiry check: 5 minutes + 1 second later
  const expiredCheck = verifyOtp(db, ownerId, 'login_otp', created.code, t0 + OTP_EXPIRY_MS + 1000);
  assert.equal(expiredCheck.ok, false);
  assert.match(expiredCheck.error, /expired/i);

  // Create fresh OTP after cooldown (>60s)
  const t1 = t0 + 70 * 1000;
  const fresh = createOtp(db, ownerId, 'login_otp', t1);
  assert.equal(fresh.ok, true);

  // 3 wrong attempts -> 15-minute lock
  assert.equal(verifyOtp(db, ownerId, 'login_otp', '000001', t1 + 1000).status, 400);
  assert.equal(verifyOtp(db, ownerId, 'login_otp', '000002', t1 + 2000).status, 400);
  const third = verifyOtp(db, ownerId, 'login_otp', '000003', t1 + 3000);
  assert.equal(third.status, 429);
  assert.match(third.error, /15 minutes/i);

  // Even the correct code is blocked while locked
  const lockedCheck = verifyOtp(db, ownerId, 'login_otp', fresh.code, t1 + 60000);
  assert.equal(lockedCheck.status, 429);

  db.close();
});

test('(f) Multi-owner data isolation & Super Admin privacy enforcement', async () => {
  const db = initDatabase(':memory:');
  ensureSuperAdmin(db);
  const sentEmails = [];
  setCustomMailer(async (msg) => {
    sentEmails.push(msg);
    return { ok: true };
  });

  createApprovedOwner(db, {
    name: 'Owner A',
    gym: 'Gym A',
    email: 'ownera@gym.in',
    phone: '9800000021',
  });
  createApprovedOwner(db, {
    name: 'Owner B',
    gym: 'Gym B',
    email: 'ownerb@gym.in',
    phone: '9800000022',
  });

  const { server, baseUrl } = await startTestServer(db);
  try {
    const tokenA = await loginWithOtp(baseUrl, sentEmails, 'ownera@gym.in', 'Password123!');
    const tokenB = await loginWithOtp(baseUrl, sentEmails, 'ownerb@gym.in', 'Password123!');
    const tokenAdmin = await loginWithOtp(
      baseUrl,
      sentEmails,
      'superadmin@gymdesk.local',
      'SuperAdmin@123'
    );

    // Owner A adds a member
    const createRes = await jsonReq(baseUrl, '/api/members', {
      method: 'POST',
      token: tokenA,
      body: {
        full_name: 'Secret Member A',
        whatsapp_number: '9911223344',
        plan_name: 'Monthly',
        duration_days: 30,
        start_date: '2026-12-15',
        total_fee: 1000,
      },
    });
    assert.equal(createRes.status, 201);
    const memberId = createRes.data.id;

    // Owner B cannot list, view, edit, or delete Owner A's member
    const listB = await jsonReq(baseUrl, '/api/members', { token: tokenB });
    assert.equal(listB.status, 200);
    assert.equal(listB.data.length, 0);

    const viewB = await jsonReq(baseUrl, `/api/members/${memberId}`, { token: tokenB });
    assert.equal(viewB.status, 404);

    const delB = await jsonReq(baseUrl, `/api/members/${memberId}`, {
      method: 'DELETE',
      token: tokenB,
    });
    assert.equal(delB.status, 404);

    // Super Admin cannot access owner member data
    const adminMembers = await jsonReq(baseUrl, '/api/members', { token: tokenAdmin });
    assert.equal(adminMembers.status, 403);
  } finally {
    setCustomMailer(null);
    server.close();
    db.close();
  }
});

test('(g) Date calculations and reminder job (combined owner message + NO message when nobody expiring)', async () => {
  assert.equal(addDays('2026-12-15', 2), '2026-12-17');
  assert.equal(getDaysRemaining('2026-12-17', '2026-12-15'), 2);
  assert.equal(getMembershipStatus('2026-12-25', '2026-12-15').color, 'green');
  assert.equal(getMembershipStatus('2026-12-17', '2026-12-15').color, 'orange');
  assert.equal(getMembershipStatus('2026-12-10', '2026-12-15').color, 'red');

  const db = initDatabase(':memory:');
  const ownerId = createApprovedOwner(db, {
    name: 'Reminder Owner',
    gym: 'Pulse Gym',
    email: 'rem@gym.in',
    phone: '9800000033',
  });
  db.prepare("UPDATE settings SET value = 'cloud_api' WHERE owner_id = ? AND key = 'whatsapp_mode'").run(
    ownerId
  );

  const insertMember = db.prepare(`
    INSERT INTO members (
      owner_id, full_name, whatsapp_number, joining_date, plan_name, duration_days,
      start_date, end_date, total_fee, amount_paid
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const refNoExpiry = '2026-12-01';
  // Only active >5d and expired members on 2026-12-01 (nobody ends in 2 days or today)
  insertMember.run(ownerId, 'Aarav TwoDays', '9800000101', '2026-11-17', 'Monthly', 30, '2026-11-17', '2026-12-17', 1000, 1000);
  insertMember.run(ownerId, 'Rohan Today', '9800000102', '2026-11-15', 'Monthly', 30, '2026-11-15', '2026-12-15', 1000, 500);
  insertMember.run(ownerId, 'Vikram Expired', '9800000103', '2026-10-01', 'Monthly', 30, '2026-10-01', '2026-10-31', 1000, 1000);

  const sent = [];
  const mockSend = async ({ to, message }) => {
    sent.push({ to, message });
    return { ok: true, status: 'sent' };
  };

  // On 2026-12-01: nobody expiring -> NOTHING sent to members or owner!
  const emptyRun = await runReminderJobForOwner(db, ownerId, {
    referenceDate: refNoExpiry,
    sendFn: mockSend,
  });
  assert.equal(emptyRun.member_sent_count, 0);
  assert.equal(emptyRun.owner_sent, false);
  assert.equal(sent.length, 0);

  // On 2026-12-15: Aarav ends in 2 days, Rohan ends today -> 2 member msgs + 1 combined owner msg
  const activeRun = await runReminderJobForOwner(db, ownerId, {
    referenceDate: '2026-12-15',
    sendFn: mockSend,
  });
  assert.equal(activeRun.member_sent_count, 2);
  assert.equal(activeRun.owner_sent, true);
  assert.equal(sent.length, 3);
  const ownerMsg = sent.find((s) => s.to === '9800000033');
  assert.ok(ownerMsg);
  assert.match(ownerMsg.message, /Aarav TwoDays/);
  assert.match(ownerMsg.message, /Rohan Today/);

  // Re-running on same date sends 0 duplicates
  const dupRun = await runReminderJobForOwner(db, ownerId, {
    referenceDate: '2026-12-15',
    sendFn: mockSend,
  });
  assert.equal(dupRun.member_sent_count, 0);
  assert.equal(dupRun.owner_sent, false);
  assert.equal(sent.length, 3);

  db.close();
});
