import { type MouseEvent, useEffect, useState } from 'react';
import type { DayBucket, WorklogEntry } from '../api';
import { estimateStatus, formatDuration, getJiraAuthorizationUrl, isAppsScript } from '../api';
import { useSettings } from '../SettingsContext';
import {
  auditConfigFromSettings,
  formatDrawerDate,
  formatDrawerTime,
  type IssueLinkTarget,
} from '../settings';
import { hoursStatus, parseLocal } from './DayChip';
import { Button } from './ui/Button';
import { DeleteIcon, EditIcon, RepeatIcon } from './ui/icons';

type Props = {
  open: boolean;
  date: string | null;
  bucket: DayBucket | undefined;
  siteUrl: string;
  /** False when the session lacks the write scope; actions then prompt a reconnect. */
  canWrite?: boolean;
  onClose: () => void;
  onLogWork: (date: string, issueKey?: string, issueSummary?: string) => void;
  onEditWorklog: (date: string, entry: WorklogEntry) => void;
  onDeleteWorklog: (entry: WorklogEntry) => void;
  onRepeatWorklog: (date: string, entry: WorklogEntry) => void;
};

type IssueGroup = {
  issueKey: string;
  issueSummary: string;
  totalSeconds: number;
  worklogs: WorklogEntry[];
  devEstHours: number | null;
  myTotalSeconds: number;
};

function issueUrl(siteUrl: string, key: string): string {
  const base = siteUrl.replace(/\/$/, '');
  const origin = /^https?:\/\//i.test(base) ? base : `https://${base}`;
  return `${origin}/browse/${key}`;
}

function IssueKeyLink({
  siteUrl,
  issueKey,
  linkTarget,
}: {
  siteUrl: string;
  issueKey: string;
  linkTarget: IssueLinkTarget;
}) {
  const url = issueUrl(siteUrl, issueKey);

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (linkTarget === 'same-tab') return;
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <a
      className="issue-key"
      href={url}
      target={linkTarget === 'new-tab' ? '_blank' : undefined}
      rel={linkTarget === 'new-tab' ? 'noopener noreferrer' : undefined}
      onClick={handleClick}
    >
      {issueKey}
    </a>
  );
}

