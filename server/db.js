const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const { getTodayStr, addDays } = require('./utils/dates');

const DATA_DIR = process.env.VERCEL ? '/tmp' : path.join(__dirname, 'data');
const DB_PATH = process.env.GYMDESK_DB_PATH || path.join(DATA_DIR, 'gymdesk.db');

if (!fs.existsSync(path.dirname(DB_PATH))) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
}

const DEFAULT_PLANS = [
  { id: 'Monthly', name: 'Monthly', days: 30, price: 1000 },
  { id: 'Quarterly', name: 'Quarterly', days: 90, price: 2700 },
  { id: 'Half-Yearly', name: 'Half-Yearly', days: 180, price: 5000 },
  { id: 'Yearly', name: 'Yearly', days: 365, price: 9000 },
];

function getDefaultOwnerSettings(gymName = 'My Gym', ownerWhatsapp = '9876543210') {
  return {
    gym_name: gymName,
    owner_whatsapp: ownerWhatsapp,
    reminder_time: '09:00',
    reminder_days_before: '2',
    whatsapp_mode: 'click_to_send',
    theme: 'light',
    plans: JSON.stringify(DEFAULT_PLANS),
    template_member_before_expiry:
      'Hello {name}, your gym membership will end on {end_date} (in {days} days). Please renew to continue without a break. Pending fee: ₹{remaining}. - {gym_name}',
    template_owner_before_expiry:
      "Reminder: {name}'s membership ends in {days} days on {end_date}. Pending fee: ₹{remaining}. Member number: {phone}.",
    template_member_expiry_day:
      'Hello {name}, your gym membership ends today ({end_date}). Please renew to continue. - {gym_name}',
    template_owner_expiry_day:
      "{name}'s membership ends today. Member number: {phone}. Pending fee: ₹{remaining}.",
  };
}

function initOwnerSettings(db, ownerId, gymName, ownerWhatsapp) {
  const defaults = getDefaultOwnerSettings(gymName, ownerWhatsapp);
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO settings (owner_id, key, value) VALUES (?, ?, ?)'
  );
  for (const [key, value] of Object.entries(defaults)) {
    stmt.run(ownerId, key, value);
  }
}

