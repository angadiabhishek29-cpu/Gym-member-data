const jwt = require('jsonwebtoken');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'gymdesk-local-dev-secret-2026';
}

function issueToken(user) {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      email: user.email,
      full_name: user.full_name,
      gym_name: user.gym_name,
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

function createAuthMiddleware(db) {
  function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    try {
      const decoded = jwt.verify(token, getJwtSecret());
      const user = db.prepare('SELECT id, role, full_name, gym_name, email, mobile_number, status FROM users WHERE id = ?').get(decoded.id);
      if (!user) {
        return res.status(401).json({ error: 'Account not found' });
      }
      if (user.status !== 'APPROVED') {
        return res.status(403).json({ error: `Account is ${user.status.toLowerCase()}. Access denied.` });
      }
      req.user = user;
      return next();
    } catch (_err) {
      return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    }
  }

  function requireRole(role) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (req.user.role !== role) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
      }
      return next();
    };
  }

  return { requireAuth, requireRole };
}

module.exports = {
  issueToken,
  createAuthMiddleware,
};