function groupByIssue(worklogs: WorklogEntry[]): IssueGroup[] {
  const map = new Map<string, IssueGroup>();
  for (const wl of worklogs) {
    const existing = map.get(wl.issueKey);
    if (existing) {
      existing.totalSeconds += wl.timeSpentSeconds;
      existing.worklogs.push(wl);
    } else {
      map.set(wl.issueKey, {
        issueKey: wl.issueKey,
        issueSummary: wl.issueSummary,
        totalSeconds: wl.timeSpentSeconds,
        worklogs: [wl],
        devEstHours: wl.devEstHours ?? null,
        myTotalSeconds: wl.myTotalSeconds ?? 0,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalSeconds - a.totalSeconds);
}

function chronologicalEntries(worklogs: WorklogEntry[]): WorklogEntry[] {
  return [...worklogs].sort(
    (a, b) => new Date(a.started).getTime() - new Date(b.started).getTime(),
  );
}

function estimateClass(group: IssueGroup): string {
  const status = estimateStatus(group.devEstHours, group.myTotalSeconds);
  if (status === 'exact') return 'est-exact';
  if (status === 'over') return 'est-over';
  if (status === 'under') return 'est-under';
  return 'est-none';
}

function EntryActions({
  canWrite,
  onEdit,
  onDelete,
  onRepeat,
}: {
  canWrite: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onRepeat: () => void;
}) {
  if (!canWrite) return null;
  return (
    <div className="entry-actions">
      <button type="button" className="entry-action" onClick={onEdit}>
        <EditIcon width={13} height={13} />
        <span>Edit</span>
      </button>
      <button type="button" className="entry-action" onClick={onRepeat}>
        <RepeatIcon width={13} height={13} />
        <span>Repeat</span>
      </button>
      <button type="button" className="entry-action entry-action-danger" onClick={onDelete}>
        <DeleteIcon width={13} height={13} />
        <span>Delete</span>
      </button>
    </div>
  );
}

export function DayDrawer({
  open,
  date,
  bucket,
  siteUrl,
  canWrite = false,
  onClose,
  onLogWork,
  onEditWorklog,
  onDeleteWorklog,
  onRepeatWorklog,
}: Props) {
  const { settings } = useSettings();
  const hosted = isAppsScript();
  const [reconnectHref, setReconnectHref] = useState<string | null>(hosted ? null : '/auth/jira');

  useEffect(() => {
    if (!hosted || canWrite) return;
    let active = true;
    getJiraAuthorizationUrl()
      .then((url) => {
        if (active) setReconnectHref(url);
      })
      .catch(() => {
        if (active) setReconnectHref(null);
      });
    return () => {
      active = false;
    };
  }, [hosted, canWrite]);
  const audit = auditConfigFromSettings(settings);
  const durationFormat = settings.durationFormat;
  const worklogs = bucket?.worklogs ?? [];
  const total = bucket?.totalSeconds ?? 0;
  const groups = groupByIssue(worklogs);
  const flatEntries = chronologicalEntries(worklogs);
  const label = date ? formatDrawerDate(date, settings.dateFormat) : '';

  const formatTime = (iso: string) => formatDrawerTime(iso, settings.timeFormat);
  const formatDur = (seconds: number) => formatDuration(seconds, durationFormat);

  const formatLoggedVsEst = (group: IssueGroup): { logged: string; est: string } => {
    const logged = formatDur(group.myTotalSeconds);
    if (group.devEstHours == null || !(group.devEstHours > 0)) return { logged, est: '—' };
    return { logged, est: formatDur(Math.round(group.devEstHours * 3600)) };
  };

  const statusClass = (() => {
    if (!date) return '';
    const weekday = parseLocal(date).getDay();
    const isWeekend = weekday === 0 || weekday === 6;
    const status = hoursStatus(bucket?.totalSeconds ?? 0, isWeekend, audit);
    if (status === 'ok') return 'hours-ok';
    if (status === 'under') return 'hours-bad';
    if (status === 'over') return 'hours-over';
    return 'hours-weekend';
  })();

  const renderComment = (comment: string | null) => {
    if (!settings.drawerShowComments) return null;
    return (
      <p className="entry-comment">
        {comment || <span className="entry-comment-empty">No comment</span>}
      </p>
    );
  };

  return (
    <>
      <div
        className={`drawer-backdrop${open ? ' open' : ''}`}
        onClick={onClose}
        aria-hidden={!open}
      />
      <aside
        className={`drawer${open ? ' open' : ''}${statusClass ? ` ${statusClass}` : ''}`}
        aria-hidden={!open}
        aria-label="Day details"
      >
        <div className="drawer-header">
          <div className="drawer-header-text">
            <p className="drawer-kicker">Day details</p>
            <h3>{label || 'Select a day'}</h3>
            {date ? (
              <div className="drawer-stats">
                <span className="drawer-stat">
                  <strong>{formatDur(total)}</strong>
                  <span>total</span>
                </span>
                <span className="drawer-stat-sep" aria-hidden>
                  ·
                </span>
                <span className="drawer-stat">
                  <strong>{worklogs.length}</strong>
                  <span>{worklogs.length === 1 ? 'entry' : 'entries'}</span>
                </span>
                <span className="drawer-stat-sep" aria-hidden>
                  ·
                </span>
                <span className="drawer-stat">
                  <strong>{groups.length}</strong>
                  <span>{groups.length === 1 ? 'issue' : 'issues'}</span>
                </span>
              </div>
            ) : null}
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {date ? (
          <div className="drawer-actions">
            {canWrite ? (
              <Button variant="primary" size="sm" onClick={() => onLogWork(date)}>
                + Log work
              </Button>
            ) : reconnectHref ? (
              <Button
                as="a"
                variant="secondary"
                size="sm"
                href={reconnectHref}
                target={hosted ? '_top' : undefined}
              >
                Reconnect to enable logging
              </Button>
            ) : (
              <Button variant="secondary" size="sm" disabled>
                Preparing reconnect…
              </Button>
            )}
          </div>
        ) : null}

        <div className="drawer-body">
          {!date ? (
            <p className="drawer-empty">Select a day to review worklogs.</p>
          ) : worklogs.length === 0 ? (
            <p className="drawer-empty">No worklogs this day.</p>
          ) : settings.drawerGroupBy === 'chronological' ? (
            <ul className="entry-list entry-list-flat">
              {flatEntries.map((wl) => (
                <li className="entry-row entry-row-flat" key={wl.id}>
                  <div className="entry-time-col">
                    <span className="entry-duration">{formatDur(wl.timeSpentSeconds)}</span>
                    <span className="entry-clock">{formatTime(wl.started)}</span>
                  </div>
                  <div className="entry-flat-meta">
                    <IssueKeyLink
                      siteUrl={siteUrl}
                      issueKey={wl.issueKey}
                      linkTarget={settings.issueLinkTarget}
                    />
                    {renderComment(wl.comment)}
                    <EntryActions
                      canWrite={canWrite}
                      onEdit={() => date && onEditWorklog(date, wl)}
                      onDelete={() => onDeleteWorklog(wl)}
                      onRepeat={() => date && onRepeatWorklog(date, wl)}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="issue-list">
              {groups.map((group) => {
                const { logged, est } = formatLoggedVsEst(group);
                const hasEst =
                  settings.drawerShowEstimates &&
                  group.devEstHours != null &&
                  group.devEstHours > 0;
                return (
                  <article className={`issue-card ${estimateClass(group)}`} key={group.issueKey}>
                    <div className="issue-card-top">
                      <header className="issue-card-header">
                        <IssueKeyLink
                          siteUrl={siteUrl}
                          issueKey={group.issueKey}
                          linkTarget={settings.issueLinkTarget}
                        />
                        {settings.drawerShowEstimates ? (
                          <span
                            className="issue-total"
                            title={hasEst ? 'Logged / Dev Est' : 'Logged / no Dev Est'}
                          >
                            <span className="issue-total-logged">{logged}</span>
                            <span className="issue-total-sep" aria-hidden>
                              /
                            </span>
                            <span className="issue-total-est">{est}</span>
                          </span>
                        ) : (
                          <span className="issue-total">{logged}</span>
                        )}
                      </header>
                      {settings.drawerShowSummary ? (
                        <h4 className="issue-summary">{group.issueSummary}</h4>
                      ) : null}
                    </div>

                    <ul className="entry-list">
                      {group.worklogs.map((wl) => (
                        <li className="entry-row" key={wl.id}>
                          <div className="entry-time-col">
                            <span className="entry-duration">{formatDur(wl.timeSpentSeconds)}</span>
                            <span className="entry-clock">{formatTime(wl.started)}</span>
                          </div>
                          <div className="entry-flat-meta">
                            {renderComment(wl.comment)}
                            <EntryActions
                              canWrite={canWrite}
                              onEdit={() => date && onEditWorklog(date, wl)}
                              onDelete={() => onDeleteWorklog(wl)}
                              onRepeat={() => date && onRepeatWorklog(date, wl)}
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
