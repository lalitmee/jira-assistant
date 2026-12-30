import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import {
  getJiraAuthorizationUrl,
  type IssueScope,
  type IssueSummary,
  isAppsScript,
  searchIssues,
} from '../api';
import { useSettings } from '../SettingsContext';
import { resolveReducedMotion } from '../settings';
import styles from './IssuesPage.module.css';
import { Button } from './ui/Button';
import { IssueTypeChip } from './ui/IssueTypeChip';
import {
  AddIcon,
  ChevronRight,
  FlagIcon,
  GroupIcon,
  IssuesIcon,
  OpenInNewIcon,
  PersonIcon,
  SearchIcon,
  SortIcon,
  SprintIcon,
} from './ui/icons';

type GroupBy = 'sprint' | 'status' | 'assignee' | 'priority' | 'flat';
type SortBy = 'dueDate' | 'priority' | 'updated';

interface IssuesPageProps {
  siteUrl: string;
  canWrite: boolean;
  project?: string;
  onLogWork: (issueKey: string, issueSummary: string) => void;
}

const SCOPE_OPTIONS: { value: IssueScope; label: string }[] = [
  { value: 'assigned', label: 'Assigned to me' },
  { value: 'active-sprint', label: 'Active sprint' },
  { value: 'reported', label: 'Reported by me' },
];

/** Matches the topbar nav and calendar page slide. */
const SCOPE_SLIDE = { duration: 0.32, ease: [0.33, 1, 0.68, 1] } as const;

const PRIORITY_RANK: Record<string, number> = {
  highest: 0,
  critical: 0,
  blocker: 0,
  'p0 - blocker': 0,
  'p1 - blocker': 0,
  'p1 - critical': 0,
  high: 1,
  'p2 - high': 1,
  'p2 - critical': 1,
  medium: 2,
  major: 2,
  'p3 - major': 2,
  low: 3,
  minor: 3,
  'p4 - minor': 3,
  lowest: 4,
};

function priorityScore(priority: string | null): number {
  if (!priority) return 99;
  const lower = priority.toLowerCase();
  if (PRIORITY_RANK[lower] != null) return PRIORITY_RANK[lower];
  if (lower.includes('blocker') || lower.includes('p0') || lower.includes('p1')) return 0;
  if (lower.includes('high') || lower.includes('critical') || lower.includes('p2')) return 1;
  if (lower.includes('major') || lower.includes('medium') || lower.includes('p3')) return 2;
  if (lower.includes('low') || lower.includes('minor') || lower.includes('p4')) return 3;
  return 50;
}

function statusTone(status: string | null): 'ok' | 'info' | 'warn' | 'neutral' {
  if (!status) return 'neutral';
  const s = status.toLowerCase();
  if (s.includes('done') || s.includes('closed') || s.includes('resolved') || s.includes('live')) {
    return 'ok';
  }
  if (
    s.includes('block') ||
    s.includes('change') ||
    s.includes('hold') ||
    s.includes('reopen') ||
    s.includes('reject')
  ) {
    return 'warn';
  }
  if (
    s.includes('progress') ||
    s.includes('dev') ||
    s.includes('review') ||
    s.includes('qa') ||
    s.includes('test')
  ) {
    return 'info';
  }
  return 'neutral';
}

function priorityTone(priority: string | null): 'danger' | 'warn' | 'info' | 'neutral' {
  const score = priorityScore(priority);
  if (score === 0) return 'danger';
  if (score === 1) return 'warn';
  if (score === 2) return 'info';
  return 'neutral';
}

function getSprintLabel(issue: IssueSummary): string {
  if (!issue.sprints || issue.sprints.length === 0) return 'No sprint';
  return issue.sprints[issue.sprints.length - 1];
}

function groupKeyFor(issue: IssueSummary, groupBy: GroupBy): string {
  switch (groupBy) {
    case 'sprint':
      return getSprintLabel(issue);
    case 'status':
      return issue.status || 'No status';
    case 'assignee':
      return issue.assignee || 'Unassigned';
    case 'priority':
      return issue.priority || 'No priority';
    case 'flat':
      return 'All issues';
  }
}

