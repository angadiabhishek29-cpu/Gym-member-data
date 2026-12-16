const path = require('path');
const fs = require('fs');
const { getTodayStr } = require('../utils/dates');

const BACKUP_DIR = process.env.VERCEL
  ? '/tmp/gymdesk-backups'
  : path.join(__dirname, '..', 'backups');

async function createDatabaseBackup(db, backupDir = BACKUP_DIR) {
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const today = getTodayStr();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `gymdesk-backup-${today}-${timestamp}.db`;
  const destPath = path.join(backupDir, fileName);

  await db.backup(destPath);

  // Retain last 30 backups to avoid unbounded disk growth
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('gymdesk-backup-') && f.endsWith('.db'))
    .sort()
    .reverse();

  for (const oldFile of files.slice(30)) {
    fs.unlinkSync(path.join(backupDir, oldFile));
  }

  return { fileName, destPath, createdAt: new Date().toISOString() };
}

function listBackups(backupDir = BACKUP_DIR) {
  if (!fs.existsSync(backupDir)) return [];
  return fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith('gymdesk-backup-') && f.endsWith('.db'))
    .sort()
    .reverse()
    .map((fileName) => {
      const stat = fs.statSync(path.join(backupDir, fileName));
      return {
        fileName,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      };
    });
}

module.exports = {
  BACKUP_DIR,
  createDatabaseBackup,
  listBackups,
};
