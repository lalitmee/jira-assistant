import { toIso } from './lib/calendarDates';

export type Me = {
  accountId: string;
  displayName: string;
  siteName: string;
  siteUrl: string;
  avatarUrl?: string | null;
  /** True when the granted scopes allow creating and editing worklogs. */
  canWrite?: boolean;
};

export type IssueScope = 'assigned' | 'active-sprint' | 'reported';

export type IssueSummary = {
  key: string;
  summary: string;
  status: string | null;
  type: string | null;
  priority: string | null;
  dueDate: string | null;
  assignee?: string | null;
  sprints?: string[];
  updated?: string | null;
};

export type SprintIssueTotal = {
  issueKey: string;
  issueSummary: string;
  seconds: number;
  devEstHours: number | null;
  assignee?: string | null;
  status?: string | null;
  type?: string | null;
};

export type SprintGroup = {
  name: string;
  totalSeconds: number;
  issues: SprintIssueTotal[];
};

export type WorklogWriteInput = {
  issueKey: string;
  started: string;
  seconds: number;
  comment: string;
};

export type WorklogUpdateInput = {
  issueKey: string;
  worklogId: string;
  started: string;
  seconds: number;
  comment: string;
};

export type WorklogEntry = {
  id: string;
  issueKey: string;
  issueSummary: string;
  started: string;
  timeSpentSeconds: number;
  comment: string | null;
  /** Dev Est in hours; null when missing or zero. */
  devEstHours: number | null;
  /** Current user's total logged seconds on this issue (all time). */
  myTotalSeconds: number;
};

export type EstimateStatus = 'none' | 'under' | 'exact' | 'over';

export function estimateStatus(
  devEstHours: number | null | undefined,
  myTotalSeconds: number,
): EstimateStatus {
  if (devEstHours == null || !(devEstHours > 0)) return 'none';
  const estSeconds = Math.round(devEstHours * 3600);
  if (myTotalSeconds === estSeconds) return 'exact';
  if (myTotalSeconds > estSeconds) return 'over';
  return 'under';
}

export type DayBucket = {
  totalSeconds: number;
  worklogs: WorklogEntry[];
};

export type WorklogsResponse = {
  from: string;
  to: string;
  totalSeconds: number;
  days: Record<string, DayBucket>;
};

type ScriptMethod =
  | 'jiraProfile'
  | 'jiraLogout'
  | 'jiraAuthorize'
  | 'jiraWorklogs'
  | 'jiraProjects'
  | 'jiraAddWorklog'
  | 'jiraUpdateWorklog'
  | 'jiraDeleteWorklog'
  | 'jiraSearchIssues'
  | 'jiraSprintSummary';

type ScriptRunner = {
  withSuccessHandler(handler: (result: unknown) => void): ScriptRunner;
  withFailureHandler(handler: (error: Error) => void): ScriptRunner;
} & Record<ScriptMethod, (...args: (string | number)[]) => void>;

function scriptRunner() {
  return (window as Window & { google?: { script?: { run?: ScriptRunner } } }).google?.script?.run;
}

export function isAppsScript() {
  return Boolean(scriptRunner());
}

function scriptCall<T>(method: ScriptMethod, ...args: (string | number)[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const runner = scriptRunner();
    if (!runner) return reject(new Error('Apps Script is unavailable.'));
    runner
      .withSuccessHandler((result) => resolve(result as T))
      .withFailureHandler(reject)
      [method](...args);
  });
}

export function getJiraAuthorizationUrl() {
  return scriptCall<string>('jiraAuthorize');
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { error?: string }).error || res.statusText || 'Request failed';
    throw Object.assign(new Error(message), { status: res.status });
  }
  return data as T;
}

export async function fetchMe(): Promise<Me | null> {
  if (isAppsScript()) return scriptCall<Me | null>('jiraProfile');
  const res = await fetch('/api/me', { credentials: 'include' });
  if (res.status === 401) return null;
  return parseJson<Me>(res);
}

