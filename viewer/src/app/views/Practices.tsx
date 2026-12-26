import type { ReactNode } from 'react';
import { EntityLink, NotInThisExport, Panel } from '../components/common';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn, type LinkedPart } from '../i18n/translations.ts';
import {
  byCraftName,
  craftName,
  PRACTICES_SINCE,
  readPractices,
  silenceOf,
  spanLabel,
  tenureParts,
  townPracticeLines,
} from '../practices';
import type { World } from '../store';
import type { Civilization, Craft, Settlement, TomeTeaching } from '../types';

/** The learned crafts one town knew, one line for each time it learned one. */
export function TownPractices({ world, settlement }: { world: World; settlement: Settlement }) {
  const { language } = useLanguage();
  const lines = townPracticeLines(settlement, language);

  return (
    <Panel title={translateIn(language, 'practices', 'townTitle')}>
      <PracticeSilence world={world} known={lines.length} none="townNone" />
      {lines.length > 0 && (
        <>
          <ol className="divide-y divide-[var(--rule)] text-sm">
            {lines.map((line, index) => (
              <li key={index} className="py-2">
                <p className="font-medium">{line.title}</p>
                <p className="text-[var(--ink-soft)]">
                  <Linked world={world} parts={line.parts} />
                </p>
              </li>
            ))}
          </ol>
          <KnowingIsNotMaking />
        </>
      )}
    </Panel>
  );
}

/** What a realm's towns knew while they were its towns. The realm itself holds nothing. */
export function RealmPractices({ world, civ }: { world: World; civ: Civilization }) {
  const { language } = useLanguage();
  const known = byCraftName(readPractices(world).byRealm.get(civ.id) ?? [], language);

  return (
    <Panel title={translateIn(language, 'practices', 'realmTitle')}>
      <PracticeSilence world={world} known={known.length} none="realmNone" />
      {known.length > 0 && (
        <>
          <ul className="divide-y divide-[var(--rule)] text-sm">
            {known.map(({ craft, spans, tenures }) => (
              <li key={craft} className="py-2">
                <p className="font-medium">
                  {craftName(craft, language)},{' '}
                  {spans.map((span) => spanLabel(span, language)).join(', ')}
                </p>
                <ShortList
                  items={tenures.map((tenure, index) => (
                    <Linked key={index} world={world} parts={tenureParts(tenure, language)} />
                  ))}
                  shown={5}
                />
              </li>
            ))}
          </ul>
          <KnowingIsNotMaking />
        </>
      )}
    </Panel>
  );
}

/** The Practice cell of the Knowledge overview: each craft, its years, and who knew it. */
export function PracticeCell({ world }: { world: World }) {
  const { language } = useLanguage();

  return (
    <ul className="space-y-3">
      {byCraftName(readPractices(world).crafts, language).map(({ craft, span, settlementIds }) => (
        <li key={craft}>
          <p>
            {craftName(craft, language)}
            <span className="text-[var(--ink-faint)]">, {spanLabel(span, language)}</span>
          </p>
          <ShortList
            items={settlementIds.map((id) => (
              <EntityLink key={id} world={world} id={id} />
            ))}
            shown={4}
          />
          <CraftManuals world={world} craft={craft} />
        </li>
      ))}
    </ul>
  );
}

/** What a manual teaches and what stands behind it. No verdict: a practice is not a proposition. */
export function ManualTeaching({ world, teaches }: { world: World; teaches: TomeTeaching }) {
  const { language } = useLanguage();
  const about = teaches.craft ? 'craft' : teaches.grounds[0]?.startsWith('bat') ? 'sieges' : 'roads';

  return (
    <>
      <p>
        {teaches.craft
          ? craftName(teaches.craft, language)
          : translateIn(language, 'practices', `manual.${about}`)}
      </p>
      <p className="mt-2 text-sm text-[var(--ink-faint)]">
        {translateIn(language, 'practices', 'manual.restsOn')}
      </p>
      <ShortList
        items={teaches.grounds.map((id) => (
          <EntityLink key={id} world={world} id={id} />
        ))}
        shown={8}
      />
    </>
  );
}

/** The manuals written on a craft, oldest first, under that craft in the Knowledge overview. */
function CraftManuals({ world, craft }: { world: World; craft: Craft }) {
  const { language } = useLanguage();
  const books = world.export.artifacts.filter((work) => work.tomeContents?.teaches?.craft === craft);
  if (books.length === 0) return null;

  return (
    <div className="mt-1 text-sm">
      <span className="text-[var(--ink-faint)]">{translateIn(language, 'practices', 'manual.written')} </span>
      <ShortList items={books.map((book) => <EntityLink key={book.id} world={world} id={book.id} />)} shown={4} />
    </div>
  );
}

/** The first few of a list that can run to hundreds of towns, and the rest on request. */
function ShortList({ items, shown }: { items: ReactNode[]; shown: number }) {
  const { language } = useLanguage();
  const list = (part: ReactNode[]) => (
    <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-[var(--ink-soft)]">
      {part.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );

  return (
    <>
      {list(items.slice(0, shown))}
      {items.length > shown && (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer text-[var(--accent)]">
            {translateIn(language, 'practices', 'otherTowns', { count: items.length - shown })}
          </summary>
          <div className="mt-1">{list(items.slice(shown))}</div>
        </details>
      )}
    </>
  );
}

/** "None known" is about the history, "not in this file" is about the file. */
export function PracticeSilence({ world, known, none }: { world: World; known: number; none: string }) {
  const { language } = useLanguage();
  const silence = silenceOf(readPractices(world), known);
  if (!silence) return null;

  return silence === 'NotInThisFile' ? (
    <NotInThisExport what="Learned crafts" since={PRACTICES_SINCE} version={world.schema.version} />
  ) : (
    <p className="text-sm text-[var(--ink-faint)]">{translateIn(language, 'practices', none)}</p>
  );
}

function KnowingIsNotMaking() {
  const { language } = useLanguage();
  return (
    <p className="mt-3 text-xs leading-relaxed text-[var(--ink-faint)]">
      {translateIn(language, 'practices', 'knowingIsNotMaking')}
    </p>
  );
}

function Linked({ world, parts }: { world: World; parts: LinkedPart[] }) {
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
