import { useMemo, useState } from 'react';
import { Badge, DataTable, EntityLink, Field, PageTitle, Panel, type Column } from '../components/common';
import { JourneyMap } from '../components/JourneyMap';
import { TruthBadge } from '../components/TruthBadge';
import {
  byText, daysText, innName, journeyText, legDays, MEANS, ROAD_SEASONS, totalDays,
  type Going, type Inn, type Reach, type RoadNet, type RoadWorld, type StageText, type Step,
} from '../features/travel.ts';
import { isCrossing } from '../features/crossroads.ts';
import { roadsOf, sideOf } from '../features/roads.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { capital } from '../i18n/french.ts';
import { usePageText } from '../i18n/pageText';
import { translateIn } from '../i18n/translations.ts';
import type { Stop } from '../journey';
import { stoodAtTheEnd } from '../ending.ts';
import { href, navigate, yearHref } from '../router';
import { settlementOf, type World } from '../store';
import type { EntityId, Settlement } from '../types';
import { Fact, Line, Lines } from './Nature';

function useWords() {
  const { language } = useLanguage();
  const t = (key: string, values?: Record<string, string | number>) => translateIn(language, 'travel', key, values);
  return { language, t, p: (key: string, values?: Record<string, string | number>) => t(`page.${key}`, values) };
}

function Inns({ inns }: { inns: Inn[] }) {
  const { language, t } = useWords();
  return (
    <ul className="space-y-0.5">
      {inns.map((inn) => (
        <li key={inn.sign + inn.host}><span className="font-medium">{innName(language, inn)}</span>. {t(`note.${inn.note}`)}</li>
      ))}
    </ul>
  );
}

const planHref = (from?: EntityId, to?: EntityId) => {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  return params.size ? `/travel?${params}` : '/travel';
};

