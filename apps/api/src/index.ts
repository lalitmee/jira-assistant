import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { assertDateRange } from './dates.js';
import { env } from './env.js';
import {
  addWorklog,
  buildAuthorizeUrl,
  buildSessionAfterOAuth,
  deleteWorklog,
  fetchMyself,
  fetchProjects,
  fetchSprintSummary,
  fetchWorklogsForRange,
  pickAvatarUrl,
  searchMyIssues,
  updateWorklog,
} from './jira.js';
import {
  clearOAuthState,
  clearSession,
  getOAuthState,
  getSession,
  setOAuthState,
  setSession,
} from './session.js';
import { buildWorklogPayload, canWriteWorklogs, parseDurationToSeconds } from './worklogWrite.js';

const app = new Hono();

app.use(
  '*',
  cors({
    origin: env.webOrigin,
    credentials: true,
  }),
);

app.get('/health', (c) => c.json({ ok: true }));

app.get('/auth/jira', (c) => {
  const state = randomBytes(16).toString('hex');
  setOAuthState(c, state);
  return c.redirect(buildAuthorizeUrl(state), 302);
});

app.get('/auth/callback', async (c) => {
  const error = c.req.query('error');
  if (error) {
    return c.redirect(
      `${env.webOrigin}/?authError=${encodeURIComponent('Connection cancelled')}`,
      302,
    );
  }

  const code = c.req.query('code');
  const state = c.req.query('state');
  const expected = getOAuthState(c);
  clearOAuthState(c);

  if (!code || !state || !expected || state !== expected) {
    return c.redirect(
      `${env.webOrigin}/?authError=${encodeURIComponent('Login failed — try again')}`,
      302,
    );
  }

  try {
    const session = await buildSessionAfterOAuth(code);
    await setSession(c, session);
    console.log(`OAuth OK: ${session.displayName} @ ${session.siteName}`);
    return c.redirect(`${env.webOrigin}/`, 302);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed';
    console.error('OAuth callback failed:', message);
    return c.redirect(`${env.webOrigin}/?authError=${encodeURIComponent(message)}`, 302);
  }
});

app.post('/api/logout', (c) => {
  clearSession(c);
  return c.json({ ok: true });
});

app.get('/api/me', async (c) => {
  let session = await getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  // Backfill avatar for sessions created before avatarUrl existed.
  if (!session.avatarUrl) {
    try {
      const { myself, session: next } = await fetchMyself(session);
      session = {
        ...next,
        accountId: myself.accountId || session.accountId,
        displayName: myself.displayName || session.displayName,
        avatarUrl: pickAvatarUrl(myself) || session.avatarUrl,
      };
      await setSession(c, session);
    } catch {
      // Keep session as-is; UI falls back to initials.
    }
  }

  return c.json({
    accountId: session.accountId,
    displayName: session.displayName,
    siteName: session.siteName,
    siteUrl: session.siteUrl,
    avatarUrl: session.avatarUrl ?? null,
    canWrite: canWriteWorklogs(session.scopes),
  });
});

const worklogCache = new Map<
  string,
  { expiresAt: number; payload: { from: string; to: string; totalSeconds: number; days: unknown } }
>();
const WORKLOG_CACHE_TTL_MS = 60_000;

/** Drop every cached range for one account after a write. */
function invalidateWorklogCache(accountId: string): void {
  for (const key of worklogCache.keys()) {
    if (key.startsWith(`${accountId}|`)) worklogCache.delete(key);
  }
}

type WriteBody = {
  issueKey?: unknown;
  started?: unknown;
  seconds?: unknown;
  duration?: unknown;
  comment?: unknown;
};

/** Resolves the duration from either raw seconds or a typed duration string. */
function resolveSeconds(body: WriteBody): { seconds: number } | { error: string } {
  if (typeof body.seconds === 'number' || typeof body.seconds === 'string') {
    const seconds = Number(body.seconds);
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return { error: 'Duration must be greater than zero' };
    }
    return { seconds: Math.round(seconds) };
  }
  if (typeof body.duration === 'string') return parseDurationToSeconds(body.duration);
  return { error: 'Enter a duration' };
}

function writeError(c: Context, err: unknown) {
  const status = (err as { status?: number }).status ?? 500;
  const message = err instanceof Error ? err.message : 'Worklog request failed';
  return c.json({ error: message }, status as 400 | 401 | 403 | 500 | 502);
}

app.post('/api/worklogs', async (c) => {
  const session = await getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  const body = (await c.req.json().catch(() => ({}))) as WriteBody;
  const issueKey = typeof body.issueKey === 'string' ? body.issueKey.trim() : '';
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(issueKey)) {
    return c.json({ error: 'Pick an issue' }, 400);
  }

  const seconds = resolveSeconds(body);
  if ('error' in seconds) return c.json({ error: seconds.error }, 400);

  const built = buildWorklogPayload({
    startedIso: typeof body.started === 'string' ? body.started : '',
    seconds: seconds.seconds,
    comment: typeof body.comment === 'string' ? body.comment : '',
  });
  if ('error' in built) return c.json({ error: built.error }, 400);

  try {
    const result = await addWorklog(session, issueKey, built.payload);
    if (result.session !== session) await setSession(c, result.session);
    invalidateWorklogCache(session.accountId);
    return c.json({ ok: true, worklogId: result.worklogId });
  } catch (err) {
    return writeError(c, err);
  }
});

