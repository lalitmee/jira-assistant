import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canGoNextMonth,
  deleteWorklog,
  fetchProjects,
  getJiraAuthorizationUrl,
  isAppsScript,
  type JiraProject,
  monthRange,
  toIsoDate,
  type WorklogEntry,
} from './api';
import {
  MonthView,
  type MonthViewHandle,
  WeekView,
  type WeekViewHandle,
} from './components/CalendarViews';
import {
  type CalendarLayout,
  isRangeCoveredBySegments,
  shiftWeekWindow,
  visibleWeekBounds,
  weekContaining,
  weekWindowStartForFocus,
} from './components/DayChip';
import { DayDrawer } from './components/DayDrawer';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { IssuesPage } from './components/IssuesPage';
import { LayoutSwitcher } from './components/LayoutSwitcher';
import { Legend } from './components/Legend';
import { LogWorkDialog, type LogWorkTarget } from './components/LogWorkDialog';
import { RangeBar } from './components/RangeBar';
import { SettingsPage } from './components/SettingsPage';
import { SprintPage } from './components/SprintPage';
import { Button } from './components/ui/Button';
import { useAuth } from './hooks/useAuth';
import { useCalendarNavigation } from './hooks/useCalendarNavigation';
import { useWorklogs } from './hooks/useWorklogs';
import { runViewTransition } from './lib/viewTransition';
import { nextDateIso } from './lib/worklogForm';
import { useSettings } from './SettingsContext';
import { auditConfigFromSettings, resolveReducedMotion } from './settings';

function ConnectToJira() {
  const hosted = isAppsScript();
  const [href, setHref] = useState(hosted ? '' : '/auth/jira');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!hosted) return;
    let active = true;
    getJiraAuthorizationUrl().then(
      (url) => {
        if (active) setHref(url);
      },
      (failure: Error) => {
        if (active) setError(failure.message);
      },
    );
    return () => {
      active = false;
    };
  }, [hosted]);

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    );
  if (!href) return <Button disabled>Preparing Jira connection…</Button>;
  return (
    <Button as="a" href={href} target={hosted ? '_top' : undefined}>
      Connect to Jira
    </Button>
  );
}

type AppView = 'calendar' | 'settings' | 'issues' | 'sprints';

