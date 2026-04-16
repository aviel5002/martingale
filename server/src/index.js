import './loadEnv.js';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import { existsSync } from 'fs';
import { initDb } from './db.js';
import apiRouter from './routes/api.js';
import authRouter from './routes/auth.js';
import {
  createSessionMiddleware,
  isDashboardAuthConfigured,
  requireDashboardAuth,
} from './middleware/dashboardAuth.js';
import { initWhatsappClient } from './services/whatsappService.js';
import { resumeIfRunning } from './services/runner.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT) || 3001;
const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

await initDb();

const app = express();
if (
  String(process.env.TRUST_PROXY || '').trim() === '1' ||
  String(process.env.TRUST_PROXY || '').toLowerCase() === 'true'
) {
  app.set('trust proxy', 1);
}

app.use(
  cors({
    origin: clientUrl,
    credentials: true,
  })
);
app.use(express.json());
app.use(createSessionMiddleware());
app.use('/api/auth', authRouter);
app.use('/api', requireDashboardAuth, apiRouter);

if (isDashboardAuthConfigured()) {
  console.log('[auth] Dashboard login is enabled (DASHBOARD_USERNAME / DASHBOARD_PASSWORD).');
} else {
  console.warn(
    '[auth] Dashboard login is disabled — set DASHBOARD_USERNAME and DASHBOARD_PASSWORD to require sign-in.'
  );
}

const distDir = path.join(__dirname, '../../client/dist');
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res, next) => {
    if (_req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const server = app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `\n[Server] Port ${PORT} is already in use — the new server did NOT start. ` +
        `Your UI may still be talking to an old process (stale code / old errors).\n` +
        `Fix: find and stop the other process, then run dev again:\n` +
        `  netstat -ano | findstr ":${PORT}"\n` +
        `  taskkill /PID <pid_from_LISTENING_row> /F\n` +
        `Or set a different PORT in .env.\n`
    );
    process.exit(1);
  }
  throw err;
});

initWhatsappClient().catch((err) => {
  console.error('[WhatsApp] Failed to initialize:', err);
});

await resumeIfRunning().catch((e) => console.error('[Runner] Resume failed:', e));
