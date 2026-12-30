import { useCallback, useEffect, useMemo, useState } from 'react';
import { searchIssues, type IssueSummary } from '../api';
import { Button } from './ui/Button';
import styles from './IssuesPage.module.css';

type Props = {
  siteUrl: string;
  canWrite: boolean;
  onLogWork: (issueKey: string, issueSummary: string) => void;
};

type SortKey = 'due' | 'priority';

function issueUrl(siteUrl: string, key: string): string {
  const base = siteUrl.replace(/\/$/, '');
  const origin = /^https?:\/\//i.test(base) ? base : `https://${base}`;
  return `${origin}/browse/${key}`;
}

const PRIORITY_ORDER = ['Highest', 'High', 'Medium', 'Low', 'Lowest'];

function priorityRank(priority: string | null): number {
  if (!priority) return PRIORITY_ORDER.length;
  const index = PRIORITY_ORDER.indexOf(priority);
  return index === -1 ? PRIORITY_ORDER.length : index;
}

export function IssuesPage({ siteUrl, canWrite, onLogWork }: Props) {
  const [issues, setIssues] = useState<IssueSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState<SortKey>('due');

  const load = useCallback((query: string) => {
    setLoading(true);
    searchIssues(query).then(
      (found) => {
        setIssues(found);
        setError(null);
        setLoading(false);
      },
      (failure: Error) => {
        setError(failure.message);
        setLoading(false);
      },
    );
  }, []);

  useEffect(() => {
    load('');
  }, [load]);

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const filtered = needle
      ? issues.filter(
          (issue) =>
            issue.key.toLowerCase().includes(needle) ||
            issue.summary.toLowerCase().includes(needle),
        )
      : issues;
    return [...filtered].sort((a, b) => {
      if (sort === 'priority') {
        const delta = priorityRank(a.priority) - priorityRank(b.priority);
        if (delta !== 0) return delta;
      }
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return a.key.localeCompare(b.key);
    });
  }, [issues, filter, sort]);

  return (
    <div className={styles.page}>
      <h1 className={styles.heading}>My issues</h1>
      <p className={styles.subheading}>
        Open issues assigned to you. Log time against any of them without leaving the app.
      </p>

      <div className={styles.toolbar}>
        <input
          className={styles.search}
          value={filter}
          placeholder="Filter by key or summary"
          aria-label="Filter issues"
          onChange={(e) => setFilter(e.target.value)}
        />
        <div className={styles.sortGroup} role="group" aria-label="Sort issues">
          <Button
            variant={sort === 'due' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setSort('due')}
          >
            Due date
          </Button>
          <Button
            variant={sort === 'priority' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setSort('priority')}
          >
            Priority
          </Button>
        </div>
      </div>

      {error ? (
        <p className={styles.error} role="alert">
          {error}{' '}
          <button type="button" className={styles.retry} onClick={() => load('')}>
            Retry
          </button>
        </p>
      ) : null}

      {loading && issues.length === 0 ? (
        <p className={styles.empty}>Loading issues…</p>
      ) : visible.length === 0 && !error ? (
        <p className={styles.empty}>
          {filter.trim() ? 'No issues match that filter.' : 'No open issues assigned to you.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {visible.map((issue) => (
            <li className={styles.row} key={issue.key}>
              <div className={styles.rowMain}>
                <a
                  className={styles.key}
                  href={issueUrl(siteUrl, issue.key)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {issue.key}
                </a>
                <span className={styles.summary}>{issue.summary}</span>
              </div>
              <div className={styles.meta}>
                {issue.status ? <span className={styles.chip}>{issue.status}</span> : null}
                {issue.priority ? (
                  <span className={styles.chipMuted}>{issue.priority}</span>
                ) : null}
                {issue.dueDate ? (
                  <span className={styles.due}>Due {issue.dueDate}</span>
                ) : null}
              </div>
              {canWrite ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onLogWork(issue.key, issue.summary)}
                >
                  Log work
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
