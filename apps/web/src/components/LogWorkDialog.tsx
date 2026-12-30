import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { addWorklog, type IssueSummary, searchIssues, updateWorklog } from '../api';
import {
  clockFromIso,
  formatSecondsToInput,
  parseDurationToSeconds,
  toStartedIso,
} from '../lib/worklogForm';
import styles from './LogWorkDialog.module.css';
import { Button } from './ui/Button';
import { AddIcon, SearchIcon } from './ui/icons';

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
  project?: string;
  onClose: () => void;
  onSaved: (date: string) => void;
};

const DURATION_PRESETS = ['30m', '1h', '2h', '4h', '6h'] as const;

export function LogWorkDialog({ target, project = '', onClose, onSaved }: Props) {
  const open = target !== null;
  const dialogRef = useRef<HTMLDivElement>(null);
  const durationRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<IssueSummary[]>([]);
  const [searching, setSearching] = useState(false);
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
    setSearching(false);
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

  // Focus duration input when transitioning from issue picker to details step.
  useEffect(() => {
    if (!open || !issue) return;
    const timer = setTimeout(() => {
      durationRef.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [open, issue]);

  // Debounced issue search, skipped when the issue is already chosen.
  useEffect(() => {
    if (!open || issue) return;
    let active = true;
    setSearching(true);
    setError(null);
    const timer = setTimeout(() => {
      searchIssues(query, 'assigned', project).then(
        (found) => {
          if (active) {
            setResults(found);
            setSearching(false);
          }
        },
        (failure: Error) => {
          if (active) {
            setError(failure.message);
            setSearching(false);
          }
        },
      );
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, issue, project]);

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

  const isEdit = target?.mode === 'edit';

  return (
    <AnimatePresence>
      {open && target ? (
        <motion.div
          className={styles.backdrop}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            className={styles.drawer}
            role="dialog"
            aria-modal="true"
            aria-label={isEdit ? 'Edit worklog' : 'Log work'}
            ref={dialogRef}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
          >
            <div className={styles.header}>
              <div className={styles.headerTitle}>
                <span className={styles.headerIcon}>
                  <AddIcon width={18} height={18} />
                </span>
                <div>
                  <p className={styles.kicker}>{target.date}</p>
                  <h2 className={styles.heading}>{isEdit ? 'Edit worklog' : 'Log work'}</h2>
                </div>
              </div>
              <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
                ×
              </button>
            </div>

            <div className={`${styles.body} ${!issue ? styles.bodyPicker : ''}`}>
              <AnimatePresence mode="wait" initial={false}>
                {!issue ? (
                  <motion.div
                    key="picker"
                    className={styles.pickerStep}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.14 }}
                  >
                    <label className={styles.label} htmlFor="log-work-issue">
                      Select an issue
                    </label>
                    <div className={styles.searchWrap}>
                      <SearchIcon width={16} height={16} className={styles.searchIcon} />
                      <input
                        id="log-work-issue"
                        className={`${styles.input} ${styles.searchInput}`}
                        value={query}
                        placeholder="Search your open issues, or type a key…"
                        autoComplete="off"
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      {searching && (
                        <span
                          className={styles.searchSpinner}
                          role="status"
                          aria-label="Searching"
                        />
                      )}
                    </div>
                    {searching ? (
                      <div className={styles.issueListShimmer} aria-busy="true">
                        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                          <div key={i} className={styles.shimmerItem}>
                            <span
                              className="shimmer-bar"
                              style={{ width: 62, height: 13, flex: 'none' }}
                            />
                            <span
                              className="shimmer-bar"
                              style={{ flex: 1, minWidth: 0, height: 13 }}
                            />
                            <span
                              className="shimmer-bar"
                              style={{ width: 54, height: 16, flex: 'none', borderRadius: 999 }}
                            />
                          </div>
                        ))}
                      </div>
                    ) : results.length > 0 ? (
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
                              {result.status && (
                                <span className={styles.issueStatus}>{result.status}</span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className={styles.emptyPicker}>
                        <span className={styles.hint}>
                          {query.trim()
                            ? 'No matching open issues.'
                            : 'Showing your most recently updated issues.'}
                        </span>
                      </div>
                    )}
                    {error ? (
                      <p className={styles.error} role="alert">
                        {error}
                      </p>
                    ) : null}
                  </motion.div>
                ) : (
                  <motion.div
                    key="details"
                    className={styles.detailsStep}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.14 }}
                  >
                    <div className={styles.field}>
                      <span className={styles.label}>Issue</span>
                      <div className={styles.selectedIssue}>
                        <div className={styles.selectedIssueText}>
                          <span className={styles.issueKeyBadge}>{issue.key}</span>
                          <span className={styles.selectedSummary}>{issue.summary}</span>
                        </div>
                        {isEdit ? null : (
                          <Button variant="ghost" size="sm" onClick={() => setIssue(null)}>
                            Change
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className={styles.row}>
                      <div className={styles.field}>
                        <label className={styles.label} htmlFor="log-work-duration">
                          Duration
                        </label>
                        <input
                          ref={durationRef}
                          id="log-work-duration"
                          className={styles.input}
                          value={duration}
                          placeholder="1h 30m"
                          autoComplete="off"
                          onChange={(e) => setDuration(e.target.value)}
                        />
                        <div className={styles.presets}>
                          {DURATION_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className={`${styles.presetChip} ${duration === preset ? styles.presetChipActive : ''}`}
                              onClick={() => setDuration(preset)}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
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
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className={styles.footer}>
              {!issue ? (
                <span className={styles.footerHint}>Select an issue to log time</span>
              ) : null}
              <div className={styles.footerActions}>
                <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
                  Cancel
                </Button>
                {issue ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void submit()}
                    disabled={saving}
                  >
                    {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Log work'}
                  </Button>
                ) : null}
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
