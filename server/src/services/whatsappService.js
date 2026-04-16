import path from 'path';
import { fileURLToPath } from 'url';
import { rm } from 'fs/promises';
import pkg from 'whatsapp-web.js';
import QRCode from 'qrcode';
import { setWhatsappMeta } from '../db.js';

const { Client, LocalAuth } = pkg;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const authPath = path.join(__dirname, '../../.wwebjs_auth');

let clientInstance = null;
let initPromise = null;

/** Latest QR for the web dashboard (`data:image/png;base64,...`). Cleared when linked. */
let webQrPayload = null;

export function getWebQrPayload() {
  return webQrPayload;
}

function clearWebQr() {
  webQrPayload = null;
}

function terminalQrEnabled() {
  return (process.env.WHATSAPP_QR_IN_TERMINAL || '').toLowerCase() === 'true';
}

function headlessFromEnv() {
  const v = (process.env.WHATSAPP_HEADLESS || 'true').toLowerCase();
  return v !== 'false' && v !== '0';
}

function puppeteerOptions() {
  const opts = {
    headless: headlessFromEnv(),
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  };
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    opts.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  return opts;
}

/** Digits-only international number (no +), e.g. 972501234567 */
export function getTargetDigits() {
  let raw = (process.env.WHATSAPP_TARGET || '').trim();
  if (!raw) return null;
  if (raw.includes('@')) raw = raw.split('@')[0];
  raw = raw.replace(/\D/g, '');
  return raw || null;
}

export function getTargetChatId() {
  const digits = getTargetDigits();
  if (!digits) return null;
  return `${digits}@c.us`;
}

export async function initWhatsappClient() {
  if (clientInstance) return clientInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const c = new Client({
      authStrategy: new LocalAuth({ dataPath: authPath }),
      puppeteer: puppeteerOptions(),
    });

    c.on('qr', async (qr) => {
      setWhatsappMeta({ ready: false, state: 'qr', lastError: null }).catch(() => {});
      try {
        const dataUrl = await QRCode.toDataURL(qr, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 280,
          color: { dark: '#000000', light: '#ffffff' },
        });
        webQrPayload = { dataUrl, updatedAt: new Date().toISOString() };
      } catch (e) {
        console.error('[WhatsApp] Failed to build QR for web UI:', e.message || e);
        clearWebQr();
      }
      if (terminalQrEnabled()) {
        const mod = await import('qrcode-terminal');
        mod.default.generate(qr, { small: true });
      } else {
        console.log('[WhatsApp] Link device: scan the QR code on the website (dashboard).');
      }
    });

    c.on('authenticated', () => {
      clearWebQr();
      console.log('[WhatsApp] Authenticated');
    });

    c.on('auth_failure', (msg) => {
      clearWebQr();
      console.error('[WhatsApp] Auth failure', msg);
      setWhatsappMeta({ ready: false, state: 'error', lastError: String(msg) }).catch(() => {});
    });

    c.on('ready', () => {
      clearWebQr();
      console.log('[WhatsApp] Client ready');
      setWhatsappMeta({ ready: true, state: 'ready', lastError: null }).catch(() => {});
    });

    c.on('disconnected', (reason) => {
      clearWebQr();
      console.warn('[WhatsApp] Disconnected', reason);
      setWhatsappMeta({ ready: false, state: 'disconnected', lastError: String(reason) }).catch(
        () => {}
      );
    });

    await c.initialize();
    clientInstance = c;
    return c;
  })();

  return initPromise;
}

export async function logoutWhatsappClient() {
  const existing = clientInstance;
  clearWebQr();
  clientInstance = null;
  initPromise = null;

  try {
    if (existing) {
      try {
        await existing.logout();
      } catch (e) {
        console.warn('[WhatsApp] logout() failed, continuing with cleanup:', e.message || e);
      }
      try {
        await existing.destroy();
      } catch (e) {
        console.warn('[WhatsApp] destroy() failed after logout:', e.message || e);
      }
    }

    await rm(authPath, { recursive: true, force: true });
    await setWhatsappMeta({ ready: false, state: 'disconnected', lastError: null });

    // Immediately reinitialize so the dashboard can show a fresh QR for the next number.
    await initWhatsappClient();
    return { ok: true };
  } catch (e) {
    await setWhatsappMeta({ ready: false, state: 'error', lastError: e.message || String(e) }).catch(
      () => {}
    );
    throw e;
  }
}

export function getWhatsappClient() {
  return clientInstance;
}

function isClientLoggedIn(c) {
  return Boolean(c?.info);
}

