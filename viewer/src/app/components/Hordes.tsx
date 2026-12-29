import { chiefIn, hordesOf, ridesIn, type Horde } from '../features/hordes.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { EntityId, Settlement } from '../types';
import { EntityLink, Panel, yearRange } from './common';

const all = (world: World): Horde[] => world.export.features?.hordes?.all ?? [];

/** On the page of a town or a realm: the hordes it rode with, was struck by or paid. */
export function HordesPanel({ world, id }: { world: World; id: EntityId }) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'hordes', key, data);
  const number = new Intl.NumberFormat(numberLocale(language)).format;
  const isTown = id.startsWith('set');
  const towns = new Set(isTown ? [id] : world.export.settlements.filter((one) => one.civilizationId === id).map((one) => one.id));
  const met = hordesOf(all(world), id, towns);
  if (met.length === 0) return null;

  return (
    <Panel title={tr('title')}>
      <ul className="space-y-4 text-sm">
        {met.map((horde) => {
          const strikes = horde.strikes?.filter((one) => towns.has(one.townId)) ?? [];
          const own = horde.memberIds.filter((one) => towns.has(one));
          return (
            <li key={`${horde.homeId}-${horde.fromYear}`}>
              <p className="font-medium">
                {tr('of', { chief: horde.chiefs.map((one) => one.name).join(', ') })}
                <span className="font-normal text-[var(--ink-faint)]"> · {yearRange(horde.fromYear, horde.toYear)}</span>
              </p>
              <p className="text-[var(--ink-soft)]">
                {tr('from', { count: horde.memberIds.length })} <EntityLink world={world} id={horde.homeId} />
                {horde.end && ` · ${tr(`end.${horde.end}`)}`}
              </p>
              {own.length > 0 && <p>{isTown ? tr('rode') : <>{tr('joined')} {own.map((one, i) => <span key={one}>{i > 0 && ', '}<EntityLink world={world} id={one} /></span>)}</>}</p>}
              {strikes.map((one) => (
                <p key={`${one.year}-${one.townId}`}>
                  {one.year} · {!isTown && <><EntityLink world={world} id={one.townId} /> · </>}
                  {tr(one.won ? 'plundered' : 'beatenOff')}
                  {one.dead ? ` · ${tr('dead', { count: number(one.dead) })}` : ''}
                </p>
              ))}
              {horde.tributes?.filter((one) => one.realmId === id).map((one) => (
                <p key={one.fromYear}>{tr('paid', { from: one.fromYear, to: one.toYear })}</p>
              ))}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** The horde that rides in a year: a ring at the home of its chief, and lines to those who follow and to what it struck. */
export function HordesOnMap({ world, year, lines }: { world: World; year: number; lines: number }) {
  const { language } = useLanguage();
  const { minX, minZ, width, height, eastWestPeriodic } = world.export.world;
  const at = (id: EntityId) => {
    const town = world.byId.get(id) as Settlement;
    return { x: ((town.x - minX) / width) * 100, y: ((town.z - minZ) / height) * 100 };
  };
  return (
    <g className="pointer-events-none" data-hordes>
      {all(world).filter((one) => ridesIn(one, year)).map((horde) => {
        const home = at(horde.homeId);
        const line = (id: EntityId, colour: string) => {
          const to = at(id);
          // A line across the seam of a round world would cross the whole map.
          if (id === horde.homeId || (eastWestPeriodic && Math.abs(to.x - home.x) > 50)) return null;
          const d = `M${home.x} ${home.y}L${to.x} ${to.y}`;
          return (
            <g key={id} fill="none">
              <path d={d} stroke="rgb(250 240 220)" strokeWidth={0.5 * lines} strokeOpacity={0.7} />
              <path d={d} stroke={colour} strokeWidth={0.25 * lines} />
            </g>
          );
        };
        const struck = new Set(horde.strikes?.filter((one) => one.year <= year && year - one.year < 5).map((one) => one.townId));
        return (
          <g key={`${horde.homeId}-${horde.fromYear}`}>
            {horde.memberIds.map((id) => line(id, 'rgb(74 42 92)'))}
            {[...struck].map((id) => line(id, 'rgb(190 30 30)'))}
            <circle cx={home.x} cy={home.y} r={1.3 * lines} fill="none" stroke="rgb(250 240 220)" strokeWidth={0.75 * lines} />
            <circle cx={home.x} cy={home.y} r={1.3 * lines} fill="none" stroke="rgb(74 42 92)" strokeWidth={0.4 * lines} />
            <text x={home.x} y={home.y + 4.6 * lines} fontSize={2 * lines} textAnchor="middle" fill="rgb(250 235 200)" stroke="rgb(24 20 16)" strokeWidth={0.5 * lines} paintOrder="stroke">
              {translateIn(language, 'hordes', 'of', { chief: chiefIn(horde, year) })}
            </text>
          </g>
        );
      })}
    </g>
  );
}