export async function logout(): Promise<void> {
  if (isAppsScript()) {
    await scriptCall('jiraLogout');
    return;
  }
  await fetch('/api/logout', { method: 'POST', credentials: 'include' });
}

export type DurationFormat = 'hm' | 'decimal';

export function formatDuration(totalSeconds: number, format: DurationFormat = 'hm'): string {
  if (format === 'decimal') {
    const hours = totalSeconds / 3600;
    if (hours === 0) return '0h';
    const rounded = Math.round(hours * 10) / 10;
    return `${rounded}h`;
  }

  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  if (h === 0 && m === 0) return '0h';
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function toIsoDate(d: Date): string {
  return toIso(d);
}

export function defaultRange(): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return { from: toIsoDate(start), to: toIsoDate(now) };
}

/** Full calendar month for (year, monthIndex). Caps "to" at today for the current month. */
export function monthRange(year: number, monthIndex: number): { from: string; to: string } {
  const start = new Date(year, monthIndex, 1);
  const end = new Date(year, monthIndex + 1, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const toDate =
    year === today.getFullYear() && monthIndex === today.getMonth() && end > today ? today : end;
  return { from: toIsoDate(start), to: toIsoDate(toDate) };
}

/** Shift relative to the month of `fromIso` by `delta` months (-1 / +1). */
export function shiftMonthRange(fromIso: string, delta: number): { from: string; to: string } {
  const d = new Date(`${fromIso}T00:00:00`);
  return monthRange(d.getFullYear(), d.getMonth() + delta);
}

export function canGoNextMonth(fromIso: string): boolean {
  const d = new Date(`${fromIso}T00:00:00`);
  const today = new Date();
  return !(d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth());
}

export function isCurrentMonth(fromIso: string): boolean {
  const d = new Date(`${fromIso}T00:00:00`);
  const today = new Date();
  return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth();
}

/** ISO date of the 1st of the calendar month containing `fromIso`. */
export function monthAnchor(fromIso: string): string {
  const d = new Date(`${fromIso}T00:00:00`);
  return toIsoDate(new Date(d.getFullYear(), d.getMonth(), 1));
}

/** Month anchors for a three-page window: previous, focus, next. */
export function monthWindowPages(focusAnchorIso: string): string[] {
  const anchor = monthAnchor(focusAnchorIso);
  return [shiftMonthRange(anchor, -1).from, anchor, shiftMonthRange(anchor, 1).from];
}

/** Signed month count from `fromAnchorIso` to `toAnchorIso`. */
export function monthDelta(fromAnchorIso: string, toAnchorIso: string): number {
  const from = new Date(`${monthAnchor(fromAnchorIso)}T00:00:00`);
  const to = new Date(`${monthAnchor(toAnchorIso)}T00:00:00`);
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
}

/** Inclusive month anchors from `fromAnchorIso` through `toAnchorIso`. */
export function monthAnchorsSpan(fromAnchorIso: string, toAnchorIso: string): string[] {
  const from = monthAnchor(fromAnchorIso);
  const to = monthAnchor(toAnchorIso);
  const delta = monthDelta(from, to);
  if (delta === 0) return [from];
  const step = delta > 0 ? 1 : -1;
  const anchors: string[] = [];
  for (let i = 0; i <= Math.abs(delta); i++) {
    anchors.push(shiftMonthRange(from, step * i).from);
  }
  return anchors;
}

/** Current calendar month, capped at today. */
export function currentMonthRange(): { from: string; to: string } {
  const today = new Date();
  return monthRange(today.getFullYear(), today.getMonth());
}

/** Full previous calendar month. */
export function lastMonthRange(): { from: string; to: string } {
  const today = new Date();
  return monthRange(today.getFullYear(), today.getMonth() - 1);
}

export const ROLLING_RANGE_7_DAYS = 7;
export const ROLLING_RANGE_30_DAYS = 30;

/** Inclusive rolling window ending today (e.g. 7 → today and the prior 6 days). */
export function lastNDaysRange(days: number): { from: string; to: string } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const from = new Date(today);
  from.setDate(from.getDate() - (days - 1));
  return { from: toIsoDate(from), to: toIsoDate(today) };
}

