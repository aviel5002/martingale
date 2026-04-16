const IL_TZ = 'Asia/Jerusalem';

function parseIsraelHourEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 0 && value <= 23 ? value : fallback;
}

function getIsraelTimeParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]));
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function getIsraelOffsetMs(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: IL_TZ,
    timeZoneName: 'shortOffset',
    hour: '2-digit',
  }).formatToParts(date);
  const tzName = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT+0';
  const match = tzName.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) return 0;
  const sign = match[1] === '-' ? -1 : 1;
  const hours = Number(match[2] || 0);
  const minutes = Number(match[3] || 0);
  return sign * (hours * 60 + minutes) * 60 * 1000;
}

function addUtcDays(year, month, day, days) {
  const d = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function israelLocalDateToUtc(year, month, day, hour = 0, minute = 0, second = 0) {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMs = getIsraelOffsetMs(new Date(utcGuess));
  return new Date(utcGuess - offsetMs);
}

export function getWhatsappSendWindowHours() {
  return {
    startHour: parseIsraelHourEnv('WHATSAPP_SEND_START_HOUR_IL', 9),
    endHour: parseIsraelHourEnv('WHATSAPP_SEND_END_HOUR_IL', 23),
  };
}

export function getWhatsappSendWindowStatus(now = new Date()) {
  const { startHour, endHour } = getWhatsappSendWindowHours();
  const parts = getIsraelTimeParts(now);

  let allowed;
  if (startHour === endHour) {
    allowed = true;
  } else if (startHour < endHour) {
    allowed = parts.hour >= startHour && parts.hour < endHour;
  } else {
    allowed = parts.hour >= startHour || parts.hour < endHour;
  }

  if (allowed) {
    return { allowed: true, delayMs: 0, startHour, endHour };
  }

  let targetDate = { year: parts.year, month: parts.month, day: parts.day };
  if (startHour < endHour && parts.hour >= endHour) {
    targetDate = addUtcDays(parts.year, parts.month, parts.day, 1);
  }

  const nextStart = israelLocalDateToUtc(
    targetDate.year,
    targetDate.month,
    targetDate.day,
    startHour,
    0,
    0
  );
  const delayMs = Math.max(1000, nextStart.getTime() - now.getTime());

  return {
    allowed: false,
    delayMs,
    nextStartAt: nextStart.toISOString(),
    startHour,
    endHour,
  };
}

function formatIsraelTime(iso, options) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: IL_TZ,
      ...options,
    }).format(d);
  } catch {
    return String(iso);
  }
}

/** Format ISO UTC kickoff for Israel local time (display + WhatsApp). */
export function formatKickoffIsrael(iso) {
  return formatIsraelTime(iso, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** Format ISO UTC kickoff as Israel local HH:mm for compact WhatsApp lines. */
export function formatKickoffIsraelHour(iso) {
  return formatIsraelTime(iso, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
