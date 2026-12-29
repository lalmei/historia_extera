import { LEAVING, quartersIn, roadIn, roundOf, type HerdingCamp } from '../features/nomads.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { numberLocale, translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { EntityId, Region, Settlement } from '../types';
import { pathOf } from '../wayPaths.ts';
import { seasonOn } from '../yearBySeason.ts';
import { EntityLink, Field, Panel, yearRange } from './common';

const campsOf = (world: World): HerdingCamp[] => world.export.features?.nomads?.camps ?? [];

/** On the page of a home ground: where its people go and what they live from, or why they stopped. At a town they trade with: who comes. */
export function TownNomads({ world, settlement }: { world: World; settlement: Settlement }) {
  const { language } = useLanguage();
  const tr = (key: string, data?: Record<string, string | number>) => translateIn(language, 'nomads', key, data);
  const camp = campsOf(world).find((one) => one.townId === settlement.id);
  const comers = campsOf(world).filter((one) => one.marketId === settlement.id);
  const led = campsOf(world).flatMap((one) => (one.caravans ?? []).filter((road) => road.fromId === settlement.id || road.toId === settlement.id).map((road) => ({ ...road, by: one.townId })));
  if (!camp && comers.length === 0 && led.length === 0) return null;

  const number = new Intl.NumberFormat(numberLocale(language)).format;
  const last = settlement.abandonedYear ?? world.export.meta.endYear;
  const quarters = camp?.years?.at(-1)?.quarters;
  const moving = camp && camp.settledYear === undefined;

  return (
    <Panel title={tr(camp ? 'title' : 'comers')}>
      <dl>
        {camp && (
          <>
            <Field label={tr('years')}>{yearRange(camp.fromYear, camp.settledYear ?? last)}</Field>
            <Field label={tr('way')}>{tr(`kind.${camp.kind ?? 'Steppe'}`)}</Field>
            <Field label={tr(camp.beast ? 'beasts' : 'game')}>
              {camp.beast && translateIn(language, 'herds', `beast.${camp.beast}`)}
              {camp.herd !== undefined && <span className="text-[var(--ink-faint)]">{camp.beast && ' · '}{tr(camp.beast ? 'herd' : 'catch', { share: Math.round(camp.herd * 100) })}</span>}
            </Field>
            {quarters?.map((region, i) => {
              const days = Array.from({ length: 90 }, (_, day) => seasonOn(settlement.year, i * 90 + day));
              // A few days of the next season at the edge would only blur it.
              const seasons = [...new Set(days)].filter((one) => one && days.filter((day) => day === one).length >= 15);
              return (
                <Field key={i} label={tr('days', { from: i * 90 + 1, to: (i + 1) * 90 })}>
                  <EntityLink world={world} id={region} />
                  <span className="text-[var(--ink-faint)]">
                    {seasons.length > 0 && ` · ${seasons.map((one) => translateIn(language, 'yearBySeason', `here.${one}`)).join(', ')}`}
                    {region === camp.winterId && ` · ${tr('home')}`}
                  </span>
                </Field>
              );
            })}
            {camp.marketId && (
              <Field label={tr('market')}>
                <EntityLink world={world} id={camp.marketId} />
                {camp.marketSince !== undefined && <span className="text-[var(--ink-faint)]"> · {tr('since', { year: camp.marketSince })}</span>}
              </Field>
            )}
            {camp.caravans?.map((road) => (
              <Field key={road.fromYear} label={tr('caravan')}>
                <EntityLink world={world} id={road.fromId} /> – <EntityLink world={world} id={road.toId} />
                <span className="text-[var(--ink-faint)]"> · {yearRange(road.fromYear, road.toYear)}</span>
              </Field>
            ))}
            {camp.settledYear !== undefined && (
              <Field label={tr('settled', { year: camp.settledYear })}>{tr(`reason.${camp.reason}`)}</Field>
            )}
          </>
        )}
        {led.map((road) => (
          <Field key={`${road.by}-${road.fromYear}`} label={tr('goodsFrom')}>
            <EntityLink world={world} id={road.fromId === settlement.id ? road.toId : road.fromId} />
            <span className="text-[var(--ink-faint)]"> · {tr('ledBy')} </span><EntityLink world={world} id={road.by} />
            <span className="text-[var(--ink-faint)]"> · {yearRange(road.fromYear, road.toYear)}</span>
          </Field>
        ))}
        {comers.length > 0 && (
          <Field label={tr('comeHere')}>
            {comers.map((one, i) => <span key={one.townId}>{i > 0 && ', '}<EntityLink world={world} id={one.townId} /></span>)}
          </Field>
        )}
      </dl>
      {moving && settlement.abandonedYear === undefined && quarters?.some((one) => one !== camp.winterId) && (
        <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">
          {tr('note', { leaving: number(Math.trunc(settlement.population * LEAVING)), all: number(settlement.population) })}
        </p>
      )}
    </Panel>
  );
}

/** The rounds of the moving communities in a year, the roads of their caravans, and where they are in one quarter of it. */
export function NomadsOnMap({ world, year, quarter, lines, colourOf }: {
  world: World;
  year: number;
  /** From 0 to 3. */
  quarter: number;
  lines: number;
  colourOf: (camp: HerdingCamp) => string;
}) {
  const { minX, minZ, width, height, eastWestPeriodic } = world.export.world;
  const at = (id: EntityId) => {
    const region = world.byId.get(id) as Region;
    return { x: ((region.minX + region.width / 2 - minX) / width) * 100, y: ((region.minZ + region.height / 2 - minZ) / height) * 100 };
  };
  return (
    <g className="pointer-events-none" data-nomads>
      {campsOf(world).map((camp) => {
        const town = world.byId.get(camp.townId) as Settlement;
        const quarters = quartersIn(camp, year);
        if (!quarters || year < town.foundedYear || (town.abandonedYear !== undefined && year >= town.abandonedYear)) return null;
        const home = { x: ((town.x - minX) / width) * 100, y: ((town.z - minZ) / height) * 100 };
        const place = (id: EntityId) => (id === camp.winterId ? home : at(id));
        const here = place(quarters[quarter]), size = 0.75 * lines;
        const road = roadIn(camp, year);
        const end = (id: EntityId) => {
          const other = world.byId.get(id) as Settlement;
          return { x: ((other.x - minX) / width) * 100, y: ((other.z - minZ) / height) * 100 };
        };
        return (
          <g key={camp.townId}>
            {road && (
              <g data-caravan fill="none" strokeLinejoin="round">
                <path d={pathOf([end(road.fromId), home, end(road.toId)], eastWestPeriodic)} stroke="rgb(250 240 220)" strokeWidth={0.6 * lines} strokeOpacity={0.7} />
                <path
                  d={pathOf([end(road.fromId), home, end(road.toId)], eastWestPeriodic)}
                  stroke="rgb(140 70 10)" strokeWidth={0.32 * lines} strokeDasharray={`${1.4 * lines} ${0.5 * lines}`}
                />
              </g>
            )}
            <path
              d={pathOf(roundOf(quarters).map(place), eastWestPeriodic)}
              fill="none" stroke={colourOf(camp)} strokeWidth={0.22 * lines} strokeDasharray={`${0.5 * lines} ${0.45 * lines}`} strokeLinejoin="round"
            />
            <path
              d={`M${here.x} ${here.y - size}L${here.x + size} ${here.y + size * 0.7}H${here.x - size}Z`}
              fill={colourOf(camp)} stroke="rgb(24 20 16)" strokeWidth={0.14 * lines} strokeLinejoin="round"
            />
          </g>
        );
      })}
    </g>
  );
}
