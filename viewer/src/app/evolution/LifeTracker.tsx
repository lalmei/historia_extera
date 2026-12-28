import { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import { lifeStory, tellLife, type PlateHistory } from './lifeStory.ts';
import type { PlanetBridge } from './planet';
import './life-tracker.css';

/** Below this width the list would cover the globe, so it starts folded. */
const WIDE = '(min-width: 1100px)';

/** Life while the plates move, as text beside the globe. Choosing a moment shows the plates of its time. */
export function LifeTracker({ bridge, seed, show }: { bridge: PlanetBridge; seed: number; show: boolean }) {
  const { language } = useLanguage();
  const tr = (key: string, values?: Record<string, string | number>) => translateIn(language, 'life', key, values);
  const [plates, setPlates] = useState<PlateHistory>();
  const [now, setNow] = useState(0);
  const [open, setOpen] = useState(() => window.matchMedia(WIDE).matches);
  const list = useRef<HTMLOListElement>(null);
  const story = useMemo(() => (plates ? lifeStory(seed, plates) : []), [plates, seed]);

  useEffect(() => {
    let live = true;
    void bridge.plates.then((history) => { if (live) setPlates(history); });
    const leave = bridge.watch(setNow);
    return () => {
      live = false;
      leave();
    };
  }, [bridge]);
  useEffect(() => {
    if (story.length) bridge.mark(story[0].atMyr, tr('mark'));
  }, [bridge, story, language]);

  // Moments on screen are ten million years apart, so an entry is reached by the nearest of them.
  const reached = story.findLastIndex(({ atMyr }) => atMyr <= now + 5);
  useEffect(() => {
    const box = list.current, item = box?.children[reached] as HTMLElement | undefined;
    if (box && item) box.scrollTop = item.offsetTop - box.clientHeight / 3;
  }, [reached, open, show]);

  if (!show || !plates || !story.length) return null;
  return (
    <details className="he-life" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{open ? tr('title') : tr('open', { count: story.length })}</summary>
      <ol ref={list}>
        {story.map((entry, i) => {
          const told = tellLife(entry, plates.endMyr, language);
          return (
            <li key={entry.key + entry.atMyr} data-ahead={i > reached || undefined}>
              <button type="button" aria-current={i === reached ? 'step' : undefined} onClick={() => bridge.show(entry.atMyr)}>
                <span className="he-life-date">{told.at} · {told.ago}</span>
                <strong>{told.title}</strong>
                <span>{told.text}</span>
                {entry.plates && <small>{tr('plates')}</small>}
              </button>
            </li>
          );
        })}
      </ol>
      <p>{tr('about')}</p>
    </details>
  );
}
