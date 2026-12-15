const nodemailer = require('nodemailer');

let customMailer = null;

function setCustomMailer(fn) {
  customMailer = fn;
}

function createTransporter() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true';
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

async function sendEmail({ to, subject, text, html }) {
  const from = process.env.FROM_EMAIL || process.env.SMTP_USER || 'GymDesk <noreply@gymdesk.local>';

  if (customMailer) {
    return customMailer({ from, to, subject, text, html });
  }

  const transporter = createTransporter();
  if (!transporter) {
    console.log(`\n[Email Console Fallback]\nTo: ${to}\nSubject: ${subject}\n${text}\n`);
    return { ok: true, mode: 'console_fallback' };
  }

  const info = await transporter.sendMail({ from, to, subject, text, html });
  return { ok: true, mode: 'smtp', messageId: info.messageId };
}

module.exports = {
  sendEmail,
  setCustomMailer,
};
