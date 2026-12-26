import { useMemo, useState } from 'react';
import { Badge, EntityLink, PageTitle, Panel } from '../components/common';
import { NarratedEvent } from '../components/EventList';
import { TruthBadge } from '../components/TruthBadge';
import {
  CUSTOM_TYPES, customEvents, customLine, customName, customsOf, customsOfTown, customText, feastDate, feastsNear, isGone,
  namesOnly, realmCustoms, yearNote,
  type Custom, type CustomSlot, type ExportCustoms, type Feast, type RealmCustoms,
} from '../features/customs.ts';
import { fillLine } from '../features/legends.ts';
import { stoodAtTheEnd } from '../ending.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn, type LinkedPart } from '../i18n/translations.ts';
import { href } from '../router';
import type { World } from '../store';
import type { Civilization, Culture, EntityId, Religion, Settlement } from '../types';

const PAGE = 24;
const TYPE_LABELS = { law: 'laws', feast: 'feasts', saying: 'sayings' } as const;
type CustomType = (typeof CUSTOM_TYPES)[number];

function useWords() {
  const { language } = useLanguage();
  return {
    language,
    word: (key: string) => translateIn(language, 'customs', key),
    t: (key: string, values?: Record<string, string | number>) => translateIn(language, 'customs', `page.${key}`, values),
  };
}

function Line({ world, parts }: { world: World; parts: LinkedPart[] }) {
  return parts.map((part, index) => (part.type === 'text'
    ? <span key={index}>{part.text}</span>
    : <EntityLink key={index} world={world} id={part.id} />));
}

/** A sentence of the page itself that names somebody. */
function Said({ world, say, ids, texts = {} }: {
  world: World; say: string; ids: Record<string, EntityId>; texts?: Record<string, string>;
}) {
  const { language, word } = useWords();
  return <Line world={world} parts={fillLine(language, word(`page.${say}`), world.nameOf, ids, texts)} />;
}

function Slots({ world, custom, slots }: { world: World; custom: Custom; slots: CustomSlot[] }) {
  const { language } = useWords();
  const names = namesOnly(world.nameOf);
  return slots.map((slot) => {
    const parts = customLine(language, names, custom, slot);
    return parts.length > 0 && <span key={slot}><Line world={world} parts={parts} />{' '}</span>;
  });
}

const feastName = (custom: RealmCustoms, of: Feast): Custom => ({ type: 'feast', realm: custom, of });

/** The feasts of the same realm on this day, or within a few days of it. */
function Near({ world, all, realm, feast }: { world: World; all: ExportCustoms; realm: RealmCustoms; feast: Feast }) {
  const { language, t } = useWords();
  return feastsNear(all, realm, feast).map(({ feast: other, days }) => (
    <span key={other.line}>
      {t(days === 0 ? 'together' : days === 1 ? 'nearOne' : 'near', {
        n: days, other: customName(language, namesOnly(world.nameOf), feastName(realm, other)),
      })}{' '}
    </span>
  ));
}

