import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { getNarrationTemplates } from '../i18n/narration';
import { narrateText } from '../narrate';
import type { World } from '../store';
import { StoneOrigins } from './StoneOrigins';
import { PlanetGlobe } from './PlanetGlobe';
import type { PlanetTerrain } from './terrain';
import { evolutionText } from './labels';

export function AnnualHistory({
  world,
  terrain,
  visible,
}: {
  world: World;
  terrain: PlanetTerrain;
  visible: boolean;
}) {
  const { language } = useLanguage(),
    tr = evolutionText(language);
  const { timeline, indices, nameOf } = world;
  const { startYear, endYear } = timeline;
  const [year, setYear] = useState(startYear);
  const [playing, setPlaying] = useState(!world.export.prehistory && startYear < endYear);
  const [speed, setSpeed] = useState(1);
  const [town, setTown] = useState<string>();
  useEffect(() => {
    if (!playing || !visible) return;
    if (year >= endYear) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(
      () => setYear(year + 1),
      (year === startYear ? 1600 : 280) / speed,
    );
    return () => window.clearTimeout(timer);
  }, [year, playing, speed, visible, startYear, endYear]);
  function seek(target: number) {
    setTown(undefined);
    setPlaying(false);
    setYear(target);
  }
  const data = world.export,
    { width, height, minX, minZ } = data.world;
  const towns = timeline.settlementsAt(year).map(({ settlement: s, isCapital, civilizationId }) => {
    const series = world.seriesFor(s.id).find((v) => v.metric === 'population');
    const count = series?.values[year - series.fromYear] ?? 0;
    return {
      s,
      count,
      civilizationId,
      marker: {
        x: (s.x - minX) / (width - 1),
        y: (s.z - minZ) / (height - 1),
        label: s.name,
        radius: data.prehistory
          ? 1.9 + Math.min(2.6, Math.sqrt(count) / 50)
          : 3 + Math.min(5, Math.sqrt(count) / 20),
        ring: isCapital,
        color: world.colourOf(civilizationId),
      },
    };
  });
  const picked = towns.find((v) => v.s.id === town);
  const narration = getNarrationTemplates(data.narration, language);
  const entries = (indices.eventsByYear[String(year)] ?? [])
    .map((i) => data.events[i])
    .filter((e) => e.significance === 'Notable');
  const first = data.settlements[0];
  return (
    <section className="he-annual">
      <div className="he-year-text">
        <div className="he-label">{tr('annual')}</div>
        <h2 className="he-headline">{data.world.name}</h2>
        <h3 className="mt-1 text-2xl text-[var(--primary)]">{tr('year', { year })}</h3>
        <p className="my-4 text-sm text-[var(--ink-soft)]">
          {tr('census', {
            towns: towns.length,
            people: towns.reduce((sum, s) => sum + s.count, 0).toLocaleString(language),
          })}
        </p>
        {picked ? (
          <div>
            <strong>{picked.s.name}</strong>
            <p>
              {nameOf(picked.civilizationId)} · {picked.count.toLocaleString(language)}
            </p>
            <StoneOrigins world={world} id={picked.s.id} />
            <button onClick={() => setTown(undefined)}>{tr('events')}</button>
          </div>
        ) : year === 0 && data.prehistory ? (
          <div className="he-year-events">
            <p>{language === 'fr' ? 'Âge de pierre' : 'Stone Age'} · {data.prehistory.census.year.toLocaleString(language)} {language === 'fr' ? 'ans' : 'years'} · {data.prehistory.cultures.length} cultures</p>
            <p>{tr('townHint')}</p>
          </div>
        ) : (
          <div className="he-year-events">
            {entries.slice(0, 3).map((e) => (
              <p key={e.id}>{narrateText(e, narration, nameOf)}</p>
            ))}
            {!entries.length && <p>{tr('quiet')}</p>}
          </div>
        )}
      </div>
      <div className="he-year-globe">
        <PlanetGlobe
          terrain={terrain}
          markers={towns.map((s) => s.marker)}
          hint={tr('townHint')}
          initialFocus={
            first
              ? { x: (first.x - minX) / (width - 1), y: (first.z - minZ) / (height - 1) }
              : undefined
          }
          onPick={(i) => {
            setTown(towns[i]?.s.id);
            setPlaying(false);
          }}
        />
      </div>
      <div className="he-year-controls">
        <button
          disabled={startYear === endYear}
          onClick={() => {
            if (year === endYear) setYear(startYear);
            setTown(undefined);
            setPlaying(!playing);
          }}
        >
          {tr(year === endYear ? 'replay' : playing ? 'pause' : 'play')}
        </button>
        <input
          className="min-w-0 flex-1"
          type="range"
          min={startYear}
          max={endYear}
          value={year}
          aria-label={tr('annual')}
          onChange={(e) => seek(+e.target.value)}
        />
        <button disabled={year === endYear} onClick={() => seek(year + 1)}>
          {tr('nextYear')}
        </button>
        <select aria-label={tr('speed')} value={speed} onChange={(e) => setSpeed(+e.target.value)}>
          {[0.25, 0.5, 1, 2, 4].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}
