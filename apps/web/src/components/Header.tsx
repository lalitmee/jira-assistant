import { motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { isAppsScript, type JiraProject, type Me } from '../api';
import { useSettings } from '../SettingsContext';
import { resolveReducedMotion } from '../settings';
import { SpaceDrawer } from './SpaceDrawer';
import { ThemeToggle } from './ThemeToggle';
import { type NavView, UserMenu } from './UserMenu';
import { CalendarIcon, ChevronRight, GroupIcon, IssuesIcon, SprintIcon } from './ui/icons';

/** Matches the calendar page slide so nav and content motion feel identical. */
const NAV_SLIDE_TRANSITION = { duration: 0.32, ease: [0.33, 1, 0.68, 1] } as const;

const NAV_TABS: Array<{ view: NavView; label: string; icon: ReactNode }> = [
  { view: 'calendar', label: 'Calendar', icon: <CalendarIcon className="topbar-nav-icon" /> },
  { view: 'issues', label: 'My issues', icon: <IssuesIcon className="topbar-nav-icon" /> },
  { view: 'sprints', label: 'Sprints', icon: <SprintIcon className="topbar-nav-icon" /> },
];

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
  const { settings } = useSettings();
  const activeProject = projects.find((p) => p.key === selectedProject) ?? null;
  const reduceMotion = resolveReducedMotion(settings.reducedMotion);
  const showNav = Boolean(me && onNavigate);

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
          {showNav && onNavigate ? (
            <nav className="topbar-nav" aria-label="Primary">
              {NAV_TABS.map((tab) => {
                const isActive = activeView === tab.view;
                return (
                  <button
                    key={tab.view}
                    type="button"
                    className={`topbar-nav-tab${isActive ? ' active' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => onNavigate(tab.view)}
                  >
                    {isActive ? (
                      <motion.span
                        layoutId="topbar-nav-pill"
                        className="topbar-nav-pill"
                        transition={reduceMotion ? { duration: 0 } : NAV_SLIDE_TRANSITION}
                      />
                    ) : null}
                    <span className="topbar-nav-tab-icon">{tab.icon}</span>
                    <span className="topbar-nav-tab-label">{tab.label}</span>
                  </button>
                );
              })}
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