export function App() {
  const { settings, updateSettings } = useSettings();
  const layout = settings.layout;
  const {
    weekStart,
    weekWindowWeeks,
    showLegend,
    showFutureDays,
    weekSwipeEnabled,
    monthSwipeEnabled,
    durationFormat,
  } = settings;
  const audit = auditConfigFromSettings(settings);

  const [view, setView] = useState<AppView>('calendar');
  const [todayAnimating, setTodayAnimating] = useState(false);
  const [logTarget, setLogTarget] = useState<LogWorkTarget | null>(null);
  const monthViewRef = useRef<MonthViewHandle>(null);
  const weekViewRef = useRef<WeekViewHandle>(null);

  // 1. Session state hook
  const { me, authChecked, error: authError, clearAuth, handleLogout } = useAuth();

  // 2. Navigation coordinates hook
  const {
    from,
    to,
    setFrom,
    setTo,
    selected,
    drawerOpen,
    weekFocusAnchor,
    setWeekFocusAnchor,
    openDay,
    closeDay,
  } = useCalendarNavigation(weekStart, weekWindowWeeks);

  // 3. Worklog cache manager hook
  const [projects, setProjects] = useState<JiraProject[]>([]);
  const [selectedProject, setSelectedProject] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ja_selected_project') ?? '';
    } catch {
      return '';
    }
  });

  const handleSelectProject = useCallback((projectKey: string) => {
    setSelectedProject(projectKey);
    try {
      if (projectKey) window.localStorage.setItem('ja_selected_project', projectKey);
      else window.localStorage.removeItem('ja_selected_project');
    } catch {
      // Ignore storage errors in sandboxed iframes.
    }
  }, []);

  useEffect(() => {
    if (!me) {
      setProjects([]);
      return;
    }
    let active = true;
    fetchProjects()
      .then((list) => {
        if (active) setProjects(list);
      })
      .catch(() => {
        // Non-blocking: header simply omits the space selector if projects cannot be loaded.
      });
    return () => {
      active = false;
    };
  }, [me]);

  const {
    data,
    visibleFetching: calendarLoading,
    visibleRangeLoaded,
    error: worklogError,
    loadedSegments,
    setLoadedSegments,
    setData,
    displayTotalSeconds,
    prefetchRange,
    syncMonthData,
    applyMonthRange,
    applyWeekRange,
    resetToTodayView,
  } = useWorklogs({
    from,
    to,
    setFrom,
    setTo,
    weekFocus: weekFocusAnchor,
    setWeekFocusAnchor,
    layout,
    weekStart,
    weekWindowWeeks,
    startupRange: settings.startupRange,
    showFutureDays,
    authChecked,
    meExists: me !== null,
    project: selectedProject,
    clearAuth,
  });

  const error = authError || worklogError;

  /** Refetch just the touched day so the calendar reflects the write immediately. */
  const refreshDay = useCallback(
    (date: string) => {
      void prefetchRange(date, date);
    },
    [prefetchRange],
  );

  const handleDeleteWorklog = useCallback(
    async (entry: WorklogEntry) => {
      const ok = window.confirm(
        `Delete the ${entry.issueKey} entry? This removes it from Jira and cannot be undone.`,
      );
      if (!ok) return;
      try {
        await deleteWorklog(entry.issueKey, entry.id);
        if (selected) refreshDay(selected);
      } catch (failure) {
        window.alert(failure instanceof Error ? failure.message : 'Could not delete the worklog');
      }
    },
    [selected, refreshDay],
  );

  const onLogout = useCallback(async () => {
    await handleLogout();
    setData(null);
    setLoadedSegments([]);
    closeDay();
    setView('calendar');
  }, [handleLogout, setData, setLoadedSegments, closeDay]);

  const focusWeek = useCallback(
    (windowStartIso: string) => {
      const windowStart = weekContaining(windowStartIso, weekStart).from;
      const { from: weekFrom, to: weekTo } = visibleWeekBounds(
        windowStart,
        weekStart,
        weekWindowWeeks,
      );

      let newFrom = from;
      let newTo = to;

      const displayWeekStart = weekContaining(from, weekStart).from;
      if (windowStart < displayWeekStart) {
        newFrom = weekWindowStartForFocus(windowStart, weekStart, weekWindowWeeks);
      }
      if (weekFrom < newFrom) newFrom = weekFrom;
      if (weekTo > newTo) newTo = weekTo;

      setWeekFocusAnchor(windowStart);
      if (newFrom !== from) setFrom(newFrom);
      if (newTo !== to) setTo(newTo);

      if (!isRangeCoveredBySegments(loadedSegments, weekFrom, weekTo)) {
        void prefetchRange(weekFrom, weekTo);
      }
    },
    [
      from,
      to,
      weekStart,
      weekWindowWeeks,
      loadedSegments,
      prefetchRange,
      setFrom,
      setTo,
      setWeekFocusAnchor,
    ],
  );

  const changeLayout = (next: CalendarLayout) => {
    if (next === layout) return;
    const skipTransition = resolveReducedMotion(settings.reducedMotion);
    runViewTransition(() => {
      updateSettings({ layout: next });
      resetToTodayView(next);
    }, skipTransition);
  };

  const goToday = useCallback(() => {
    resetToTodayView(layout);
  }, [layout, resetToTodayView]);

  const onLogoutClick = useCallback(() => {
    void onLogout();
  }, [onLogout]);

  const handleGoToday = useCallback(() => {
    if (todayAnimating) return;
    setTodayAnimating(true);
    const onDone = () => setTodayAnimating(false);
    if (layout === 'week') {
      if (weekViewRef.current) weekViewRef.current.goToToday(onDone);
      else {
        goToday();
        onDone();
      }
      return;
    }
    if (monthViewRef.current) monthViewRef.current.goToToday(onDone);
    else {
      goToday();
      onDone();
    }
  }, [goToday, layout, todayAnimating]);

  if (!authChecked) {
    return (
      <div className="app-shell">
        <Header
          me={null}
          onLogout={() => undefined}
          controls={
            layout === 'week' ? (
              <RangeBar
                navMode="week"
                from={from}
                to={to}
                loading
                onApply={() => undefined}
                onGoToday={() => undefined}
                weekFocus={weekFocusAnchor}
                weekStart={weekStart}
                weekWindowWeeks={weekWindowWeeks}
                onPrevWeek={() => undefined}
                onNextWeek={() => undefined}
              />
            ) : (
              <RangeBar
                navMode="month"
                from={from}
                to={to}
                loading
                navLoading
                onApply={() => undefined}
                onGoToday={() => undefined}
                onPrevMonth={() => undefined}
                onNextMonth={() => undefined}
              />
            )
          }
        />
        <main className="main" aria-busy="true" aria-label="Loading workspace">
          <div className="main-toolbar">
            <div className="toolbar-legend">
              <Legend
                showLegend={showLegend}
                loading
                showFetchStatus
                totalSeconds={null}
                auditMinHours={audit.minHours}
                auditMaxHours={audit.maxHours}
                durationFormat={durationFormat}
              />
            </div>
            <LayoutSwitcher layout={layout} onChange={() => undefined} />
          </div>

          <div className="calendar-layout-shell" aria-busy="true">
            {layout === 'month' ? (
              <MonthView
                monthIso={from}
                days={{}}
                selected={null}
                blockingLoad
                isFetching
                weekStart={weekStart}
                showFutureDays={showFutureDays}
                monthSwipeEnabled={false}
                audit={audit}
                durationFormat={durationFormat}
                canGoNext={canGoNextMonth(from)}
                onSelect={() => undefined}
                onFocusMonth={() => undefined}
                onResetToToday={() => undefined}
              />
            ) : (
              <WeekView
                focusSunday={weekFocusAnchor}
                rangeFrom={from}
                rangeTo={to}
                days={{}}
                selected={null}
                blockingLoad
                isFetching
                weekStart={weekStart}
                visibleWeeks={weekWindowWeeks}
                showFutureDays={showFutureDays}
                weekSwipeEnabled={false}
                audit={audit}
                durationFormat={durationFormat}
                onSelect={() => undefined}
                onFocusWeek={() => undefined}
                onResetToToday={() => undefined}
              />
            )}
          </div>
        </main>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="app-shell">
        <Header me={null} onLogout={() => undefined} />
        <div className="hero">
          <div className="hero-card">
            <h2>Your worklogs, clearly</h2>
            <p>
              Connect your Jira Cloud account to review time logged across any date range — calmly,
              in a calendar view.
            </p>
            {error ? <p className="error">{error}</p> : null}
            <ConnectToJira />
          </div>
        </div>
      </div>
    );
  }

  const blockingLoad = !data && !worklogError;
  const isCalendarFetching = calendarLoading || blockingLoad;

  const legend = (
    <Legend
      showLegend={showLegend}
      loading={isCalendarFetching}
      showFetchStatus={!blockingLoad}
      totalSeconds={data ? displayTotalSeconds : null}
      auditMinHours={audit.minHours}
      auditMaxHours={audit.maxHours}
      durationFormat={durationFormat}
    />
  );

  const todayIso = toIsoDate(new Date());
  const openQuickLog = (issueKey?: string, issueSummary?: string) =>
    setLogTarget({
      mode: 'create',
      date: selected ?? todayIso,
      issueKey,
      issueSummary,
    });

  if (view === 'settings') {
    return (
      <div className="app-shell">
        <Header
          me={me}
          activeView={view}
          onLogout={onLogoutClick}
          onNavigate={setView}
          projects={projects}
          selectedProject={selectedProject}
          onSelectProject={handleSelectProject}
        />
        <main className="main main-settings main-wide">
          <SettingsPage />
        </main>
        <Footer me={me} onQuickLog={() => openQuickLog()} />
        <LogWorkDialog
          target={logTarget}
          project={selectedProject}
          onClose={() => setLogTarget(null)}
          onSaved={refreshDay}
        />
      </div>
    );
  }

  if (view === 'issues') {
    return (
      <div className="app-shell">
        <Header
          me={me}
          activeView={view}
          onLogout={onLogoutClick}
          onNavigate={setView}
          projects={projects}
          selectedProject={selectedProject}
          onSelectProject={handleSelectProject}
        />
        <main className="main main-settings main-wide">
          <IssuesPage
            siteUrl={me.siteUrl}
            canWrite={Boolean(me.canWrite)}
            project={selectedProject}
            onLogWork={(issueKey, issueSummary) => openQuickLog(issueKey, issueSummary)}
          />
        </main>
        <Footer me={me} onQuickLog={() => openQuickLog()} />
        <LogWorkDialog
          target={logTarget}
          project={selectedProject}
          onClose={() => setLogTarget(null)}
          onSaved={refreshDay}
        />
      </div>
    );
  }

  if (view === 'sprints') {
    return (
      <div className="app-shell">
        <Header
          me={me}
          activeView={view}
          onLogout={onLogoutClick}
          onNavigate={setView}
          projects={projects}
          selectedProject={selectedProject}
          onSelectProject={handleSelectProject}
        />
        <main className="main main-settings main-wide">
          <SprintPage
            from={from}
            to={to}
            siteUrl={me.siteUrl}
            canWrite={Boolean(me.canWrite)}
            project={selectedProject}
            onLogWork={(issueKey, issueSummary) => openQuickLog(issueKey, issueSummary)}
          />
        </main>
        <Footer me={me} onQuickLog={() => openQuickLog()} />
        <LogWorkDialog
          target={logTarget}
          project={selectedProject}
          onClose={() => setLogTarget(null)}
          onSaved={refreshDay}
        />
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Header
        me={me}
        activeView={view}
        onLogout={onLogoutClick}
        onNavigate={setView}
        projects={projects}
        selectedProject={selectedProject}
        onSelectProject={handleSelectProject}
        controls={
          layout === 'week' ? (
            <RangeBar
              navMode="week"
              from={from}
              to={to}
              loading={calendarLoading}
              onApply={applyWeekRange}
              onGoToday={handleGoToday}
              todayAnimating={todayAnimating}
              weekFocus={weekFocusAnchor}
              weekStart={weekStart}
              weekWindowWeeks={weekWindowWeeks}
              onPrevWeek={() =>
                focusWeek(shiftWeekWindow(weekFocusAnchor, weekStart, -1, weekWindowWeeks))
              }
              onNextWeek={() =>
                focusWeek(shiftWeekWindow(weekFocusAnchor, weekStart, 1, weekWindowWeeks))
              }
            />
          ) : (
            <RangeBar
              navMode="month"
              from={from}
              to={to}
              loading={calendarLoading}
              navLoading={blockingLoad}
              onApply={applyMonthRange}
              onGoToday={handleGoToday}
              todayAnimating={todayAnimating}
              onPrevMonth={() => monthViewRef.current?.goPrev()}
              onNextMonth={() => {
                if (!canGoNextMonth(from)) return;
                monthViewRef.current?.goNext();
              }}
            />
          )
        }
      />
      <main className="main">
        {error ? <p className="error">{error}</p> : null}

        <div className="main-toolbar">
          <div className="toolbar-legend">{legend}</div>
          <LayoutSwitcher layout={layout} onChange={changeLayout} />
        </div>

        <div className="calendar-layout-shell" aria-busy={calendarLoading || undefined}>
          {layout === 'month' ? (
            <MonthView
              ref={monthViewRef}
              monthIso={from}
              days={data?.days ?? {}}
              selected={selected}
              blockingLoad={blockingLoad}
              isFetching={isCalendarFetching}
              weekStart={weekStart}
              showFutureDays={showFutureDays}
              monthSwipeEnabled={monthSwipeEnabled}
              audit={audit}
              durationFormat={durationFormat}
              canGoNext={canGoNextMonth(from)}
              onSelect={openDay}
              onFocusMonth={(anchorIso) => {
                const d = new Date(`${anchorIso}T00:00:00`);
                syncMonthData(monthRange(d.getFullYear(), d.getMonth()));
              }}
              onResetToToday={goToday}
            />
          ) : (
            <WeekView
              ref={weekViewRef}
              focusSunday={weekFocusAnchor}
              rangeFrom={from}
              rangeTo={to}
              days={data?.days ?? {}}
              selected={selected}
              blockingLoad={blockingLoad}
              isFetching={isCalendarFetching}
              weekStart={weekStart}
              visibleWeeks={weekWindowWeeks}
              showFutureDays={showFutureDays}
              weekSwipeEnabled={weekSwipeEnabled}
              audit={audit}
              durationFormat={durationFormat}
              onSelect={openDay}
              onFocusWeek={focusWeek}
              onResetToToday={goToday}
            />
          )}
        </div>

        {!calendarLoading && visibleRangeLoaded && data && displayTotalSeconds === 0 ? (
          <p className="empty">No worklogs in this range.</p>
        ) : null}
      </main>

      <DayDrawer
        open={drawerOpen}
        date={selected}
        bucket={selected ? data?.days?.[selected] : undefined}
        siteUrl={me.siteUrl}
        canWrite={Boolean(me.canWrite)}
        onClose={closeDay}
        onLogWork={(date, issueKey, issueSummary) =>
          setLogTarget({ mode: 'create', date, issueKey, issueSummary })
        }
        onEditWorklog={(date, entry) =>
          setLogTarget({
            mode: 'edit',
            date,
            issueKey: entry.issueKey,
            issueSummary: entry.issueSummary,
            worklogId: entry.id,
            seconds: entry.timeSpentSeconds,
            comment: entry.comment ?? '',
            started: entry.started,
          })
        }
        onDeleteWorklog={(entry) => void handleDeleteWorklog(entry)}
        onRepeatWorklog={(date, entry) =>
          setLogTarget({
            mode: 'create',
            date: nextDateIso(date),
            issueKey: entry.issueKey,
            issueSummary: entry.issueSummary,
            seconds: entry.timeSpentSeconds,
            comment: entry.comment ?? '',
          })
        }
      />

      <LogWorkDialog
        target={logTarget}
        project={selectedProject}
        onClose={() => setLogTarget(null)}
        onSaved={refreshDay}
      />

      <Footer me={me} onQuickLog={() => openQuickLog()} />
    </div>
  );
}
