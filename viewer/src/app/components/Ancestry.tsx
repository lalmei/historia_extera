import { useEffect, useMemo, useRef, useState } from 'react';
import {
  century, descentName, descentOf, lineage, originsOf, relatives, type Descent,
} from '../ancestry';
import { techniques, type Skill } from '../evolution/stoneSkills.ts';
import { usePageText, type PageText } from '../i18n/pageText';
import type { World } from '../store';
import { terrainCanvas } from '../terrainCanvas';
import type { AuthoredPeople, Origins, WayOfLife } from '../types';
import { OriginBadge } from './OriginBadge';
import { EntityLink, Panel, Stat } from './common';

const LIVES: Readonly<Record<WayOfLife, { label: string; colour: string }>> = {
  Gathering: { label: 'Gathering', colour: '#8fd694' },
  Herding: { label: 'Herding', colour: '#f2c14e' },
  Farming: { label: 'Farming', colour: '#f28482' },
};
const FAINT = 'text-[var(--ink-faint)]';

function skillName(t: PageText, skill: string): string {
  const technique = techniques[skill as Skill] as (typeof techniques)[Skill] | undefined;
  return (t.language === 'fr' ? technique?.fr : technique?.en) ?? skill;
}

/** The eras before the first year of a world that has some: who lived where, and what became of them. */
export function BeforeTheHistory({ world }: { world: World }) {
  const t = usePageText();
  const origins = originsOf(world);
  const [chosen, setChosen] = useState(0);
  if (!origins) return null;

  const { startYear } = world.export.meta;
  const farming = origins.eras.find((era) => era.id === 'farming');
  const first = origins.eras.find((era) => era.id === 'firstPeople');
  const crops = Math.max(0, ...origins.hearths.filter((one) => one.practice === 'crops').map((one) => one.before));
  const herds = Math.max(0, ...origins.hearths.filter((one) => one.practice === 'herds').map((one) => one.before));
  const cultures = new Set(origins.places.map((place) => place.culture)).size;
  const before = (years: number) => t('{years} years earlier', { years: t.num(century(years)) });

  return (
    <Panel title="Before the first year">
      <p className={`text-sm ${FAINT}`}>
        <OriginBadge origin="generated" />{' '}
        {t('What the engine finds under your history. Your own account of each beginning stands beside it, unchanged.')}
      </p>
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <OriginMap world={world} origins={origins} chosen={origins.descents[chosen]} />
        <div className="min-w-0 space-y-4 text-sm">
          <ol className="space-y-1">
            {first && <Dated when={before(first.from)}>{t('The first people')}</Dated>}
            {farming && <Dated when={before(farming.from)}>{t('The farming era begins')}</Dated>}
            {herds > 0 && <Dated when={before(herds)}>{t('Herds are kept for the first time')}</Dated>}
            {crops > 0 && <Dated when={before(crops)}>{t('Fields are sown for the first time')}</Dated>}
            <Dated when={t('year {year}', { year: startYear })}>{t('The history begins')}</Dated>
          </ol>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Cultures" value={t.num(cultures)} />
            <Stat label="Populations that joined a realm" value={t.num(origins.absorbed.length)} />
          </div>
          <div>
            <h3 className="he-label">{t('Who comes from whom')}</h3>
            <ul className="mt-2 space-y-1">
              {origins.descents.map((one, index) => (
                <li key={index} className="flex flex-wrap items-baseline gap-2">
                  <button
                    type="button"
                    aria-pressed={index === chosen}
                    onClick={() => setChosen(index)}
                    className={`rounded border px-2 py-0.5 ${index === chosen
                      ? 'border-[var(--primary)] text-[var(--primary)]'
                      : 'border-[var(--rule)]'}`}
                  >
                    {descentName(world, one) ?? t('Never founded')}
                  </button>
                  <span className={FAINT}>
                    {t(one.people ? LIVES[one.life].label : 'Small realm of an earlier population')}
                  </span>
                </li>
              ))}
            </ul>
            <p className={`mt-2 ${FAINT}`}>{t('Choose one to see its ancestors’ way on the map.')}</p>
          </div>
        </div>
      </div>
      {origins.absorbed.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="he-label cursor-pointer">
            {t('Populations that joined a realm')} ({t.num(origins.absorbed.length)})
          </summary>
          <ul className="mt-2 space-y-1">
            {origins.absorbed.map((one) => (
              <li key={one.culture} className="flex flex-wrap gap-2">
                <span className={`he-data ${FAINT}`}>{one.year}</span>
                <span>{t(LIVES[one.life].label)}</span>
                <span aria-hidden="true">→</span>
                <EntityLink world={world} id={one.realm} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

/** Whom one written people comes from, and how near its kin are. */
export function AncestorsOf({ world, people }: { world: World; people: AuthoredPeople }) {
  const t = usePageText();
  const origins = originsOf(world);
  const descent = origins && descentOf(origins, people.id);
  if (!origins || !descent) return null;

  return (
    <Panel title="Its ancestors">
      <p className={`text-sm ${FAINT}`}>
        <OriginBadge origin="generated" />{' '}
        {t(descent.came
          ? 'Nobody lived in its homeland: its ancestors came from the nearest people.'
          : 'They lived in its homeland already when the history began.')}
      </p>
      <div className="mt-4 grid gap-5 sm:grid-cols-2">
        <OriginMap world={world} origins={origins} chosen={descent} />
        <div className="min-w-0 space-y-4 text-sm">
          <div>
            <h3 className="he-label">{t('Line of descent')}</h3>
            <ol className="mt-2 space-y-1">
              {lineage(origins, descent).map((culture) => (
                <Dated
                  key={culture.id}
                  when={t('{years} years earlier', { years: t.num(century(culture.before)) })}
                >
                  {culture.parent === undefined ? t('The first people') : skillName(t, culture.skill)}
                </Dated>
              ))}
            </ol>
          </div>
          <div>
            <h3 className="he-label">{t('Kinship')}</h3>
            <ul className="mt-2 space-y-1">
              {relatives(origins, descent).map(({ descent: other, before }, index) => (
                <li key={index}>
                  {other.civilizationId
                    ? <EntityLink world={world} id={other.civilizationId} />
                    : descentName(world, other) ?? t('Never founded')}
                  {' · '}
                  <span className={FAINT}>
                    {before === undefined
                      ? t('no common ancestor')
                      : before === 0
                        ? t('the same culture')
                        : t('parted {years} years earlier', { years: t.num(century(before)) })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p className={FAINT}>
            {t('Years are counted back from year {year}. Each step names what that culture did best.', {
              year: world.export.meta.startYear,
            })}
          </p>
        </div>
      </div>
    </Panel>
  );
}

function Dated({ when, children }: { when: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap justify-between gap-x-3 border-b border-[var(--rule)] pb-1 last:border-0">
      <span>{children}</span>
      <span className={`he-data ${FAINT}`}>{when}</span>
    </li>
  );
}

function OriginMap({ world, origins, chosen }: { world: World; origins: Origins; chosen?: Descent }) {
  const t = usePageText();
  const canvas = useRef<HTMLCanvasElement>(null);
  const { raster } = world;
  useEffect(() => {
    const target = canvas.current;
    const context = target?.getContext('2d');
    if (!target || !context) return;
    context.drawImage(terrainCanvas(raster, 'biome'), 0, 0, target.width, target.height);
  }, [raster]);

  const line = useMemo(() => (chosen ? lineage(origins, chosen) : []), [origins, chosen]);
  const most = Math.max(1, ...origins.places.map((place) => place.people));
  const cell = Math.min(origins.cellX, origins.cellZ) * 100;
  return (
    <figure className="min-w-0">
      <div className="relative aspect-square overflow-hidden rounded border border-[var(--rule)]">
        <canvas ref={canvas} width={raster.resolution} height={raster.resolution} className="absolute inset-0 h-full w-full" />
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label={t('Map of who lived where when the history began')}
        >
          {origins.places.map((place) => (
            <circle
              key={`${place.x},${place.z}`}
              cx={place.x * 100}
              cy={place.z * 100}
              r={cell * (0.12 + 0.3 * Math.sqrt(place.people / most))}
              fill={LIVES[place.life].colour}
              stroke="#10131a"
              strokeWidth="0.3"
            >
              <title>{t(LIVES[place.life].label)}</title>
            </circle>
          ))}
          {line.length > 1 && (
            <polyline
              points={line.map((culture) => `${culture.x * 100},${culture.z * 100}`).join(' ')}
              fill="none"
              stroke="#ffffff"
              strokeWidth="0.7"
              strokeDasharray="1.6 1"
            />
          )}
          {line.map((culture, index) => (
            <circle
              key={culture.id}
              cx={culture.x * 100}
              cy={culture.z * 100}
              r={index === line.length - 1 ? 1.5 : 0.8}
              fill={index === 0 ? '#10131a' : '#ffffff'}
              stroke={index === 0 ? '#ffffff' : '#10131a'}
              strokeWidth="0.4"
            />
          ))}
        </svg>
      </div>
      <figcaption className={`mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs ${FAINT}`}>
        {Object.values(LIVES).map(({ label, colour }) => (
          <span key={label} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: colour }} aria-hidden="true" />
            {t(label)}
          </span>
        ))}
        <span>{t('Dotted line: from the first people to the chosen one')}</span>
      </figcaption>
    </figure>
  );
}
