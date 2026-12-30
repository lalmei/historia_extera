import { comparedBooks, countKinds, recordOf, warOf } from '../annalsCompared';
import { useLanguage } from '../i18n/LanguageProvider';
import { tomePassage } from '../i18n/prose.ts';
import { translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { Artifact, TomeEntry, TomeSection } from '../types';
import { EntityLink, Panel } from './common';
import { NarratedEvent } from './EventList';

const SACKS_SHOWN = 3;

function useWords() {
  const { language } = useLanguage();
  const say = (key: string, values?: Record<string, string | number>) => translateIn(language, 'historiography', `annals.${key}`, values);
  const count = (key: string, n: number) => say(`${key}.${n === 1 ? 'one' : 'other'}`, { n: n.toLocaleString(language) });
  return { language, say, count };
}

/** What annals or a realm chronicle tell, beside the record (#209). It gives no mark: the reader compares. */
export function AnnalsCompared({ world, artifact }: { world: World; artifact: Artifact }) {
  const { language, say, count } = useWords();
  const book = comparedBooks(world).find((one) => one.artifact.id === artifact.id);
  if (!book) return null;
  const subject = artifact.tomeContents!.subjectId;
  const all = [...book.passages.flatMap((passage) => [...passage.told, ...passage.left]), ...book.after];

  return (
    <Panel title={say('title')}>
      <div className="space-y-2 text-sm">
        <p className="text-[var(--ink-soft)]">{say('intro')}</p>
        <ul className="space-y-1">
          <li>{count('told', book.told)}</li>
          <li>{count('left', book.left.length)} <Kinds entries={book.left} /></li>
          <li>{say('last', { year: book.lastYear })} {count('later', book.after.length)} <Kinds entries={book.after} /></li>
        </ul>
      </div>

      {book.passages.map((passage) => (
        <details key={`${passage.year}-${passage.section.heading}`} className="mt-3 border-l border-[var(--line)] pl-3">
          <summary className="cursor-pointer text-sm">
            <span className="font-medium">{say(passage.continuation ? 'continuation' : 'original', { year: passage.year })}</span>
            <span className="text-[var(--ink-faint)]">
              {' · '}{say('years', { from: passage.from, to: passage.year })}
              {' · '}{count('told', passage.told.length)} {count('left', passage.left.length)}
            </span>
          </summary>
          {passage.told.length > 0 && (
            <div className="mt-2 space-y-2">
              <div className="hidden gap-4 text-xs text-[var(--ink-faint)] sm:grid sm:grid-cols-2">
                <span>{say('book')}</span>
                <span>{say('record')}</span>
              </div>
              {passage.told.map((entry, index) => (
                <div key={index} className="grid gap-x-4 gap-y-1 border-t border-[var(--line)] pt-2 text-sm sm:grid-cols-2">
                  <p><span className="text-xs text-[var(--ink-faint)] sm:hidden">{say('book')} · </span><Said world={world} artifact={artifact} section={passage.section} entry={entry} /></p>
                  <div><span className="text-xs text-[var(--ink-faint)] sm:hidden">{say('record')} · </span><Recorded world={world} subject={subject} entry={entry} others={all} /></div>
                </div>
              ))}
            </div>
          )}
          {passage.left.length > 0 && <Entries world={world} subject={subject} title={say('leftHere')} entries={passage.left} others={all} />}
        </details>
      ))}

      {book.after.length > 0 && (
        <details className="mt-3 border-l border-[var(--line)] pl-3">
          <summary className="cursor-pointer text-sm font-medium">{say('afterTitle', { year: book.lastYear })}</summary>
          <Entries world={world} subject={subject} entries={book.after} others={all} />
        </details>
      )}

      {book.fuller.length > 0 && (
        <div className="mt-4 text-sm">
          {say('fuller')}
          <ul className="mt-1 space-y-1">
            {book.fuller.map(({ artifact: other, adds }) => (
              <li key={other.id}>
                <EntityLink world={world} id={other.id} /> · {translateIn(language, 'inline', 'written')} {other.createdYear} · {count('adds', adds)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {book.otherSide.length > 0 && (
        <div className="mt-4 text-sm">
          {say('otherSide')}
          <ul className="mt-1 space-y-1">
            {book.otherSide.map(({ artifact: other, wars }) => (
              <li key={other.id}>
                <EntityLink world={world} id={other.id} />
                {wars.map((id) => <span key={id}> · <EntityLink world={world} id={id} /></span>)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

/** "Wars: 3 · Reigns: 2" */
function Kinds({ entries }: { entries: TomeEntry[] }) {
  const { say } = useWords();
  if (!entries.length) return null;
  return (
    <span className="text-[var(--ink-faint)]">
      {countKinds(entries).map(([kind, n]) => say('kind', { kind: say(`kinds.${kind}`), n })).join(' · ')}
    </span>
  );
}

function Entries({ world, subject, title, entries, others }: { world: World; subject: string; title?: string; entries: TomeEntry[]; others: TomeEntry[] }) {
  return (
    <div className="mt-3 text-sm">
      {title && <p className="text-xs text-[var(--ink-faint)]">{title}</p>}
      <ul className="mt-1 space-y-1">
        {entries.map((entry, index) => <li key={index}><Recorded world={world} subject={subject} entry={entry} others={others} /></li>)}
      </ul>
    </div>
  );
}

/** The words of the book for one entry, with the year it gives. */
function Said({ world, artifact, section, entry }: { world: World; artifact: Artifact; section: TomeSection; entry: TomeEntry }) {
  const { language } = useWords();
  const { year, from, length } = entry.told!;
  return <><Year year={year} />{tomePassage(world, language, artifact, { ...section, text: section.text.slice(from, from + length) })}</>;
}

function Recorded({ world, subject, entry, others }: { world: World; subject: string; entry: TomeEntry; others: TomeEntry[] }) {
  const { language, say, count } = useWords();
  const n = (value: number) => value.toLocaleString(language);
  const fought = warOf(world, entry);
  const events = recordOf(world, subject, entry, others);
  if (fought) {
    const { war, winner } = fought;
    return (
      <div>
        <Year year={entry.year} />
        <EntityLink world={world} id={war.id} />{' '}
        {war.endYear === undefined ? say('warOpen', { from: war.startYear }) : say('warYears', { from: war.startYear, to: war.endYear })}{' '}
        {say('warBy')}<EntityLink world={world} id={war.aggressorId} />.{' '}
        {war.endYear !== undefined && (winner
          ? <>{say('warWon')}<EntityLink world={world} id={winner} />.</>
          : say('warDrawn'))}{' '}
        {say('warDead')}<EntityLink world={world} id={war.aggressorId} /> {n(war.attackerLosses)}, <EntityLink world={world} id={war.defenderId} /> {n(war.defenderLosses)}.
        {events.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-[var(--ink-soft)]">
            {events.slice(0, SACKS_SHOWN).map((event) => <li key={event.id}><Year year={event.year} /><NarratedEvent world={world} event={event} /></li>)}
            {events.length > SACKS_SHOWN && <li>{count('moreSacks', events.length - SACKS_SHOWN)}</li>}
          </ul>
        )}
      </div>
    );
  }
  if (entry.kind === 'Famine' || (entry.kind === 'Plague' && entry.towns)) {
    return (
      <span>
        <Year year={entry.year} />
        {say(entry.until ? `toll.${entry.kind}Long` : `toll.${entry.kind}`, { until: entry.until ?? entry.year })}{' '}
        {count('towns', entry.towns ?? 1)} {entry.dead ? count('dead', entry.dead) : null}
      </span>
    );
  }
  if (events.length) return <>{events.map((event) => <span key={event.id} className="block"><Year year={event.year} /><NarratedEvent world={world} event={event} /></span>)}</>;
  return (
    <span>
      <Year year={entry.year} />{say(`kinds.${entry.kind}`)} · <EntityLink world={world} id={entry.aboutId} />{entry.dead ? <> · {count('dead', entry.dead)}</> : null}
    </span>
  );
}

const Year = ({ year }: { year: number }) => <span className="mr-2 tabular-nums text-[var(--ink-faint)]">{year}</span>;
