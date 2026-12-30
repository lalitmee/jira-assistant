/**
 * Sprint grouping for the sprint summary view. Pure and host-agnostic so the
 * Apps Script build can bundle it.
 *
 * Sprints are read from the issue's Sprint field rather than the Agile API, so
 * no board scope is required beyond the worklog scopes already granted.
 */

export const NO_SPRINT_LABEL = 'No sprint';

export type SprintWorklog = {
  issueKey: string;
  issueSummary: string;
  timeSpentSeconds: number;
  devEstHours: number | null;
  assignee?: string | null;
  status?: string | null;
  type?: string | null;
};

export type SprintIssueTotal = {
  issueKey: string;
  issueSummary: string;
  seconds: number;
  devEstHours: number | null;
  assignee: string | null;
  status: string | null;
  type: string | null;
};

export type SprintGroup = {
  name: string;
  totalSeconds: number;
  issues: SprintIssueTotal[];
};

/** A Jira sprint field value is an array of strings such as `"Sprint 12"`. */
export function sprintNamesFromField(value: unknown): string[] {
  if (value == null) return [];
  const raw = Array.isArray(value) ? value : [value];
  const names: string[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      const name = entry.trim();
      if (name) names.push(name);
      continue;
    }
    if (entry && typeof entry === 'object') {
      const name = (entry as { name?: unknown }).name;
      if (typeof name === 'string' && name.trim()) names.push(name.trim());
    }
  }
  return names;
}

function emptySprint(name: string): SprintGroup {
  return { name, totalSeconds: 0, issues: [] };
}

function addToSprint(sprint: SprintGroup, entry: SprintWorklog): void {
  sprint.totalSeconds += entry.timeSpentSeconds;
  const existing = sprint.issues.find((issue) => issue.issueKey === entry.issueKey);
  if (existing) {
    existing.seconds += entry.timeSpentSeconds;
    if (existing.devEstHours == null && entry.devEstHours != null) {
      existing.devEstHours = entry.devEstHours;
    }
    if (!existing.assignee && entry.assignee) existing.assignee = entry.assignee;
    if (!existing.status && entry.status) existing.status = entry.status;
    if (!existing.type && entry.type) existing.type = entry.type;
    return;
  }
  sprint.issues.push({
    issueKey: entry.issueKey,
    issueSummary: entry.issueSummary,
    seconds: entry.timeSpentSeconds,
    devEstHours: entry.devEstHours,
    assignee: entry.assignee ?? null,
    status: entry.status ?? null,
    type: entry.type ?? null,
  });
}

/**
 * Groups worklogs by sprint name, then by issue. An issue carrying more than one
 * sprint contributes its time to each, which is how Jira reports multi-sprint
 * carry-over. Issues with no sprint collect under `No sprint`, sorted last.
 */
export function groupWorklogsBySprint(
  entries: SprintWorklog[],
  sprintByIssue: Record<string, string[]>,
): SprintGroup[] {
  const byName = new Map<string, SprintGroup>();

  for (const entry of entries) {
    const names = sprintByIssue[entry.issueKey]?.length
      ? sprintByIssue[entry.issueKey]
      : [NO_SPRINT_LABEL];
    for (const name of names) {
      let sprint = byName.get(name);
      if (!sprint) {
        sprint = emptySprint(name);
        byName.set(name, sprint);
      }
      addToSprint(sprint, entry);
    }
  }

  for (const sprint of byName.values()) {
    sprint.issues.sort((a, b) => b.seconds - a.seconds);
  }

  return Array.from(byName.values()).sort((a, b) => {
    if (a.name === NO_SPRINT_LABEL) return 1;
    if (b.name === NO_SPRINT_LABEL) return -1;
    if (b.totalSeconds !== a.totalSeconds) return b.totalSeconds - a.totalSeconds;
    return a.name.localeCompare(b.name);
  });
}