/** One custom as it stands in the last year, and the chronicle's own words for what it grew from. */
function CustomCard({ world, all, custom, named }: { world: World; all: ExportCustoms; custom: Custom; named: boolean }) {
  const { language, word, t } = useWords();
  const { type, realm, of } = custom;
  const { events } = world.export;
  const facts = customEvents(custom).flatMap((id) => events[id] ?? []);
  const names = namesOnly(world.nameOf);

  return (
    <article className="space-y-1.5">
      <header className="flex flex-wrap items-baseline gap-2">
        <h3 className={`text-lg font-medium first-letter:uppercase ${type === 'saying' ? 'italic' : ''}`}>{customName(language, names, custom)}</h3>
        {type !== 'feast' && <Badge>{word(`${type}Kind.${of.kind}`)}</Badge>}
        {type !== 'saying' && custom.of.fate.state !== 'Kept' && (
          <Badge tone={isGone(custom) ? 'muted' : 'neutral'}>{word(`state.${custom.of.fate.state}`)}</Badge>
        )}
        <TruthBadge truth="generated" />
        {named && <span className="text-sm"><EntityLink world={world} id={realm.realmId} /></span>}
      </header>
      {type === 'saying' ? (
        <p className="max-w-prose leading-relaxed"><Slots world={world} custom={custom} slots={['more', 'taken']} /></p>
      ) : (
        <>
          <p className="max-w-prose leading-relaxed">
            <Slots world={world} custom={custom} slots={type === 'law' ? ['text'] : ['text', 'eat', 'wear', 'ban']} />
          </p>
          {type === 'law' && (
            <p className="max-w-prose text-sm leading-relaxed">
              <span className="text-[var(--ink-faint)]">{t('broken')}</span>{' '}
              <Slots world={world} custom={custom} slots={['more']} />
            </p>
          )}
          {type === 'feast' && (
            <p className="text-sm text-[var(--ink-soft)]">
              <span title={t(of.dated ? 'dated' : 'settled')} className="font-medium">{feastDate(language, all, realm, of.day)}</span>{' '}
              <Near world={world} all={all} realm={realm} feast={of} />
            </p>
          )}
          <p className="max-w-prose text-sm text-[var(--ink-soft)]">
            <Slots world={world} custom={custom} slots={['held']} />·{' '}
            <Slots world={world} custom={custom} slots={['since', 'taken', 'fate']} />
          </p>
        </>
      )}
      <div className="border-l-2 border-[var(--rule)] pl-3 text-sm text-[var(--ink-soft)]">
        <span className="text-xs text-[var(--ink-faint)]">{t('fact')}</span>
        {of.source.eventId === undefined && of.source.what && <p>{t('country', { what: word(`what.${of.source.what}`) })}</p>}
        {facts.map((event) => (
          <p key={event.id}><span className="tabular-nums">{event.year}</span> · <NarratedEvent world={world} event={event} /></p>
        ))}
      </div>
    </article>
  );
}

function Customs({ world, all, customs, first, named = false }: {
  world: World; all: ExportCustoms; customs: Custom[]; first: number; named?: boolean;
}) {
  const { t } = useWords();
  const [shown, setShown] = useState(first);
  const left = customs.length - shown;
  return (
    <>
      <div className="space-y-6">
        {customs.slice(0, shown).map((one) => (
          <CustomCard key={`${one.realm.realmId}/${one.type}/${one.of.line}`} world={world} all={all} custom={one} named={named} />
        ))}
      </div>
      {left > 0 && (
        <button type="button" className="he-btn-secondary mt-4" onClick={() => setShown(shown + PAGE)}>
          {t('more', { n: Math.min(left, PAGE) })}
        </button>
      )}
    </>
  );
}

/** A realm's year from its first day to its last, with every feast it has or had. */
function YearCalendar({ world, all, realm }: { world: World; all: ExportCustoms; realm: RealmCustoms }) {
  const { language, t } = useWords();
  const names = namesOnly(world.nameOf);
  const feasts = realm.feasts ?? [];
  const civ = world.byId.get(realm.realmId) as Civilization | undefined;
  const faith = civ?.stateReligionId;
  const character = faith && (world.byId.get(faith) as Religion | undefined)?.character;
  const parts = realm.seasons ?? Array.from({ length: all.seasonsPerYear }, () => undefined);

  return (
    <div className="space-y-3">
      <div className="relative" aria-hidden="true">
        <div className="flex overflow-hidden rounded border border-[var(--rule)]">
          {parts.map((season, index) => (
            <div key={index} className="h-9 flex-1 border-r border-[var(--rule)] px-2 pt-0.5 text-xs text-[var(--ink-faint)] last:border-0">
              {season && t(season)}
            </div>
          ))}
        </div>
        {feasts.map((feast) => (
          <span key={feast.line} title={customName(language, names, feastName(realm, feast))}
            className={`absolute bottom-1 size-2.5 -translate-x-1/2 rounded-full border border-[var(--primary)] ${
              isGone(feastName(realm, feast)) ? '' : 'bg-[var(--primary)]'}`}
            style={{ left: `${(100 * (feast.day + 0.5)) / all.daysPerYear}%` }} />
        ))}
      </div>
      <ol className="space-y-1 text-sm">
        {feasts.map((feast) => (
          <li key={feast.line} className="flex flex-wrap items-baseline gap-x-2">
            <span className="w-14 shrink-0 tabular-nums text-[var(--ink-faint)]">{t('day', { day: feast.day })}</span>
            <span className={isGone(feastName(realm, feast)) ? 'text-[var(--ink-faint)] line-through' : 'font-medium'}>
              {customName(language, names, feastName(realm, feast))}
            </span>
            <span className="text-[var(--ink-soft)]">
              {feast.heldIn && <Said world={world} say="only" ids={{ place: feast.heldIn }} />}{' '}
              <Near world={world} all={all} realm={realm} feast={feast} />
            </span>
          </li>
        ))}
      </ol>
      <p className="max-w-prose text-xs leading-relaxed text-[var(--ink-faint)]">
        {!realm.seasons && <><Said world={world} say="noSeasons" ids={{ realm: realm.realmId }} />{' '}</>}
        {faith && character && realm.seasons && (
          <><Said world={world} say="faithFeast" ids={{ faith }}
            texts={{ season: translateIn(language, 'customs', `season.${character.festival}`) }} />{' '}</>
        )}
        {yearNote(language, all, world.export.world.cosmology?.orbitalPeriodDays)}
      </p>
    </div>
  );
}

