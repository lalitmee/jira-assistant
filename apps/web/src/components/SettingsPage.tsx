import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { type ReactNode, useState } from 'react';
import { useSettings } from '../SettingsContext';
import {
  ACCENT_COLOR_OPTIONS,
  type AccentColor,
  AUDIT_HOURS_MAX,
  AUDIT_HOURS_MIN,
  CALENDAR_SPACING_OPTIONS,
  DATE_FORMAT_OPTIONS,
  type DateFormat,
  DEFAULT_LAYOUT_OPTIONS,
  type DefaultLayout,
  type DrawerGroupBy,
  DURATION_FORMAT_OPTIONS,
  type DurationFormat,
  ISSUE_LINK_OPTIONS,
  type IssueLinkTarget,
  REDUCED_MOTION_OPTIONS,
  type ReducedMotion,
  STARTUP_RANGE_OPTIONS,
  type StartupRange,
  THEME_PREFERENCE_OPTIONS,
  TIME_FORMAT_OPTIONS,
  type TimeFormat,
  type WeekStart,
} from '../settings';
import styles from './SettingsPage.module.css';
import { Button } from './ui/Button';
import {
  AuditIcon,
  CalendarIcon,
  CheckCircleIcon,
  DisplayIcon,
  DrawerIcon,
  MonitorIcon,
  MoonIcon,
  MotionIcon,
  NavigationIcon,
  PaletteIcon,
  ReduceMotionIcon,
  ResetIcon,
  SunIcon,
} from './ui/icons';
import { NumberField } from './ui/NumberField';
import { SegmentedControl } from './ui/SegmentedControl';
import { SelectField } from './ui/SelectField';
import { SettingsRow } from './ui/SettingsRow';
import { SettingsSection } from './ui/SettingsSection';
import { Switch } from './ui/Switch';

type SettingsSectionId = 'display' | 'calendar' | 'navigation' | 'drawer' | 'audit' | 'appearance';

interface NavItem {
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'display',
    label: 'Display',
    description: 'Legend, duration, date, and time formatting.',
    icon: <DisplayIcon width={18} height={18} />,
  },
  {
    id: 'calendar',
    label: 'Calendar',
    description: 'Grid layout, spacing, week start, and startup range.',
    icon: <CalendarIcon width={18} height={18} />,
  },
  {
    id: 'navigation',
    label: 'Navigation',
    description: 'Swipe and drag gestures for week and month views.',
    icon: <NavigationIcon width={18} height={18} />,
  },
  {
    id: 'drawer',
    label: 'Day Drawer',
    description: 'Worklog grouping, dev estimates, comments, and links.',
    icon: <DrawerIcon width={18} height={18} />,
  },
  {
    id: 'audit',
    label: 'Audit Rules',
    description: 'Daily target hour bands and weekend auditing.',
    icon: <AuditIcon width={18} height={18} />,
  },
  {
    id: 'appearance',
    label: 'Appearance',
    description: 'Color theme and motion preferences.',
    icon: <PaletteIcon width={18} height={18} />,
  },
];

const WEEK_START_OPTIONS = [
  { value: 'sunday' as WeekStart, label: 'Sunday' },
  { value: 'monday' as WeekStart, label: 'Monday' },
];

const GROUP_BY_OPTIONS = [
  { value: 'issue' as DrawerGroupBy, label: 'By issue' },
  { value: 'chronological' as DrawerGroupBy, label: 'Chronological' },
];

const WEEK_WINDOW_SEGMENT_OPTIONS = [
  { value: '1', label: '1 week' },
  { value: '2', label: '2 weeks' },
] as const;

const THEME_ICON_OPTIONS = THEME_PREFERENCE_OPTIONS.map((option) => ({
  ...option,
  icon:
    option.value === 'system' ? (
      <MonitorIcon width={14} height={14} />
    ) : option.value === 'light' ? (
      <SunIcon width={14} height={14} />
    ) : (
      <MoonIcon width={14} height={14} />
    ),
}));

