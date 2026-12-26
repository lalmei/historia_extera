import { useMemo, useState, type ReactNode } from 'react';
import { Badge, EntityLink, PageTitle, Panel } from '../components/common';
import { NarratedEvent } from '../components/EventList';
import { conflictLine, conflictsAbout, conflictsOf, leversOf, mayOf, truceLine, type Conflict } from '../conflicts.ts';
import { emptied } from '../ending.ts';
import { plainLine, type TaleWorld } from '../features/legends.ts';
import {
  aimLine, clueLine, endLine, groupName, groupsAt, HIDDEN_GROUP_KINDS, leadLine, secretLine, trailsAt,
  type ExportSecrets, type HiddenGroup, type HiddenGroupKind, type Secret, type SecretKind,
} from '../features/secrets.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn, type Language, type LinkedPart } from '../i18n/translations.ts';
import { href } from '../router';
import { figureOf, type World } from '../store';
import type { EntityId, Settlement } from '../types';

type Part = 'trails' | 'groups' | 'conflicts';
const PARTS: Part[] = ['trails', 'groups', 'conflicts'];
const PAGE = 20;

const trailPath = (index: number) => href(`/secrets?part=trails&one=${index}`);
const groupPath = (index: number) => href(`/secrets?part=groups&one=${index}`);

function useWords() {
  const { language } = useLanguage();
  const say = (key: string, values?: Record<string, string | number>) => translateIn(language, 'secrets', key, values);
  return { language, say, colon: language === 'fr' ? '\u00a0:' : ':', t: (key: string, values?: Record<string, string | number>) => say(`page.${key}`, values) };
}

const tellers = (world: World): TaleWorld => ({
  nameOf: world.nameOf,
  sexOf: (id) => figureOf(world, id)?.sex,
  isEmpty: (town) => emptied(world, world.byId.get(town) as Settlement | undefined),
});

function Line({ world, parts }: { world: World; parts: LinkedPart[] }) {
  return parts.map((part, index) => (part.type === 'text'
    ? <span key={index}>{part.text}</span>
    : <EntityLink key={index} world={world} id={part.id} />));
}

function Facts({ world, ids, title, none }: { world: World; ids: number[] | undefined; title: string; none: string }) {
  const facts = (ids ?? []).flatMap((id) => world.export.events[id] ?? []);
  return (
    <div className="border-l-2 border-[var(--rule)] pl-3 text-sm text-[var(--ink-soft)]">
      <span className="text-xs text-[var(--ink-faint)]">{title}</span>
      {facts.length === 0 && <p>{none}</p>}
      {facts.map((event) => (
        <p key={event.id}><span className="tabular-nums">{event.year}</span> · <NarratedEvent world={world} event={event} /></p>
      ))}
    </div>
  );
}

/** Somebody, and whether they can still be asked. */
function Somebody({ world, id }: { world: World; id: EntityId }) {
  const { t } = useWords();
  const figure = figureOf(world, id);
  const died = figure?.deathYear;
  return (
    <>
      <EntityLink world={world} id={id} />{' '}
      <span className="text-xs text-[var(--ink-faint)]">
        ({died === undefined ? t('alive') : t(figure?.sex === 'Female' ? 'deadF' : 'dead', { year: died })})
      </span>
    </>
  );
}

/** What the reader has not asked for yet is not on the page at all, so that no search of the browser finds it. */
function Covered({ label, children }: { label: string; children: () => ReactNode }) {
  const { t } = useWords();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <button type="button" className="he-btn-secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t('hide') : label}
      </button>
      {open && <div className="space-y-2 rounded border border-[var(--rule)] p-3 text-sm">{children()}</div>}
    </div>
  );
}

function Known({ by, recorded }: { by: ReturnType<typeof useWords>['t']; recorded: boolean | undefined }) {
  return (
    <span title={by(recorded ? 'recordedHint' : 'imaginedHint')}>
      <Badge tone={recorded ? 'accent' : 'muted'}>{by(recorded ? 'recorded' : 'imagined')}</Badge>
    </span>
  );
}

const label = 'text-xs text-[var(--ink-faint)]';

