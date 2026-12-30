import { type ReactNode, useState } from 'react';
import { isAppsScript, type JiraProject, type Me } from '../api';
import { SpaceDrawer } from './SpaceDrawer';
import { ThemeToggle } from './ThemeToggle';
import { type NavView, UserMenu } from './UserMenu';
import { CalendarIcon, ChevronRight, GroupIcon, IssuesIcon, SprintIcon } from './ui/icons';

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
  const [spaceDrawerOpen, setSpaceDrawerOpen] = useState(false);
  const activeProject = projects.find((p) => p.key === selectedProject) ?? null;

  return (
    <>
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
        </div>

        {me && controls ? <div className="topbar-controls">{controls}</div> : null}

        <div className="user-meta">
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
          {me && onSelectProject && projects.length > 0 ? (
            <button
              type="button"
              className={`topbar-space-btn${activeProject ? ' active' : ''}`}
              onClick={() => setSpaceDrawerOpen(true)}
              aria-label="Select Jira space"
              title={
                activeProject ? `${activeProject.key} · ${activeProject.name}` : 'All Jira spaces'
              }
            >
              {activeProject?.avatarUrl ? (
                <img
                  className="topbar-space-logo"
                  src={activeProject.avatarUrl}
                  alt=""
                  width={18}
                  height={18}
                />
              ) : (
                <GroupIcon width={15} height={15} className="topbar-space-icon" />
              )}
              <span className="topbar-space-label">
                {activeProject ? activeProject.name : selectedProject || 'All spaces'}
              </span>
              <ChevronRight width={14} height={14} className="topbar-space-chevron" />
            </button>
          ) : null}
          {me ? (
            <UserMenu me={me} activeView={activeView} onLogout={onLogout} onNavigate={onNavigate} />
          ) : (
            <ThemeToggle />
          )}
        </div>
      </header>
      {me && onSelectProject ? (
        <SpaceDrawer
          open={spaceDrawerOpen}
          projects={projects}
          selectedProject={selectedProject}
          onSelect={onSelectProject}
          onClose={() => setSpaceDrawerOpen(false)}
        />
      ) : null}
    </>
  );
}