const MOTION_ICON_OPTIONS = REDUCED_MOTION_OPTIONS.map((option) => ({
  ...option,
  icon:
    option.value === 'system' ? (
      <MonitorIcon width={14} height={14} />
    ) : option.value === 'reduce' ? (
      <ReduceMotionIcon width={14} height={14} />
    ) : (
      <MotionIcon width={14} height={14} />
    ),
}));

export function SettingsPage() {
  const { settings, updateSettings, resetToDefaults } = useSettings();
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('display');

  const activeNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];
  const reducedMotionMode =
    settings.reducedMotion === 'reduce'
      ? 'always'
      : settings.reducedMotion === 'no-preference'
        ? 'never'
        : 'user';

  return (
    <MotionConfig reducedMotion={reducedMotionMode}>
      <div className={styles.page}>
        <aside className={styles.sidebar} aria-label="Settings sections">
          <div className={styles.sidebarHeader}>
            <h1 className={styles.heading}>Settings</h1>
            <p className={styles.sidebarSub}>Personalize your workspace</p>
          </div>

          <nav className={styles.navList}>
            {NAV_ITEMS.map((item) => {
              const isActive = item.id === activeSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveSection(item.id)}
                >
                  {isActive && (
                    <motion.span
                      layoutId="settings-sidebar-pill"
                      className={styles.navActivePill}
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                  <span className={styles.navIcon}>{item.icon}</span>
                  <span className={styles.navLabel}>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className={styles.sidebarFooter}>
            <Button variant="ghost" onClick={resetToDefaults} className={styles.resetBtn}>
              <ResetIcon width={16} height={16} />
              <span>Reset to defaults</span>
            </Button>
          </div>
        </aside>

        <div className={styles.panelStage}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeSection}
              className={styles.panel}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className={styles.panelHeader}>
                <div className={styles.panelIcon}>{activeNav.icon}</div>
                <div>
                  <h2 className={styles.panelTitle}>{activeNav.label}</h2>
                  <p className={styles.panelDesc}>{activeNav.description}</p>
                </div>
              </div>

              {activeSection === 'display' && (
                <>
                  <SettingsSection title="Display">
                    <SettingsRow
                      label="Show legend"
                      description="Color key for day totals. Range total stays visible when off."
                    >
                      <Switch
                        checked={settings.showLegend}
                        aria-label="Show legend swatches"
                        onChange={(showLegend) => updateSettings({ showLegend })}
                      />
                    </SettingsRow>
                    <SettingsRow
                      label="Duration format"
                      description="How logged time appears across the app."
                    >
                      <SegmentedControl
                        value={settings.durationFormat}
                        options={DURATION_FORMAT_OPTIONS}
                        aria-label="Duration format"
                        size="sm"
                        onChange={(durationFormat: DurationFormat) =>
                          updateSettings({ durationFormat })
                        }
                      />
                    </SettingsRow>
                  </SettingsSection>

                  <SettingsSection title="Regional">
                    <SettingsRow label="Time format">
                      <SelectField
                        value={settings.timeFormat}
                        options={TIME_FORMAT_OPTIONS}
                        aria-label="Time format"
                        onChange={(timeFormat: TimeFormat) => updateSettings({ timeFormat })}
                      />
                    </SettingsRow>
                    <SettingsRow label="Date format">
                      <SelectField
                        value={settings.dateFormat}
                        options={DATE_FORMAT_OPTIONS}
                        aria-label="Date format"
                        onChange={(dateFormat: DateFormat) => updateSettings({ dateFormat })}
                      />
                    </SettingsRow>
                  </SettingsSection>
                </>
              )}

              {activeSection === 'calendar' && (
                <SettingsSection title="Calendar">
                  <SettingsRow
                    label="Grid layout"
                    description="Grid lines around spaced day cards. Off uses floating cards with gaps."
                  >
                    <Switch
                      checked={settings.calendarGrid}
                      aria-label="Show calendar grid"
                      onChange={(calendarGrid) => updateSettings({ calendarGrid })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="Spacing"
                    description={
                      settings.calendarGrid
                        ? 'Padding inside each grid cell.'
                        : 'Gap between day cards in each row.'
                    }
                  >
                    <SegmentedControl
                      value={settings.calendarSpacing}
                      options={CALENDAR_SPACING_OPTIONS}
                      aria-label="Calendar spacing"
                      size="sm"
                      onChange={(calendarSpacing) => updateSettings({ calendarSpacing })}
                    />
                  </SettingsRow>
                  <SettingsRow label="Week starts on">
                    <SegmentedControl
                      value={settings.weekStart}
                      options={WEEK_START_OPTIONS}
                      aria-label="Week starts on"
                      size="sm"
                      onChange={(weekStart) => updateSettings({ weekStart })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="Week window"
                    description="In week view, show one week per screen or two consecutive weeks that move together."
                  >
                    <SegmentedControl
                      value={settings.weekWindowWeeks === 2 ? '2' : '1'}
                      options={[...WEEK_WINDOW_SEGMENT_OPTIONS]}
                      aria-label="Week window"
                      size="sm"
                      onChange={(v) => updateSettings({ weekWindowWeeks: v === '2' ? 2 : 1 })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="Future days"
                    description="Show upcoming days on the calendar."
                  >
                    <Switch
                      checked={settings.showFutureDays}
                      aria-label="Show future days"
                      onChange={(showFutureDays) => updateSettings({ showFutureDays })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="Default layout"
                    description="Which calendar layout to open on each visit. Remember keeps your last choice for the session."
                  >
                    <SegmentedControl
                      value={settings.defaultLayout}
                      options={DEFAULT_LAYOUT_OPTIONS}
                      aria-label="Default layout"
                      size="sm"
                      onChange={(defaultLayout: DefaultLayout) => updateSettings({ defaultLayout })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="Startup range"
                    description="Date range when the app loads or when you press Today."
                  >
                    <SegmentedControl
                      value={settings.startupRange}
                      options={STARTUP_RANGE_OPTIONS}
                      aria-label="Startup range"
                      size="sm"
                      onChange={(startupRange: StartupRange) => updateSettings({ startupRange })}
                    />
                  </SettingsRow>
                </SettingsSection>
              )}

              {activeSection === 'navigation' && (
                <SettingsSection title="Navigation">
                  <SettingsRow
                    label="Week swipe"
                    description="Swipe or drag to change weeks in week view."
                  >
                    <Switch
                      checked={settings.weekSwipeEnabled}
                      aria-label="Enable week swipe"
                      onChange={(weekSwipeEnabled) => updateSettings({ weekSwipeEnabled })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="Month swipe"
                    description="Swipe or drag to change months in month view."
                  >
                    <Switch
                      checked={settings.monthSwipeEnabled}
                      aria-label="Enable month swipe"
                      onChange={(monthSwipeEnabled) => updateSettings({ monthSwipeEnabled })}
                    />
                  </SettingsRow>
                </SettingsSection>
              )}

              {activeSection === 'drawer' && (
                <SettingsSection title="Day drawer">
                  <SettingsRow
                    label="Dev estimates"
                    description="Show logged time vs development estimate."
                  >
                    <Switch
                      checked={settings.drawerShowEstimates}
                      aria-label="Show dev estimates"
                      onChange={(drawerShowEstimates) => updateSettings({ drawerShowEstimates })}
                    />
                  </SettingsRow>
                  <SettingsRow label="Group worklogs">
                    <SegmentedControl
                      value={settings.drawerGroupBy}
                      options={GROUP_BY_OPTIONS}
                      aria-label="Group worklogs by"
                      size="sm"
                      onChange={(drawerGroupBy) => updateSettings({ drawerGroupBy })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="Comments"
                    description="Show worklog comment text in the drawer."
                  >
                    <Switch
                      checked={settings.drawerShowComments}
                      aria-label="Show worklog comments"
                      onChange={(drawerShowComments) => updateSettings({ drawerShowComments })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="Issue summary"
                    description="Show issue title in grouped view."
                  >
                    <Switch
                      checked={settings.drawerShowSummary}
                      aria-label="Show issue summary"
                      onChange={(drawerShowSummary) => updateSettings({ drawerShowSummary })}
                    />
                  </SettingsRow>
                  <SettingsRow label="Open issues in">
                    <SegmentedControl
                      value={settings.issueLinkTarget}
                      options={ISSUE_LINK_OPTIONS}
                      aria-label="Open Jira issues in"
                      size="sm"
                      onChange={(issueLinkTarget: IssueLinkTarget) =>
                        updateSettings({ issueLinkTarget })
                      }
                    />
                  </SettingsRow>
                </SettingsSection>
              )}

              {activeSection === 'audit' && (
                <SettingsSection title="Audit Rules">
                  <SettingsRow
                    label="Target hours"
                    description="Minimum and maximum daily hours for the green band."
                  >
                    <div className={styles.auditHours}>
                      <NumberField
                        value={settings.auditMinHours}
                        min={AUDIT_HOURS_MIN}
                        max={AUDIT_HOURS_MAX}
                        aria-label="Minimum audit hours"
                        onChange={(auditMinHours) => updateSettings({ auditMinHours })}
                      />
                      <span className={styles.auditHoursSep} aria-hidden>
                        to
                      </span>
                      <NumberField
                        value={settings.auditMaxHours}
                        min={AUDIT_HOURS_MIN}
                        max={AUDIT_HOURS_MAX}
                        aria-label="Maximum audit hours"
                        onChange={(auditMaxHours) => updateSettings({ auditMaxHours })}
                      />
                    </div>
                  </SettingsRow>
                  <SettingsRow
                    label="Audit weekends"
                    description="Apply hour bands to Saturday and Sunday. Off keeps weekends neutral."
                  >
                    <Switch
                      checked={settings.auditWeekends}
                      aria-label="Audit weekends"
                      onChange={(auditWeekends) => updateSettings({ auditWeekends })}
                    />
                  </SettingsRow>
                </SettingsSection>
              )}

              {activeSection === 'appearance' && (
                <SettingsSection title="Appearance">
                  <SettingsRow
                    label="Theme"
                    description="Color scheme for the whole workspace. System follows your OS preference."
                  >
                    <SegmentedControl
                      value={settings.theme}
                      options={THEME_ICON_OPTIONS}
                      aria-label="Theme"
                      size="sm"
                      onChange={(theme) => updateSettings({ theme })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="Accent color"
                    description="Highlights, links, active states, and primary buttons."
                  >
                    <div className={styles.accentSwatches}>
                      {ACCENT_COLOR_OPTIONS.map((option) => {
                        const isActive = settings.accent === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            className={`${styles.accentSwatch} ${isActive ? styles.accentSwatchActive : ''}`}
                            style={{ background: option.swatch }}
                            aria-label={option.label}
                            aria-pressed={isActive}
                            title={option.label}
                            onClick={() => updateSettings({ accent: option.value as AccentColor })}
                          >
                            {isActive ? (
                              <CheckCircleIcon
                                width={14}
                                height={14}
                                className={styles.accentCheck}
                              />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </SettingsRow>
                  <SettingsRow
                    label="Reduced motion"
                    description="Carousel, settings, and Today animations. System follows your OS preference."
                  >
                    <SegmentedControl
                      value={settings.reducedMotion}
                      options={MOTION_ICON_OPTIONS}
                      aria-label="Reduced motion"
                      size="sm"
                      onChange={(reducedMotion: ReducedMotion) => updateSettings({ reducedMotion })}
                    />
                  </SettingsRow>
                </SettingsSection>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
}
