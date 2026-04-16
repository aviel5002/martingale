import { Router } from 'express';
import {
  credentialsMatch,
  isDashboardAuthConfigured,
} from '../middleware/dashboardAuth.js';

const router = Router();

router.get('/me', (req, res) => {
  if (!isDashboardAuthConfigured()) {
    return res.json({ ok: true, authenticated: true, authDisabled: true });
  }
  if (req.session?.dashboardUser) {
    return res.json({ ok: true, authenticated: true, authDisabled: false });
  }
  return res.status(401).json({ ok: false, authenticated: false, code: 'AUTH_REQUIRED' });
});

router.post('/login', (req, res) => {
  if (!isDashboardAuthConfigured()) {
    return res.json({ ok: true, authenticated: true, authDisabled: true });
  }

  const username = String(req.body?.username ?? '').trim();
  const password = String(req.body?.password ?? '');

  if (!credentialsMatch(username, password)) {
    return res.status(401).json({ ok: false, error: 'Invalid username or password' });
  }

  req.session.dashboardUser = username;
  req.session.save((err) => {
    if (err) {
      console.error('[auth] session save failed', err);
      return res.status(500).json({ ok: false, error: 'Session error' });
    }
    res.json({ ok: true, authenticated: true });
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      console.error('[auth] session destroy failed', err);
      return res.status(500).json({ ok: false, error: 'Logout error' });
    }
    res.clearCookie('martingale.sid', { path: '/' });
    res.json({ ok: true });
  });
});

export default router;
