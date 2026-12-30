/**
 * Pure helpers shared by the local Hono API and the Apps Script deployment.
 * No I/O and no host globals, so this file can be bundled to Apps Script.
 */

/** Jira rejects a single worklog longer than 24 hours by default. */
export const MAX_WORKLOG_SECONDS = 24 * 3600;

export const WORKLOG_WRITE_SCOPE = 'write:jira-work';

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

/**
 * Accepts `7h 30m`, `7.5h`, `450m`, `7:30`, and a bare number read as hours.
 * Returns seconds, or a human-readable error suitable for display.
 */
export function parseDurationToSeconds(input: string): DurationParseResult {
  const raw = String(input ?? '').trim().toLowerCase();
  if (!raw) return { error: 'Enter a duration' };

  const clock = raw.match(/^(\d+):([0-5]?\d)$/);
  if (clock) {
    const minutes = Number(clock[2]);
    if (minutes >= 60) return { error: 'Minutes must be below 60' };
    return toSeconds(Number(clock[1]), minutes);
  }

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

/** `5400` -> `1h 30m`. Prefills the edit form, which parseDurationToSeconds reads back. */
export function formatSecondsToInput(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h === 0 && m === 0) return '';
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export type AdfDocument = {
  type: 'doc';
  version: 1;
  content: Array<{ type: 'paragraph'; content: Array<{ type: 'text'; text: string }> }>;
};

/** Jira v3 expects a rich-text document for `comment`, not a plain string. */
export function adfDocument(text: string): AdfDocument {
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text }],
      },
    ],
  };
}

export type WorklogPayload = {
  started: string;
  timeSpentSeconds: number;
  comment?: AdfDocument;
};

export type BuildPayloadInput = {
  startedIso: string;
  seconds: number;
  comment?: string | null;
};

export type BuildPayloadResult = { payload: WorklogPayload } | { error: string };

export function buildWorklogPayload(input: BuildPayloadInput): BuildPayloadResult {
  const started = String(input.startedIso ?? '').trim();
  if (!started) return { error: 'Pick a start time' };
  const startedAt = new Date(started);
  if (Number.isNaN(startedAt.getTime())) return { error: 'Start time is not a valid date' };

  const seconds = Math.round(Number(input.seconds));
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return { error: 'Duration must be greater than zero' };
  }
  if (seconds > MAX_WORKLOG_SECONDS) return { error: 'Duration cannot exceed 24 hours' };

  const text = (input.comment ?? '').trim();
  const payload: WorklogPayload = { started, timeSpentSeconds: seconds };
  if (text) payload.comment = adfDocument(text);
  return { payload };
}

/** True when the granted OAuth scopes allow creating and editing worklogs. */
export function canWriteWorklogs(granted: string[] | string | null | undefined): boolean {
  if (!granted) return false;
  const list = Array.isArray(granted) ? granted : String(granted).split(/\s+/);
  return list.some((scope) => scope.trim() === WORKLOG_WRITE_SCOPE);
}

/** Normalises the `scope` string from an Atlassian token response into a list. */
export function parseGrantedScopes(scope: string | null | undefined): string[] {
  if (!scope) return [];
  return String(scope)
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Converts a calendar day plus a `HH:MM` clock time into an ISO instant with the
 * caller's UTC offset, so Jira records the worklog on the intended local day.
 */
export function toStartedIso(dateIso: string, clock: string, offsetMinutes: number): string {
  const day = String(dateIso ?? '').trim();
  const time = String(clock ?? '').trim();
  const parsed = time ? time.split(':').map((part) => Number(part)) : [];
  const h = parsed[0];
  const m = parsed[1];
  const hours = Number.isFinite(h) ? Math.min(23, Math.max(0, h)) : 9;
  const minutes = Number.isFinite(m) ? Math.min(59, Math.max(0, m)) : 0;
  const sign = offsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(offsetMinutes);
  const pad = (n: number) => String(n).padStart(2, '0');
  const offset = `${sign}${pad(Math.floor(abs / 60))}${pad(abs % 60)}`;
  return `${day}T${pad(hours)}:${pad(minutes)}:00.000${offset}`;
}
