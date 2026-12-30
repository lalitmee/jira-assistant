import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canGoNextMonth,
  fetchWorklogs,
  mergeWorklogsResponses,
  shiftMonthRange,
  type WorklogsResponse,
} from '../api';
import {
  addDaysIso,
  type CalendarLayout,
  clampWeekWindowStart,
  defaultWeekRange,
  defaultWeekWindowStart,
  earlierWeekPrefetchChunk,
  isRangeCoveredBySegments,
  type LoadedSegment,
  laterWeekPrefetchChunk,
  mergeLoadedSegment,
  shouldPrefetchEarlierWeeks,
  shouldPrefetchLaterWeeks,
  visibleWeekBounds,
  weekContaining,
  weeksOnWindow,
} from '../components/DayChip';
import type { StartupRange, WeekStart, WeekWindowWeeks } from '../settings';
import { rangeForLayout, weekFocusForLayout } from '../settings';

type UseWorklogsProps = {
  from: string;
  to: string;
  setFrom: (f: string) => void;
  setTo: (t: string) => void;
  weekFocus: string;
  setWeekFocusAnchor: (w: string) => void;
  layout: CalendarLayout;
  weekStart: WeekStart;
  weekWindowWeeks: WeekWindowWeeks;
  startupRange: StartupRange;
  showFutureDays: boolean;
  authChecked: boolean;
  meExists: boolean;
  project?: string;
  clearAuth: (msg: string) => void;
};

