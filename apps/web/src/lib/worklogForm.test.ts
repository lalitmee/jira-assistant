import { describe, expect, it } from 'vitest';
import {
  clockFromIso,
  formatSecondsToInput,
  nextDateIso,
  parseDurationToSeconds,
  toStartedIso,
} from './worklogForm';

describe('parseDurationToSeconds', () => {
  it('matches the API parser for the documented formats', () => {
    expect(parseDurationToSeconds('7h 30m')).toEqual({ seconds: 27_000 });
    expect(parseDurationToSeconds('7.5h')).toEqual({ seconds: 27_000 });
    expect(parseDurationToSeconds('450m')).toEqual({ seconds: 27_000 });
    expect(parseDurationToSeconds('7:30')).toEqual({ seconds: 27_000 });
    expect(parseDurationToSeconds('8')).toEqual({ seconds: 28_800 });
  });

  it('rejects unusable input', () => {
    expect(parseDurationToSeconds('')).toEqual({ error: 'Enter a duration' });
    expect(parseDurationToSeconds('abc')).toEqual({ error: 'Could not read that duration' });
    expect(parseDurationToSeconds('25h')).toEqual({ error: 'Duration cannot exceed 24 hours' });
  });
});

describe('formatSecondsToInput', () => {
  it('round-trips through the parser', () => {
    for (const seconds of [1_800, 27_000, 25_200, 5_400]) {
      expect(parseDurationToSeconds(formatSecondsToInput(seconds))).toEqual({ seconds });
    }
  });
});

describe('clockFromIso', () => {
  it('renders a zero-padded local clock time', () => {
    const iso = new Date(2026, 7, 5, 9, 5).toISOString();
    expect(clockFromIso(iso)).toBe('09:05');
  });

  it('falls back to 09:00 for an unreadable instant', () => {
    expect(clockFromIso('nope')).toBe('09:00');
  });
});

describe('toStartedIso', () => {
  it('keeps the calendar day and clock the user picked', () => {
    const iso = toStartedIso('2026-08-05', '14:45');
    expect(iso.startsWith('2026-08-05T14:45:00.000')).toBe(true);
    expect(iso).toMatch(/[+-]\d{4}$/);
  });

  it('falls back to 09:00 for an empty clock', () => {
    expect(toStartedIso('2026-08-05', '').startsWith('2026-08-05T09:00:00.000')).toBe(true);
  });
});

describe('nextDateIso', () => {
  it('advances one day and rolls over month ends', () => {
    expect(nextDateIso('2026-08-05')).toBe('2026-08-06');
    expect(nextDateIso('2026-08-31')).toBe('2026-09-01');
    expect(nextDateIso('2026-12-31')).toBe('2027-01-01');
  });
});
