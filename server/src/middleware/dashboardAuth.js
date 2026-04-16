import { timingSafeEqual } from 'crypto';
import session from 'express-session';

function envTrim(key) {
  return String(process.env[key] ?? '').trim();
}

/** When both are set, all /api routes except /api/auth/* require a logged-in session. */
export function isDashboardAuthConfigured() {
  return envTrim('DASHBOARD_USERNAME').length > 0 && envTrim('DASHBOARD_PASSWORD').length > 0;
}

function timingSafeStringEqual(a, b) {
  const x = Buffer.from(String(a), 'utf8');
  const y = Buffer.from(String(b), 'utf8');
  if (x.length !== y.length) return false;
  return timingSafeEqual(x, y);
}

export function credentialsMatch(username, password) {
  const u = envTrim('DASHBOARD_USERNAME');
  const p = envTrim('DASHBOARD_PASSWORD');
  return timingSafeStringEqual(username, u) && timingSafeStringEqual(password, p);
}

export function createSessionMiddleware() {
  const secret = envTrim('SESSION_SECRET');
  if (isDashboardAuthConfigured() && !secret) {
    console.error(
      '[auth] DASHBOARD_USERNAME and DASHBOARD_PASSWORD are set but SESSION_SECRET is empty. ' +
        'Set SESSION_SECRET to a long random string (e.g. openssl rand -hex 32).'
    );
    process.exit(1);
  }

  const secure =
    envTrim('SESSION_COOKIE_SECURE') === '1' ||
    envTrim('SESSION_COOKIE_SECURE') === 'true' ||
    process.env.NODE_ENV === 'production';

  return session({
    name: 'martingale.sid',
    secret: secret || 'dev-only-insecure-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  });
}

function isPublicApiPath(req) {
  const path = req.originalUrl.split('?')[0];
  return path === '/api/health' || path.endsWith('/api/health');
}

/** Attach after session(). Allows /api/health for uptime checks. */
export function requireDashboardAuth(req, res, next) {
  if (req.method === 'OPTIONS') {
    return next();
  }
  if (!isDashboardAuthConfigured()) {
    return next();
  }
  if (isPublicApiPath(req)) {
    return next();
  }
  if (req.session?.dashboardUser) {
    return next();
  }
  return res.status(401).json({ error: 'Unauthorized', code: 'AUTH_REQUIRED' });
}