export function useWorklogs({
  from,
  to,
  setFrom,
  setTo,
  weekFocus,
  setWeekFocusAnchor,
  layout,
  weekStart,
  weekWindowWeeks,
  startupRange,
  showFutureDays,
  authChecked,
  meExists,
  project = '',
  clearAuth,
}: UseWorklogsProps) {
  const [data, setData] = useState<WorklogsResponse | null>(null);
  const [loadedSegments, setLoadedSegments] = useState<LoadedSegment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dataRef = useRef(data);
  dataRef.current = data;
  const loadedSegmentsRef = useRef(loadedSegments);
  loadedSegmentsRef.current = loadedSegments;
  const prefetchInFlight = useRef(new Map<string, LoadedSegment>());
  const [pendingRanges, setPendingRanges] = useState<LoadedSegment[]>([]);
  const [failedRanges, setFailedRanges] = useState<(LoadedSegment & { message: string })[]>([]);
  const loadGenerationRef = useRef(0);
  const prevWeekWindowWeeksRef = useRef(weekWindowWeeks);
  const hasInitializedRef = useRef(false);

  const recordLoadedRange = useCallback((rangeFrom: string, rangeTo: string) => {
    setLoadedSegments((prev) => mergeLoadedSegment(prev, rangeFrom, rangeTo));
  }, []);

  const mergeIntoCache = useCallback((result: WorklogsResponse) => {
    setData((prev) => (prev ? mergeWorklogsResponses([prev, result]) : result));
  }, []);

  const prefetchRange = useCallback(
    async (rangeFrom: string, rangeTo: string) => {
      if (rangeFrom > rangeTo) return;
      if (isRangeCoveredBySegments(loadedSegmentsRef.current, rangeFrom, rangeTo)) return;

      const key = `${rangeFrom}|${rangeTo}`;
      if (prefetchInFlight.current.has(key)) return;
      const range = { from: rangeFrom, to: rangeTo };
      prefetchInFlight.current.set(key, range);
      setPendingRanges([...prefetchInFlight.current.values()]);
      setFailedRanges((prev) =>
        prev.filter((failure) => failure.from !== rangeFrom || failure.to !== rangeTo),
      );

      const generation = loadGenerationRef.current;

      try {
        const result = project
          ? await fetchWorklogs(rangeFrom, rangeTo, project)
          : await fetchWorklogs(rangeFrom, rangeTo);
        if (generation !== loadGenerationRef.current) return;
        recordLoadedRange(rangeFrom, rangeTo);
        mergeIntoCache(result);
      } catch (err) {
        if (generation !== loadGenerationRef.current) return;
        const status = (err as { status?: number }).status;
        if (status === 401) {
          setData(null);
          setLoadedSegments([]);
          clearAuth('Session expired. Connect to Jira again.');
        } else {
          const message = err instanceof Error ? err.message : 'Failed to load worklogs';
          setFailedRanges((prev) => [...prev, { ...range, message }]);
        }
      } finally {
        if (prefetchInFlight.current.get(key) === range) {
          prefetchInFlight.current.delete(key);
          setPendingRanges([...prefetchInFlight.current.values()]);
        }
      }
    },
    [mergeIntoCache, recordLoadedRange, clearAuth, project],
  );

  const load = useCallback(
    async (rangeFrom: string, rangeTo: string) => {
      const generation = ++loadGenerationRef.current;
      prefetchInFlight.current.clear();
      setPendingRanges([]);
      setFailedRanges([]);
      setLoading(true);
      setError(null);
      setFrom(rangeFrom);
      setTo(rangeTo);
      try {
        const result = project
          ? await fetchWorklogs(rangeFrom, rangeTo, project)
          : await fetchWorklogs(rangeFrom, rangeTo);
        if (generation !== loadGenerationRef.current) return;
        recordLoadedRange(rangeFrom, rangeTo);
        mergeIntoCache(result);
      } catch (err) {
        if (generation !== loadGenerationRef.current) return;
        const status = (err as { status?: number }).status;
        if (status === 401) {
          setData(null);
          setLoadedSegments([]);
          clearAuth('Session expired. Connect to Jira again.');
        } else {
          setError(err instanceof Error ? err.message : 'Failed to load worklogs');
        }
      } finally {
        if (generation === loadGenerationRef.current) {
          setLoading(false);
        }
      }
    },
    [setFrom, setTo, clearAuth, project, mergeIntoCache, recordLoadedRange],
  );

  const prevProjectRef = useRef(project);
  useEffect(() => {
    if (prevProjectRef.current === project) return;
    prevProjectRef.current = project;
    if (!hasInitializedRef.current || !meExists) return;
    setData(null);
    setLoadedSegments([]);
    void load(from, to);
  }, [project, meExists, from, to, load]);

  // Initial load effect
  useEffect(() => {
    if (!authChecked || !meExists || hasInitializedRef.current) return;
    hasInitializedRef.current = true;
    const range = rangeForLayout(layout, startupRange, weekStart, weekWindowWeeks, showFutureDays);
    const windowStart = weekFocusForLayout(weekStart, weekWindowWeeks);
    if (layout === 'week') {
      setWeekFocusAnchor(windowStart);
    }
    void load(range.from, range.to);
  }, [
    authChecked,
    meExists,
    layout,
    weekStart,
    weekWindowWeeks,
    startupRange,
    showFutureDays,
    load,
    setWeekFocusAnchor,
  ]);

  const prefetchAdjacentMonths = useCallback(
    (rangeFrom: string) => {
      const prev = shiftMonthRange(rangeFrom, -1);
      void prefetchRange(prev.from, prev.to);
      if (canGoNextMonth(rangeFrom)) {
        const next = shiftMonthRange(rangeFrom, 1);
        void prefetchRange(next.from, next.to);
      }
    },
    [prefetchRange],
  );

  const syncMonthData = useCallback(
    (range: { from: string; to: string }) => {
      setFrom(range.from);
      setTo(range.to);

      if (!dataRef.current) {
        void load(range.from, range.to);
        return;
      }

      void prefetchRange(range.from, range.to);
      prefetchAdjacentMonths(range.from);
    },
    [load, prefetchAdjacentMonths, prefetchRange, setFrom, setTo],
  );

  const applyMonthRange = useCallback(
    (newFrom: string, newTo: string) => {
      const cached = dataRef.current;
      if (cached && cached.from <= newTo && cached.to >= newFrom) {
        setFrom(newFrom);
        setTo(newTo);
        void prefetchRange(newFrom, newTo);
        return;
      }
      void load(newFrom, newTo);
    },
    [load, prefetchRange, setFrom, setTo],
  );

  const applyWeekRange = useCallback(
    (newFrom: string, newTo: string, focusOverride?: string) => {
      const nextWindow = clampWeekWindowStart(
        focusOverride ?? weekFocus,
        newFrom,
        newTo,
        weekStart,
        weekWindowWeeks,
      );
      setWeekFocusAnchor(nextWindow);

      const cached = dataRef.current;
      if (cached && cached.from <= newTo && cached.to >= newFrom) {
        setFrom(newFrom);
        setTo(newTo);
        const visible = visibleWeekBounds(nextWindow, weekStart, weekWindowWeeks);
        void prefetchRange(visible.from, visible.to);
        if (newFrom < cached.from) {
          void prefetchRange(newFrom, addDaysIso(cached.from, -1));
        }
        if (newTo > cached.to) {
          void prefetchRange(addDaysIso(cached.to, 1), newTo);
        }
        return;
      }

      void load(newFrom, newTo);
    },
    [
      weekFocus,
      weekStart,
      weekWindowWeeks,
      load,
      prefetchRange,
      setFrom,
      setTo,
      setWeekFocusAnchor,
    ],
  );

  const resetToTodayView = useCallback(
    (targetLayout: CalendarLayout) => {
      const range = rangeForLayout(
        targetLayout,
        startupRange,
        weekStart,
        weekWindowWeeks,
        showFutureDays,
      );
      const windowStart = weekFocusForLayout(weekStart, weekWindowWeeks);
      if (targetLayout === 'week') {
        setWeekFocusAnchor(windowStart);
      }
      setFrom(range.from);
      setTo(range.to);
      if (dataRef.current) {
        if (!isRangeCoveredBySegments(loadedSegmentsRef.current, range.from, range.to)) {
          void prefetchRange(range.from, range.to);
        }
        return;
      }
      void load(range.from, range.to);
    },
    [
      load,
      prefetchRange,
      setFrom,
      setTo,
      weekStart,
      weekWindowWeeks,
      startupRange,
      showFutureDays,
      setWeekFocusAnchor,
    ],
  );

  // Sync settings/layout changes for week view
  useEffect(() => {
    if (layout !== 'week' || !authChecked || !meExists) return;
    if (prevWeekWindowWeeksRef.current === weekWindowWeeks) return;
    prevWeekWindowWeeksRef.current = weekWindowWeeks;
    const range = defaultWeekRange(weekStart, weekWindowWeeks);
    const windowStart = defaultWeekWindowStart(weekStart, weekWindowWeeks);
    setWeekFocusAnchor(windowStart);
    void load(range.from, range.to);
  }, [layout, authChecked, meExists, weekStart, weekWindowWeeks, load, setWeekFocusAnchor]);

  // Sync week focus prefetch
  useEffect(() => {
    if (layout !== 'week' || !data) return;

    const visible = visibleWeekBounds(weekFocus, weekStart, weekWindowWeeks);
    if (isRangeCoveredBySegments(loadedSegments, visible.from, visible.to)) return;
    void prefetchRange(visible.from, visible.to);
  }, [layout, data, weekFocus, weekStart, weekWindowWeeks, prefetchRange, loadedSegments]);

  // Sync prefetch earlier weeks
  useEffect(() => {
    if (layout !== 'week' || !data) return;

    const loadedFrom = data.from;
    const loadedWeekStart = weekContaining(loadedFrom, weekStart).from;
    const chunk = earlierWeekPrefetchChunk(loadedFrom, weekStart);
    if (!chunk) return;

    const approachingEdge = shouldPrefetchEarlierWeeks(weekFocus, loadedFrom, data.to, weekStart);
    const focusBeforeLoaded = weekFocus < loadedWeekStart;
    if (!approachingEdge && !focusBeforeLoaded) return;

    if (from > chunk.from) setFrom(chunk.from);
    void prefetchRange(chunk.from, chunk.to);
  }, [layout, data, weekFocus, weekStart, from, prefetchRange, setFrom]);

  // Sync prefetch later weeks (trailing edge of selected range)
  useEffect(() => {
    if (layout !== 'week' || !data) return;

    if (!shouldPrefetchLaterWeeks(weekFocus, from, to, weekStart)) return;

    const chunk = laterWeekPrefetchChunk(weekFocus, from, to, weekStart, weekWindowWeeks);
    if (!chunk) return;

    void prefetchRange(chunk.from, chunk.to);
  }, [layout, data, weekFocus, weekStart, weekWindowWeeks, from, to, prefetchRange]);

  // Sync month view prefetch
  useEffect(() => {
    if (layout !== 'month' || !data) return;
    if (isRangeCoveredBySegments(loadedSegments, from, to)) {
      prefetchAdjacentMonths(from);
      return;
    }
    void prefetchRange(from, to);
  }, [layout, data, from, to, prefetchRange, prefetchAdjacentMonths, loadedSegments]);

  const displayTotalSeconds = useMemo(() => {
    if (!data) return 0;
    if (layout === 'month') {
      let sum = 0;
      let cur = from;
      while (cur <= to) {
        sum += data.days[cur]?.totalSeconds ?? 0;
        cur = addDaysIso(cur, 1);
      }
      return sum;
    }
    const dates = weeksOnWindow(weekFocus, weekStart, weekWindowWeeks).flatMap(
      (sun) => weekContaining(sun, weekStart).dates,
    );
    return dates.reduce((sum, iso) => sum + (data.days[iso]?.totalSeconds ?? 0), 0);
  }, [data, layout, from, to, weekFocus, weekStart, weekWindowWeeks]);

  const visibleRange =
    layout === 'week' ? visibleWeekBounds(weekFocus, weekStart, weekWindowWeeks) : { from, to };
  const visibleRangeLoaded = isRangeCoveredBySegments(
    loadedSegments,
    visibleRange.from,
    visibleRange.to,
  );
  const overlapsVisibleRange = (range: LoadedSegment) =>
    range.from <= visibleRange.to && range.to >= visibleRange.from;
  const visibleFetching =
    loading || (!visibleRangeLoaded && pendingRanges.some(overlapsVisibleRange));
  const visiblePrefetchError =
    !visibleFetching && !visibleRangeLoaded
      ? failedRanges.find(overlapsVisibleRange)?.message
      : undefined;

  return {
    data,
    loading,
    visibleFetching,
    visibleRangeLoaded,
    error: error || visiblePrefetchError,
    loadedSegments,
    setLoadedSegments,
    setData,
    displayTotalSeconds,
    prefetchRange,
    syncMonthData,
    applyMonthRange,
    applyWeekRange,
    resetToTodayView,
  };
}
