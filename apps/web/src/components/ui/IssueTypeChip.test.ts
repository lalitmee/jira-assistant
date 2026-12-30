import { describe, expect, it } from 'vitest';
import { issueTypeMeta } from './IssueTypeChip';

describe('issueTypeMeta', () => {
  it('maps Jira type names to their tones', () => {
    expect(issueTypeMeta('Story').tone).toBe('story');
    expect(issueTypeMeta('Defect').tone).toBe('defect');
    expect(issueTypeMeta('Sub-task').tone).toBe('subtask');
    expect(issueTypeMeta('Task').tone).toBe('task');
    expect(issueTypeMeta('Epic').tone).toBe('epic');
    expect(issueTypeMeta('Improvement').tone).toBe('improvement');
  });

  it('is case-insensitive and accepts bug and subtask aliases', () => {
    expect(issueTypeMeta('story').tone).toBe('story');
    expect(issueTypeMeta('BUG').tone).toBe('defect');
    expect(issueTypeMeta('Subtask').tone).toBe('subtask');
    expect(issueTypeMeta('Sub Task').tone).toBe('subtask');
  });

  it('normalizes the Sub-task label for display', () => {
    expect(issueTypeMeta('subtask').label).toBe('Sub-task');
    expect(issueTypeMeta('Bug').label).toBe('Defect');
  });

  it('keeps unknown types with neutral styling and no icon', () => {
    const meta = issueTypeMeta('Spike');
    expect(meta).toEqual({ label: 'Spike', tone: 'default', Icon: null });
  });

  it('trims surrounding whitespace', () => {
    expect(issueTypeMeta('  Story  ').tone).toBe('story');
  });
});