/**
 * Resolves when the session is usable for sendMessage (after QR scan + sync).
 * initWhatsappClient() may resolve before 'ready', so callers must wait here.
 */
function waitForWhatsappReady(client, timeoutMs = 180000) {
  if (isClientLoggedIn(client)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      reject(
        new Error(
          'WhatsApp still not ready (timeout). Scan the QR on the website, wait for Ready, then try again.'
        )
      );
    }, timeoutMs);
    client.once('ready', () => {
      clearTimeout(t);
      resolve();
    });
  });
}

/**
 * Resolves WHATSAPP_TARGET to the JID WhatsApp Web expects (QueryExist).
 * Sending to raw 972...@c.us often yields no chat; getNumberId fixes that.
 */
/** JID of the WhatsApp account linked to this client (send to yourself / “Saved messages” style). */
function getLinkedSelfChatId(client) {
  const w = client?.info?.wid;
  if (!w) return null;
  if (typeof w === 'string') {
    return w.includes('@') ? w : `${w}@c.us`;
  }
  if (w._serialized) return w._serialized;
  if (w.user != null && w.server) return `${w.user}@${w.server}`;
  return null;
}

async function resolveDestinationChatId(client) {
  const digits = getTargetDigits();
  if (!digits) return null;
  try {
    const wid = await client.getNumberId(digits);
    if (!wid) {
      console.error(
        '[WhatsApp] This number is not registered on WhatsApp (getNumberId returned null). ' +
          'Check country code (e.g. Israel 972, no leading 0). Digits length:',
        digits.length
      );
      return null;
    }
    const serialized =
      wid._serialized ||
      (wid.user && wid.server ? `${wid.user}@${wid.server}` : null);
    if (!serialized) {
      console.error('[WhatsApp] Unexpected getNumberId shape:', wid);
      return null;
    }
    return serialized;
  } catch (e) {
    console.error('[WhatsApp] getNumberId failed:', e.message || e);
    return null;
  }
}

async function sendToChatId(client, dest, text) {
  const sent = await client.sendMessage(dest, text);
  if (!sent) {
    console.error(
      '[WhatsApp] sendMessage returned nothing — WhatsApp Web could not open a chat for this JID. ' +
        'Try messaging that contact once manually from the same WhatsApp account, then retry.'
    );
    return false;
  }
  console.log('[WhatsApp] Message sent successfully');
  return true;
}

export async function sendWhatsappMessage(text) {
  if (!getTargetDigits()) {
    console.warn('[WhatsApp] WHATSAPP_TARGET not set; message skipped:', text.slice(0, 80));
    return false;
  }
  try {
    const c = await initWhatsappClient();
    await waitForWhatsappReady(c);

    const dest = await resolveDestinationChatId(c);
    if (!dest) return false;

    return sendToChatId(c, dest, text);
  } catch (e) {
    console.error('[WhatsApp] Could not send message:', e.message || e);
    if (e.stack) console.error(e.stack);
    return false;
  }
}

/** WIN-style notices: to the linked account only, not WHATSAPP_TARGET. */
export async function sendWhatsappMessageToLinkedSelf(text) {
  try {
    const c = await initWhatsappClient();
    await waitForWhatsappReady(c);

    const dest = getLinkedSelfChatId(c);
    if (!dest) {
      console.warn('[WhatsApp] Linked self JID unavailable; message skipped:', text.slice(0, 60));
      return false;
    }

    return sendToChatId(c, dest, text);
  } catch (e) {
    console.error('[WhatsApp] Could not send self message:', e.message || e);
    if (e.stack) console.error(e.stack);
    return false;
  }
}

/** For dashboard diagnostics (no secrets). */
export async function getWhatsappDiagnostics() {
  const digits = getTargetDigits();
  const out = {
    targetConfigured: Boolean(digits),
    targetDigitsLength: digits?.length ?? 0,
    clientExists: Boolean(clientInstance),
    loggedIn: Boolean(clientInstance?.info),
    lastError: null,
    numberRegistered: null,
    resolvedJidSuffix: null,
  };
  if (!digits || !clientInstance?.info) return out;
  try {
    const wid = await clientInstance.getNumberId(digits);
    out.numberRegistered = Boolean(wid);
    if (wid?._serialized) {
      const s = wid._serialized;
      out.resolvedJidSuffix = s.includes('@') ? s.split('@')[0].slice(-4) + '@' + s.split('@')[1] : s;
    }
  } catch (e) {
    out.lastError = e.message || String(e);
  }
  return out;
}

export async function sendWhatsappTestMessage() {
  return sendWhatsappMessage('Test message — delivery OK.');
}
