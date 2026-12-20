import { useLanguage } from '../i18n/LanguageProvider';
import { getNarrationCoverage, getNarrationTemplates } from '../i18n/narration.ts';
import { translateIn } from '../i18n/translations.ts';
import { Fragment, useMemo, useState } from 'react';
import { narrate, separateStitchedEvents, stitchYears, unnarrated } from '../narrate';
import { yearHref } from '../router';
import { figureOf, type World } from '../store';
import type { EntityId, HistoryEvent } from '../types';
import { EntityLink } from './common';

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
 * `separateRegister` is for the world chronicle and deliberately not for entity pages.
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
  linkYearsToMap = false,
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
  linkYearsToMap?: boolean;
}) {
  const { language, t } = useLanguage();
  const fr = language === 'fr';
  const numberLocale = fr ? 'fr-FR' : undefined;
  const untranslatedKinds = useMemo(() => {
    if (language === 'en') return [];
    const translated = new Set(
      getNarrationCoverage(world.export.narration, language).translatedKinds,
    );
    return [...new Set(events.map((event) => event.kind))]
      .filter((eventKind) => !translated.has(eventKind))
      .sort();
  }, [world, events, language]);
  const [kind, setKind] = useState<string>('all');
  const [limit, setLimit] = useState(pageSize);
  const [showRecord, setShowRecord] = useState(false);
  const [showRegister, setShowRegister] = useState(false);

  const spine = useMemo(
    () =>
      separateRegister && !showRegister
        ? events.filter((event) => event.significance !== 'Routine')
        : events,
    [events, separateRegister, showRegister],
  );

  const registerCount = useMemo(
    () =>
      separateRegister
        ? events.reduce((count, event) => count + (event.significance === 'Routine' ? 1 : 0), 0)
        : 0,
    [events, separateRegister],
  );

  // Counted over the spine rather than the whole log, so a chip's number matches what
  // clicking it will actually show.
  const kinds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of spine) counts.set(event.kind, (counts.get(event.kind) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [spine]);

  const filtered = useMemo(
    () => (kind === 'all' ? spine : spine.filter((event) => event.kind === kind)),
    [spine, kind],
  );

  const visible = filtered.slice(0, limit);
  const groups = useMemo(() => stitchYears(visible), [visible]);
  // A figure's own subjectless `.self` lines ("Moved to Viitanes.") need a hard break
  // from a same-year neighbour, or the two read as one sentence — see separateStitchedEvents.
  const separateEvents = separateStitchedEvents(viewpoint);

  if (events.length === 0) {
    return <p className="text-sm text-[var(--ink-faint)]">{fr && emptyMessage === 'No events recorded.' ? 'Aucun événement consigné.' : emptyMessage}</p>;
  }

  return (
    <div>
      {language !== 'en' && untranslatedKinds.length > 0 && (
        <details className="mb-3 rounded border border-[var(--rule)] px-3 py-2 text-xs text-[var(--ink-faint)]">
          <summary className="cursor-pointer">
            {t('narration.untranslatedSummary', { count: untranslatedKinds.length })}
          </summary>
          <p className="mt-2">
            {t('narration.untranslatedIntro', {
              kinds: untranslatedKinds.map((eventKind) => humanise(eventKind, language)).join(', '),
            })}
          </p>
        </details>
      )}
      {showFilters && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {kinds.length > 1 && (
            <>
              <FilterChip
                label={translateIn(language, 'inline', "All")}
                count={spine.length}
                active={kind === 'all'}
                onClick={() => {
                  setKind('all');
                  setLimit(pageSize);
                }}
              />
              {kinds.map(([name, count]) => (
                <FilterChip
                  key={name}
                  label={humanise(name, language)}
                  count={count}
                  active={kind === name}
                  onClick={() => {
                    setKind(name);
                    setLimit(pageSize);
                  }}
                />
              ))}
            </>
          )}

          {/* Off by default, which is the whole point of the significance field: the register is
              most of the log by volume and almost none of it by meaning. On, the chronicle is
              every event the engine wrote, in order, exactly as before. */}
          {separateRegister && registerCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowRegister(!showRegister);
                setKind('all');
                setLimit(pageSize);
              }}
              title={translateIn(language, 'inline', "Ordinary births, deaths, marriages and consort appointments — true, and not the history")}
              className={`rounded border px-2 py-0.5 text-xs transition-colors ${
                showRegister
                  ? 'border-[var(--primary)] text-[var(--primary)]'
                  : 'border-[var(--rule)] text-[var(--ink-soft)] hover:border-[var(--primary)]'
              }`}
            >
              {showRegister
                ? (translateIn(language, 'inline', "Hide the register"))
                : (translateIn(language, 'inline', "The register ({e0})", { e0: registerCount.toLocaleString(), f0: registerCount.toLocaleString(numberLocale) }))}
            </button>
          )}

          {/* Off by default: the prose is the point, and a chronicle with a payload under every
              line is a log file. On, nothing the engine attached is hidden. */}
          <button
            type="button"
            onClick={() => setShowRecord(!showRecord)}
            title={translateIn(language, 'inline', "Show what each event carries that its narration does not print")}
            className={`ml-auto rounded border px-2 py-0.5 text-xs transition-colors ${
              showRecord
                ? 'border-[var(--primary)] text-[var(--primary)]'
                : 'border-[var(--rule)] text-[var(--ink-soft)] hover:border-[var(--primary)]'
            }`}
          >
            {translateIn(language, 'eventList', showRecord ? 'hideRecord' : 'showRecord')}
          </button>
        </div>
      )}

      <ol className={timeline ? 'he-event-timeline' : 'space-y-0'}>
        {groups.map((group) => (
          <li
            key={group[0].id}
            className={`flex gap-3 px-2 hover:bg-[var(--hover)] ${
              timeline
                ? 'he-event-timeline-row py-3'
                : '-mx-2 rounded py-1.5'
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
              {linkYearsToMap ? (
                <a
                  href={yearHref('map', group[0].year)}
                  aria-label={translateIn(language, 'eventList', 'viewYearOnMap', { year: group[0].year })}
                  className="text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]"
                >
                  {group[0].year}
                </a>
              ) : group[0].year}
            </span>
            <span className="min-w-0 text-sm leading-relaxed">
              {group.map((event, index) =>
                separateEvents ? (
                  <span key={event.id} className={`block ${index > 0 ? 'mt-1' : ''}`}>
                    <NarratedEvent world={world} event={event} viewpoint={viewpoint} />
                    {showRecord && <EventRecord world={world} event={event} viewpoint={viewpoint} />}
                  </span>
                ) : (
                  <Fragment key={event.id}>
                    {index > 0 ? ' ' : null}
                    <NarratedEvent world={world} event={event} viewpoint={viewpoint} />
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
          onClick={() => setLimit(limit + pageSize * 4)}
          className="he-btn-secondary mt-3 w-full py-1.5 text-sm"
        >
          {translateIn(language, 'inline', "Show more ({e0} remaining)", { e0: (filtered.length - limit).toLocaleString(), f0: (filtered.length - limit).toLocaleString(numberLocale) })}
        </button>
      )}
    </div>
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
          <span className="tracking-wide uppercase" title={key}>{translateIn(language, 'recordLabels', key)}</span> {value}
        </span>
      ))}
      {extra.map((id) => (
        <EntityLink key={id} world={world} id={id} />
      ))}
    </span>
  );
}

function FilterChip({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  const { language } = useLanguage();
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded border px-2 py-0.5 text-xs transition-colors ${
        active
          ? 'border-[var(--primary)] text-[var(--primary)]'
          : 'border-[var(--rule)] text-[var(--ink-soft)] hover:border-[var(--primary)]'
      }`}
    >
      {label}
      <span className="he-data ml-1.5 opacity-60">{count.toLocaleString(language === 'fr' ? 'fr-FR' : undefined)}</span>
    </button>
  );
}

/** `SettlementFounded` → `Settlement founded`. */
export function humanise(kind: string, language: string = 'en'): string {
  const translated = translateIn(language, 'eventLabels', kind);
  if (translated !== kind) return translated;
  const spaced = kind.replace(/([a-z])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}
