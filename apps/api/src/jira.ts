import {
  assertDateRange,
  DEV_EST_FIELD,
  groupWorklogsByDay,
  type WorklogEntry,
  withIssueTotals,
} from './dates.js';
import { ATLASSIAN_SCOPES, env } from './env.js';
import type { SessionData } from './session.js';
import {
  groupWorklogsBySprint,
  type SprintGroup,
  type SprintWorklog,
  sprintNamesFromField,
} from './sprints.js';
import { canWriteWorklogs, parseGrantedScopes, type WorklogPayload } from './worklogWrite.js';

/** Fallback Jira Sprint field ID when `/rest/api/3/field` cannot be read. */
const DEFAULT_SPRINT_FIELD = 'customfield_10020';

const sprintFieldCache = new Map<string, string>();

type JiraFieldDef = {
  id?: string;
  name?: string;
  schema?: { custom?: string };
};

/**
 * Discovers the Sprint custom field ID for a Jira Cloud site once per cloudId,
 * avoiding a hardcoded `customfield_10020` assumption across sites.
 */
async function resolveSprintField(
  session: SessionData,
): Promise<{ fieldId: string; session: SessionData }> {
  const cached = sprintFieldCache.get(session.cloudId);
  if (cached) return { fieldId: cached, session };

  try {
    const { res, session: next } = await jiraFetch(session, '/rest/api/3/field');
    if (res.ok) {
      const fields = (await res.json()) as JiraFieldDef[];
      const match =
        fields.find((f) => f.schema?.custom === 'com.pyxis.greenhopper.jira:gh-sprint') ??
        fields.find((f) => f.name?.toLowerCase() === 'sprint' && f.id?.startsWith('customfield_'));
      const fieldId = match?.id ?? DEFAULT_SPRINT_FIELD;
      sprintFieldCache.set(next.cloudId, fieldId);
      return { fieldId, session: next };
    }
    return { fieldId: DEFAULT_SPRINT_FIELD, session: next };
  } catch {
    return { fieldId: DEFAULT_SPRINT_FIELD, session };
  }
}

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
};

type AccessibleResource = {
  id: string;
  url: string;
  name: string;
  scopes: string[];
};

type JiraMyself = {
  accountId: string;
  displayName: string;
  avatarUrls?: {
    '16x16'?: string;
    '24x24'?: string;
    '32x32'?: string;
    '48x48'?: string;
  };
};

export function pickAvatarUrl(myself: JiraMyself): string | undefined {
  const urls = myself.avatarUrls;
  if (!urls) return undefined;
  return urls['48x48'] || urls['32x32'] || urls['24x24'] || urls['16x16'];
}

type JiraIssue = {
  id: string;
  key: string;
  fields?: {
    summary?: string;
    worklog?: {
      startAt: number;
      maxResults: number;
      total: number;
      worklogs: JiraWorklog[];
    };
    customfield_10301?: number | null;
    status?: { name?: string };
    issuetype?: { name?: string };
    priority?: { name?: string };
    duedate?: string | null;
    assignee?: { displayName?: string } | null;
    updated?: string;
    [key: string]: unknown;
  };
};

type JiraWorklog = {
  id: string;
  started: string;
  timeSpentSeconds: number;
  comment?: unknown;
  author?: { accountId?: string };
};

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchWithRetry(url: string, init: RequestInit, attempts = 3): Promise<Response> {
  let last: Response | null = null;
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, init);
    if (res.status !== 429) return res;
    last = res;
    const retryAfter = Number(res.headers.get('retry-after') || '1');
    await sleep(Math.min(Math.max(retryAfter, 1), 5) * 1000);
  }
  return last!;
}

export function buildAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    audience: 'api.atlassian.com',
    client_id: env.atlassianClientId,
    scope: ATLASSIAN_SCOPES,
    redirect_uri: env.atlassianRedirectUri,
    state,
    response_type: 'code',
    prompt: 'consent',
  });
  return `https://auth.atlassian.com/authorize?${params.toString()}`;
}

