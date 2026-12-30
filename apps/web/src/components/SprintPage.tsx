import { useEffect, useMemo, useState } from 'react';
import {
  fetchSprintSummary,
  formatDuration,
  type SprintGroup,
  type SprintIssueTotal,
} from '../api';
import { useSettings } from '../SettingsContext';
import { Button } from './ui/Button';
import {
  AddIcon,
  CheckCircleIcon,
  GroupIcon,
  IssuesIcon,
  OpenInNewIcon,
  PersonIcon,
  SearchIcon,
  SprintIcon,
} from './ui/icons';
import styles from './SprintPage.module.css';

type SprintGroupBy = 'sprint' | 'assignee' | 'status';

interface SprintPageProps {
  from: string;
  to: string;
  siteUrl: string;
  canWrite: boolean;
  onLogWork: (issueKey: string, summary: string) => void;
}

interface FlatIssueRow extends SprintIssueTotal {
  sprintName: string;
}

export function SprintPage({ from, to, siteUrl, canWrite, onLogWork }: SprintPageProps) {
  const { settings } = useSettings();
  const [sprints, setSprints] = useState<SprintGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSprint, setSelectedSprint] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [groupBy, setGroupBy] = useState<SprintGroupBy>('sprint');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchSprintSummary(from, to)
      .then((res) => {
        if (!cancelled) {
          setSprints(res);
          setSelectedSprint('all');
          setStatusFilter('all');
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  const flatRows = useMemo<FlatIssueRow[]>(() => {
    const rows: FlatIssueRow[] = [];
    for (const s of sprints) {
      for (const issue of s.issues) {
        rows.push({
          ...issue,
          sprintName: s.name,
        });
      }
    }
    return rows;
  }, [sprints]);

  const statusOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of flatRows) if (r.status) set.add(r.status);
    return Array.from(set).sort();
  }, [flatRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flatRows.filter((row) => {
      if (selectedSprint !== 'all' && row.sprintName !== selectedSprint) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (q) {
        const hay = `${row.issueKey} ${row.issueSummary} ${row.assignee ?? ''} ${row.sprintName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [flatRows, selectedSprint, statusFilter, search]);

  const kpis = useMemo(() => {
    let totalSeconds = 0;
    let totalDevEst = 0;
    let estimatedLogged = 0;
    const uniqueIssues = new Set<string>();
    for (const row of filteredRows) {
      totalSeconds += row.seconds;
      uniqueIssues.add(row.issueKey);
      if (row.devEstHours != null && row.devEstHours > 0) {
        totalDevEst += Math.round(row.devEstHours * 3600);
        estimatedLogged += row.seconds;
      }
    }
    const estPct =
      totalDevEst > 0 ? Math.min(100, Math.round((estimatedLogged / totalDevEst) * 100)) : null;
    return {
      totalSeconds,
      issueCount: uniqueIssues.size,
      totalDevEst,
      estPct,
    };
  }, [filteredRows]);

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; totalSeconds: number; rows: FlatIssueRow[] }>();
    for (const row of filteredRows) {
      let key: string;
      let label: string;
      if (groupBy === 'sprint') {
        key = row.sprintName;
        label = row.sprintName;
      } else if (groupBy === 'assignee') {
        key = row.assignee ?? '__unassigned';
        label = row.assignee ?? 'Unassigned';
      } else {
        key = row.status ?? '__nostatus';
        label = row.status ?? 'No status';
      }
      const bucket = map.get(key);
      if (bucket) {
        bucket.totalSeconds += row.seconds;
        bucket.rows.push(row);
      } else {
        map.set(key, { label, totalSeconds: row.seconds, rows: [row] });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalSeconds - a.totalSeconds);
  }, [filteredRows, groupBy]);

  const linkTarget = settings.issueLinkTarget === 'new-tab' ? '_blank' : '_self';
  const linkRel = settings.issueLinkTarget === 'new-tab' ? 'noreferrer' : undefined;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <div className={styles.titleWrap}>
            <span className={styles.titleIcon}>
              <SprintIcon width={20} height={20} />
            </span>
            <div>
              <h1 className={styles.heading}>Sprint summary</h1>
              <span className={styles.range}>
                {from} → {to}
              </span>
            </div>
          </div>

          {!loading && sprints.length > 0 && (
            <div className={styles.controls}>
              <label className={styles.selectWrap} aria-label="Filter by sprint">
                <SprintIcon width={14} height={14} className={styles.selectIcon} />
                <select
                  className={styles.select}
                  value={selectedSprint}
                  onChange={(e) => setSelectedSprint(e.target.value)}
                >
                  <option value="all">All sprints ({sprints.length})</option>
                  {sprints.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>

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

              <label className={styles.selectWrap} aria-label="Group by">
                <GroupIcon width={14} height={14} className={styles.selectIcon} />
                <select
                  className={styles.select}
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as SprintGroupBy)}
                >
                  <option value="sprint">Group: Sprint</option>
                  <option value="assignee">Group: Assignee</option>
                  <option value="status">Group: Status</option>
                </select>
              </label>
            </div>
          )}
        </div>

        {!loading && sprints.length > 0 && (
          <div className={styles.searchWrap}>
            <SearchIcon width={16} height={16} className={styles.inputIcon} />
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Search issue key, summary, assignee, or sprint…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        )}
      </div>

      {error && <div className="banner-error">{error}</div>}

      {loading ? (
        <div className={styles.empty}>Loading sprint summary…</div>
      ) : sprints.length === 0 ? (
        <div className={styles.empty}>No worklogs logged in this range.</div>
      ) : (
        <>
          <div className={styles.kpiGrid}>
            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>
                <SprintIcon width={15} height={15} />
                <span>Total logged</span>
              </div>
              <div className={styles.kpiValue}>
                {formatDuration(kpis.totalSeconds, settings.durationFormat)}
              </div>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>
                <IssuesIcon width={15} height={15} />
                <span>Issues touched</span>
              </div>
              <div className={styles.kpiValue}>{kpis.issueCount}</div>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>
                <CheckCircleIcon width={15} height={15} />
                <span>Logged vs Dev Est</span>
              </div>
              <div className={styles.kpiValue}>
                {kpis.totalDevEst > 0
                  ? `${formatDuration(kpis.totalSeconds, settings.durationFormat)} / ${formatDuration(kpis.totalDevEst, settings.durationFormat)}`
                  : 'No estimates'}
              </div>
              {kpis.estPct != null && (
                <div className={styles.kpiBarTrack}>
                  <div className={styles.kpiBarFill} style={{ width: `${kpis.estPct}%` }} />
                </div>
              )}
            </div>
          </div>

          {grouped.length === 0 ? (
            <div className={styles.empty}>No issues match the current filters.</div>
          ) : (
            <div className={styles.cards}>
              {grouped.map((group) => (
                <section key={group.label} className={styles.card}>
                  <div className={styles.cardHead}>
                    <div className={styles.cardTitle}>
                      <h2 className={styles.sprintName}>{group.label}</h2>
                      <span className={styles.countChip}>{group.rows.length}</span>
                    </div>
                    <span className={styles.total}>
                      {formatDuration(group.totalSeconds, settings.durationFormat)}
                    </span>
                  </div>

                  <div className={styles.issues}>
                    {group.rows.map((issue) => {
                      const pct =
                        group.totalSeconds > 0
                          ? Math.round((issue.seconds / group.totalSeconds) * 100)
                          : 0;
                      const devEstSeconds =
                        issue.devEstHours != null && issue.devEstHours > 0
                          ? Math.round(issue.devEstHours * 3600)
                          : null;
                      const overEst = devEstSeconds != null && issue.seconds > devEstSeconds;
                      return (
                        <div key={`${group.label}-${issue.issueKey}`} className={styles.issueRow}>
                          <div className={styles.issueHead}>
                            <div className={styles.issueInfo}>
                              <a
                                className={styles.key}
                                href={`${siteUrl}/browse/${issue.issueKey}`}
                                target={linkTarget}
                                rel={linkRel}
                              >
                                <span>{issue.issueKey}</span>
                                <OpenInNewIcon width={12} height={12} />
                              </a>
                              <span className={styles.summary}>{issue.issueSummary}</span>
                            </div>

                            <div className={styles.issueRight}>
                              <span className={styles.time}>
                                {formatDuration(issue.seconds, settings.durationFormat)}
                                {devEstSeconds != null && (
                                  <span
                                    className={`${styles.est} ${overEst ? styles.estOver : ''}`}
                                  >
                                    {' '}
                                    / {formatDuration(devEstSeconds, settings.durationFormat)}
                                  </span>
                                )}
                              </span>
                              {canWrite && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="btn-icon-inline"
                                  onClick={() => onLogWork(issue.issueKey, issue.issueSummary)}
                                  title={`Log work on ${issue.issueKey}`}
                                >
                                  <AddIcon width={14} height={14} />
                                  <span>Log</span>
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className={styles.issueMeta}>
                            {issue.status && (
                              <span className={styles.statusChip}>{issue.status}</span>
                            )}
                            {issue.assignee && (
                              <span className={styles.metaItem}>
                                <PersonIcon width={12} height={12} />
                                <span>{issue.assignee}</span>
                              </span>
                            )}
                            {groupBy !== 'sprint' && (
                              <span className={styles.metaItem}>{issue.sprintName}</span>
                            )}
                          </div>

                          <div className={styles.barTrack}>
                            <div className={styles.barFill} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