/** One secret: what is known, what is said, the trail, and the truth for whoever asks. */
function Trail({ world, made, secret }: { world: World; made: ExportSecrets; secret: Secret }) {
  const { language, say, t } = useWords();
  const known = tellers(world);
  const lead = (from: number) => leadLine(language, known, made, secret, from);
  const last = lead(secret.clues.length - 1);

  return (
    <article className="space-y-3">
      <header className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-lg font-medium"><Line world={world} parts={secretLine(language, known, made, secret, 'title')} /></h3>
        <Badge tone="accent">{say(`kind.${secret.kind}`)}</Badge>
        <span className="text-xs tabular-nums text-[var(--ink-faint)]">{secret.year}</span>
      </header>
      <Facts world={world} ids={secret.eventIds} title={t('fact')} none={t('noFact')} />
      <p className="max-w-prose">
        <span className={label}>{t('said')}</span><br />
        <Line world={world} parts={secretLine(language, known, made, secret, 'cover')} />
      </p>
      <div>
        <span className={label}>{t('trail')}</span>
        <ol className="mt-1 max-w-prose list-decimal space-y-1.5 pl-5">
          {secret.clues.map((clue, index) => {
            const next = index < secret.clues.length - 1 ? lead(index) : null;
            return (
              <li key={index}>
                <Line world={world} parts={clueLine(language, known, made, secret, clue)} />
                {next && <span className="italic text-[var(--ink-soft)]">{' '}<Line world={world} parts={next} /></span>}
              </li>
            );
          })}
        </ol>
        {last && secret.next !== undefined && (
          <p className="mt-1.5 max-w-prose italic text-[var(--ink-soft)]">
            <Line world={world} parts={last} />{' '}
            <a href={trailPath(secret.next)} className="not-italic text-[var(--primary)] hover:underline">{t('clueOf')}</a>
          </p>
        )}
      </div>
      <Covered label={t('reveal')}>{() => <Truth world={world} made={made} secret={secret} />}</Covered>
    </article>
  );
}

function Truth({ world, made, secret }: { world: World; made: ExportSecrets; secret: Secret }) {
  const { language, t, colon } = useWords();
  const known = tellers(world);
  const group = secret.group === undefined ? undefined : made.groups?.[secret.group];
  const others = (secret.knows ?? []).filter((id) => id !== secret.liarId);
  return (
    <>
      <p className="max-w-prose text-base leading-relaxed">
        <Line world={world} parts={secretLine(language, known, made, secret, 'truth')} />
      </p>
      <Known by={t} recorded={secret.recorded} />
      <p>
        <span className={label}>{t('knows')}{colon} </span>
        {others.length === 0 && t('nobody')}
        {others.map((id, index) => <span key={id}>{index > 0 && ', '}<Somebody world={world} id={id} /></span>)}
      </p>
      <p><span className={label}>{t('lies')}{colon} </span><Somebody world={world} id={secret.liarId} /></p>
      {group && (
        <p>
          <a href={groupPath(secret.group!)} className="text-[var(--primary)] hover:underline">
            {t('behind', { group: groupName(language, group) })}
          </a>
        </p>
      )}
    </>
  );
}

