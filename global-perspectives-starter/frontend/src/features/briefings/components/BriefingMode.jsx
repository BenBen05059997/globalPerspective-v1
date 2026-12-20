import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import StoryMap, { STORY_MAP_FALLBACK_HEIGHT } from '@/shared/map/StoryMap.jsx';
import {
  buildDailySlides, buildWeeklySlides, mapFocusForDailySlide, mapFocusForWeeklySlide,
  shadingForDailySlides, shadingForWeeklySlides,
} from '@/features/briefings/lib/briefingSlides.js';
import { lastNDateKeys, buildDailyEditionMarks, editionDateLabel } from '@/features/briefings/lib/editions.js';
import { SlideBody } from '@/features/briefings/components/BriefingSlides.jsx';
import EditionsStrip, { WeeklyEditionNav } from '@/features/briefings/components/EditionsStrip.jsx';
import Tabs from '@/shared/ui/Tabs.jsx';
import '@/shared/ui/deck.css';
import '@/features/briefings/components/BriefingMode.css';

const MIN_ROOT_HEIGHT = 520;

function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch { return false; }
}

const MODE_TABS = [{ key: 'daily', label: 'Daily' }, { key: 'weekly', label: 'Weekly' }];

export function BriefingModeToggle({ mode, onModeChange }) {
  return (
    <Tabs
      variant="segmented" idBase="bm-mode" label="Daily or weekly" className="bm-mode-toggle"
      tabs={MODE_TABS} active={mode} onChange={onModeChange}
    />
  );
}

export default function BriefingMode({
  mode, onModeChange,
  dailyBrief, weeklyBrief,
  dailyEditionsIndex, dailyAnchorDateKey, newestDailyKey, requestedDateKey, onSelectDailyDate,
  requestedWeek, weeklyEditionKeys, hrefForWeek,
}) {
  const brief = mode === 'weekly' ? weeklyBrief : dailyBrief;
  const slides = useMemo(
    () => (mode === 'weekly' ? buildWeeklySlides(weeklyBrief) : buildDailySlides(dailyBrief)),
    [mode, weeklyBrief, dailyBrief],
  );
  const shading = useMemo(
    () => (mode === 'weekly' ? shadingForWeeklySlides(weeklyBrief) : shadingForDailySlides(dailyBrief)),
    [mode, weeklyBrief, dailyBrief],
  );

  const [slideIdx, setSlideIdx] = useState(0);
  useEffect(() => { setSlideIdx(0); }, [mode, brief]);
  useEffect(() => { if (slideIdx >= slides.length) setSlideIdx(0); }, [slides.length, slideIdx]);
  const activeSlide = slides[slideIdx] || slides[0];
  const reduced = useMemo(() => prefersReducedMotion(), []);

  const goto = useCallback((i) => setSlideIdx(Math.max(0, Math.min(slides.length - 1, i))), [slides.length]);
  const next = useCallback(() => goto(slideIdx + 1), [goto, slideIdx]);
  const prev = useCallback(() => goto(slideIdx - 1), [goto, slideIdx]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.stopPropagation();
      if (e.key === 'ArrowRight') next(); else prev();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [next, prev]);

  const mapFocusIso3 = mode === 'weekly' ? mapFocusForWeeklySlide(activeSlide) : mapFocusForDailySlide(activeSlide);

  const rootRef = useRef(null);
  const [rootHeight, setRootHeight] = useState(MIN_ROOT_HEIGHT);
  useEffect(() => {
    const measure = () => {
      if (!rootRef.current) return;
      const top = rootRef.current.getBoundingClientRect().top;
      setRootHeight(Math.max(MIN_ROOT_HEIGHT, Math.round(window.innerHeight - top - 16)));
    };
    measure();
    const raf = requestAnimationFrame(measure);
    const settleTimer = setTimeout(measure, 400);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(raf);
      clearTimeout(settleTimer);
    };
  }, []);
  const stageRef = useRef(null);
  const [stageHeight, setStageHeight] = useState(STORY_MAP_FALLBACK_HEIGHT);
  useEffect(() => {
    if (!stageRef.current || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect?.height;
      if (h) setStageHeight(Math.round(h));
    });
    ro.observe(stageRef.current);
    return () => ro.disconnect();
  }, []);

  const dailyMarks = useMemo(() => {
    if (mode !== 'daily' || !dailyAnchorDateKey) return [];
    const keys = lastNDateKeys(dailyAnchorDateKey, 14);
    return buildDailyEditionMarks(keys, dailyEditionsIndex, requestedDateKey || dailyAnchorDateKey);
  }, [mode, dailyAnchorDateKey, dailyEditionsIndex, requestedDateKey]);

  if (!brief) {
    return (
      <div className="gp-console bm-root bm-empty">
        <p>No {mode} briefing is available right now.</p>
      </div>
    );
  }

  return (
    <div className="gp-console bm-root" ref={rootRef} style={{ height: rootHeight }}>
      <div className="sm-topbar bm-topbar">
        <div className="sm-topbar-label">PRESENT</div>
        <BriefingModeToggle mode={mode} onModeChange={onModeChange} />
      </div>

      <div className="sm-body">
        <div className="sm-stage" ref={stageRef}>
          <StoryMap shading={shading} storyFocusIso3={mapFocusIso3} height={stageHeight} />

          <div className="sm-slidecard">
            <div className="sm-slidenav" role="tablist" aria-label="Briefing slides">
              <button type="button" className="sm-slidenav-btn" onClick={prev} disabled={slideIdx === 0} aria-label="Previous slide">◀</button>
              <div className="sm-slidedots">
                {slides.map((s, i) => (
                  <button
                    key={s.key} type="button" role="tab" aria-selected={i === slideIdx}
                    className={`sm-slidedot${i === slideIdx ? ' on' : ''}`}
                    onClick={() => goto(i)} title={s.label}
                  >{s.label}</button>
                ))}
              </div>
              <button type="button" className="sm-slidenav-btn" onClick={next} disabled={slideIdx === slides.length - 1} aria-label="Next slide">▶</button>
            </div>
            <div className="sm-slidescroll">
              <div className={`sm-slideview${reduced ? ' sm-instant' : ''}`}>
                <SlideBody mode={mode} slide={activeSlide} brief={brief} isLast={slideIdx === slides.length - 1} />
              </div>
            </div>
            <div className="sm-slidefade" aria-hidden="true" />
          </div>
        </div>
      </div>

      {mode === 'weekly' ? (
        <WeeklyEditionNav weekOf={weeklyBrief?.weekOf} requestedWeek={requestedWeek} weeks={weeklyEditionKeys} hrefForWeek={hrefForWeek} />
      ) : (
        <EditionsStrip
          key={mode}
          marks={dailyMarks}
          currentDateKey={requestedDateKey || dailyAnchorDateKey}
          onSelect={onSelectDailyDate}
          latestLabel={newestDailyKey ? editionDateLabel(newestDailyKey) : null}
          onGoLatest={() => onSelectDailyDate?.(null)}
        />
      )}
    </div>
  );
}
