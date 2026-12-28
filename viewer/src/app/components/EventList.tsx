import { useLanguage } from '../i18n/LanguageProvider';
import { getNarrationCoverage, getNarrationTemplates } from '../i18n/narration.ts';
import { translateIn } from '../i18n/translations.ts';
import { eventChoices, initialFilters, type EventFilters } from '../eventFilters';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { localizedDataValue, narrate, separateStitchedEvents, stitchYears, unnarrated } from '../narrate';
import { worksLostIn } from '../houseOfLetters';
import { figureOf, type World } from '../store';
import type { EntityId, HistoryEvent } from '../types';
import { ORIGIN_LABELS, ORIGINS, originOfEvent, type Origin } from '../origins';
import { IconMap } from './icons';
import { EntityLink } from './common';
import { OriginBadge } from './OriginBadge';
import { AdoptBox } from './Adoption';
import { YearBySeason } from './YearBySeason';
import { LIKELY_DAY_SINCE } from '../yearBySeason';

/**
 * How the viewpoint figure stood at this event, when that is not a fact the event itself
 * carries — a commander, a soldier and a besieged townsman all witness the same `BattleFought`
 * event, so unlike a `voice` value it cannot live in the event's own data. Read from the
 * figure's own `campaigns`, matched by battle id, rather than guessed from anything printed.
 * Absent for every event kind that has no such entry, which is the ordinary case and costs
 * nothing — the lookup just comes back empty and `narrate` falls through to `voice` or `.self`.
 */
function campaignRoleOf(
  world: World,
  viewpoint: EntityId | undefined,
  event: HistoryEvent,
): string | undefined {
  if (!viewpoint) return undefined;
  const campaign = figureOf(world, viewpoint)?.campaigns.find(
    (entry) => entry.battleId === event.subject,
  );
  return campaign?.role.toLowerCase();
}

/**
 * Renders narrated events with every entity slot as a cross-link.
 *
 * This is where the narration templates pay off: the component has no idea what
 * kinds of event exist. It asks `narrate` for parts, prints the text ones, and
 * links the entity ones. New event kinds from later milestones render here with no
 * change at all.
 */
export function NarratedEvent({
  world,
  event,
  viewpoint,
}: {
  world: World;
  event: HistoryEvent;
  viewpoint?: string;
}) {
  const { language } = useLanguage();
  const templates = useMemo(
    () => getNarrationTemplates(world.export.narration, language),
    [world, language],
  );
  const parts = useMemo(
    () =>
      narrate(
        event,
        templates,
        world.nameOf,
        viewpoint,
        (id) => figureOf(world, id)?.sex,
        campaignRoleOf(world, viewpoint, event),
      ),
    [event, world, viewpoint, templates],
  );

  return (
    <span>
      {parts.map((part, index) =>
        part.type === 'text' ? (
          <span key={index}>{part.text}</span>
        ) : (
          <EntityLink key={index} world={world} id={part.id} />
        ),
      )}
    </span>
  );
}

/**
 * A filterable chronicle.
 *
 * Kind filters are built from what is actually present rather than from a fixed
 * list, so they extend themselves as the engine gains event kinds.
 *
 * `separateRegister` is for broad chronicles and deliberately off for biographies.
 * Reading three centuries of a world, the ordinary births and deaths outnumber the
 * history four to one and there is nothing to be gained from scrolling past them; reading
 * one person, those same events are their life and hiding them would show someone who
 * arrives in the world fully grown. Same log, two questions.
 */