app.put('/api/worklogs/:issueKey/:worklogId', async (c) => {
  const session = await getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  const issueKey = c.req.param('issueKey');
  const worklogId = c.req.param('worklogId');
  const body = (await c.req.json().catch(() => ({}))) as WriteBody;

  const seconds = resolveSeconds(body);
  if ('error' in seconds) return c.json({ error: seconds.error }, 400);

  const built = buildWorklogPayload({
    startedIso: typeof body.started === 'string' ? body.started : '',
    seconds: seconds.seconds,
    comment: typeof body.comment === 'string' ? body.comment : '',
  });
  if ('error' in built) return c.json({ error: built.error }, 400);

  try {
    const result = await updateWorklog(session, issueKey, worklogId, built.payload);
    if (result.session !== session) await setSession(c, result.session);
    invalidateWorklogCache(session.accountId);
    return c.json({ ok: true, worklogId: result.worklogId ?? worklogId });
  } catch (err) {
    return writeError(c, err);
  }
});

app.delete('/api/worklogs/:issueKey/:worklogId', async (c) => {
  const session = await getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  try {
    const result = await deleteWorklog(session, c.req.param('issueKey'), c.req.param('worklogId'));
    if (result.session !== session) await setSession(c, result.session);
    invalidateWorklogCache(session.accountId);
    return c.json({ ok: true });
  } catch (err) {
    return writeError(c, err);
  }
});

app.get('/api/projects', async (c) => {
  const session = await getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  try {
    const query = c.req.query('q') ?? '';
    const result = await fetchProjects(session, query);
    if (result.session !== session) await setSession(c, result.session);
    return c.json({ projects: result.projects });
  } catch (err) {
    return writeError(c, err);
  }
});

app.get('/api/issues', async (c) => {
  const session = await getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  const rawScope = c.req.query('scope');
  const scope = rawScope === 'active-sprint' || rawScope === 'reported' ? rawScope : 'assigned';
  const project = c.req.query('project') || '';

  try {
    const result = await searchMyIssues(session, c.req.query('q') ?? '', scope, project);
    if (result.session !== session) await setSession(c, result.session);
    return c.json({ issues: result.issues });
  } catch (err) {
    return writeError(c, err);
  }
});

app.get('/api/sprints', async (c) => {
  const session = await getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  const from = c.req.query('from') || '';
  const to = c.req.query('to') || '';
  const timeZone = c.req.header('x-timezone') || c.req.query('tz') || 'UTC';
  const project = c.req.query('project') || '';

  try {
    assertDateRange(from, to);
    const result = await fetchSprintSummary(session, from, to, timeZone, project);
    if (result.session !== session) await setSession(c, result.session);
    return c.json({ from: result.from, to: result.to, sprints: result.sprints });
  } catch (err) {
    return writeError(c, err);
  }
});

app.get('/api/worklogs', async (c) => {
  const session = await getSession(c);
  if (!session) return c.json({ error: 'Unauthorized' }, 401);

  const from = c.req.query('from') || '';
  const to = c.req.query('to') || '';
  const timeZone = c.req.header('x-timezone') || c.req.query('tz') || 'UTC';
  const project = c.req.query('project') || '';

  try {
    assertDateRange(from, to);
    const cacheKey = `${session.accountId}|${from}|${to}|${timeZone}|${project}`;
    const cached = worklogCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return c.json(cached.payload);
    }

    const result = await fetchWorklogsForRange(session, from, to, timeZone, project);
    if (result.session !== session) await setSession(c, result.session);
    const payload = {
      from: result.from,
      to: result.to,
      totalSeconds: result.totalSeconds,
      days: result.days,
    };
    worklogCache.set(cacheKey, { expiresAt: Date.now() + WORKLOG_CACHE_TTL_MS, payload });
    return c.json(payload);
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    const message = err instanceof Error ? err.message : 'Failed to load worklogs';
    if (status === 401) clearSession(c);
    return c.json({ error: message }, status as 400 | 401 | 500 | 502);
  }
});

function resolveWebDist(): string | null {
  const fromEnv = process.env.WEB_DIST?.trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [path.resolve(here, '../web-dist'), path.resolve(here, '../../web/dist')];
  return candidates.find((dir) => existsSync(dir)) ?? null;
}

const webDist = process.env.NODE_ENV === 'production' ? resolveWebDist() : null;
if (webDist) {
  const staticRoot = webDist;
  const stripLeadingSlash = (p: string) => p.replace(/^\//, '') || 'index.html';
  app.use('/*', serveStatic({ root: staticRoot, rewriteRequestPath: stripLeadingSlash }));
  app.get('*', serveStatic({ path: path.join(staticRoot, 'index.html') }));
}

serve({ fetch: app.fetch, port: env.apiPort, hostname: env.apiHost }, () => {
  console.log(`API listening on http://${env.apiHost}:${env.apiPort}`);
});
