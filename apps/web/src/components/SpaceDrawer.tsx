import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchProjects, type JiraProject } from '../api';
import styles from './SpaceDrawer.module.css';
import { GroupIcon, SearchIcon } from './ui/icons';

type Props = {
  open: boolean;
  projects: JiraProject[];
  selectedProject: string;
  onSelect: (projectKey: string) => void;
  onClose: () => void;
};

function formatProjectType(typeKey?: string): string | null {
  if (!typeKey) return null;
  if (typeKey === 'software') return 'Software';
  if (typeKey === 'service_desk') return 'Service desk';
  if (typeKey === 'business') return 'Business';
  return typeKey.replace(/_/g, ' ');
}

export function SpaceDrawer({ open, projects, selectedProject, onSelect, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [remoteResults, setRemoteResults] = useState<JiraProject[] | null>(null);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setRemoteResults(null);
    setSearching(false);
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setRemoteResults(null);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(() => {
      fetchProjects(trimmed)
        .then((found) => {
          if (active) {
            setRemoteResults(found);
            setSearching(false);
          }
        })
        .catch(() => {
          if (active) setSearching(false);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    const localMatches = projects.filter(
      (p) =>
        p.key.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.description?.toLowerCase().includes(q) ?? false),
    );
    if (!remoteResults) return localMatches;
    const seen = new Set(remoteResults.map((p) => p.key));
    return [...remoteResults, ...localMatches.filter((p) => !seen.has(p.key))];
  }, [projects, query, remoteResults]);

  const handleChoose = (key: string) => {
    onSelect(key);
    onClose();
  };

  return (
    <AnimatePresence>
      {open ? (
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
            aria-label="Select Jira space"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
          >
            <div className={styles.header}>
              <div className={styles.headerTitle}>
                <span className={styles.headerIcon}>
                  <GroupIcon width={18} height={18} />
                </span>
                <div>
                  <p className={styles.kicker}>Jira workspace</p>
                  <h2 className={styles.heading}>
                    Spaces <span className={styles.countBadge}>{projects.length}</span>
                  </h2>
                </div>
              </div>
              <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
                ×
              </button>
            </div>

            <div className={styles.searchBar}>
              <div className={styles.searchWrap}>
                <SearchIcon width={16} height={16} className={styles.searchIcon} />
                <input
                  ref={inputRef}
                  className={styles.searchInput}
                  value={query}
                  placeholder="Search spaces by name, key, or description…"
                  autoComplete="off"
                  onChange={(e) => setQuery(e.target.value)}
                />
                {searching ? (
                  <span className={styles.searchSpinner} role="status" aria-label="Searching" />
                ) : query ? (
                  <button
                    type="button"
                    className={styles.clearBtn}
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                  >
                    ×
                  </button>
                ) : null}
              </div>
            </div>

            <div className={styles.list}>
              {!query.trim() ? (
                <button
                  type="button"
                  className={`${styles.item} ${selectedProject === '' ? styles.itemActive : ''}`}
                  onClick={() => handleChoose('')}
                >
                  <span className={`${styles.logo} ${styles.logoAll}`}>
                    <GroupIcon width={18} height={18} />
                  </span>
                  <div className={styles.itemBody}>
                    <span className={styles.itemName}>All spaces</span>
                    <p className={styles.itemDesc}>
                      Show worklogs, issues, and sprints across every Jira space
                    </p>
                  </div>
                  {selectedProject === '' ? <span className={styles.activeDot} /> : null}
                </button>
              ) : null}

              {searching ? (
                <div className={styles.shimmerList} aria-busy="true">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className={styles.shimmerRow}>
                      <span
                        className="shimmer-bar"
                        style={{ width: 36, height: 36, borderRadius: 8 }}
                      />
                      <div className={styles.shimmerText}>
                        <span className="shimmer-bar" style={{ width: '58%', height: 14 }} />
                        <span className="shimmer-bar" style={{ width: '32%', height: 11 }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filtered.length > 0 ? (
                filtered.map((project) => {
                  const isActive = selectedProject === project.key;
                  const typeLabel = formatProjectType(project.projectTypeKey);
                  return (
                    <button
                      key={project.key}
                      type="button"
                      className={`${styles.item} ${isActive ? styles.itemActive : ''}`}
                      onClick={() => handleChoose(project.key)}
                    >
                      {project.avatarUrl ? (
                        <img
                          className={styles.logoImg}
                          src={project.avatarUrl}
                          alt=""
                          width={36}
                          height={36}
                          loading="lazy"
                        />
                      ) : (
                        <span className={styles.logo}>{project.key.slice(0, 2)}</span>
                      )}
                      <div className={styles.itemBody}>
                        <span className={styles.itemName}>{project.name}</span>
                        <div className={styles.itemMeta}>
                          <span className={styles.keyPill}>{project.key}</span>
                          {typeLabel ? <span className={styles.typePill}>{typeLabel}</span> : null}
                        </div>
                        {project.description ? (
                          <p className={styles.itemDesc}>{project.description}</p>
                        ) : null}
                      </div>
                      {isActive ? <span className={styles.activeDot} /> : null}
                    </button>
                  );
                })
              ) : (
                <div className={styles.empty}>No spaces match &ldquo;{query.trim()}&rdquo;.</div>
              )}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
