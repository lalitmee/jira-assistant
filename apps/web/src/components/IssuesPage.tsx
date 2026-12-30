import { useEffect, useMemo, useState } from 'react';
import {
  searchIssues,
  type IssueScope,
  type IssueSummary,
} from '../api';
import { useSettings } from '../SettingsContext';
import { Button } from './ui/Button';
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
import styles from './IssuesPage.module.css';

type GroupBy = 'sprint' | 'status' | 'assignee' | 'priority' | 'flat';
type SortBy = 'dueDate' | 'priority' | 'updated';

interface IssuesPageProps {
  siteUrl: string;
  canWrite: boolean;
  onLogWork: (issueKey: string, issueSummary: string) => void;
}

const SCOPE_OPTIONS: { value: IssueScope; label: string }[] = [
  { value: 'assigned', label: 'Assigned to me' },
  { value: 'active-sprint', label: 'Active sprint' },
  { value: 'reported', label: 'Reported by me' },
];

const PRIORITY_RANK: Record<string, number> = {
  highest: 0,
  critical: 0,
  blocker: 0,
  high: 1,
  medium: 2,
  low: 3,
  lowest: 4,
};

function priorityScore(priority: string | null): number {
  if (!priority) return 99;
  return PRIORITY_RANK[priority.toLowerCase()] ?? 50;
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

export function IssuesPage({ siteUrl, canWrite, onLogWork }: IssuesPageProps) {
  const { settings } = useSettings();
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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      searchIssues(query, scope)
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
  }, [query, scope]);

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
    statusFilter !== 'all' || priorityFilter !== 'all' || sprintFilter !== 'all' || query.trim() !== '';

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <div className={styles.titleWrap}>
            <span className={styles.titleIcon}>
              <IssuesIcon width={20} height={20} />
            </span>
            <h1 className={styles.heading}>My issues</h1>
            {!loading && (
              <span className={styles.countBadge}>{filteredIssues.length}</span>
            )}
          </div>

          <div className={styles.scopePills} role="tablist" aria-label="Issue scope">
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={scope === opt.value}
                className={`${styles.scopePill} ${scope === opt.value ? styles.scopePillActive : ''}`}
                onClick={() => {
                  setScope(opt.value);
                  setStatusFilter('all');
                  setPriorityFilter('all');
                  setSprintFilter('all');
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {!canWrite && (
          <div className={styles.reconnectBanner}>
            <span>Log Work is disabled until Jira write permissions are granted.</span>
            <a className={styles.reconnectLink} href="/auth/login">
              Reconnect to enable logging
            </a>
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

            <label className={styles.selectWrap} aria-label="Filter by sprint">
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
        <div className={styles.empty}>Loading issues…</div>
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
                  <div className={styles.list}>
                    {groupIssues.map((issue) => {
                      const sprintName = getSprintLabel(issue);
                      return (
                        <div key={issue.key} className={styles.row}>
                          <div className={styles.main}>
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
                              {issue.type && <span className={styles.chip}>{issue.type}</span>}
                              {issue.status && (
                                <span className={`${styles.chip} ${styles.chipStatus}`}>
                                  {issue.status}
                                </span>
                              )}
                              {issue.priority && (
                                <span className={styles.chip}>{issue.priority}</span>
                              )}
                              {groupBy !== 'sprint' && sprintName !== 'No sprint' && (
                                <span className={`${styles.chip} ${styles.chipSprint}`}>
                                  {sprintName}
                                </span>
                              )}
                            </div>

                            <div className={styles.summary}>{issue.summary}</div>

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
                          </div>

                          <div className={styles.actions}>
                            {canWrite && (
                              <Button
                                size="sm"
                                className="btn-icon-inline"
                                onClick={() => onLogWork(issue.key, issue.summary)}
                              >
                                <AddIcon width={15} height={15} />
                                <span>Log work</span>
                              </Button>
                            )}
                          </div>
                        </div>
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