export function isSameRange(
  from: string,
  to: string,
  range: { from: string; to: string },
): boolean {
  return from === range.from && to === range.to;
}

export function spanDays(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00`);
  const b = new Date(`${to}T00:00:00`);
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000) + 1;
}

export function rangeLabelParts(from: string, to: string): { year: string; range: string } {
  const a = new Date(`${from}T00:00:00`);
  const b = new Date(`${to}T00:00:00`);
  const year =
    a.getFullYear() === b.getFullYear()
      ? String(a.getFullYear())
      : `${a.getFullYear()} – ${b.getFullYear()}`;
  const day = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (from === to) return { year, range: day(a) };
  return { year, range: `${day(a)} – ${day(b)}` };
}

export const MAX_RANGE_DAYS = 93;

function addDays(from: string, days: number): string {
  const d = new Date(`${from}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** Split an inclusive range into API-sized chunks (max 93 days each). */
export function splitDateRange(
  from: string,
  to: string,
  maxDays = MAX_RANGE_DAYS,
): Array<{ from: string; to: string }> {
  if (spanDays(from, to) <= maxDays) return [{ from, to }];

  const chunks: Array<{ from: string; to: string }> = [];
  let curFrom = from;
  while (curFrom <= to) {
    const chunkTo = addDays(curFrom, maxDays - 1);
    const boundedTo = chunkTo > to ? to : chunkTo;
    chunks.push({ from: curFrom, to: boundedTo });
    curFrom = addDays(boundedTo, 1);
  }
  return chunks;
}

export function mergeWorklogsResponses(responses: WorklogsResponse[]): WorklogsResponse {
  if (responses.length === 0) {
    return { from: '', to: '', totalSeconds: 0, days: {} };
  }
  if (responses.length === 1) return responses[0];

  let from = responses[0].from;
  let to = responses[0].to;
  const days: Record<string, DayBucket> = {};

  for (const response of responses) {
    if (response.from < from) from = response.from;
    if (response.to > to) to = response.to;
    for (const [iso, bucket] of Object.entries(response.days)) {
      days[iso] = bucket;
    }
  }

  let totalSeconds = 0;
  for (const bucket of Object.values(days)) {
    totalSeconds += bucket.totalSeconds;
  }

  return { from, to, totalSeconds, days };
}

export type JiraProject = {
  key: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  projectTypeKey?: string;
};

export async function fetchProjects(query = ''): Promise<JiraProject[]> {
  if (isAppsScript()) {
    const result = await scriptCall<{ projects: JiraProject[] } | ScriptFailure>(
      'jiraProjects',
      query,
    );
    return unwrapScriptResult(result).projects;
  }
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  const qs = params.toString();
  const res = await fetch(`/api/projects${qs ? `?${qs}` : ''}`, { credentials: 'include' });
  const data = await parseJson<{ projects: JiraProject[] }>(res);
  return data.projects;
}

async function fetchWorklogsSingle(
  from: string,
  to: string,
  project = '',
): Promise<WorklogsResponse> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (isAppsScript()) {
    const result = await scriptCall<WorklogsResponse | { status: number; error: string }>(
      'jiraWorklogs',
      from,
      to,
      tz,
      project,
    );
    if ('error' in result) throw Object.assign(new Error(result.error), { status: result.status });
    return result;
  }
  const params = new URLSearchParams({ from, to, tz });
  if (project) params.set('project', project);
  const res = await fetch(`/api/worklogs?${params}`, {
    credentials: 'include',
    headers: { 'X-Timezone': tz },
  });
  return parseJson<WorklogsResponse>(res);
}

