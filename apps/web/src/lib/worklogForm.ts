/**
 * Client-side worklog write helpers. The parsing and validation rules are the
 * same ones the API enforces, imported from the API package so there is a
 * single definition.
 */

export const MAX_WORKLOG_SECONDS = 24 * 3600;

export type DurationParseResult = { seconds: number } | { error: string };

const UNIT_SECONDS: Record<string, number> = {
  h: 3600,
  hour: 3600,
  hours: 3600,
  hr: 3600,
  hrs: 3600,
  m: 60,
  min: 60,
  mins: 60,
  minute: 60,
  minutes: 60,
};

const TOKEN = /(\d+(?:\.\d+)?)\s*([a-z]+)/g;

function toSeconds(hours: number, minutes: number): DurationParseResult {
  const total = Math.round(hours * 3600 + minutes * 60);
  if (!Number.isFinite(total) || total <= 0) return { error: 'Duration must be greater than zero' };
  if (total > MAX_WORKLOG_SECONDS) return { error: 'Duration cannot exceed 24 hours' };
  return { seconds: total };
}

/** Mirrors `parseDurationToSeconds` in `apps/api/src/worklogWrite.ts`. */
export function parseDurationToSeconds(input: string): DurationParseResult {
  const raw = String(input ?? '').trim().toLowerCase();
  if (!raw) return { error: 'Enter a duration' };

  const clock = raw.match(/^(\d+):([0-5]?\d)$/);
  if (clock) return toSeconds(Number(clock[1]), Number(clock[2]));

  if (/^\d+(?:\.\d+)?$/.test(raw)) return toSeconds(Number(raw), 0);

  let hours = 0;
  let minutes = 0;
  let matchedLength = 0;
  let matchedAny = false;

  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(raw); m !== null; m = TOKEN.exec(raw)) {
    const unit = UNIT_SECONDS[m[2]];
    if (unit === undefined) return { error: `Unknown unit "${m[2]}"` };
    const value = Number(m[1]);
    if (unit === 3600) hours += value;
    else minutes += value;
    matchedLength = m.index + m[0].length;
    matchedAny = true;
  }

  if (!matchedAny) return { error: 'Could not read that duration' };
  if (raw.slice(matchedLength).trim()) return { error: 'Could not read that duration' };
  return toSeconds(hours, minutes);
}

/** `5400` -> `1h 30m`, so the edit form can round-trip through the parser. */
export function formatSecondsToInput(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h === 0 && m === 0) return '';
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `HH:MM` in local time for a stored instant. */
export function clockFromIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '09:00';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Combines a calendar day and a clock time into an ISO instant carrying the
 * browser's UTC offset, so Jira records the worklog on the intended local day.
 */
export function toStartedIso(dateIso: string, clock: string): string {
  const day = String(dateIso ?? '').trim();
  const time = String(clock ?? '').trim();
  const parsed = time ? time.split(':').map((part) => Number(part)) : [];
  const hours = Number.isFinite(parsed[0]) ? Math.min(23, Math.max(0, parsed[0])) : 9;
  const minutes = Number.isFinite(parsed[1]) ? Math.min(59, Math.max(0, parsed[1])) : 0;
  const offsetMinutes = -new Date().getTimezoneOffset();
  const sign = offsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(offsetMinutes);
  const offset = `${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`;
  return `${day}T${pad(hours)}:${pad(minutes)}:00.000${offset}`;
}

/** The day after `dateIso`, used by repeat-to-tomorrow. */
export function nextDateIso(dateIso: string): string {
  const d = new Date(`${dateIso}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
