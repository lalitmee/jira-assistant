import type { ReactNode } from 'react';
import { isAppsScript, type JiraProject, type Me } from '../api';
import { ThemeToggle } from './ThemeToggle';
import { type NavView, UserMenu } from './UserMenu';
import { CalendarIcon, IssuesIcon, SprintIcon } from './ui/icons';

type Props = {
  me: Me | null;
  activeView?: NavView;
  onLogout: () => void;
  onNavigate?: (view: NavView) => void;
  controls?: ReactNode;
  projects?: JiraProject[];
  selectedProject?: string;
  onSelectProject?: (projectKey: string) => void;
};

export function Header({
  me,
  activeView = 'calendar',
  onLogout,
  onNavigate,
  controls,
  projects = [],
  selectedProject = '',
  onSelectProject,
}: Props) {
  return (
    <header className="topbar">
      <div className="brand">
        <button
          type="button"
          className="brand-home-btn"
          onClick={() => onNavigate?.('calendar')}
          aria-label="Go to Calendar"
        >
          <img className="brand-logo" src="/jira-assistant.png" alt="" width={28} height={28} />
          <h1>{isAppsScript() ? 'Jira Assistant' : 'Worklog Auditor'}</h1>
        </button>
        {me && onNavigate ? (
          <nav className="topbar-nav" aria-label="Primary">
            <button
              type="button"
              className={`topbar-nav-tab${activeView === 'calendar' ? ' active' : ''}`}
              aria-current={activeView === 'calendar' ? 'page' : undefined}
              onClick={() => onNavigate('calendar')}
            >
              <CalendarIcon className="topbar-nav-icon" />
              <span>Calendar</span>
            </button>
            <button
              type="button"
              className={`topbar-nav-tab${activeView === 'issues' ? ' active' : ''}`}
              aria-current={activeView === 'issues' ? 'page' : undefined}
              onClick={() => onNavigate('issues')}
            >
              <IssuesIcon className="topbar-nav-icon" />
              <span>My issues</span>
            </button>
            <button
              type="button"
              className={`topbar-nav-tab${activeView === 'sprints' ? ' active' : ''}`}
              aria-current={activeView === 'sprints' ? 'page' : undefined}
              onClick={() => onNavigate('sprints')}
            >
              <SprintIcon className="topbar-nav-icon" />
              <span>Sprints</span>
            </button>
          </nav>
        ) : null}
      </div>

      <div className="topbar-controls">{me ? controls : null}</div>

      <div className="user-meta">
        {me && onSelectProject && projects.length > 0 ? (
          <label className="topbar-space-wrap" aria-label="Jira space">
            <select
              className="topbar-space-select"
              value={selectedProject}
              onChange={(e) => onSelectProject(e.target.value)}
            >
              <option value="">All spaces</option>
              {projects.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.key} · {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {me ? (
          <UserMenu me={me} activeView={activeView} onLogout={onLogout} onNavigate={onNavigate} />
        ) : (
          <ThemeToggle />
        )}
      </div>
    </header>
  );
}
