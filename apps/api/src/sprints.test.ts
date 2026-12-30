import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  groupWorklogsBySprint,
  NO_SPRINT_LABEL,
  sprintNamesFromField,
} from './sprints.js';

describe('sprintNamesFromField', () => {
  it('reads string and object sprint values', () => {
    assert.deepEqual(sprintNamesFromField(['Sprint 12']), ['Sprint 12']);
    assert.deepEqual(sprintNamesFromField([{ name: 'Sprint 12' }, { name: 'Sprint 13' }]), [
      'Sprint 12',
      'Sprint 13',
    ]);
    assert.deepEqual(sprintNamesFromField('Sprint 12'), ['Sprint 12']);
  });

  it('returns an empty list for missing or unusable values', () => {
    assert.deepEqual(sprintNamesFromField(null), []);
    assert.deepEqual(sprintNamesFromField(undefined), []);
    assert.deepEqual(sprintNamesFromField([]), []);
    assert.deepEqual(sprintNamesFromField(['   ']), []);
    assert.deepEqual(sprintNamesFromField([42]), []);
  });
});

describe('groupWorklogsBySprint', () => {
  const entries = [
    {
      issueKey: 'A-1',
      issueSummary: 'First',
      timeSpentSeconds: 3_600,
      devEstHours: 8,
      assignee: 'Lalit Kumar',
      status: 'In Progress',
    },
    {
      issueKey: 'A-1',
      issueSummary: 'First',
      timeSpentSeconds: 1_800,
      devEstHours: 8,
      assignee: 'Lalit Kumar',
      status: 'In Progress',
    },
    { issueKey: 'B-2', issueSummary: 'Second', timeSpentSeconds: 7_200, devEstHours: null },
    { issueKey: 'C-3', issueSummary: 'Third', timeSpentSeconds: 900, devEstHours: null },
  ];

  it('groups by sprint then issue and sums seconds', () => {
    const groups = groupWorklogsBySprint(entries, {
      'A-1': ['Sprint 12'],
      'B-2': ['Sprint 12'],
      'C-3': ['Sprint 13'],
    });

    assert.equal(groups.length, 2);
    assert.equal(groups[0].name, 'Sprint 12');
    assert.equal(groups[0].totalSeconds, 12_600);
    assert.deepEqual(
      groups[0].issues.map((issue) => [issue.issueKey, issue.seconds]),
      [
        ['B-2', 7_200],
        ['A-1', 5_400],
      ],
    );
    assert.equal(groups[0].issues[1].devEstHours, 8);
    assert.equal(groups[0].issues[1].assignee, 'Lalit Kumar');
    assert.equal(groups[0].issues[1].status, 'In Progress');
    assert.equal(groups[0].issues[0].assignee, null);
    assert.equal(groups[0].issues[0].status, null);

    assert.equal(groups[1].name, 'Sprint 13');
    assert.equal(groups[1].totalSeconds, 900);
  });

  it('collects issues without a sprint last', () => {
    const groups = groupWorklogsBySprint(entries, { 'A-1': ['Sprint 12'] });
    assert.equal(groups[groups.length - 1].name, NO_SPRINT_LABEL);
    assert.equal(groups[groups.length - 1].totalSeconds, 8_100);
  });

  it('counts an issue in every sprint it belongs to', () => {
    const groups = groupWorklogsBySprint(
      [{ issueKey: 'A-1', issueSummary: 'First', timeSpentSeconds: 3_600, devEstHours: null }],
      { 'A-1': ['Sprint 12', 'Sprint 13'] },
    );
    assert.equal(groups.length, 2);
    assert.equal(groups[0].totalSeconds, 3_600);
    assert.equal(groups[1].totalSeconds, 3_600);
  });

  it('returns an empty list for no worklogs', () => {
    assert.deepEqual(groupWorklogsBySprint([], {}), []);
  });
});
