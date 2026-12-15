/**
 * Strict validation helpers for GymDesk.
 */

function isValidPhone10(phone) {
  return /^\d{10}$/.test(String(phone || '').trim());
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

module.exports = {
  isValidPhone10,
  isValidEmail,
};
