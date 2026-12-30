import { useEffect, useMemo, useState } from 'react';
import {
  fetchSprintSummary,
  formatDuration,
  type SprintGroup,
  type SprintIssueTotal,
} from '../api';
import { useSettings } from '../SettingsContext';
import styles from './SprintPage.module.css';
import { Button } from './ui/Button';
import { IssueTypeChip } from './ui/IssueTypeChip';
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

type SprintGroupBy = 'sprint' | 'assignee' | 'status';

interface SprintPageProps {
  from: string;
  to: string;
  siteUrl: string;
  canWrite: boolean;
  project?: string;
  onLogWork: (issueKey: string, summary: string) => void;
}

interface FlatIssueRow extends SprintIssueTotal {
  sprintName: string;
}

function statusTone(status: string | null | undefined): 'ok' | 'info' | 'warn' | 'neutral' {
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

function SprintShimmer() {
  return (
    <output className={styles.shimmerWrap} aria-label="Loading sprint summary" aria-busy="true">
      <div className={styles.kpiGrid}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={styles.kpiCard}>
            <span className="shimmer-bar" style={{ width: 110, height: 14 }} />
            <span className="shimmer-bar" style={{ width: 140, height: 26, marginTop: 4 }} />
            <span className="shimmer-bar" style={{ width: '100%', height: 6, marginTop: 4 }} />
          </div>
        ))}
      </div>

      <div className={styles.cards}>
        {[0, 1].map((c) => (
          <section key={c} className={styles.card}>
            <div className={styles.cardHead}>
              <div className={styles.cardTitle}>
                <span className="shimmer-bar" style={{ width: 140, height: 18 }} />
                <span
                  className="shimmer-bar"
                  style={{ width: 32, height: 18, borderRadius: 999 }}
                />
              </div>
              <span className="shimmer-bar" style={{ width: 68, height: 18 }} />
            </div>
            <div className={styles.issuesGrid}>
              {[0, 1, 2, 3].map((r) => (
                <div key={r} className={styles.issueRow}>
                  <div className={styles.issueHead}>
                    <span className="shimmer-bar" style={{ width: '68%', height: 15 }} />
                    <span className="shimmer-bar" style={{ width: 52, height: 15 }} />
                  </div>
                  <div className={styles.issueMeta}>
                    <span
                      className="shimmer-bar"
                      style={{ width: 62, height: 16, borderRadius: 999 }}
                    />
                    <span className="shimmer-bar" style={{ width: 92, height: 13 }} />
                  </div>
                  <span className="shimmer-bar" style={{ width: '100%', height: 5 }} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </output>
  );
}

export function SprintPage({
  from,
  to,
  siteUrl,
  canWrite,
  project = '',
  onLogWork,
}: SprintPageProps) {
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
    fetchSprintSummary(from, to, project)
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
  }, [from, to, project]);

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
        const hay =
          `${row.issueKey} ${row.issueSummary} ${row.assignee ?? ''} ${row.sprintName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [flatRows, selectedSprint, statusFilter, search]);

  // Deduplicate by issueKey so carryover issues belonging to multiple sprints are not double-counted.
  const kpis = useMemo(() => {
    const seen = new Map<string, FlatIssueRow>();
    for (const row of filteredRows) {
      if (!seen.has(row.issueKey)) seen.set(row.issueKey, row);
    }
    let totalSeconds = 0;
    let totalDevEst = 0;
    let estimatedLogged = 0;
    for (const row of seen.values()) {
      totalSeconds += row.seconds;
      if (row.devEstHours != null && row.devEstHours > 0) {
        totalDevEst += Math.round(row.devEstHours * 3600);
        estimatedLogged += row.seconds;
      }
    }
    const estPct =
      totalDevEst > 0 ? Math.min(100, Math.round((estimatedLogged / totalDevEst) * 100)) : null;
    return {
      totalSeconds,
      issueCount: seen.size,
      totalDevEst,
      estPct,
      overBudget: totalDevEst > 0 && estimatedLogged > totalDevEst,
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
            <h1 className={styles.heading}>Sprint summary</h1>
            <span className={styles.rangePill}>
              {from} → {to}
            </span>
          </div>

          {!loading && sprints.length > 0 && (
            <div className={styles.toolbar}>
              <div className={styles.searchWrap}>
                <SearchIcon width={15} height={15} className={styles.inputIcon} />
                <input
                  type="search"
                  className={styles.searchInput}
                  placeholder="Search key, summary, or assignee…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <label
                className={`${styles.selectWrap} ${styles.selectWrapSprint}`}
                aria-label="Filter by sprint"
              >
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
      </div>

      {error && <div className="banner-error">{error}</div>}

      {loading ? (
        <SprintShimmer />
      ) : sprints.length === 0 ? (
        <div className={styles.empty}>No worklogs logged in this range.</div>
      ) : (
        <>
          <div className={styles.kpiGrid}>
            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>
                <span className={`${styles.kpiBadge} ${styles.kpiBadgeBlue}`}>
                  <SprintIcon width={15} height={15} />
                </span>
                <span>Total logged</span>
              </div>
              <div className={styles.kpiValue}>
                {formatDuration(kpis.totalSeconds, settings.durationFormat)}
              </div>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>
                <span className={`${styles.kpiBadge} ${styles.kpiBadgeOk}`}>
                  <IssuesIcon width={15} height={15} />
                </span>
                <span>Unique issues touched</span>
              </div>
              <div className={styles.kpiValue}>{kpis.issueCount}</div>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiLabel}>
                <span
                  className={`${styles.kpiBadge} ${kpis.overBudget ? styles.kpiBadgeDanger : styles.kpiBadgeWarn}`}
                >
                  <CheckCircleIcon width={15} height={15} />
                </span>
                <span>Logged vs Dev Est</span>
              </div>
              <div className={styles.kpiValue}>
                {kpis.totalDevEst > 0 ? (
                  <>
                    <span>{formatDuration(kpis.totalSeconds, settings.durationFormat)}</span>
                    <span className={styles.kpiValueMuted}>
                      {' '}
                      / {formatDuration(kpis.totalDevEst, settings.durationFormat)}
                    </span>
                  </>
                ) : (
                  <span className={styles.kpiValueMuted}>No estimates</span>
                )}
              </div>
              {kpis.estPct != null && (
                <div className={styles.kpiBarTrack}>
                  <div
                    className={`${styles.kpiBarFill} ${kpis.overBudget ? styles.kpiBarFillOver : ''}`}
                    style={{ width: `${kpis.estPct}%` }}
                  />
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

                  <div className={styles.issuesGrid}>
                    {group.rows.map((issue) => {
                      const pct =
                        group.totalSeconds > 0
                          ? Math.max(4, Math.round((issue.seconds / group.totalSeconds) * 100))
                          : 0;
                      const devEstSeconds =
                        issue.devEstHours != null && issue.devEstHours > 0
                          ? Math.round(issue.devEstHours * 3600)
                          : null;
                      const overEst = devEstSeconds != null && issue.seconds > devEstSeconds;
                      const sTone = statusTone(issue.status);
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
                              <span className={styles.summary} title={issue.issueSummary}>
                                {issue.issueSummary}
                              </span>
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
                                  className={styles.logBtn}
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
                            {issue.type && <IssueTypeChip type={issue.type} />}
                            {issue.status && (
                              <span className={`${styles.statusChip} ${styles[`tone_${sTone}`]}`}>
                                {issue.status}
                              </span>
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
                            <div
                              className={`${styles.barFill} ${overEst ? styles.barFillOver : ''}`}
                              style={{ width: `${pct}%` }}
                            />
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
