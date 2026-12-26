import { useMemo, useState, type ReactNode } from 'react';
import { Badge, EntityLink, Field, PageTitle, Panel } from '../components/common';
import { NarratedEvent } from '../components/EventList';
import { TruthBadge } from '../components/TruthBadge';
import {
  lackText, lifeLine, livingIn, realmLife, regionsOf, remedyLines, speciesName, WILD_KINDS,
  type ExportNature, type LifeSlot, type RemedySet, type Shared, type Species, type TownLife, type WildKind,
} from '../features/nature.ts';
import { plain } from '../features/placeText.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { capital } from '../i18n/french.ts';
import { translateIn, type Language, type LinkedPart } from '../i18n/translations.ts';
import { href } from '../router';
import type { World } from '../store';
import type { Civilization, EntityId, Region, Settlement } from '../types';

const PAGE = 40;

function useWords() {
  const { language } = useLanguage();
  const t = (key: string, values?: Record<string, string | number>) => translateIn(language, 'nature', key, values);
  return { language, t, p: (key: string, values?: Record<string, string | number>) => t(`page.${key}`, values) };
}

/** A sentence with links to those it names. */
export function Line({ world, parts }: { world: World; parts: LinkedPart[] }) {
  return parts.map((part, index) => (part.type === 'text'
    ? <span key={index}>{part.text}</span>
    : <EntityLink key={index} world={world} id={part.id} />));
}

export function Lines({ world, lines }: { world: World; lines: LinkedPart[][] }) {
  return lines.filter((line) => line.length > 0).map((line, index) => <span key={index}><Line world={world} parts={line} />{' '}</span>);
}

/** What a species is good for, what it does, and when. */
function facts(t: (key: string) => string, one: Species): string {
  return [
    one.use && t(`use.${one.use}`), one.danger && t(`danger.${one.danger}`), one.season !== 'Year' && t(`season.${one.season}`),
  ].filter(Boolean).join(', ');
}

function SpeciesLine({ one }: { one: Species }) {
  const { language, t } = useWords();
  const said = facts(t, one);
  return (
    <li className="text-sm">
      {capital(speciesName(language, one.name))}
      {said && <span className="text-[var(--ink-faint)]">{' · '}{said}</span>}
    </li>
  );
}

function Cures({ world, set }: { world: World; set: RemedySet }) {
  const { language, t } = useWords();
  return (
    <dl>
      {set.cures.map((one) => (
        <Field key={one.ail} label={t(`ail.${one.ail}`)}>
          <Lines world={world} lines={remedyLines(language, set, one, world.nameOf)} />
          <Badge tone={one.effect === 'Helps' ? 'accent' : 'muted'}>{t(`effect.${one.effect}`)}</Badge>
        </Field>
      ))}
    </dl>
  );
}

function Warning() {
  const { p } = useWords();
  return <p className="text-xs text-[var(--ink-faint)]">{p('warning')}</p>;
}