function capitalised(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

function Group({ world, group }: { world: World; group: HiddenGroup }) {
  const { language, say, t, colon } = useWords();
  const known = tellers(world);
  const [before, after] = t('home', { year: group.year }).split('{place}');
  return (
    <article className="space-y-2">
      <header className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-lg font-medium">{capitalised(groupName(language, group))}</h3>
        <Badge tone="accent">{say(`groupKind.${group.kind}`)}</Badge>
        {group.endedYear === undefined && <Badge>{t('still')}</Badge>}
      </header>
      <p>
        {before}<EntityLink world={world} id={group.townId} />{after}{' '}
        <Line world={world} parts={endLine(language, known, group)} />
      </p>
      <p><span className={label}>{t('sign')}{colon} </span>{say(`sign.${group.key}`)}</p>
      <Covered label={t('openGroup')}>
        {() => (
          <>
            <p><span className={label}>{t('aim')}{colon} </span><Line world={world} parts={aimLine(language, known, group)} /></p>
            <Known by={t} recorded={group.acted} />
            {(group.members ?? []).length > 0 && (
              <div>
                <span className={label}>{t('members')}</span>
                <ul>
                  {group.members!.map((one) => (
                    <li key={one.figureId}>
                      <Somebody world={world} id={one.figureId} />, {say(`role.${one.role}`)}, {t('since', { year: one.year })}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Facts world={world} ids={group.eventIds} title={t('deeds')} none={t('noFact')} />
          </>
        )}
      </Covered>
    </article>
  );
}

function Open({ world, conflict }: { world: World; conflict: Conflict }) {
  const { language, t } = useWords();
  const line = (slot: Parameters<typeof conflictLine>[3]) => <Line world={world} parts={conflictLine(language, world, conflict, slot)} />;
  const truce = truceLine(language, conflict);
  return (
    <article className="space-y-2">
      <h3 className="text-lg font-medium">{line('title')}</h3>
      <p className="max-w-prose">{line('why')}{truce && ` ${truce}`}</p>
      <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
        {(['a', 'b'] as const).map((side) => (
          <div key={side}>
            <p>{line(side)}</p>
            <span className={label}>{t('who')}</span>
            <ul className="list-disc pl-5 text-sm text-[var(--ink-soft)]">
              {leversOf(language, world, conflict, side).map((parts, index) => <li key={index}><Line world={world} parts={parts} /></li>)}
            </ul>
          </div>
        ))}
      </div>
      <div className="max-w-prose text-sm">
        <span className={label}>{t('may')}</span>
        <ul className="list-disc pl-5">
          {mayOf(conflict).map((slot) => <li key={slot}>{line(slot)}</li>)}
        </ul>
      </div>
      <Facts world={world} ids={conflict.eventIds} title={t('fact')} none={t('noFact')} />
    </article>
  );
}

function Paged({ items, first }: { items: ReactNode[]; first: number }) {
  const { t } = useWords();
  const [shown, setShown] = useState(first);
  const left = items.length - shown;
  return (
    <>
      <div className="space-y-8">{items.slice(0, shown)}</div>
      {left > 0 && (
        <button type="button" className="he-btn-secondary mt-4" onClick={() => setShown(shown + PAGE)}>
          {t('more', { n: Math.min(left, PAGE) })}
        </button>
      )}
    </>
  );
}

interface Entry { kind: string; text: string; view: () => ReactNode }

/** What the search looks through. The truth is not in it, or a name would give it away. */
function entriesOf(world: World, made: ExportSecrets, part: Part, language: Language): Entry[] {
  const known = tellers(world);
  const text = (lines: LinkedPart[][], ...more: string[]) =>
    [...lines.map((line) => plainLine(line, known)), ...more].join(' ').toLocaleLowerCase();

  switch (part) {
    case 'trails':
      return (made.all ?? []).map((secret, index) => ({
        kind: secret.kind,
        text: text([
          secretLine(language, known, made, secret, 'title'), secretLine(language, known, made, secret, 'cover'),
          ...secret.clues.map((clue) => clueLine(language, known, made, secret, clue)),
        ], String(secret.year)),
        view: () => <Trail key={index} world={world} made={made} secret={secret} />,
      }));
    case 'groups':
      return (made.groups ?? []).map((group, index) => ({
        kind: group.kind,
        text: text([], groupName(language, group), world.nameOf(group.townId), translateIn(language, 'secrets', `sign.${group.key}`)),
        view: () => <Group key={index} world={world} group={group} />,
      }));
    case 'conflicts':
      return conflictsOf(world).map((conflict, index) => ({
        kind: conflict.kind,
        text: text((['title', 'a', 'b', 'why'] as const).map((slot) => conflictLine(language, world, conflict, slot))),
        view: () => <Open key={index} world={world} conflict={conflict} />,
      }));
  }
}

/** The hidden groups of the world, its secrets with their trails, and what its last year leaves open. */
export function SecretsPage({ world, params }: { world: World; params: URLSearchParams }) {
  const { language, say, t } = useWords();
  const made = world.export.features?.secrets;
  const which = params.get('one');
  const one = which === null ? undefined : Number(which);
  const part = PARTS.find((name) => name === params.get('part')) ?? 'trails';

  const [kind, setKind] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const all = useMemo(() => (made ? entriesOf(world, made, part, language) : []), [world, made, part, language]);
  const wanted = search.trim().toLocaleLowerCase();
  const kinds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of all) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
    return counts;
  }, [all]);
  const picked = kind && kinds.has(kind) ? kind : null;
  const found = one !== undefined
    ? all.slice(one, one + 1)
    : all.filter((entry) => (!picked || entry.kind === picked) && entry.text.includes(wanted));
  const { endYear } = world.export.meta;

  return (
    <div className="space-y-5">
      <PageTitle eyebrow={t('badge')} title={t('title')}
        meta={<span className="text-[var(--ink-soft)]">{t(made ? 'intro' : 'without', { year: endYear })}</span>} />
      {made && (
        <>
          <nav className="flex flex-wrap gap-4 border-b border-[var(--rule)]">
            {PARTS.map((name) => (
              <a key={name} href={href(`/secrets?part=${name}`)} aria-current={part === name ? 'page' : undefined}
                className={`border-b-2 pb-2 ${part === name
                  ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-transparent text-[var(--ink-soft)]'}`}>
                {t(name)}
              </a>
            ))}
          </nav>
          <p className="text-sm text-[var(--ink-soft)]">{t(`${part}Intro`, { year: endYear })}</p>
          {one !== undefined ? (
            <a href={href(`/secrets?part=${part}`)} className="text-sm text-[var(--primary)] hover:underline">{t('all')} ({all.length})</a>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {part !== 'conflicts' && [null, ...kindsOf(part, kinds)].map((name) => (
                <button key={name ?? 'all'} type="button" aria-pressed={picked === name} onClick={() => setKind(name)}
                  className={`rounded border px-2 py-1 text-sm ${picked === name
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--primary)]'
                    : 'border-[var(--rule)] text-[var(--ink-soft)]'}`}>
                  {name ? say(`${part === 'groups' ? 'groupKind' : 'kind'}.${name}`) : t('all')} ({name ? kinds.get(name) : all.length})
                </button>
              ))}
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('search')}
                aria-label={t('search')} className="min-w-48 rounded border border-[var(--rule)] bg-transparent px-2 py-1 text-sm" />
            </div>
          )}
          {found.length > 0
            ? <Paged key={`${part}/${which}/${picked}/${wanted}`} items={found.map((entry) => entry.view())} first={PAGE} />
            : <p className="text-sm text-[var(--ink-soft)]">{t('none')}</p>}
        </>
      )}
    </div>
  );
}

function kindsOf(part: Part, counts: Map<string, number>): (HiddenGroupKind | SecretKind)[] {
  const names = part === 'groups' ? HIDDEN_GROUP_KINDS : [...counts.keys()].sort() as SecretKind[];
  return names.filter((name) => counts.has(name));
}

/**
 * On the page of a person, a place or a thing: the clues it holds, the groups that hid there and what is still open.
 *
 * It never says that somebody belonged to a group or did a deed, which is for the reader to ask on the trail itself.
 */
export function SecretsHere({ world, id, until }: { world: World; id: EntityId; until?: number }) {
  const made = world.export.features?.secrets;
  return made ? <Here key={id} world={world} made={made} id={id} until={until} /> : null;
}

function Here({ world, made, id, until = Infinity }: { world: World; made: ExportSecrets; id: EntityId; until?: number }) {
  const { language, say, t } = useWords();
  const known = tellers(world);
  const trails = trailsAt(made, id).filter(({ secret }) => secret.year <= until).sort((one, other) => Number(!one.clue) - Number(!other.clue));
  const groups = groupsAt(made, id);
  const open = until < world.export.meta.endYear ? [] : conflictsAbout(world, id);
  const all = <a href={href('/secrets')} className="text-xs text-[var(--primary)] hover:underline">{t('title')}</a>;

  return (
    <>
      {trails.length > 0 && (
        <Panel title={`${t(trails[0].clue ? 'clueHere' : 'trails')} (${trails.length})`} actions={all}>
          <Paged first={3} items={trails.map(({ secret, index, clue }) => (
            <div key={index} className="space-y-1 text-sm">
              <p className="font-medium">
                <Line world={world} parts={secretLine(language, known, made, secret, 'title')} />{' '}
                <span className="font-normal tabular-nums text-[var(--ink-faint)]">{secret.year}</span>
              </p>
              {clue && <p><Line world={world} parts={clueLine(language, known, made, secret, clue)} /></p>}
              <a href={trailPath(index)} className="text-[var(--primary)] hover:underline">{t('clueOf')}</a>
            </div>
          ))} />
        </Panel>
      )}
      {groups.length > 0 && (
        <Panel title={t('groupsAt', { place: world.nameOf(id) })} actions={all}>
          <ul className="space-y-1 text-sm">
            {groups.map((group) => (
              <li key={group.key}>
                <a href={groupPath(made.groups!.indexOf(group))} className="text-[var(--primary)] hover:underline">
                  {capitalised(groupName(language, group))}
                </a>{' '}
                <span className="text-[var(--ink-faint)]">
                  {say(`groupKind.${group.kind}`)}, {group.year}–{group.endedYear}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {open.length > 0 && (
        <Panel title={`${t('openAbout')} (${open.length})`} actions={all}>
          <Paged first={2} items={open.map((conflict, index) => <Open key={index} world={world} conflict={conflict} />)} />
        </Panel>
      )}
    </>
  );
}