function AllLink() {
  const { t } = useWords();
  return <a href={href('/customs')} className="text-xs text-[var(--primary)] hover:underline">{t('openAll')}</a>;
}

/** On a realm's page: its laws, its year and what it says. */
export function RealmCustomsPanels({ world, civ }: { world: World; civ: Civilization }) {
  const { t } = useWords();
  const all = world.export.features?.customs;
  const realm = realmCustoms(all, civ.id);
  if (!all || !realm) return null;
  return (
    <>
      {civ.endedYear !== undefined && <p className="text-sm text-[var(--ink-soft)]">{t('formerly')}</p>}
      {CUSTOM_TYPES.map((type) => {
        const customs = customsOf(realm).filter((one) => one.type === type);
        return customs.length > 0 && (
          <Panel key={`${civ.id}/${type}`} title={`${t(TYPE_LABELS[type])} (${customs.length})`} actions={<AllLink />}>
            {type === 'feast' && <div className="mb-6"><YearCalendar world={world} all={all} realm={realm} /></div>}
            <Customs world={world} all={all} customs={customs} first={type === 'saying' ? 4 : 2} />
          </Panel>
        );
      })}
    </>
  );
}

/** On a culture's page: what each realm of that culture keeps. */
export function CultureCustomsPanel({ world, culture }: { world: World; culture: Culture }) {
  const { t } = useWords();
  const all = world.export.features?.customs;
  const customs = (all?.realms ?? [])
    .filter((one) => (world.byId.get(one.realmId) as Civilization | undefined)?.cultureId === culture.id).flatMap(customsOf);
  if (!all || customs.length === 0) return null;
  return (
    <>
      {CUSTOM_TYPES.map((type) => {
        const some = customs.filter((one) => one.type === type);
        return some.length > 0 && (
          <Panel key={`${culture.id}/${type}`} title={`${t(TYPE_LABELS[type])} (${some.length})`} actions={<AllLink />}>
            <Customs world={world} all={all} customs={some} first={3} named />
          </Panel>
        );
      })}
    </>
  );
}

/** On a town's page: what it has to itself, and the feasts it shares with its realm. */
export function TownCustomsPanel({ world, settlement }: { world: World; settlement: Settlement }) {
  const { language, t } = useWords();
  const all = world.export.features?.customs;
  if (!all) return null;
  const own = customsOfTown(all, settlement.id);
  const realm = stoodAtTheEnd(world, settlement) ? realmCustoms(all, settlement.civilizationId) : undefined;
  const shared = (realm?.feasts ?? []).filter((feast) => !feast.heldIn && !isGone(feastName(realm!, feast)));
  if (own.length === 0 && shared.length === 0) return null;
  return (
    <Panel title={own.length > 0 ? `${t('here')} (${own.length})` : t('of')} actions={<AllLink />}>
      {own.length > 0 && <Customs key={settlement.id} world={world} all={all} customs={own} first={3} named />}
      {realm && shared.length > 0 && (
        <p className={`max-w-prose text-sm text-[var(--ink-soft)] ${own.length > 0 ? 'mt-5' : ''}`}>
          {t('feastsHere')}
          {shared.map((feast) => `${customName(language, namesOnly(world.nameOf), feastName(realm, feast))} (${feastDate(language, all, realm, feast.day)})`).join(' · ')}{' '}
          · <EntityLink world={world} id={realm.realmId} />
        </p>
      )}
    </Panel>
  );
}