/** On the page of a region: what lives and grows there, and what its people take when they are ill. */
export function RegionNature({ world, region }: { world: World; region: Region }) {
  const { t, p } = useWords();
  const nature = world.export.features?.nature;
  const grounds = useMemo(() => (nature ? livingIn(nature, world.export.regions.indexOf(region)) : []), [world, nature, region]);
  if (!nature) return null;
  const sets = (nature.remedies ?? []).filter((one) => one.regions.includes(region.id));

  return (
    <>
      {grounds.length > 0 && (
        <Panel title={p('here')}
          actions={<a href={href('/nature')} className="text-xs text-[var(--primary)] hover:underline">{p('goTo')}</a>}>
          <div className="space-y-4">
            {grounds.map(({ ground, species }) => (
              <section key={ground} className="space-y-2">
                {grounds.length > 1 && <h3 className="font-medium">{t(`ground.${ground}`)}</h3>}
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {WILD_KINDS.filter((kind) => species.some((one) => one.kind === kind)).map((kind) => (
                    <div key={kind}>
                      <div className="he-label mb-1">{t(`kind.${kind}`)}</div>
                      <ul className="space-y-0.5">
                        {species.filter((one) => one.kind === kind).map((one) => <SpeciesLine key={one.name} one={one} />)}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))}
            <p className="text-xs text-[var(--ink-faint)]">{p('fromLand')}</p>
          </div>
        </Panel>
      )}
      {sets.map((set) => (
        <Panel key={set.realmId} title={p('remedies')} actions={<TruthBadge truth="generated" />}>
          <div className="space-y-2"><Cures world={world} set={set} /><Warning /></div>
        </Panel>
      ))}
    </>
  );
}

const MADE: [string, LifeSlot[]][] = [
  ['poor', ['poor']], ['rich', ['rich']], ['drink', ['drink']], ['dress', ['dress', 'finery']], ['house', ['house', 'since']], ['day', ['day']],
];

function Crop({ language, crop }: { language: Language; crop: string }) {
  return crop === 'None'
    ? translateIn(language, 'nature', 'page.noCrop')
    : capital(translateIn(language, 'nature', `crop.${crop}`));
}

/** On the page of a town: food, clothes, houses and the day, and what is short in the last year. */
export function TownDailyLife({ world, town }: { world: World; town: Settlement }) {
  const { language, t, p } = useWords();
  const life = world.export.features?.nature?.towns?.find((one) => one.id === town.id);
  if (!life) return null;
  const { events } = world.export;
  const made = MADE.map(([label, slots]) => ({
    label, lines: slots.map((slot) => lifeLine(language, life, slot, world.nameOf)).filter((line) => line.length > 0),
  })).filter(({ lines }) => lines.length > 0);
  const lacks = life.lacks ?? [];

  return (
    <Panel title={p('daily')}>
      <dl>
        <Field label={p('crop')}><Crop language={language} crop={life.crop} /></Field>
        <Field label={p('herd')}>{capital(t(`herd.${life.herd}`))}</Field>
        <Field label={p('wealth')}>
          {t(`wealth.grade.${life.wealth}`)}. <Line world={world} parts={lifeLine(language, life, 'wealth', world.nameOf)} />
          <Fact world={world} id={life.whyEvent} />
        </Field>
        <Field label={p('lack', { year: world.export.meta.endYear })}>
          {lacks.length === 0 && <span className="text-[var(--ink-faint)]">{p('enough')}</span>}
          {lacks.map((lack) => (
            <div key={lack.what}>{lackText(language, lack)}{lack.eventId !== undefined && events[lack.eventId] && <Fact world={world} id={lack.eventId} />}</div>
          ))}
        </Field>
      </dl>
      {made.length > 0 && (
        <>
          <div className="mt-4 mb-1"><TruthBadge truth="generated" /></div>
          <dl>
            {made.map(({ label, lines }) => <Field key={label} label={p(label)}><Lines world={world} lines={lines} /></Field>)}
          </dl>
        </>
      )}
    </Panel>
  );
}

/** What the chronicle says about it. */
export function Fact({ world, id }: { world: World; id: number | undefined }) {
  const event = id === undefined ? undefined : world.export.events[id];
  if (!event) return null;
  return (
    <p className="mt-1 border-l-2 border-[var(--rule)] pl-2 text-xs text-[var(--ink-soft)]">
      <span className="tabular-nums">{event.year}</span> · <NarratedEvent world={world} event={event} />
    </p>
  );
}

/** On the page of a realm: what its towns have in common, and the table at its seat. */
export function RealmDailyLife({ world, civ }: { world: World; civ: Civilization }) {
  const { language, t, p } = useWords();
  const towns = useMemo(() => {
    const own = new Set(world.export.settlements.filter((one) => one.civilizationId === civ.id).map((one) => one.id));
    return (world.export.features?.nature?.towns ?? []).filter((one) => own.has(one.id));
  }, [world, civ.id]);
  if (towns.length === 0) return null;
  const shared = realmLife(towns);
  const seat: TownLife = towns.find((one) => one.id === civ.capitalId) ?? towns[0];
  const list = (all: Shared[], word: (name: string) => ReactNode) => all.slice(0, 3).map(({ name, towns: n }) => (
    <div key={name}>{word(name)} <span className="text-[var(--ink-faint)]">{p('share', { n, all: towns.length })}</span></div>
  ));
  const made = (['poor', 'rich', 'dress', 'house'] as const)
    .map((slot) => ({ slot, line: lifeLine(language, seat, slot, world.nameOf) })).filter(({ line }) => line.length > 0);

  return (
    <Panel title={p('realm')}>
      <dl>
        <Field label={p('crop')}>{list(shared.crop, (name) => <Crop language={language} crop={name} />)}</Field>
        <Field label={p('herd')}>{list(shared.herd, (name) => capital(t(`herd.${name}`)))}</Field>
        <Field label={p('wealth')}>{list(shared.wealth, (name) => t(`wealth.grade.${name}`))}</Field>
        <Field label={p('lack', { year: world.export.meta.endYear })}>
          {shared.lack.length > 0 ? list(shared.lack, (name) => t(`lack.${name}`)) : <span className="text-[var(--ink-faint)]">{p('enough')}</span>}
        </Field>
      </dl>
      {made.length > 0 && (
        <>
          <div className="mt-4 mb-1 flex flex-wrap items-center gap-2 text-sm">
            <span><Line world={world} parts={partsOf(p('asIn', { town: '\0' }), seat.id)} /></span>
            <TruthBadge truth="generated" />
          </div>
          <dl>
            {made.map(({ slot, line }) => <Field key={slot} label={p(slot)}><Line world={world} parts={line} /></Field>)}
          </dl>
        </>
      )}
    </Panel>
  );
}

function partsOf(text: string, id: EntityId): LinkedPart[] {
  const [before, after] = text.split('\0');
  return [{ type: 'text', text: before }, { type: 'entity', id }, { type: 'text', text: after }];
}

const plainText = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

/** One species of the list, and the regions it lives in on demand. */
function SpeciesRow({ world, nature, index }: { world: World; nature: ExportNature; index: number }) {
  const { language, t, p } = useWords();
  const [open, setOpen] = useState(false);
  const one = nature.species![index];
  const regions = useMemo(() => regionsOf(nature, index), [nature, index]);
  const said = facts(t, one);
  return (
    <li className="py-1.5 text-sm">
      <span className="font-medium">{capital(speciesName(language, one.name))}</span>
      {said && <span className="text-[var(--ink-soft)]">{' · '}{said}</span>}{' '}
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="text-xs text-[var(--primary)] hover:underline">
        {p(`regions.${regions.length === 1 ? 'one' : 'other'}`, { n: regions.length })}
      </button>
      {open && (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {regions.slice(0, PAGE).map((at) => <EntityLink key={at} world={world} id={world.export.regions[at].id} />)}
          {regions.length > PAGE && <span className="text-[var(--ink-faint)]">{p('less', { n: regions.length - PAGE })}</span>}
        </div>
      )}
    </li>
  );
}

type Part = WildKind | 'Remedies' | null;

/** Every beast, plant and remedy of the world. */
export function NaturePage({ world }: { world: World }) {
  const { language, t, p } = useWords();
  const nature = world.export.features?.nature;
  const [part, setPart] = useState<Part>(null);
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);
  const species = useMemo(() => (nature?.species ?? []).map((one, index) => ({
    index, kind: one.kind, text: plainText(`${speciesName(language, one.name)} ${facts((key) => translateIn(language, 'nature', key), one)}`),
  })), [nature, language]);
  const sets = useMemo(() => (nature?.remedies ?? []).map((set) => ({
    set,
    text: plainText([world.nameOf(set.realmId), ...set.cures.flatMap((one) =>
      remedyLines(language, set, one, world.nameOf).map((line) => plain(line, world.nameOf)))].join(' ')),
  })), [world, nature, language]);
  const wanted = plainText(search.trim());
  const living = part === 'Remedies' ? [] : species.filter((one) => (!part || one.kind === part) && one.text.includes(wanted));
  const cures = part && part !== 'Remedies' ? [] : sets.filter((one) => one.text.includes(wanted));
  const parts: { part: Part; label: string; n: number }[] = [
    { part: null, label: p('all'), n: species.length + sets.length },
    ...WILD_KINDS.map((kind) => ({ part: kind, label: t(`kind.${kind}`), n: species.filter((one) => one.kind === kind).length })),
    { part: 'Remedies', label: p('cures'), n: sets.length },
  ];
  const more = (total: number) => total > shown && (
    <button type="button" className="he-btn-secondary mt-4" onClick={() => setShown(shown + PAGE)}>
      {p('shown', { n: Math.min(PAGE, total - shown) })}
    </button>
  );

  return (
    <div className="space-y-5">
      <PageTitle eyebrow={p('eyebrow')} title={p('title')}
        meta={<span className="text-[var(--ink-soft)]">{p(nature ? 'intro' : 'without')}</span>} />
      {nature && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {parts.filter(({ n }) => n > 0).map((one) => (
              <button key={one.part ?? 'all'} type="button" aria-pressed={part === one.part}
                onClick={() => { setPart(one.part); setShown(PAGE); }}
                className={`rounded border px-2 py-1 text-sm ${part === one.part
                  ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
                  : 'border-[var(--rule)] text-[var(--ink-soft)]'}`}>
                {one.label} ({one.n})
              </button>
            ))}
            <input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setShown(PAGE); }}
              placeholder={p('search')} aria-label={p('search')}
              className="min-w-48 rounded border border-[var(--rule)] bg-transparent px-2 py-1 text-sm" />
          </div>
          {living.length + cures.length === 0 && <p className="text-sm text-[var(--ink-soft)]">{p('none')}</p>}
          {living.length > 0 && (
            <Panel title={`${p('allLiving')} (${living.length})`}
              actions={<span className="text-xs text-[var(--ink-faint)]">{p('fromLand')}</span>}>
              <ul className="divide-y divide-[var(--rule)]">
                {living.slice(0, shown).map(({ index }) => <SpeciesRow key={index} world={world} nature={nature} index={index} />)}
              </ul>
              {more(living.length)}
            </Panel>
          )}
          {cures.length > 0 && (
            <Panel title={`${p('cures')} (${cures.length})`} actions={<TruthBadge truth="generated" />}>
              <Warning />
              <div className="mt-3 space-y-6">
                {cures.slice(0, part === 'Remedies' ? shown : 6).map(({ set }) => (
                  <article key={`${set.realmId}/${set.regions[0]}`}>
                    <h3 className="font-medium"><EntityLink world={world} id={set.realmId} /></h3>
                    <p className="mb-1 flex flex-wrap gap-x-3 text-xs text-[var(--ink-faint)]">
                      {set.regions.slice(0, 6).map((id) => <EntityLink key={id} world={world} id={id} />)}
                      {set.regions.length > 6 && <span>{p('less', { n: set.regions.length - 6 })}</span>}
                    </p>
                    <Cures world={world} set={set} />
                  </article>
                ))}
              </div>
              {part === 'Remedies' ? more(cures.length) : cures.length > 6 && (
                <button type="button" className="he-btn-secondary mt-4" onClick={() => { setPart('Remedies'); setShown(PAGE); }}>
                  {p('shown', { n: cures.length - 6 })}
                </button>
              )}
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
