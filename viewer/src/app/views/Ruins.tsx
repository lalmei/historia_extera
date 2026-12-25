import { Badge, DataTable, EntityLink, Field, PageTitle, Panel, type Column, type Facet } from '../components/common';
import { NarratedEvent } from '../components/EventList';
import { causeName, partName, partsIn, stateName, stillThere, traceLine } from '../features/ruinText.ts';
import type { RemainState, Ruin, RuinCause } from '../features/ruins.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { usePageText } from '../i18n/pageText';
import { translateIn } from '../i18n/translations';
import { href } from '../router';
import type { World } from '../store';
import { kindOf, type EntityId } from '../types';

const CAUSES: RuinCause[] = ['Decline', 'Famine', 'Plague', 'Sack', 'Disaster', 'Ending', 'FaithFaded', 'Fire', 'WornFields', 'EmptyMine'];
const STATES: RemainState[] = ['Whole', 'Broken', 'Footings', 'Mound'];
/** So many lost things are named on a place's page before the rest is only counted. */
const MOST_THINGS = 12;

function useWords() {
  const { language } = useLanguage();
  return { language, t: (key: string, values?: Record<string, string | number>) => translateIn(language, 'ruins', key, values) };
}

const kindOfPlace = (ruin: Ruin): string => ({ hol: 'holySite', lib: 'letters' } as Partial<Record<string, string>>)[kindOf(ruin.id)] ?? 'town';

/** Every place that nobody lives in or keeps any more. */
export function RuinsPage({ world }: { world: World }) {
  const { language, t } = useWords();
  const number = usePageText();
  const made = world.export.features?.ruins;
  const ruins = made?.places ?? [];
  const { endYear } = world.export.meta;
  const left = new Map(ruins.map((ruin) => [ruin.id, stillThere(ruin.remains, endYear, language)]));

  const columns: Column<Ruin>[] = [
    { key: 'name', header: t('name'), cell: (ruin) => <EntityLink world={world} id={ruin.id} />, sort: (ruin) => world.nameOf(ruin.id) },
    { key: 'kind', header: t('kind'), cell: (ruin) => t(kindOfPlace(ruin)), sort: (ruin) => t(kindOfPlace(ruin)) },
    { key: 'cause', header: t('cause'), cell: (ruin) => causeName(ruin, language), sort: (ruin) => causeName(ruin, language) },
    { key: 'year', header: t('left'), align: 'right', cell: ({ year }) => year, sort: ({ year }) => year },
    { key: 'age', header: t('age'), align: 'right', cell: ({ year }) => endYear - year, sort: ({ year }) => endYear - year },
    {
      key: 'height', header: t('height'), align: 'right', cell: ({ heightPeople }) => (heightPeople === undefined ? '—' : number.num(heightPeople)),
      sort: ({ heightPeople }) => heightPeople ?? -1,
    },
    { key: 'state', header: t('state'), cell: ({ state }) => stateName(state, language), sort: ({ state }) => STATES.indexOf(state) },
    { key: 'remains', header: t('whatIsLeft'), cell: ({ id }) => left.get(id) || '—', sort: ({ id }) => left.get(id)?.split(',').length ?? 0 },
    { key: 'things', header: t('leftBehind'), align: 'right', cell: ({ leftBehind }) => leftBehind?.length || '—', sort: ({ leftBehind }) => leftBehind?.length ?? 0 },
  ];
  const facets: Facet<Ruin>[] = [
    { key: 'cause', label: t('cause'), options: CAUSES.map((cause) => ({ value: cause, label: causeName({ cause }, language), match: (ruin) => ruin.cause === cause })) },
    { key: 'state', label: t('state'), options: STATES.map((state) => ({ value: state, label: stateName(state, language), match: (ruin) => ruin.state === state })) },
  ];

  return (
    <div className="space-y-5">
      <PageTitle eyebrow={t('places')} title={t('title')} meta={<span className="text-[var(--ink-soft)]">{t('intro', { year: endYear })}</span>} />
      {made ? (
        <DataTable
          rows={ruins} columns={columns} facets={facets} searchText={(ruin) => world.nameOf(ruin.id)}
          initialSort={{ key: 'year', descending: true }} emptyMessage={t('none')}
        />
      ) : <p className="text-sm text-[var(--ink-soft)]">{t('without')}</p>}
    </div>
  );
}