export async function exchangeCode(code: string): Promise<TokenResponse> {
  const res = await fetch('https://auth.atlassian.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: env.atlassianClientId,
      client_secret: env.atlassianClientSecret,
      code,
      redirect_uri: env.atlassianRedirectUri,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw Object.assign(new Error(`Token exchange failed: ${res.status} ${body}`), { status: 502 });
  }
  return res.json() as Promise<TokenResponse>;
}

export async function refreshAccessToken(refreshToken: string): Promise<TokenResponse> {
  const res = await fetch('https://auth.atlassian.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      client_id: env.atlassianClientId,
      client_secret: env.atlassianClientSecret,
      refresh_token: refreshToken,
    }),
  });
  if (!res.ok) {
    throw Object.assign(new Error('Session expired — reconnect to Jira'), { status: 401 });
  }
  return res.json() as Promise<TokenResponse>;
}

export async function getAccessibleResources(accessToken: string): Promise<AccessibleResource[]> {
  const res = await fetch('https://api.atlassian.com/oauth/token/accessible-resources', {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  if (!res.ok) {
    throw Object.assign(new Error('Could not list Jira sites'), { status: 502 });
  }
  return res.json() as Promise<AccessibleResource[]>;
}

function jiraBase(cloudId: string): string {
  return `https://api.atlassian.com/ex/jira/${cloudId}`;
}

async function jiraFetch(
  session: SessionData,
  path: string,
  init: RequestInit = {},
): Promise<{ res: Response; session: SessionData }> {
  let current = session;
  const doFetch = (token: string) =>
    fetchWithRetry(`${jiraBase(current.cloudId)}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init.headers || {}),
      },
    });

  let res = await doFetch(current.accessToken);
  if (res.status === 401 && current.refreshToken) {
    const tokens = await refreshAccessToken(current.refreshToken);
    current = {
      ...current,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token || current.refreshToken,
      expiresAt: Date.now() + tokens.expires_in * 1000,
    };
    res = await doFetch(current.accessToken);
  }
  return { res, session: current };
}

/** Shared session for parallel Jira calls (serialize token refresh). */
class SessionGate {
  private session: SessionData;
  private refreshPromise: Promise<void> | null = null;

  constructor(session: SessionData) {
    this.session = session;
  }

  get(): SessionData {
    return this.session;
  }

  async fetch(path: string, init: RequestInit = {}): Promise<Response> {
    const run = async (): Promise<Response> => {
      const current = this.session;
      const res = await fetchWithRetry(`${jiraBase(current.cloudId)}${path}`, {
        ...init,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${current.accessToken}`,
          ...(init.headers || {}),
        },
      });
      if (res.status !== 401 || !current.refreshToken) return res;

      if (!this.refreshPromise) {
        this.refreshPromise = (async () => {
          const tokens = await refreshAccessToken(this.session.refreshToken);
          this.session = {
            ...this.session,
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token || this.session.refreshToken,
            expiresAt: Date.now() + tokens.expires_in * 1000,
          };
        })().finally(() => {
          this.refreshPromise = null;
        });
      }
      await this.refreshPromise;

      return fetchWithRetry(`${jiraBase(this.session.cloudId)}${path}`, {
        ...init,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.session.accessToken}`,
          ...(init.headers || {}),
        },
      });
    };

    return run();
  }
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function fetchMyself(
  session: SessionData,
): Promise<{ myself: JiraMyself; session: SessionData }> {
  const { res, session: next } = await jiraFetch(session, '/rest/api/3/myself');
  if (!res.ok) {
    throw Object.assign(new Error('Failed to load Jira profile'), {
      status: res.status === 401 ? 401 : 502,
    });
  }
  const myself = (await res.json()) as JiraMyself;
  return { myself, session: next };
}

function extractComment(comment: unknown): string | null {
  if (comment == null) return null;
  if (typeof comment === 'string') return comment.trim() || null;
  // ADF simplified: collect text nodes
  const texts: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as { type?: string; text?: string; content?: unknown[] };
    if (n.type === 'text' && n.text) texts.push(n.text);
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(comment);
  const joined = texts.join('').trim();
  return joined || null;
}

async function searchIssues(
  session: SessionData,
  jql: string,
  sprintField: string,
): Promise<{ issues: JiraIssue[]; session: SessionData }> {
  const issues: JiraIssue[] = [];
  let nextPageToken: string | undefined;
  let current = session;

  // Prefer new search/jql endpoint; fall back to classic search if needed
  for (;;) {
    const body: Record<string, unknown> = {
      jql,
      maxResults: 100,
      fields: ['summary', 'worklog', 'assignee', 'status', 'issuetype', DEV_EST_FIELD, sprintField],
    };
    if (nextPageToken) body.nextPageToken = nextPageToken;

    const { res, session: next } = await jiraFetch(current, '/rest/api/3/search/jql', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    current = next;

    if (res.status === 404 || res.status === 410) {
      return searchIssuesClassic(current, jql, sprintField);
    }
    if (!res.ok) {
      const text = await res.text();
      throw Object.assign(new Error(`Jira search failed: ${res.status} ${text}`), { status: 502 });
    }

    const data = (await res.json()) as {
      issues?: JiraIssue[];
      nextPageToken?: string;
      isLast?: boolean;
    };
    issues.push(...(data.issues || []));
    if (data.isLast || !data.nextPageToken) break;
    nextPageToken = data.nextPageToken;
  }

  return { issues, session: current };
}

async function searchIssuesClassic(
  session: SessionData,
  jql: string,
  sprintField: string,
): Promise<{ issues: JiraIssue[]; session: SessionData }> {
  const issues: JiraIssue[] = [];
  let startAt = 0;
  let current = session;

  for (;;) {
    const { res, session: next } = await jiraFetch(
      current,
      `/rest/api/3/search?jql=${encodeURIComponent(jql)}&startAt=${startAt}&maxResults=100&fields=summary,worklog,assignee,status,issuetype,${DEV_EST_FIELD},${sprintField}`,
    );
    current = next;
    if (!res.ok) {
      const text = await res.text();
      throw Object.assign(new Error(`Jira search failed: ${res.status} ${text}`), { status: 502 });
    }
    const data = (await res.json()) as {
      issues: JiraIssue[];
      startAt: number;
      maxResults: number;
      total: number;
    };
    issues.push(...data.issues);
    startAt += data.maxResults;
    if (startAt >= data.total || data.issues.length === 0) break;
  }

  return { issues, session: current };
}

async function fetchIssueWorklogsAll(gate: SessionGate, issueKey: string): Promise<JiraWorklog[]> {
  const all: JiraWorklog[] = [];
  let startAt = 0;

  for (;;) {
    const res = await gate.fetch(
      `/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog?startAt=${startAt}&maxResults=100`,
    );
    if (!res.ok) {
      const text = await res.text();
      throw Object.assign(
        new Error(`Worklog fetch failed for ${issueKey}: ${res.status} ${text}`),
        {
          status: 502,
        },
      );
    }
    const data = (await res.json()) as {
      worklogs: JiraWorklog[];
      startAt: number;
      maxResults: number;
      total: number;
    };
    all.push(...data.worklogs);
    startAt += data.maxResults;
    if (startAt >= data.total || data.worklogs.length === 0) break;
  }

  return all;
}

function embeddedWorklogsComplete(issue: JiraIssue): JiraWorklog[] | null {
  const wl = issue.fields?.worklog;
  if (!wl) return null;
  if (wl.total <= (wl.worklogs?.length || 0)) return wl.worklogs || [];
  return null;
}

function readDevEstHours(issue: JiraIssue): number | null {
  const raw = issue.fields?.[DEV_EST_FIELD];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null;
  return raw;
}

function toEntries(issue: JiraIssue, worklogs: JiraWorklog[], accountId: string): WorklogEntry[] {
  const devEstHours = readDevEstHours(issue);
  const entries: WorklogEntry[] = [];
  for (const wl of worklogs) {
    if (wl.author?.accountId && wl.author.accountId !== accountId) continue;
    entries.push({
      id: wl.id,
      issueKey: issue.key,
      issueSummary: issue.fields?.summary || issue.key,
      started: wl.started,
      timeSpentSeconds: wl.timeSpentSeconds || 0,
      comment: extractComment(wl.comment),
      devEstHours,
      myTotalSeconds: 0,
    });
  }
  return entries;
}

export async function buildSessionAfterOAuth(code: string): Promise<SessionData> {
  const tokens = await exchangeCode(code);
  const resources = await getAccessibleResources(tokens.access_token);

  const summary = resources.map((r) => ({
    name: r.name,
    url: r.url,
    scopes: r.scopes,
  }));
  console.log('OAuth accessible-resources:', JSON.stringify(summary));

  const jiraSites = resources.filter((r) =>
    (r.scopes || []).some((s) => s.toLowerCase().includes('jira')),
  );
  const site = jiraSites[0] || resources[0];
  if (!site) {
    throw Object.assign(
      new Error(
        'No Jira Cloud site was granted. In Atlassian Developer Console → your app → Permissions, add “Jira API” and enable read:jira-work, read:jira-user, then connect again and select your site on the consent screen.',
      ),
      { status: 400 },
    );
  }

  let session: SessionData = {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token || '',
    expiresAt: Date.now() + tokens.expires_in * 1000,
    cloudId: site.id,
    siteUrl: site.url,
    siteName: site.name,
    accountId: '',
    displayName: '',
    scopes: parseGrantedScopes(tokens.scope),
  };

  const { myself, session: next } = await fetchMyself(session);
  session = {
    ...next,
    accountId: myself.accountId,
    displayName: myself.displayName,
    avatarUrl: pickAvatarUrl(myself),
  };
  return session;
}

function sanitizeProjectKey(project?: string): string {
  if (!project) return '';
  const trimmed = project.trim().toUpperCase();
  return /^[A-Z][A-Z0-9_]{0,19}$/.test(trimmed) ? trimmed : '';
}

export type JiraProject = {
  key: string;
  name: string;
  description?: string;
  avatarUrl?: string;
  projectTypeKey?: string;
};

type RawJiraProject = {
  key?: string;
  name?: string;
  description?: string;
  avatarUrls?: Record<string, string>;
  projectTypeKey?: string;
};

function mapJiraProject(p: RawJiraProject): JiraProject | null {
  if (!p.key || !p.name) return null;
  return {
    key: p.key,
    name: p.name,
    description: p.description?.trim() || undefined,
    avatarUrl: p.avatarUrls?.['48x48'] ?? p.avatarUrls?.['32x32'] ?? p.avatarUrls?.['24x24'],
    projectTypeKey: p.projectTypeKey || undefined,
  };
}

export async function fetchProjects(
  session: SessionData,
  query = '',
): Promise<{ projects: JiraProject[]; session: SessionData }> {
  const trimmed = query.trim();
  const params = new URLSearchParams({
    maxResults: '50',
    orderBy: 'name',
    expand: 'description',
  });
  if (trimmed) params.set('query', trimmed);

  let next = session;
  const seen = new Set<string>();
  const projects: JiraProject[] = [];

  if (!trimmed) {
    try {
      const recent = await jiraFetch(next, '/project/recent?expand=description');
      next = recent.session;
      if (recent.res.ok) {
        const list = (await recent.res.json()) as RawJiraProject[];
        for (const raw of list) {
          const mapped = mapJiraProject(raw);
          if (mapped && !seen.has(mapped.key)) {
            seen.add(mapped.key);
            projects.push(mapped);
          }
        }
      }
    } catch {
      // Fall back to /project/search if /project/recent is unavailable.
    }
  }

  const { res, session: afterSearch } = await jiraFetch(next, `/project/search?${params}`);
  next = afterSearch;
  if (!res.ok) {
    throw new Error(`Jira projects failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as { values?: RawJiraProject[] };
  for (const raw of data.values ?? []) {
    const mapped = mapJiraProject(raw);
    if (mapped && !seen.has(mapped.key)) {
      seen.add(mapped.key);
      projects.push(mapped);
    }
  }
  return { projects, session: next };
}

export async function fetchWorklogsForRange(
  session: SessionData,
  from: string,
  to: string,
  timeZone: string,
  project?: string,
): Promise<{
  from: string;
  to: string;
  totalSeconds: number;
  days: ReturnType<typeof groupWorklogsByDay>['days'];
  sprintByIssue: Record<string, string[]>;
  issueMeta: Record<
    string,
    { assignee: string | null; status: string | null; type: string | null }
  >;
  session: SessionData;
}> {
  assertDateRange(from, to);
  const startedAt = Date.now();
  const { fieldId: sprintField, session: afterField } = await resolveSprintField(session);
  const safeProject = sanitizeProjectKey(project);
  const projectClause = safeProject ? ` AND project = "${safeProject}"` : '';
  const jql = `worklogAuthor = currentUser() AND worklogDate >= "${from}" AND worklogDate <= "${to}"${projectClause} ORDER BY updated DESC`;
  const { issues, session: afterSearch } = await searchIssues(afterField, jql, sprintField);
  const gate = new SessionGate(afterSearch);

  const needsFetch: JiraIssue[] = [];
  const entries: WorklogEntry[] = [];
  const sprintByIssue: Record<string, string[]> = {};
  const issueMeta: Record<
    string,
    { assignee: string | null; status: string | null; type: string | null }
  > = {};

  for (const issue of issues) {
    const names = sprintNamesFromField(issue.fields?.[sprintField]);
    if (names.length) sprintByIssue[issue.key] = names;
    issueMeta[issue.key] = {
      assignee: issue.fields?.assignee?.displayName ?? null,
      status: issue.fields?.status?.name ?? null,
      type: issue.fields?.issuetype?.name ?? null,
    };
    const embedded = embeddedWorklogsComplete(issue);
    if (embedded) {
      entries.push(...toEntries(issue, embedded, afterSearch.accountId));
    } else {
      needsFetch.push(issue);
    }
  }

  const fetched = await mapPool(needsFetch, 8, async (issue) => {
    const worklogs = await fetchIssueWorklogsAll(gate, issue.key);
    return toEntries(issue, worklogs, afterSearch.accountId);
  });
  for (const batch of fetched) entries.push(...batch);

  const enriched = withIssueTotals(entries);
  const grouped = groupWorklogsByDay(enriched, from, to, timeZone);
  console.log(
    `worklogs range ${from}..${to}: ${issues.length} issues, ${needsFetch.length} extra fetches, ${entries.length} entries, ${Date.now() - startedAt}ms`,
  );
  return { from, to, ...grouped, sprintByIssue, issueMeta, session: gate.get() };
}

/** Sprint summary for a range, built from the same worklog search the calendar uses. */
export async function fetchSprintSummary(
  session: SessionData,
  from: string,
  to: string,
  timeZone: string,
  project?: string,
): Promise<{ from: string; to: string; sprints: SprintGroup[]; session: SessionData }> {
  const result = await fetchWorklogsForRange(session, from, to, timeZone, project);
  const entries: SprintWorklog[] = [];
  for (const bucket of Object.values(result.days)) {
    for (const worklog of bucket.worklogs) {
      const meta = result.issueMeta[worklog.issueKey];
      entries.push({
        issueKey: worklog.issueKey,
        issueSummary: worklog.issueSummary,
        timeSpentSeconds: worklog.timeSpentSeconds,
        devEstHours: worklog.devEstHours,
        assignee: meta?.assignee ?? null,
        status: meta?.status ?? null,
        type: meta?.type ?? null,
      });
    }
  }
  return {
    from,
    to,
    sprints: groupWorklogsBySprint(entries, result.sprintByIssue),
    session: result.session,
  };
}

export type IssueScope = 'assigned' | 'active-sprint' | 'reported';

export type IssueSummary = {
  key: string;
  summary: string;
  status: string | null;
  type: string | null;
  priority: string | null;
  dueDate: string | null;
  assignee: string | null;
  sprints: string[];
  updated: string | null;
};

const ISSUE_PICKER_FIELDS = [
  'summary',
  'status',
  'issuetype',
  'priority',
  'duedate',
  'assignee',
  'updated',
];

function scopeJql(scope: IssueScope): string {
  if (scope === 'active-sprint') return 'sprint in openSprints() AND statusCategory != Done';
  if (scope === 'reported') return 'reporter = currentUser() AND statusCategory != Done';
  return 'assignee = currentUser() AND statusCategory != Done';
}

/** Open issues for the selected scope, optionally narrowed by free text. */
export async function searchMyIssues(
  session: SessionData,
  query: string,
  scope: IssueScope = 'assigned',
  project?: string,
): Promise<{ issues: IssueSummary[]; session: SessionData }> {
  const { fieldId: sprintField, session: afterField } = await resolveSprintField(session);
  const trimmed = query.trim().replace(/"/g, '');
  const safeProject = sanitizeProjectKey(project);
  let jql = scopeJql(scope);
  if (safeProject) jql += ` AND project = "${safeProject}"`;
  if (trimmed) {
    const escaped = trimmed.replace(/[\\^~!(){}[\]+-]/g, ' ');
    jql += ` AND (text ~ "${escaped}" OR key = "${escaped.toUpperCase()}")`;
  }
  jql += ' ORDER BY updated DESC';

  const { res, session: next } = await jiraFetch(afterField, '/rest/api/3/search/jql', {
    method: 'POST',
    body: JSON.stringify({
      jql,
      maxResults: 50,
      fields: [...ISSUE_PICKER_FIELDS, sprintField],
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw Object.assign(new Error(`Issue search failed: ${res.status} ${text}`), { status: 502 });
  }
  const data = (await res.json()) as { issues?: JiraIssue[] };
  const issues = (data.issues ?? []).map((issue) => ({
    key: issue.key,
    summary: issue.fields?.summary ?? issue.key,
    status: issue.fields?.status?.name ?? null,
    type: issue.fields?.issuetype?.name ?? null,
    priority: issue.fields?.priority?.name ?? null,
    dueDate: issue.fields?.duedate ?? null,
    assignee: issue.fields?.assignee?.displayName ?? null,
    sprints: sprintNamesFromField(issue.fields?.[sprintField]),
    updated: issue.fields?.updated ?? null,
  }));
  return { issues, session: next };
}

function assertWritable(session: SessionData): void {
  if (!canWriteWorklogs(session.scopes)) {
    throw Object.assign(
      new Error('Reconnect to Jira to allow logging work. The write permission was not granted.'),
      { status: 403 },
    );
  }
}

async function writeWorklog(
  session: SessionData,
  method: 'POST' | 'PUT',
  path: string,
  payload: unknown,
): Promise<{ worklogId: string | null; session: SessionData }> {
  assertWritable(session);
  const { res, session: next } = await jiraFetch(session, path, {
    method,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text();
    const message = extractJiraError(text) ?? `Jira rejected the worklog (${res.status})`;
    throw Object.assign(new Error(message), { status: res.status === 403 ? 403 : 400 });
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { worklogId: data.id ?? null, session: next };
}

/** Pull `errorMessages`/`errors` out of a Jira error body so the user sees the real reason. */
function extractJiraError(text: string): string | null {
  try {
    const data = JSON.parse(text) as {
      errorMessages?: string[];
      errors?: Record<string, string>;
    };
    const parts = [...(data.errorMessages ?? []), ...Object.values(data.errors ?? {})].filter(
      Boolean,
    );
    return parts.length ? parts.join(' ') : null;
  } catch {
    return text.trim().slice(0, 300) || null;
  }
}

export async function addWorklog(
  session: SessionData,
  issueKey: string,
  payload: WorklogPayload,
): Promise<{ worklogId: string | null; session: SessionData }> {
  return writeWorklog(
    session,
    'POST',
    `/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog`,
    payload,
  );
}

export async function updateWorklog(
  session: SessionData,
  issueKey: string,
  worklogId: string,
  payload: WorklogPayload,
): Promise<{ worklogId: string | null; session: SessionData }> {
  return writeWorklog(
    session,
    'PUT',
    `/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog/${encodeURIComponent(worklogId)}`,
    payload,
  );
}

export async function deleteWorklog(
  session: SessionData,
  issueKey: string,
  worklogId: string,
): Promise<{ session: SessionData }> {
  assertWritable(session);
  const { res, session: next } = await jiraFetch(
    session,
    `/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog/${encodeURIComponent(worklogId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    const text = await res.text();
    const message = extractJiraError(text) ?? `Jira rejected the delete (${res.status})`;
    throw Object.assign(new Error(message), { status: res.status === 403 ? 403 : 400 });
  }
  return { session: next };
}