/** Every custom of the world. */
export function CustomsPage({ world }: { world: World }) {
  const { language, word, t } = useWords();
  const all = world.export.features?.customs;
  const [type, setType] = useState<CustomType | null>(null);
  const [kind, setKind] = useState<string | null>(null);
  const [realmId, setRealm] = useState<EntityId | ''>('');
  const [search, setSearch] = useState('');
  const texts = useMemo(() => {
    const names = namesOnly(world.nameOf);
    return (all?.realms ?? []).flatMap(customsOf).map((custom) => ({
      custom, text: `${customText(language, names, custom)} ${world.nameOf(custom.realm.realmId)}`.toLocaleLowerCase(),
    }));
  }, [world, all, language]);

  const wanted = search.trim().toLocaleLowerCase();
  const kindOfCustom = (custom: Custom) => (custom.type === 'feast' ? undefined : custom.of.kind);
  const near = texts.filter(({ custom, text }) => (!realmId || custom.realm.realmId === realmId) && text.includes(wanted));
  const ofType = near.filter(({ custom }) => !type || custom.type === type);
  const found = ofType.filter(({ custom }) => !kind || kindOfCustom(custom) === kind).map(({ custom }) => custom);
  const kinds = type && type !== 'feast'
    ? [...new Set(texts.filter(({ custom }) => custom.type === type).map(({ custom }) => kindOfCustom(custom)!))].sort() : [];
  const chosen = all && realmId ? realmCustoms(all, realmId) : undefined;
  const button = (on: boolean) => `rounded border px-2 py-1 text-sm ${on
    ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
    : 'border-[var(--rule)] text-[var(--ink-soft)]'}`;

  return (
    <div className="space-y-5">
      <PageTitle eyebrow={t('of')} title={t('title')}
        meta={<><TruthBadge truth="generated" />
          <span className="text-[var(--ink-soft)]">{t(all ? 'intro' : 'without', { year: world.export.meta.endYear })}</span></>} />
      {all && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {[null, ...CUSTOM_TYPES].map((one) => (
              <button key={one ?? 'all'} type="button" aria-pressed={type === one} className={button(type === one)}
                onClick={() => { setType(one); setKind(null); }}>
                {t(one ? TYPE_LABELS[one] : 'all')} ({one ? near.filter(({ custom }) => custom.type === one).length : near.length})
              </button>
            ))}
            <select value={realmId} onChange={(event) => setRealm(event.target.value as EntityId | '')} aria-label={t('realm')}
              className="max-w-full rounded border border-[var(--rule)] bg-[var(--panel)] px-2 py-1 text-sm">
              <option value="">{t('allRealms')}</option>
              {(all.realms ?? []).map((one) => <option key={one.realmId} value={one.realmId}>{world.nameOf(one.realmId)}</option>)}
            </select>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('search')}
              aria-label={t('search')} className="min-w-48 rounded border border-[var(--rule)] bg-transparent px-2 py-1 text-sm" />
          </div>
          {kinds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {kinds.map((one) => (
                <button key={one} type="button" aria-pressed={kind === one} className={button(kind === one)}
                  onClick={() => setKind(kind === one ? null : one)}>
                  {word(`${type}Kind.${one}`)} ({ofType.filter(({ custom }) => kindOfCustom(custom) === one).length})
                </button>
              ))}
            </div>
          )}
          {chosen?.feasts && (!type || type === 'feast') && (
            <Panel title={t('calendar', { realm: world.nameOf(chosen.realmId) })}><YearCalendar world={world} all={all} realm={chosen} /></Panel>
          )}
          {found.length > 0
            ? <Customs key={`${type}/${kind}/${realmId}/${wanted}`} world={world} all={all} customs={found} first={PAGE} named />
            : <p className="text-sm text-[var(--ink-soft)]">{t('none')}</p>}
        </>
      )}
    </div>
  );
}