function initDatabase(dbPath = DB_PATH) {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // If migrating from legacy v1 schema (members without owner_id), reset tables cleanly
  const membersTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='members'")
    .get();
  if (membersTable) {
    const cols = db.prepare('PRAGMA table_info(members)').all();
    const hasOwnerId = cols.some((c) => c.name === 'owner_id');
    if (!hasOwnerId) {
      db.exec(`
        DROP TABLE IF EXISTS reminder_logs;
        DROP TABLE IF EXISTS payments;
        DROP TABLE IF EXISTS members;
        DROP TABLE IF EXISTS settings;
      `);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'OWNER')),
      full_name TEXT NOT NULL,
      gym_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL UNIQUE,
      mobile_number TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('UNVERIFIED', 'PENDING', 'APPROVED', 'REJECTED', 'BLOCKED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('register_verify', 'login_otp')),
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS approval_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('approve', 'reject')),
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      full_name TEXT NOT NULL,
      whatsapp_number TEXT NOT NULL,
      joining_date TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      duration_days INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      total_fee REAL NOT NULL DEFAULT 0,
      amount_paid REAL NOT NULL DEFAULT 0,
      remaining_fee REAL GENERATED ALWAYS AS (MAX(0, total_fee - amount_paid)) VIRTUAL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(owner_id, whatsapp_number),
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      member_id INTEGER NOT NULL,
      payment_date TEXT NOT NULL,
      amount REAL NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('Cash', 'UPI', 'Card')),
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      owner_id INTEGER NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (owner_id, key),
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reminder_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      member_id INTEGER,
      recipient_type TEXT NOT NULL CHECK (recipient_type IN ('member', 'owner')),
      reminder_type TEXT NOT NULL,
      sent_date TEXT NOT NULL,
      status TEXT NOT NULL,
      mode TEXT NOT NULL,
      message TEXT NOT NULL,
      error_message TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(owner_id, member_id, recipient_type, reminder_type, sent_date),
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_owner_combined_reminder_unique
      ON reminder_logs(owner_id, recipient_type, reminder_type, sent_date)
      WHERE member_id IS NULL;
  `);

  return db;
}

function ensureSuperAdmin(db) {
  const email = (process.env.SUPER_ADMIN_EMAIL || 'superadmin@gymdesk.local').trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD || 'SuperAdmin@123';
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return existing.id;

  const hash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare(
      `INSERT INTO users (role, full_name, gym_name, email, mobile_number, password_hash, email_verified, status)
       VALUES ('SUPER_ADMIN', 'Super Admin', 'GymDesk Platform', ?, '9999999999', ?, 1, 'APPROVED')`
    )
    .run(email, hash);
  return info.lastInsertRowid;
}

function seedSampleData(db) {
  ensureSuperAdmin(db);

  const existingOwner = db
    .prepare("SELECT id FROM users WHERE role = 'OWNER' AND email = 'owner@ironpulse.in'")
    .get();
  if (existingOwner) return false;

  const ownerCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'OWNER'").get().c;
  if (ownerCount > 0) return false;

  const ownerHash = bcrypt.hashSync('Owner@123', 10);
  const ownerInfo = db
    .prepare(
      `INSERT INTO users (role, full_name, gym_name, email, mobile_number, password_hash, email_verified, status)
       VALUES ('OWNER', 'Rajesh Kumar', 'IronPulse Fitness', 'owner@ironpulse.in', '9876543210', ?, 1, 'APPROVED')`
    )
    .run(ownerHash);

  const ownerId = ownerInfo.lastInsertRowid;
  initOwnerSettings(db, ownerId, 'IronPulse Fitness', '9876543210');

  const today = getTodayStr();
  const insertMember = db.prepare(`
    INSERT INTO members (
      owner_id, full_name, whatsapp_number, joining_date, plan_name, duration_days,
      start_date, end_date, total_fee, amount_paid, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertPayment = db.prepare(`
    INSERT INTO payments (owner_id, member_id, payment_date, amount, mode, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const sampleMembers = [
    {
      full_name: 'Aarav Sharma',
      whatsapp_number: '9876543201',
      joining_date: addDays(today, -28),
      plan_name: 'Monthly',
      duration_days: 30,
      start_date: addDays(today, -28),
      end_date: addDays(today, 2), // Case A: ends in 2 days
      total_fee: 1000,
      amount_paid: 1000,
      notes: 'Morning batch 6 AM',
      payments: [{ date: addDays(today, -28), amount: 1000, mode: 'UPI', notes: 'Monthly fee' }],
    },
    {
      full_name: 'Priya Patel',
      whatsapp_number: '9876543202',
      joining_date: addDays(today, -88),
      plan_name: 'Quarterly',
      duration_days: 90,
      start_date: addDays(today, -88),
      end_date: addDays(today, 2), // Case A: ends in 2 days + pending fee
      total_fee: 2700,
      amount_paid: 2000,
      notes: 'Cardio + Weight training',
      payments: [{ date: addDays(today, -88), amount: 2000, mode: 'Cash', notes: 'Part payment' }],
    },
    {
      full_name: 'Rohan Verma',
      whatsapp_number: '9876543203',
      joining_date: addDays(today, -30),
      plan_name: 'Monthly',
      duration_days: 30,
      start_date: addDays(today, -30),
      end_date: today, // Case B: ends today
      total_fee: 1000,
      amount_paid: 1000,
      notes: 'Evening batch',
      payments: [{ date: addDays(today, -30), amount: 1000, mode: 'UPI', notes: 'Initial fee' }],
    },
    {
      full_name: 'Sneha Nair',
      whatsapp_number: '9876543204',
      joining_date: addDays(today, -5),
      plan_name: 'Half-Yearly',
      duration_days: 180,
      start_date: addDays(today, -5),
      end_date: addDays(today, 175),
      total_fee: 5000,
      amount_paid: 3500,
      notes: 'Personal training inquiry',
      payments: [
        { date: addDays(today, -5), amount: 2500, mode: 'Card', notes: 'Admission' },
        { date: today, amount: 1000, mode: 'UPI', notes: 'Second installment' },
      ],
    },
    {
      full_name: 'Vikram Singh',
      whatsapp_number: '9876543205',
      joining_date: addDays(today, -100),
      plan_name: 'Quarterly',
      duration_days: 90,
      start_date: addDays(today, -100),
      end_date: addDays(today, -10), // Expired
      total_fee: 2700,
      amount_paid: 2700,
      notes: 'Out of town',
      payments: [{ date: addDays(today, -100), amount: 2700, mode: 'Cash', notes: 'Full payment' }],
    },
  ];

  const tx = db.transaction(() => {
    for (const m of sampleMembers) {
      const res = insertMember.run(
        ownerId,
        m.full_name,
        m.whatsapp_number,
        m.joining_date,
        m.plan_name,
        m.duration_days,
        m.start_date,
        m.end_date,
        m.total_fee,
        m.amount_paid,
        m.notes
      );
      const memberId = res.lastInsertRowid;
      for (const p of m.payments) {
        insertPayment.run(ownerId, memberId, p.date, p.amount, p.mode, p.notes);
      }
    }
  });

  tx();
  return true;
}

const db = initDatabase();
ensureSuperAdmin(db);
if (process.env.GYMDESK_SKIP_SEED !== 'true') {
  seedSampleData(db);
}

module.exports = {
  db,
  initDatabase,
  ensureSuperAdmin,
  seedSampleData,
  initOwnerSettings,
  getDefaultOwnerSettings,
  DB_PATH,
  DEFAULT_PLANS,
};