/** Apps Script returns `{ status, error }` instead of rejecting, so unwrap it here. */
type ScriptFailure = { status: number; error: string };
type ScriptWriteResult = { worklogId: string | null } | ScriptFailure;

function unwrapScriptResult<T>(result: T | ScriptFailure): T {
  if (result && typeof result === 'object' && 'error' in result) {
    const failure = result;
    throw Object.assign(new Error(failure.error), { status: failure.status });
  }
  return result;
}

export async function searchIssues(
  query: string,
  scope: IssueScope = 'assigned',
  project = '',
): Promise<IssueSummary[]> {
  if (isAppsScript()) {
    const result = await scriptCall<{ issues: IssueSummary[] } | ScriptFailure>(
      'jiraSearchIssues',
      query,
      scope,
      project,
    );
    return unwrapScriptResult(result).issues;
  }
  const params = new URLSearchParams({ q: query, scope });
  if (project) params.set('project', project);
  const res = await fetch(`/api/issues?${params}`, { credentials: 'include' });
  const data = await parseJson<{ issues: IssueSummary[] }>(res);
  return data.issues;
}

export async function addWorklog(input: WorklogWriteInput): Promise<void> {
  if (isAppsScript()) {
    const result = await scriptCall<ScriptWriteResult>(
      'jiraAddWorklog',
      input.issueKey,
      input.started,
      input.seconds,
      input.comment,
    );
    unwrapScriptResult(result);
    return;
  }
  const res = await fetch('/api/worklogs', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  await parseJson<{ ok: boolean }>(res);
}

export async function updateWorklog(input: WorklogUpdateInput): Promise<void> {
  if (isAppsScript()) {
    const result = await scriptCall<ScriptWriteResult>(
      'jiraUpdateWorklog',
      input.issueKey,
      input.worklogId,
      input.started,
      input.seconds,
      input.comment,
    );
    unwrapScriptResult(result);
    return;
  }
  const res = await fetch(
    `/api/worklogs/${encodeURIComponent(input.issueKey)}/${encodeURIComponent(input.worklogId)}`,
    {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );
  await parseJson<{ ok: boolean }>(res);
}

export async function deleteWorklog(issueKey: string, worklogId: string): Promise<void> {
  if (isAppsScript()) {
    const result = await scriptCall<ScriptWriteResult>('jiraDeleteWorklog', issueKey, worklogId);
    unwrapScriptResult(result);
    return;
  }
  const res = await fetch(
    `/api/worklogs/${encodeURIComponent(issueKey)}/${encodeURIComponent(worklogId)}`,
    { method: 'DELETE', credentials: 'include' },
  );
  await parseJson<{ ok: boolean }>(res);
}

export async function fetchSprintSummary(
  from: string,
  to: string,
  project = '',
): Promise<SprintGroup[]> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (isAppsScript()) {
    const result = await scriptCall<{ sprints: SprintGroup[] } | ScriptFailure>(
      'jiraSprintSummary',
      from,
      to,
      tz,
      project,
    );
    return unwrapScriptResult(result).sprints;
  }
  const params = new URLSearchParams({ from, to, tz });
  if (project) params.set('project', project);
  const res = await fetch(`/api/sprints?${params}`, {
    credentials: 'include',
    headers: { 'X-Timezone': tz },
  });
  const data = await parseJson<{ sprints: SprintGroup[] }>(res);
  return data.sprints;
}

export async function fetchWorklogs(
  from: string,
  to: string,
  project = '',
): Promise<WorklogsResponse> {
  const chunks = splitDateRange(from, to);
  if (chunks.length === 1) return fetchWorklogsSingle(chunks[0].from, chunks[0].to, project);
  const results = await Promise.all(
    chunks.map((chunk) => fetchWorklogsSingle(chunk.from, chunk.to, project)),
  );
  return mergeWorklogsResponses(results);
}