/** On the page of an abandoned place: what it was, how it ended and what is left of it. */
export function RuinPanel({ world, id }: { world: World; id: EntityId }) {
  const { language, t } = useWords();
  const number = usePageText();
  const ruin = world.export.features?.ruins?.places?.find((place) => place.id === id);
  if (!ruin) return null;
  const { events, meta: { endYear } } = world.export;
  const things = ruin.leftBehind ?? [];

  return (
    <Panel title={t('panel')} actions={<a href={href('/ruins')} className="text-xs text-[var(--primary)] hover:underline">{t('all')}</a>}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Badge>{causeName(ruin, language)}</Badge>
          <Badge tone="muted">{t('badge', { state: stateName(ruin.state, language), years: endYear - ruin.year })}</Badge>
        </div>
        <dl>
          {ruin.heightPeople !== undefined && (
            <Field label={t('atItsHeight')}>{t('peopleIn', { people: number.num(ruin.heightPeople), year: ruin.heightYear! })}</Field>
          )}
          {ruin.endPeople !== undefined && (
            <Field label={t('atItsEnd')}>{t('peopleIn', { people: number.num(ruin.endPeople), year: ruin.year })}</Field>
          )}
          {ruin.lastToLeave?.length ? (
            <Field label={t('lastToLeave')}>
              {ruin.lastToLeave.map((one, i) => <span key={one}>{i > 0 && ', '}<EntityLink world={world} id={one} /></span>)}
            </Field>
          ) : null}
          {ruin.refugeId && <Field label={t('refuge')}><EntityLink world={world} id={ruin.refugeId} /></Field>}
          {ruin.builtOverBy && <Field label={t('builtOver')}><EntityLink world={world} id={ruin.builtOverBy} /></Field>}
          <Field label={t('whatIsLeft')}>
            <ul className="space-y-0.5">
              {partsIn(ruin.remains, endYear).map(({ kind, state }) => (
                <li key={kind}>{partName(kind, language)} <span className="text-[var(--ink-faint)]">{stateName(state, language)}</span></li>
              ))}
            </ul>
          </Field>
        </dl>

        {ruin.causeEventIds.length > 0 && (
          <section>
            <h3 className="he-label">{t('howItEnded')}</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {ruin.causeEventIds.map((event) => (
                <li key={event} className="flex gap-3">
                  <span className="w-10 shrink-0 text-right tabular-nums text-[var(--ink-faint)]">{events[event].year}</span>
                  <span><NarratedEvent world={world} event={events[event]} viewpoint={id} /></span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {ruin.traces?.length ? (
          <section>
            <h3 className="he-label">{t('traces')}</h3>
            <ul className="mt-1 space-y-1.5 text-sm">
              {ruin.traces.map((trace) => (
                <li key={trace.kind}>
                  {traceLine(trace, events, language)}
                  {!ruin.causeEventIds.includes(trace.eventId) && (
                    <span className="block text-xs text-[var(--ink-faint)]"><NarratedEvent world={world} event={events[trace.eventId]} viewpoint={id} /></span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {things.length > 0 && (
          <section>
            <h3 className="he-label">{t('leftBehind')}</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {things.slice(0, MOST_THINGS).map(({ workId, copy, year }) => (
                <li key={workId}>
                  <EntityLink world={world} id={workId} />
                  <span className="ml-2 text-[var(--ink-faint)]">{t(copy ? 'copyLost' : 'thingLost', { year })}</span>
                </li>
              ))}
            </ul>
            {things.length > MOST_THINGS && <p className="mt-1 text-xs text-[var(--ink-faint)]">{t('andMore', { count: things.length - MOST_THINGS })}</p>}
          </section>
        )}
      </div>
    </Panel>
  );
}
