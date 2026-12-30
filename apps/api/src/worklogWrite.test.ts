import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  adfDocument,
  buildWorklogPayload,
  canWriteWorklogs,
  formatSecondsToInput,
  parseDurationToSeconds,
  parseGrantedScopes,
  toStartedIso,
} from './worklogWrite.js';

describe('parseDurationToSeconds', () => {
  it('reads hours and minutes with units', () => {
    assert.deepEqual(parseDurationToSeconds('7h 30m'), { seconds: 27_000 });
    assert.deepEqual(parseDurationToSeconds('7h'), { seconds: 25_200 });
    assert.deepEqual(parseDurationToSeconds('30m'), { seconds: 1_800 });
    assert.deepEqual(parseDurationToSeconds('2 hours 15 mins'), { seconds: 8_100 });
  });

  it('reads decimal hours and bare numbers as hours', () => {
    assert.deepEqual(parseDurationToSeconds('7.5h'), { seconds: 27_000 });
    assert.deepEqual(parseDurationToSeconds('7.5'), { seconds: 27_000 });
    assert.deepEqual(parseDurationToSeconds('8'), { seconds: 28_800 });
  });

  it('reads clock notation', () => {
    assert.deepEqual(parseDurationToSeconds('7:30'), { seconds: 27_000 });
    assert.deepEqual(parseDurationToSeconds('0:45'), { seconds: 2_700 });
    assert.deepEqual(parseDurationToSeconds('450m'), { seconds: 27_000 });
  });

  it('rejects empty, unreadable, and out-of-range input', () => {
    assert.deepEqual(parseDurationToSeconds(''), { error: 'Enter a duration' });
    assert.deepEqual(parseDurationToSeconds('   '), { error: 'Enter a duration' });
    assert.deepEqual(parseDurationToSeconds('abc'), { error: 'Could not read that duration' });
    assert.deepEqual(parseDurationToSeconds('7h extra'), { error: 'Could not read that duration' });
    assert.deepEqual(parseDurationToSeconds('7d'), { error: 'Unknown unit "d"' });
    assert.deepEqual(parseDurationToSeconds('0'), { error: 'Duration must be greater than zero' });
    assert.deepEqual(parseDurationToSeconds('25h'), { error: 'Duration cannot exceed 24 hours' });
  });
});

describe('formatSecondsToInput', () => {
  it('round-trips through parseDurationToSeconds', () => {
    for (const seconds of [1_800, 27_000, 25_200, 5_400, 3_600]) {
      const text = formatSecondsToInput(seconds);
      assert.deepEqual(parseDurationToSeconds(text), { seconds });
    }
  });

  it('renders zero as an empty string', () => {
    assert.equal(formatSecondsToInput(0), '');
  });
});

describe('adfDocument', () => {
  it('wraps text in a doc/paragraph/text node', () => {
    assert.deepEqual(adfDocument('Fixed the thing'), {
      type: 'doc',
      version: 1,
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Fixed the thing' }] },
      ],
    });
  });
});

describe('buildWorklogPayload', () => {
  it('builds a payload with an ADF comment', () => {
    const result = buildWorklogPayload({
      startedIso: '2026-08-05T09:00:00.000+0530',
      seconds: 5_400,
      comment: '  Reviewed the audit  ',
    });
    assert.ok('payload' in result);
    assert.equal(result.payload.started, '2026-08-05T09:00:00.000+0530');
    assert.equal(result.payload.timeSpentSeconds, 5_400);
    assert.deepEqual(result.payload.comment, adfDocument('Reviewed the audit'));
  });

  it('omits the comment when it is blank', () => {
    const result = buildWorklogPayload({
      startedIso: '2026-08-05T09:00:00.000+0530',
      seconds: 1_800,
      comment: '   ',
    });
    assert.ok('payload' in result);
    assert.equal('comment' in result.payload, false);
  });

  it('rejects bad start times and durations', () => {
    assert.deepEqual(buildWorklogPayload({ startedIso: '', seconds: 60 }), {
      error: 'Pick a start time',
    });
    assert.deepEqual(buildWorklogPayload({ startedIso: 'not-a-date', seconds: 60 }), {
      error: 'Start time is not a valid date',
    });
    assert.deepEqual(buildWorklogPayload({ startedIso: '2026-08-05T09:00:00Z', seconds: 0 }), {
      error: 'Duration must be greater than zero',
    });
    assert.deepEqual(
      buildWorklogPayload({ startedIso: '2026-08-05T09:00:00Z', seconds: 90_000 }),
      { error: 'Duration cannot exceed 24 hours' },
    );
  });
});

describe('canWriteWorklogs', () => {
  it('detects the write scope in either shape', () => {
    assert.equal(canWriteWorklogs(['read:jira-work', 'write:jira-work']), true);
    assert.equal(canWriteWorklogs('read:jira-work write:jira-work offline_access'), true);
    assert.equal(canWriteWorklogs(['read:jira-work', 'read:jira-user']), false);
    assert.equal(canWriteWorklogs([]), false);
    assert.equal(canWriteWorklogs(null), false);
  });
});

describe('parseGrantedScopes', () => {
  it('splits a scope string', () => {
    assert.deepEqual(parseGrantedScopes('read:jira-work write:jira-work offline_access'), [
      'read:jira-work',
      'write:jira-work',
      'offline_access',
    ]);
    assert.deepEqual(parseGrantedScopes(undefined), []);
  });
});

describe('toStartedIso', () => {
  it('uses the local offset so the worklog lands on the chosen day', () => {
    assert.equal(
      toStartedIso('2026-08-05', '09:30', 330),
      '2026-08-05T09:30:00.000+0530',
    );
    assert.equal(
      toStartedIso('2026-08-05', '18:05', -300),
      '2026-08-05T18:05:00.000-0500',
    );
    assert.equal(toStartedIso('2026-08-05', '00:00', 0), '2026-08-05T00:00:00.000+0000');
  });

  it('falls back to 09:00 for unreadable clock input', () => {
    assert.equal(toStartedIso('2026-08-05', '', 330), '2026-08-05T09:00:00.000+0530');
  });
});
