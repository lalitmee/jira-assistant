import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addWorklog,
  searchIssues,
  updateWorklog,
  type IssueSummary,
} from '../api';
import {
  clockFromIso,
  formatSecondsToInput,
  parseDurationToSeconds,
  toStartedIso,
} from '../lib/worklogForm';
import { Button } from './ui/Button';
import styles from './LogWorkDialog.module.css';

export type LogWorkTarget = {
  mode: 'create' | 'edit';
  /** Calendar day the entry belongs to, used for the started default. */
  date: string;
  issueKey?: string;
  issueSummary?: string;
  worklogId?: string;
  seconds?: number;
  comment?: string;
  started?: string;
};

type Props = {
  target: LogWorkTarget | null;
  onClose: () => void;
  onSaved: (date: string) => void;
};

export function LogWorkDialog({ target, onClose, onSaved }: Props) {
  const open = target !== null;
  const dialogRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<IssueSummary[]>([]);
  const [issue, setIssue] = useState<{ key: string; summary: string } | null>(null);
  const [duration, setDuration] = useState('');
  const [clock, setClock] = useState('09:00');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reset the form whenever a new target opens.
  useEffect(() => {
    if (!target) return;
    setIssue(
      target.issueKey
        ? { key: target.issueKey, summary: target.issueSummary ?? target.issueKey }
        : null,
    );
    setQuery('');
    setResults([]);
    setDuration(target.seconds ? formatSecondsToInput(target.seconds) : '');
    setClock(target.started ? clockFromIso(target.started) : '09:00');
    setComment(target.comment ?? '');
    setError(null);
    setSaving(false);
  }, [target]);

  // Focus the first control and close on Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const first = dialogRef.current?.querySelector<HTMLElement>('input, textarea');
    first?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Debounced issue search, skipped when the issue is already chosen.
  useEffect(() => {
    if (!open || issue) return;
    let active = true;
    const timer = setTimeout(() => {
      searchIssues(query).then(
        (found) => {
          if (active) setResults(found);
        },
        (failure: Error) => {
          if (active) setError(failure.message);
        },
      );
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, issue]);

  const submit = useCallback(async () => {
    if (!target) return;
    if (!issue) {
      setError('Pick an issue');
      return;
    }
    const parsed = parseDurationToSeconds(duration);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const started = toStartedIso(target.date, clock);
      if (target.mode === 'edit' && target.worklogId) {
        await updateWorklog({
          issueKey: issue.key,
          worklogId: target.worklogId,
          started,
          seconds: parsed.seconds,
          comment,
        });
      } else {
        await addWorklog({ issueKey: issue.key, started, seconds: parsed.seconds, comment });
      }
      onSaved(target.date);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the worklog');
      setSaving(false);
    }
  }, [target, issue, duration, clock, comment, onSaved, onClose]);

  if (!open) return null;

  const isEdit = target.mode === 'edit';

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? 'Edit worklog' : 'Log work'}
        ref={dialogRef}
      >
        <div className={styles.header}>
          <div>
            <p className={styles.kicker}>{target.date}</p>
            <h2 className={styles.heading}>{isEdit ? 'Edit worklog' : 'Log work'}</h2>
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {issue ? (
          <div className={styles.field}>
            <span className={styles.label}>Issue</span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <strong className={styles.issueKey}>{issue.key}</strong>
              <span className={styles.issueSummary}>{issue.summary}</span>
              {isEdit ? null : (
                <Button variant="ghost" size="sm" onClick={() => setIssue(null)}>
                  Change
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className={styles.field}>
            <label className={styles.label} htmlFor="log-work-issue">
              Issue
            </label>
            <input
              id="log-work-issue"
              className={styles.input}
              value={query}
              placeholder="Search your open issues, or type a key"
              autoComplete="off"
              onChange={(e) => setQuery(e.target.value)}
            />
            {results.length > 0 ? (
              <ul className={styles.issueList}>
                {results.map((result) => (
                  <li key={result.key}>
                    <button
                      type="button"
                      className={styles.issueOption}
                      onClick={() => {
                        setIssue({ key: result.key, summary: result.summary });
                        setError(null);
                      }}
                    >
                      <span className={styles.issueKey}>{result.key}</span>
                      <span className={styles.issueSummary}>{result.summary}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <span className={styles.hint}>
                {query.trim()
                  ? 'No matching open issues.'
                  : 'Showing your most recently updated issues.'}
              </span>
            )}
          </div>
        )}

        <div className={styles.row}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="log-work-duration">
              Duration
            </label>
            <input
              id="log-work-duration"
              className={styles.input}
              value={duration}
              placeholder="1h 30m"
              autoComplete="off"
              onChange={(e) => setDuration(e.target.value)}
            />
            <span className={styles.hint}>Accepts 7h 30m, 7.5h, 450m, or 7:30</span>
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="log-work-start">
              Started
            </label>
            <input
              id="log-work-start"
              className={styles.input}
              type="time"
              value={clock}
              onChange={(e) => setClock(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="log-work-comment">
            Comment
          </label>
          <textarea
            id="log-work-comment"
            className={styles.textarea}
            value={comment}
            placeholder="What did you work on?"
            onChange={(e) => setComment(e.target.value)}
          />
        </div>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.footer}>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={() => void submit()} disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Log work'}
          </Button>
        </div>
      </div>
    </div>
  );
}