function IssuesShimmer() {
  return (
    <output className={styles.groups} aria-label="Loading issues" aria-busy="true">
      {[0, 1].map((g) => (
        <section key={g} className={styles.group}>
          <div className={styles.shimmerGroupHead}>
            <span className="shimmer-bar" style={{ width: 150, height: 16 }} />
            <span className="shimmer-bar" style={{ width: 28, height: 18, borderRadius: 999 }} />
          </div>
          <div className={styles.grid}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={styles.card}>
                <div className={styles.shimmerRow}>
                  <span className="shimmer-bar" style={{ width: 72, height: 16 }} />
                  <span
                    className="shimmer-bar"
                    style={{ width: 54, height: 18, borderRadius: 999 }}
                  />
                  <span
                    className="shimmer-bar"
                    style={{ width: 76, height: 18, borderRadius: 999 }}
                  />
                </div>
                <span className="shimmer-bar" style={{ width: '86%', height: 16, marginTop: 10 }} />
                <div className={styles.shimmerRow} style={{ marginTop: 12 }}>
                  <span className="shimmer-bar" style={{ width: 96, height: 13 }} />
                  <span className="shimmer-bar" style={{ width: 84, height: 13 }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </output>
  );
}

export function IssuesPage({ siteUrl, canWrite, project = '', onLogWork }: IssuesPageProps) {
  const { settings } = useSettings();
  const reduceMotion = resolveReducedMotion(settings.reducedMotion);
  const hosted = isAppsScript();
  const [scope, setScope] = useState<IssueScope>('assigned');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [sprintFilter, setSprintFilter] = useState('all');
  const [groupBy, setGroupBy] = useState<GroupBy>('sprint');
  const [sortBy, setSortBy] = useState<SortBy>('dueDate');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [issues, setIssues] = useState<IssueSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      searchIssues(query, scope, project)
        .then((res) => {
          if (!cancelled) {
            setIssues(res);
            setLoading(false);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : String(err));
            setLoading(false);
          }
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, scope, project]);

  const statusOptions = useMemo(() => {
    const set = new Set<string>();
    for (const i of issues) if (i.status) set.add(i.status);
    return Array.from(set).sort();
  }, [issues]);

  const priorityOptions = useMemo(() => {
    const set = new Set<string>();
    for (const i of issues) if (i.priority) set.add(i.priority);
    return Array.from(set).sort((a, b) => priorityScore(a) - priorityScore(b));
  }, [issues]);

  const sprintOptions = useMemo(() => {
    const set = new Set<string>();
    for (const i of issues) set.add(getSprintLabel(i));
    return Array.from(set).sort((a, b) => {
      if (a === 'No sprint') return 1;
      if (b === 'No sprint') return -1;
      return a.localeCompare(b);
    });
  }, [issues]);

  const filteredIssues = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = issues.filter((issue) => {
      if (statusFilter !== 'all' && issue.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && issue.priority !== priorityFilter) return false;
      if (sprintFilter !== 'all' && getSprintLabel(issue) !== sprintFilter) return false;
      if (q) {
        const hay = `${issue.key} ${issue.summary} ${issue.assignee ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'dueDate') {
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return a.key.localeCompare(b.key);
      }
      if (sortBy === 'priority') {
        const diff = priorityScore(a.priority) - priorityScore(b.priority);
        return diff !== 0 ? diff : a.key.localeCompare(b.key);
      }
      return (b.updated ?? '').localeCompare(a.updated ?? '');
    });

    return list;
  }, [issues, statusFilter, priorityFilter, sprintFilter, query, sortBy]);

  const groups = useMemo(() => {
    const map = new Map<string, IssueSummary[]>();
    for (const issue of filteredIssues) {
      const k = groupKeyFor(issue, groupBy);
      const list = map.get(k);
      if (list) list.push(issue);
      else map.set(k, [issue]);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === 'No sprint' || a === 'Unassigned' || a === 'No priority') return 1;
      if (b === 'No sprint' || b === 'Unassigned' || b === 'No priority') return -1;
      if (groupBy === 'priority') return priorityScore(a) - priorityScore(b);
      return a.localeCompare(b);
    });
  }, [filteredIssues, groupBy]);

  const linkTarget = settings.issueLinkTarget === 'new-tab' ? '_blank' : '_self';
  const linkRel = settings.issueLinkTarget === 'new-tab' ? 'noreferrer' : undefined;

  const toggleGroup = (name: string) => {
    setCollapsed((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const hasActiveFilters =
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    sprintFilter !== 'all' ||
    query.trim() !== '';

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <div className={styles.titleWrap}>
            <span className={styles.titleIcon}>
              <IssuesIcon width={20} height={20} />
            </span>
            <h1 className={styles.heading}>My issues</h1>
            {!loading && <span className={styles.countBadge}>{filteredIssues.length}</span>}
          </div>

          <div className={styles.scopePills} role="tablist" aria-label="Issue scope">
            {SCOPE_OPTIONS.map((opt) => {
              const isActive = scope === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`${styles.scopePill} ${isActive ? styles.scopePillActive : ''}`}
                  onClick={() => {
                    setScope(opt.value);
                    setStatusFilter('all');
                    setPriorityFilter('all');
                    setSprintFilter('all');
                  }}
                >
                  {isActive ? (
                    <motion.span
                      layoutId="scope-pill"
                      className={styles.scopePillThumb}
                      transition={reduceMotion ? { duration: 0 } : SCOPE_SLIDE}
                    />
                  ) : null}
                  <span className={styles.scopePillLabel}>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {!canWrite && (
          <div className={styles.reconnectBanner}>
            <span>
              Your Jira session only has read access. Reconnect once to grant worklog write
              permissions.
            </span>
            {reconnectHref && (
              <a
                className={styles.reconnectLink}
                href={reconnectHref}
                target={hosted ? '_top' : undefined}
              >
                Reconnect to enable logging →
              </a>
            )}
          </div>
        )}

        <div className={styles.toolbar}>
          <div className={styles.searchWrap}>
            <SearchIcon width={16} height={16} className={styles.inputIcon} />
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Search key, summary, or assignee…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className={styles.filterGroup}>
            <label className={styles.selectWrap} aria-label="Filter by status">
              <select
                className={styles.select}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                {statusOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.selectWrap} aria-label="Filter by priority">
              <FlagIcon width={14} height={14} className={styles.selectIcon} />
              <select
                className={styles.select}
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="all">All priorities</option>
                {priorityOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label
              className={`${styles.selectWrap} ${styles.selectWrapSprint}`}
              aria-label="Filter by sprint"
            >
              <SprintIcon width={14} height={14} className={styles.selectIcon} />
              <select
                className={styles.select}
                value={sprintFilter}
                onChange={(e) => setSprintFilter(e.target.value)}
              >
                <option value="all">All sprints</option>
                {sprintOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.selectWrap} aria-label="Group issues by">
              <GroupIcon width={14} height={14} className={styles.selectIcon} />
              <select
                className={styles.select}
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as GroupBy)}
              >
                <option value="sprint">Group: Sprint</option>
                <option value="status">Group: Status</option>
                <option value="assignee">Group: Assignee</option>
                <option value="priority">Group: Priority</option>
                <option value="flat">Group: Flat</option>
              </select>
            </label>

            <label className={styles.selectWrap} aria-label="Sort issues by">
              <SortIcon width={14} height={14} className={styles.selectIcon} />
              <select
                className={styles.select}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
              >
                <option value="dueDate">Sort: Due date</option>
                <option value="priority">Sort: Priority</option>
                <option value="updated">Sort: Updated</option>
              </select>
            </label>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('all');
                  setPriorityFilter('all');
                  setSprintFilter('all');
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>
      </div>

      {error && <div className="banner-error">{error}</div>}

      {loading ? (
        <IssuesShimmer />
      ) : filteredIssues.length === 0 ? (
        <div className={styles.empty}>No matching issues found.</div>
      ) : (
        <div className={styles.groups}>
          {groups.map(([groupName, groupIssues]) => {
            const isCollapsed = !!collapsed[groupName];
            return (
              <section key={groupName} className={styles.group}>
                {groupBy !== 'flat' && (
                  <button
                    type="button"
                    className={styles.groupHeader}
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleGroup(groupName)}
                  >
                    <ChevronRight
                      width={16}
                      height={16}
                      className={`${styles.chevron} ${isCollapsed ? '' : styles.chevronOpen}`}
                    />
                    <span className={styles.groupTitle}>{groupName}</span>
                    <span className={styles.groupCount}>{groupIssues.length}</span>
                  </button>
                )}

                {!isCollapsed && (
                  <div className={styles.grid}>
                    {groupIssues.map((issue) => {
                      const sprintName = getSprintLabel(issue);
                      const sTone = statusTone(issue.status);
                      const pTone = priorityTone(issue.priority);
                      return (
                        <article key={issue.key} className={styles.card}>
                          <div className={styles.cardBody}>
                            <div className={styles.topLine}>
                              <a
                                className={styles.key}
                                href={`${siteUrl}/browse/${issue.key}`}
                                target={linkTarget}
                                rel={linkRel}
                              >
                                <span>{issue.key}</span>
                                <OpenInNewIcon width={12} height={12} />
                              </a>
                              {issue.type && <IssueTypeChip type={issue.type} />}
                              {issue.status && (
                                <span className={`${styles.chip} ${styles[`tone_${sTone}`]}`}>
                                  {issue.status}
                                </span>
                              )}
                              {issue.priority && (
                                <span className={`${styles.chip} ${styles[`tone_${pTone}`]}`}>
                                  {issue.priority}
                                </span>
                              )}
                              {groupBy !== 'sprint' && sprintName !== 'No sprint' && (
                                <span className={`${styles.chip} ${styles.chipSprint}`}>
                                  {sprintName}
                                </span>
                              )}
                            </div>

                            <div className={styles.summary}>{issue.summary}</div>
                          </div>

                          <div className={styles.cardFooter}>
                            <div className={styles.metaRow}>
                              {issue.assignee && (
                                <span className={styles.metaItem}>
                                  <PersonIcon width={13} height={13} />
                                  <span>{issue.assignee}</span>
                                </span>
                              )}
                              {issue.dueDate && (
                                <span className={styles.metaItem}>Due {issue.dueDate}</span>
                              )}
                            </div>

                            {canWrite && (
                              <button
                                type="button"
                                className={styles.logWorkBtn}
                                onClick={() => onLogWork(issue.key, issue.summary)}
                              >
                                <AddIcon width={14} height={14} />
                                <span>Log work</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