export function EventList({
  world,
  events,
  emptyMessage = 'No events recorded.',
  showFilters = true,
  separateRegister = false,
  pageSize = 150,
  timeline = false,
  viewpoint,
  yearMapHref,
  chronicle,
}: {
  world: World;
  events: HistoryEvent[];
  emptyMessage?: string;
  showFilters?: boolean;
  separateRegister?: boolean;
  pageSize?: number;
  /** Draw this entity's events as one chronological spine rather than a plain register. */
  timeline?: boolean;
  /** When set, events are told as something this figure did. */
  viewpoint?: string;
  yearMapHref?: (year: number) => string;
  /** The world timeline owns all filters together for reset and Back navigation. */
  chronicle?: {
    fields: ReactNode;
    filters: EventFilters;
    change: (patch: Partial<EventFilters>) => void;
    error?: string;
  };
}) {
  const { language, t } = useLanguage();
  const fr = language === 'fr';
  const numberLocale = fr ? 'fr-FR' : undefined;
  const [local, setLocal] = useState(() => initialFilters(pageSize));
  // A filter kept in the browser's history from before there were origins has none.
  const { kind, limit, showRecord, showRegister, origin = 'all' } = chronicle?.filters ?? local;
  const change = chronicle?.change ?? ((patch: Partial<EventFilters>) =>
    setLocal(current => ({ ...current, ...patch })));
  const [adopting, setAdopting] = useState(false);
  const [bySeason, setBySeason] = useState<ReadonlySet<number>>(new Set());
  const hasDays = !!chronicle && (world.schema.version ?? 0) >= LIKELY_DAY_SINCE;
  const authored = world.export.authored !== undefined;
  const tr = (key: string, values?: Record<string, string>) => translateIn(language, 'eventList', key, values);
  const { spine, counts, routine, origins, unhidden } = useMemo(
    () => eventChoices(events, separateRegister, showRegister,
      authored ? (event) => originOfEvent(world, event)! : undefined, origin),
    [world, events, separateRegister, showRegister, authored, origin],
  );
  const kinds = useMemo(() => {
    const labels = [...counts].map(([name, count]) => ({ name, count, label: humanise(name, language) }));
    return labels.sort((a, b) => a.label.localeCompare(b.label, language));
  }, [counts, language]);

  const filtered = useMemo(
    () => (kind === 'all' ? spine : spine.filter((event) => event.kind === kind)),
    [spine, kind],
  );

  const untranslatedKinds = useMemo(() => {
    if (language === 'en') return [];
    const translated = new Set(
      getNarrationCoverage(world.export.narration, language).translatedKinds,
    );
    return [...new Set(filtered.map((event) => event.kind))]
      .filter((eventKind) => !translated.has(eventKind))
      .sort();
  }, [world, filtered, language]);
  const groups = useMemo(() => stitchYears(filtered.slice(0, limit)), [filtered, limit]);
  // A figure's own subjectless `.self` lines ("Moved to Viitanes.") need a hard break
  // from a same-year neighbour, or the two read as one sentence — see separateStitchedEvents.
  const separateEvents = !!chronicle || separateStitchedEvents(viewpoint);

  const toggleSeasons = (year: number) => setBySeason((open) => {
    const next = new Set(open);
    if (!next.delete(year)) next.add(year);
    return next;
  });
  const line = (event: HistoryEvent, note?: ReactNode, className = 'block py-0.5 hover:bg-[var(--hover)] sm:py-1') => (
    <span key={event.id} className={className}>
      {adopting && <AdoptBox world={world} event={event} />}
      <NarratedEvent world={world} event={event} viewpoint={viewpoint} />
      {note}
      <EventOrigin world={world} event={event} />
      <LostWorks world={world} event={event} />
      {showRecord && <EventRecord world={world} event={event} viewpoint={viewpoint} />}
    </span>
  );

  if (!chronicle && events.length === 0) {
    return <p className="text-sm text-[var(--ink-faint)]">{fr && emptyMessage === 'No events recorded.' ? 'Aucun événement consigné.' : emptyMessage}</p>;
  }

  return (
    <div>
      {showFilters && (
        <div className="mb-2 space-y-2 border-b border-[var(--outline-variant)] pb-2 text-sm">
          <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
            {chronicle?.fields}
            {(chronicle || kinds.length > 1 || kind !== 'all') && (
              <label className="min-w-0 flex-[1_1_13rem]">
                <span className="he-label mb-1 block">{tr('kind')}</span>
                <select
                  className="h-10 w-full min-w-0 px-2"
                  value={kind}
                  onChange={e => change({ kind: e.target.value, limit: pageSize })}
                >
                  <option value="all">{tr('allKinds')} ({spine.length.toLocaleString(numberLocale)})</option>
                  {kind !== 'all' && !counts.has(kind) && (
                    <option value={kind}>{humanise(kind, language)} (0)</option>
                  )}
                  {kinds.map(({ name, label, count }) => (
                    <option key={name} value={name}>{label} ({count.toLocaleString(numberLocale)})</option>
                  ))}
                </select>
              </label>
            )}
            {authored && (
              <label className="min-w-0 flex-[1_1_11rem]">
                <span className="he-label mb-1 block">{translateIn(language, 'common', 'Origin')}</span>
                <select
                  className="h-10 w-full min-w-0 px-2"
                  value={origin}
                  onChange={e => change({ origin: e.target.value as Origin | 'all', kind: 'all', limit: pageSize })}
                >
                  <option value="all">
                    {translateIn(language, 'common', 'Every origin')} ({unhidden.toLocaleString(numberLocale)})
                  </option>
                  {ORIGINS.map((one) => (
                    <option key={one} value={one}>
                      {translateIn(language, 'common', ORIGIN_LABELS[one])} ({(origins.get(one) ?? 0).toLocaleString(numberLocale)})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            {separateRegister && (routine > 0 || showRegister) && (
              <label className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-[var(--ink-soft)]">
                <input
                  type="checkbox"
                  checked={showRegister}
                  className="size-4 shrink-0 accent-[var(--primary)]"
                  onChange={e => change({ showRegister: e.target.checked, limit: pageSize })}
                />
                {tr('routine', { count: routine.toLocaleString(numberLocale) })}
              </label>
            )}
            <label className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-[var(--ink-soft)]">
              <input
                type="checkbox"
                checked={showRecord}
                className="size-4 shrink-0 accent-[var(--primary)]"
                onChange={e => change({ showRecord: e.target.checked })}
              />
              {tr('details')}
            </label>
            {authored && (
              <label
                className="inline-flex min-h-8 cursor-pointer items-center gap-2 text-[var(--ink-soft)]"
                title={translateIn(language, 'common', 'Tick events to make them true in the next worlds')}
              >
                <input
                  type="checkbox"
                  checked={adopting}
                  className="size-4 shrink-0 accent-[var(--primary)]"
                  onChange={e => setAdopting(e.target.checked)}
                />
                {translateIn(language, 'common', 'Adopt')}
              </label>
            )}
            {chronicle && !chronicle.error && (
              <span role="status" className="tabular-nums text-[var(--primary)] sm:ml-auto">
                {translateIn(language, 'lists', 'eventCount', {
                  visible: filtered.length.toLocaleString(numberLocale),
                  total: world.export.events.length.toLocaleString(numberLocale),
                })}
              </span>
            )}
          </div>
        </div>
      )}

      {filtered.length === 0 && (
        <p role="status" className="py-3 text-sm text-[var(--ink-soft)]">
          {chronicle?.error ?? (events.length && !spine.length ? tr('onlyRoutine') : tr('noMatches'))}
          {!chronicle?.error && kind !== 'all' && (
            <button type="button" className="ml-2 underline" onClick={() => change({ kind: 'all', limit: pageSize })}>
              {tr('allKinds')}
            </button>
          )}
          {!showFilters && routine > 0 && (
            <button type="button" className="ml-2 underline" onClick={() => change({ showRegister: true })}>
              {tr('routine', { count: routine.toLocaleString(numberLocale) })}
            </button>
          )}
        </p>
      )}
      {language !== 'en' && untranslatedKinds.length > 0 && (
        <details className="mb-3 rounded border border-[var(--rule)] px-3 py-2 text-xs text-[var(--ink-faint)]">
          <summary className="cursor-pointer">
            {untranslatedKinds.length === 1
              ? t('narration.untranslatedOne')
              : t('narration.untranslatedSummary', { count: untranslatedKinds.length })}
          </summary>
          <p className="mt-2">
            {t('narration.untranslatedIntro', {
              kinds: untranslatedKinds.map((eventKind) => humanise(eventKind, language)).join(', '),
            })}
          </p>
        </details>
      )}
      <ol className={timeline ? 'he-event-timeline' : chronicle ? 'he-chronicle' : undefined}>
        {groups.map((group) => (
          <li
            key={group[0].id}
            className={chronicle
              ? 'flex gap-2 border-b border-[var(--outline-variant)] py-3 last:border-0 sm:gap-5'
              : `flex gap-3 px-2 hover:bg-[var(--hover)] ${
                  timeline ? 'he-event-timeline-row py-3' : '-mx-2 rounded py-1.5'
                }`}
          >
            <span
              className={`he-data shrink-0 ${
                timeline
                  ? 'w-11 text-left text-[var(--primary)]'
                  : 'w-14 text-right text-[var(--ink-faint)]'
              }`}
              title={translateIn(language, 'inline', "Year {v0}", { v0: group[0].year })}
            >
              {yearMapHref ? (
                <a
                  href={yearMapHref(group[0].year)}
                  aria-label={translateIn(language, 'eventList', 'viewYearOnMap', { year: group[0].year })}
                  className="sticky top-2 inline-flex min-h-7 items-center gap-1 underline underline-offset-4"
                  title={tr('viewYearOnMap', { year: String(group[0].year) })}
                >
                  <IconMap className="size-3.5" /> {group[0].year}
                </a>
              ) : group[0].year}
            </span>
            <span className="min-w-0 wrap-anywhere text-sm leading-relaxed">
              {hasDays && (
                <button
                  type="button"
                  aria-expanded={bySeason.has(group[0].year)}
                  aria-label={tr(bySeason.has(group[0].year) ? 'asList' : 'bySeason', { year: String(group[0].year) })}
                  className="mb-1 block text-xs text-[var(--primary)] underline underline-offset-4"
                  onClick={() => toggleSeasons(group[0].year)}
                >
                  {translateIn(language, 'yearBySeason', bySeason.has(group[0].year) ? 'close' : 'open')}
                </button>
              )}
              {hasDays && bySeason.has(group[0].year) ? (
                <YearBySeason world={world} events={filtered.filter((event) => event.year === group[0].year)} line={line} />
              ) : group.map((event, index) =>
                separateEvents ? (
                  line(event, undefined, chronicle ? undefined : index ? 'mt-1 block' : 'block')
                ) : (
                  <Fragment key={event.id}>
                    {index > 0 ? ' ' : null}
                    {adopting && <AdoptBox world={world} event={event} />}
                    <NarratedEvent world={world} event={event} viewpoint={viewpoint} />
                    <EventOrigin world={world} event={event} />
                    <LostWorks world={world} event={event} />
                    {showRecord && <EventRecord world={world} event={event} viewpoint={viewpoint} />}
                  </Fragment>
                ),
              )}
            </span>
          </li>
        ))}
      </ol>

      {filtered.length > limit && (
        <button
          type="button"
          onClick={() => change({ limit: limit + pageSize * 4 })}
          className="he-btn-secondary mt-3 w-full py-1.5 text-sm"
        >
          {translateIn(language, 'inline', "Show more ({e0} remaining)", { e0: (filtered.length - limit).toLocaleString(), f0: (filtered.length - limit).toLocaleString(numberLocale) })}
        </button>
      )}
    </div>
  );
}

/** Marks what is the author's. The rest is left plain: it is nearly every line, and the filter names it. */
function EventOrigin({ world, event }: { world: World; event: HistoryEvent }) {
  const origin = originOfEvent(world, event);
  return !origin || origin === 'generated' ? null : <> <OriginBadge origin={origin} /></>;
}

/**
 * Every work lost with a house of letters, under the line that tells of it (#241).
 *
 * The sentence can name only one and count the rest, and nothing else in the chronicle says which
 * they were.
 */
function LostWorks({ world, event }: { world: World; event: HistoryEvent }) {
  const { language } = useLanguage();
  const works = worksLostIn(event);
  if (works.length < 2) return null;
  return (
    <details className="mt-0.5 text-xs text-[var(--ink-faint)]">
      <summary className="cursor-pointer">
        {translateIn(language, 'housesOfLetters', 'The {count} works lost', { count: works.length })}
      </summary>
      <ul className="mt-1 space-y-0.5 pl-4">
        {works.map((id) => (
          <li key={id}>
            <EntityLink world={world} id={id} />
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * What an event carries that its narration does not print.
 *
 * Templates are prose and leave things out — a coronation reads better without the new king's
 * age in it, and a battle without the id of the war it belongs to — but all of it is in the
 * export, and none of it was reachable from any page until this. Kind-agnostic like everything
 * else here: it prints whatever the template did not consume, so an event kind added later
 * needs no change.
 */
function EventRecord({
  world,
  event,
  viewpoint,
}: {
  world: World;
  event: HistoryEvent;
  viewpoint?: string;
}) {
  const { language } = useLanguage();
  const templates = useMemo(
    () => getNarrationTemplates(world.export.narration, language),
    [world, language],
  );
  const { data, extra } = useMemo(
    () =>
      unnarrated(
        event,
        templates,
        world.nameOf,
        viewpoint,
        (id) => figureOf(world, id)?.sex,
        campaignRoleOf(world, viewpoint, event),
      ),
    [event, world, viewpoint, templates],
  );

  if (data.length === 0 && extra.length === 0) return null;

  return (
    <span className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-[var(--ink-faint)]">
      {data.map(([key, value]) => (
        <span key={key}>
          <span className="tracking-wide uppercase" title={key}>{translateIn(language, 'recordLabels', key)}</span> {localizedDataValue(language, key, value)}
        </span>
      ))}
      {extra.map((id) => (
        <EntityLink key={id} world={world} id={id} />
      ))}
    </span>
  );
}

/** `SettlementFounded` → `Settlement founded`. */
export function humanise(kind: string, language: string = 'en'): string {
  const translated = translateIn(language, 'eventLabels', kind);
  if (translated !== kind) return translated;
  const spaced = kind.replace(/([a-z])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}
