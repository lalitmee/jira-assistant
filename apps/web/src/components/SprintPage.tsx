import { useEffect, useState } from 'react';
import { fetchSprintSummary, formatDuration, type SprintGroup } from '../api';
import { useSettings } from '../SettingsContext';
import styles from './SprintPage.module.css';

type Props = {
  from: string;
  to: string;
  siteUrl: string;
};

function issueUrl(siteUrl: string, key: string): string {
  const base = siteUrl.replace(/\/$/, '');
  const origin = /^https?:\/\//i.test(base) ? base : `https://${base}`;
  return `${origin}/browse/${key}`;
}

export function SprintPage({ from, to, siteUrl }: Props) {
  const { settings } = useSettings();
  const [sprints, setSprints] = useState<SprintGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchSprintSummary(from, to).then(
      (result) => {
        if (!active) return;
        setSprints(result);
        setError(null);
        setLoading(false);
      },
      (failure: Error) => {
        if (!active) return;
        setError(failure.message);
        setLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [from, to]);

  const formatDur = (seconds: number) => formatDuration(seconds, settings.durationFormat);
  const grandTotal = sprints.reduce((sum, sprint) => sum + sprint.totalSeconds, 0);
  const largest = sprints.reduce(
    (max, sprint) => Math.max(max, ...sprint.issues.map((issue) => issue.seconds), 0),
    0,
  );

  return (
    <div className={styles.page}>
      <h1 className={styles.heading}>Sprint summary</h1>
      <p className={styles.subheading}>
        Logged time from {from} to {to}, grouped by sprint and issue.
      </p>

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}

      {loading && sprints.length === 0 ? (
        <p className={styles.empty}>Loading sprints…</p>
      ) : sprints.length === 0 && !error ? (
        <p className={styles.empty}>No worklogs in this range.</p>
      ) : (
        <>
          <p className={styles.total}>
            <strong>{formatDur(grandTotal)}</strong> across {sprints.length}{' '}
            {sprints.length === 1 ? 'group' : 'groups'}
          </p>
          <div className={styles.sprints}>
            {sprints.map((sprint) => (
              <section className={styles.sprint} key={sprint.name}>
                <header className={styles.sprintHeader}>
                  <h2 className={styles.sprintName}>{sprint.name}</h2>
                  <span className={styles.sprintTotal}>{formatDur(sprint.totalSeconds)}</span>
                </header>
                <ul className={styles.issues}>
                  {sprint.issues.map((issue) => (
                    <li className={styles.issue} key={issue.issueKey}>
                      <div className={styles.issueRow}>
                        <a
                          className={styles.key}
                          href={issueUrl(siteUrl, issue.issueKey)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {issue.issueKey}
                        </a>
                        <span className={styles.summary}>{issue.issueSummary}</span>
                        <span className={styles.seconds}>{formatDur(issue.seconds)}</span>
                      </div>
                      <div className={styles.barTrack} aria-hidden>
                        <div
                          className={styles.barFill}
                          style={{
                            width: largest > 0 ? `${(issue.seconds / largest) * 100}%` : '0%',
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
