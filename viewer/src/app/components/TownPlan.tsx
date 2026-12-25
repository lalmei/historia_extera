import { useEffect, useMemo, useRef, useState } from 'react';
import { decayOf } from '../features/decay.ts';
import { landLine } from '../features/ruinText.ts';
import { endedWithWorld, endingOf } from '../ending.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import { saveText } from '../saveText.ts';
import type { World } from '../store';
import { townLayout } from '../town/layout.ts';
import { drawPlan, kindsIn, type Words } from '../town/frame.ts';
import { homesFor } from '../town/houses.ts';
import { fileName, planFile } from '../town/saveSvg.ts';
import { shopMarks, shopsOf } from '../town/shops.ts';
import { changesIn, stateAt } from '../town/state.ts';
import { escapeXml, reachOf, type Look } from '../town/svg.ts';
import { tradeName, tradesAt } from '../trades.ts';
import type { Settlement } from '../types';
import { usePageText } from '../i18n/pageText';
import { YearsAfter } from './YearsAfter';
import { useYearPlayback, YearScrubber } from './YearScrubber';

const LOOK_KEY = 'historia-town-plan-look';

function savedLook(): Look {
  try {
    return localStorage.getItem(LOOK_KEY) === 'engraving' ? 'engraving' : 'painted';
  } catch {
    return 'painted';
  }
}

interface Props { world: World; settlement: Settlement; onYear?: (year: number) => void }

export default function TownPlan({ world, settlement, onYear }: Props) {
  const { language } = useLanguage();
  const t = usePageText();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'townPlan', key, data);

  const layout = useMemo(() => townLayout(world, settlement), [world, settlement]);
  const { facts, plan } = layout;
  const firstYear = facts.yearly ? facts.founded : facts.lastYear;
  // On the last day of a world every town is a ruin, so its last living year says more.
  const opensOn = endedWithWorld(world, settlement) ? facts.lastYear - 1 : facts.lastYear;
  const { year, setYear, playing, setPlaying } = useYearPlayback(opensOn, facts.lastYear);
  // Years after the history are for a place that nobody lives in, once its last year is reached.
  const decay = decayOf(world.export);
  const [chosen, setAfter] = useState(0);
  const land = decay?.landOf(settlement.regionId);
  const wild = !!decay?.reclaim && facts.ended !== undefined && year >= facts.lastYear;
  const after = wild ? chosen : 0;
  const state = useMemo(() => stateAt(layout, year + after, decay), [layout, year, after, decay]);
  const shops = useMemo(() => shopsOf(layout, state, tradesAt(settlement, year).here), [layout, state, settlement, year]);
  useEffect(() => onYear?.(year), [onYear, year]);

  const [look, setLook] = useState<Look>(savedLook);
  const choose = (next: Look) => {
    setLook(next);
    try {
      localStorage.setItem(LOOK_KEY, next);
    } catch {
      // The choice lasts as long as the page.
    }
  };

  // A plan nobody sees should not keep the page busy.
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = frame.current;
    if (!element || !playing) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) setPlaying(false);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [playing, setPlaying]);

  const wards = kindsIn(layout, state).map(({ kind, index }) => ({ kind, shape: plan.wards[index].shape }));
  const spots = wards.map(({ kind, shape }) =>
    `<path d="M${shape.map((v) => `${v.x.toFixed(1)} ${v.y.toFixed(1)}`).join('L')}Z" fill="transparent"><title>${escapeXml(tr(state.ruins ? 'Ruins' : kind))}</title></path>`).join('');

  const reach = reachOf(layout);
  const changes = changesIn(facts, year).map((change) => {
    if (change !== 'Ended') return tr(change);
    return endedWithWorld(world, settlement) ? tr('Destroyed', { name: endingOf(world)!.name }) : tr('Abandoned');
  });
  const people = state.ruins ? tr('nobody') : tr('inhabitants', { count: t.num(state.population), houses: t.num(homesFor(state.population)) });
  const title = `${settlement.name}, ${year + after}`;
  const words = useMemo<Words>(() => ({
    title: settlement.name,
    below: `${year + after} · ${people}`,
    name: (word) => translateIn(language, 'townPlan', word),
  }), [settlement, year, after, people, language]);
  const { ground, shapes } = useMemo(() => drawPlan(layout, state, look, 'page', words), [layout, state, look, words]);
  const label = tr(settlement.tier === 'Town' || settlement.tier === 'City' ? 'Town plan' : 'Village plan');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={tr('look')} className="flex overflow-hidden rounded border border-[var(--rule)] text-xs">
          {(['painted', 'engraving'] as const).map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={look === one}
              onClick={() => choose(one)}
              className={`px-2.5 py-1.5 ${look === one ? 'bg-[var(--accent-soft)] text-[var(--ink)]' : 'text-[var(--ink-soft)] hover:text-[var(--ink)]'}`}
            >
              {tr(one)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="rounded border border-[var(--rule)] px-2.5 py-1.5 text-xs text-[var(--ink-soft)] hover:text-[var(--ink)]"
          onClick={() => saveText(
            fileName(settlement.name, year + after),
            planFile(layout, state, look, title, words, language),
            'image/svg+xml',
          )}
        >
          {tr('save')}
        </button>
      </div>

      <div ref={frame}>
        <svg
          viewBox={`${-reach} ${-reach} ${reach * 2} ${reach * 2}`}
          role="img"
          aria-label={`${label}, ${title}. ${people}`}
          className="mx-auto block aspect-square w-full max-w-[60rem] rounded border border-[var(--rule)]"
          style={{ background: ground }}
          // Built by `townShapes` from numbers and fixed colours. The only words are escaped above.
          dangerouslySetInnerHTML={{ __html: shapes + shopMarks(layout, shops, look, 'page') + spots }}
        />
      </div>

      {shops.length > 0 && (
        <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--ink-soft)]" aria-label={translateIn(language, 'trades', 'shops')}>
          {shops.map(({ trade }, i) => <li key={trade}><b>{i + 1}</b> {tradeName(trade, language, world.export.authored?.tradeNames)}</li>)}
        </ol>
      )}

      {facts.yearly && (
        <YearScrubber
          year={year} startYear={firstYear} endYear={facts.lastYear} playing={playing} onYear={setYear}
          onPlay={() => {
            if (!playing && year >= facts.lastYear) setYear(firstYear);
            setPlaying(!playing);
          }}
        />
      )}
      {wild && <YearsAfter after={after} most={decay.mostYears} onAfter={setAfter} />}
      <p className="min-h-5 text-sm text-[var(--ink-soft)]" aria-live={playing ? 'off' : 'polite'}>
        {[people, ...(after > 0 ? [
          land && landLine(land, year + after - facts.ended!, language),
          decay!.silted(settlement.id, year + after) && translateIn(language, 'reclaim', 'silted'),
        ].filter(Boolean) : changes)].join(' · ')}
      </p>

      <p className="text-xs leading-relaxed text-[var(--ink-faint)]">{tr('note')}</p>
    </div>
  );
}