/** On the page of a town: how far its neighbours are, and where to sleep. */
export function RoadsFromHere({ world, id }: { world: World; id: EntityId }) {
  const { language, p } = useWords();
  const roads = roadsOf(world);
  const town = settlementOf(world, id);
  if (!roads || !town || !stoodAtTheEnd(world, town)) return null;
  const near = roads.net.from(id);
  const inns = roads.known.travel.towns?.find((one) => one.id === id)?.inns ?? [];
  if (near.length === 0 && inns.length === 0) return null;

  return (
    <Panel title={p('here')}
      actions={near.length > 0 && <a href={href(planHref(id))} className="text-xs text-[var(--primary)] hover:underline">{p('plan')}</a>}>
      {near.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-[var(--ink-faint)]">
                {['to', 'summer', 'winter', 'road'].map((one) => <th key={one} className="py-1 pr-3 font-normal">{p(`table.${one}`)}</th>)}
                <th />
              </tr>
            </thead>
            <tbody>
              {near.map(({ leg, to }) => {
                const cold = legDays(leg, { means: 'Foot', season: 'Winter' });
                return (
                  <tr key={leg.id} className="border-t border-[var(--rule)]">
                    <td className="py-1 pr-3"><EntityLink world={world} id={to} /></td>
                    <td className="py-1 pr-3 whitespace-nowrap">{daysText(language, leg.days)}</td>
                    <td className="py-1 pr-3 whitespace-nowrap">{cold === null ? p('shut') : daysText(language, cold)}</td>
                    <td className="py-1 pr-3">{capital(byText(language, leg))}</td>
                    <td className="py-1"><a href={href(planHref(id, to))} className="text-xs text-[var(--primary)] hover:underline">{p('neighbour')}</a></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p className="text-sm text-[var(--ink-faint)]">{p('nowhere')}</p>}
      {inns.length > 0 && (
        <div className="mt-4 text-sm">
          <div className="mb-1 flex items-center gap-2"><span className="he-label">{p('inns')}</span><TruthBadge truth="generated" /></div>
          <Inns inns={inns} />
        </div>
      )}
    </Panel>
  );
}

const same = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase();

/** What to type for each town: its name, with the year it was founded where another has the same name. */
function townLabels(towns: Settlement[]): Map<EntityId, string> {
  const often = new Map<string, number>();
  for (const { name } of towns) often.set(name, (often.get(name) ?? 0) + 1);
  return new Map(towns.map((one) => [one.id, often.get(one.name)! > 1 ? `${one.name} (${one.foundedYear})` : one.name]));
}

/** A town by its name, taken as soon as no other town can be meant. */
function TownPicker({ towns, label, value, onPick }: {
  towns: Map<EntityId, string>; label: string; value?: EntityId; onPick: (id: EntityId) => void;
}) {
  const { p } = useWords();
  const [wrong, setWrong] = useState(false);
  const pick = (text: string, sure: boolean) => {
    const wanted = same(text);
    const all = [...towns];
    const exact = all.find(([, name]) => same(name) === wanted)?.[0];
    setWrong(sure && wanted !== '' && !exact);
    if (!exact || exact === value) return;
    if (sure || !all.some(([id, name]) => id !== exact && same(name).startsWith(wanted))) onPick(exact);
  };
  return (
    <label className="block text-sm">
      <span className="he-label mb-1 block">{label}</span>
      <input key={value} defaultValue={value ? towns.get(value) : ''} list="travel-towns" placeholder={p('pick')}
        onChange={(event) => pick(event.target.value, false)}
        onBlur={(event) => pick(event.target.value, true)}
        onKeyDown={(event) => { if (event.key === 'Enter') pick(event.currentTarget.value, true); }}
        className="w-60 max-w-full rounded border border-[var(--rule)] bg-transparent px-2 py-1" />
      {wrong && <span className="mt-1 block text-xs text-[var(--ink-soft)]">{p('unknown')}</span>}
    </label>
  );
}

type Near = { town: Settlement; reach?: Reach };

/** The towns to choose from: all of them first, then how far each one is from the town one leaves. */
function TownList({ world, net, names, from, to, going, onGoing, onPick }: {
  world: World; net: RoadNet; names: Map<EntityId, string>; from?: EntityId; to?: EntityId; going: Going;
  onGoing: (going: Going) => void; onPick: (id: EntityId) => void;
}) {
  const { language, t, p } = useWords();
  const say = usePageText();
  const start = from && settlementOf(world, from);
  const rows = useMemo(() => {
    const reach = from ? net.reach(from, going) : undefined;
    return [...names.keys()].filter((id) => id !== from).map((id): Near => ({ town: settlementOf(world, id)!, reach: reach?.get(id) }));
  }, [world, net, names, from, going]);
  const columns = useMemo(() => {
    const all: Column<Near>[] = [
      {
        key: 'name', header: p('list.town'), sort: ({ town }) => names.get(town.id)!,
        cell: ({ town }) => (
          <button type="button" onClick={() => onPick(town.id)} aria-pressed={town.id === to}
            className={`text-left hover:underline ${town.id === to ? 'font-semibold' : ''} text-[var(--primary)]`}>{names.get(town.id)}</button>
        ),
      },
      ...(start ? [{
        key: 'days', header: p('list.days'), align: 'right', sort: ({ reach }) => reach?.days ?? Infinity,
        cell: ({ reach }) => (reach ? daysText(language, reach.days) : <span className="text-[var(--ink-faint)]">{p('list.none')}</span>),
      }, {
        key: 'side', header: p('list.side'), sort: ({ town }) => sideOf(world, start, town), cell: ({ town }) => p(`list.sides.${sideOf(world, start, town)}`),
      }, {
        key: 'stages', header: p('list.stages'), align: 'right', sort: ({ reach }) => reach?.stages ?? Infinity,
        cell: ({ reach }) => reach?.stages ?? '—',
      }, {
        key: 'water', header: p('list.by'), sort: ({ reach }) => (reach ? Number(reach.water) : 2),
        cell: ({ reach }) => (reach ? p(reach.water ? 'list.water' : 'list.land') : '—'),
      }] satisfies Column<Near>[] : []),
      { key: 'realm', header: p('list.realm'), sort: ({ town }) => world.nameOf(town.civilizationId), cell: ({ town }) => world.nameOf(town.civilizationId) },
      { key: 'tier', header: p('list.size'), sort: ({ town }) => town.population, cell: ({ town }) => say(town.tier) },
    ];
    return all;
  }, [world, names, start, to, language]);
  const realms = useMemo(() => [...new Set(rows.map(({ town }) => town.civilizationId))]
    .map((id) => ({ value: id, label: world.nameOf(id), match: ({ town }: Near) => town.civilizationId === id }))
    .sort((a, b) => a.label.localeCompare(b.label)), [world, rows]);

  return (
    <Panel title={start ? p('list.from', { name: names.get(start.id)! }) : p('list.start')}
      actions={start && <a href={href(planHref(undefined, to))} className="text-xs text-[var(--primary)] hover:underline">{p('list.other')}</a>}>
      {start && (
        <div className="mb-3 flex flex-wrap gap-2">
          {MEANS.map((means) => (
            <button key={means} type="button" aria-pressed={going.means === means} className={pressed(going.means === means)}
              onClick={() => onGoing({ ...going, means })}>{capital(t(`means.${means}`))}</button>
          ))}
          <span className="w-2" />
          {ROAD_SEASONS.map((season) => (
            <button key={season} type="button" aria-pressed={going.season === season} className={pressed(going.season === season)}
              onClick={() => onGoing({ ...going, season })}>{capital(t(`season.${season}`))}</button>
          ))}
        </div>
      )}
      <DataTable key={from ?? ''} rows={rows} columns={columns} pageSize={25} placeholder={p('list.search')}
        initialSort={{ key: start ? 'days' : 'name' }}
        searchText={({ town }) => `${names.get(town.id)} ${world.nameOf(town.civilizationId)}`}
        facets={realms.length > 1 ? [{ key: 'realm', label: p('list.realm'), options: realms }] : undefined} />
    </Panel>
  );
}

function Stage({ world, known, step, text, number, start }: {
  world: World; known: RoadWorld; step: Step; text: StageText; number: number; start: number;
}) {
  const { language, p } = useWords();
  const { met, halts, tolls, fears, turns } = text;
  const crossing = isCrossing(step.to);
  const place = (id: string) => (isCrossing(id) ? p('crossing') : <EntityLink world={world} id={id} />);
  const inns = known.travel.towns?.find((one) => one.id === step.to)?.inns ?? [];
  const realm = known.realmOf(step.to);
  const silent = realm !== undefined && known.travel.unsaid?.includes(realm);
  const day = (at: number) => <span className="text-xs whitespace-nowrap text-[var(--ink-faint)]">{p('day', { n: Math.max(1, start + at) })}</span>;

  return (
    <article className="border-t border-[var(--rule)] pt-4 first:border-0 first:pt-0">
      <header className="mb-1 flex flex-wrap items-baseline gap-2">
        <span className="he-label">{p('stage', { n: number })}</span>
        <h3 className="font-medium">{place(step.from)} → {place(step.to)}</h3>
        <Badge tone="accent">{daysText(language, step.days)}</Badge>
        <span className="text-sm text-[var(--ink-soft)]">{byText(language, step.leg)}</span>
      </header>
      <dl>
        <Field label={p('route')}>{text.road} <Lines world={world} lines={turns} /></Field>
        {met.length > 0 && (
          <Field label={p('met')}>
            {met.map((one, i) => <div key={i}>{day(one.at ?? 0)} <Line world={world} parts={one.parts} /></div>)}
          </Field>
        )}
        {tolls.length > 0 && (
          <Field label={p('tolls')}><Lines world={world} lines={tolls} /><TruthBadge truth="generated" /></Field>
        )}
        {fears.length > 0 && (
          <Field label={p('fear')}>
            {fears.map((one, i) => <div key={i}><Line world={world} parts={one.parts} /><Fact world={world} id={one.eventId} /></div>)}
          </Field>
        )}
        {(halts.length > 0 || (!crossing && (inns.length > 0 || !silent))) && (
          <Field label={p('sleep')}>
            {halts.map((one) => <div key={one.at}>{day(one.at)} {capital(one.text)}</div>)}
            {!crossing && <div className="mt-1">{day(step.days)} <EntityLink world={world} id={step.to} /></div>}
            {inns.length > 0 ? <Inns inns={inns} /> : !silent && !crossing && <div>{p('noInn')}</div>}
            {(inns.length > 0 || halts.length > 0) && <TruthBadge truth="generated" />}
          </Field>
        )}
      </dl>
    </article>
  );
}

const pressed = (on: boolean) => `rounded border px-2 py-1 text-sm ${on
  ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]' : 'border-[var(--rule)] text-[var(--ink-soft)]'}`;

/** A journey between two towns, worked out from the roads of the last year when it is asked for. */
export function TravelPage({ world, params }: { world: World; params: URLSearchParams }) {
  const { language, t, p } = useWords();
  const roads = roadsOf(world);
  const [going, setGoing] = useState<Going>({ means: 'Foot', season: 'Summer', dry: false });
  const towns = useMemo(() => townLabels(world.export.settlements.filter((one) => stoodAtTheEnd(world, one))
    .sort((a, b) => a.name.localeCompare(b.name))), [world]);
  const living = (id: string | null) => (id !== null && towns.has(id) ? id : undefined);
  const from = living(params.get('from'));
  const to = living(params.get('to'));
  const { endYear } = world.export.meta;
  const ways = useMemo(() => (roads && from && to && from !== to
    ? MEANS.map((means) => ROAD_SEASONS.map((season) => roads.net.way(from, to, { means, season, dry: going.dry })))
    : null), [roads, from, to, going.dry]);
  const steps = ways?.[MEANS.indexOf(going.means)][ROAD_SEASONS.indexOf(going.season)] ?? null;
  const itinerary = useMemo(() => (steps && {
    stops: [steps[0].from, ...steps.map((one) => one.to)].map((id): Stop =>
      settlementOf(world, id) ?? { id, name: translateIn(language, 'travel', 'page.crossing'), ...roads!.net.placeOf(id)! }),
    roads: steps.map((one) => one.leg.id),
    modes: steps.map(({ leg }) => (leg.by === 'Sea' ? 'Coastal' as const : leg.by === 'River' ? 'River' as const : 'Overland' as const)),
  }), [world, steps, roads, language]);

  const texts = useMemo(() => (roads && steps ? journeyText(language, steps, roads.known, going.season) : []), [language, roads, steps, going.season]);

  const water = (steps ?? []).filter((one) => one.leg.by !== 'Land').reduce((sum, one) => sum + one.days, 0);
  const any = ways?.some((row) => row.some(Boolean));

  return (
    <div className="space-y-5">
      <PageTitle eyebrow={p('eyebrow', { year: endYear })} title={p('title')}
        meta={<span className="text-[var(--ink-soft)]">{p(roads ? 'intro' : 'without', { year: endYear })}</span>} />
      {roads && (
        <>
          <datalist id="travel-towns">{[...towns].map(([id, name]) => <option key={id} value={name} />)}</datalist>
          <div className="flex flex-wrap items-end gap-3">
            <TownPicker towns={towns} label={p('from')} value={from} onPick={(id) => navigate(planHref(id, to))} />
            <TownPicker towns={towns} label={p('to')} value={to} onPick={(id) => navigate(planHref(from, id))} />
            {from && to && (
              <button type="button" className="he-btn-secondary px-3 py-1 text-sm" onClick={() => navigate(planHref(to, from))}>{p('swap')}</button>
            )}
            <label className="flex items-center gap-2 py-1 text-sm">
              <input type="checkbox" checked={going.dry} onChange={(event) => setGoing({ ...going, dry: event.target.checked })} />
              {p('dry')}
            </label>
          </div>

          {!(from && to && from !== to) && (
            <TownList world={world} net={roads.net} names={towns} from={from} going={going} onGoing={setGoing}
              onPick={(id) => navigate(from ? planHref(from, id) : planHref(id, to))} />
          )}

          {ways && from && to && !any && (
            <p className="text-sm text-[var(--ink-soft)]">{p('noWay', { from: world.nameOf(from), to: world.nameOf(to) })}</p>
          )}
          {ways && any && (
            <Panel title={p('compare')}>
              <div className="flex flex-wrap gap-x-6 gap-y-3">
                {MEANS.map((means, i) => (
                  <div key={means}>
                    <div className="he-label mb-1">{capital(t(`means.${means}`))}</div>
                    <div className="flex gap-2">
                      {ROAD_SEASONS.map((season, k) => {
                        const way = ways[i][k];
                        return (
                          <button key={season} type="button" aria-pressed={going.means === means && going.season === season}
                            onClick={() => setGoing({ ...going, means, season })} className={pressed(going.means === means && going.season === season)}>
                            {capital(t(`season.${season}`))}{language === 'fr' ? ' : ' : ': '}{way ? daysText(language, totalDays(way)) : p('shut')}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-[var(--ink-faint)]">{p('engine')} {p('guess')}</p>
            </Panel>
          )}
          {ways && any && !steps && <p className="text-sm text-[var(--ink-soft)]">{p('noWayNow')}</p>}
          {steps && itinerary && (
            <>
              <Panel title={p('map')}
                actions={<a href={yearHref('map', endYear)} className="text-xs text-[var(--primary)] hover:underline">{p('onMap', { year: endYear })}</a>}>
                <JourneyMap world={world} itinerary={itinerary} selected={steps.length} traversed={steps.length} year={endYear} />
              </Panel>
              <Panel title={`${p(`total.${totalDays(steps) === 1 ? 'one' : 'other'}`, { n: totalDays(steps) })}${water > 0 ? `, ${p('ofWater', { n: water })}` : ''}`}>
                <div className="space-y-4">
                  {steps.map((step, i) => (
                    <Stage key={`${step.leg.id}/${step.from}/${step.to}`} world={world} known={roads.known} step={step} text={texts[i]}
                      number={i + 1} start={totalDays(steps.slice(0, i))} />
                  ))}
                </div>
              </Panel>
            </>
          )}
          {from && to && from !== to && (
            <TownList world={world} net={roads.net} names={towns} from={from} to={to} going={going} onGoing={setGoing}
              onPick={(id) => { navigate(planHref(from, id)); window.scrollTo({ top: 0 }); }} />
          )}
        </>
      )}
    </div>
  );
}
