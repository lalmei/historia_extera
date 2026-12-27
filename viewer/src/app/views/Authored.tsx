import { useMemo, useState } from 'react';
import { EntityColumns } from '../components/EntityColumns';
import { EventList } from '../components/EventList';
import { AdoptionPanel } from '../components/Adoption';
import { AncestorsOf, BeforeTheHistory } from '../components/Ancestry';
import { FirstPeoples } from '../components/FirstPeoples';
import { LastDay } from '../components/LastDay';
import { OriginBadge } from '../components/OriginBadge';
import { SheetLinks } from './TensionSheet';
import { Badge, EntityLink, PageTitle, Panel, Stat } from '../components/common';
import { usePageText } from '../i18n/pageText';
import { frenchName } from '../i18n/french.ts';
import {
  factsByEra, instructionsOf, isInEra, ORIGIN_HINTS, ORIGINS, outcomeText, peopleById,
  warsOfInstruction,
} from '../origins';
import { href, yearHref } from '../router';
import type { World } from '../store';
import {
  OUTCOME_LABELS, type Authored, type AuthoredEra, type AuthoredFact, type AuthoredPeople,
  type Instruction,
} from '../types';
import { SummaryLink } from './SummarySheet';

const VERDICTS: Readonly<Record<AuthoredFact['verdict'], { label: string; hint: string }>> = {
  Kept: { label: 'Held [fact]', hint: 'It happened in the simulation, or what it forbids did not' },
  Shown: { label: 'Told', hint: 'Told in the author’s words, with no effect on the simulation' },
  OutsideTheRun: { label: 'Before the run', hint: 'Older than the first simulated year' },
  Contradicted: { label: 'Contradicted', hint: 'The simulated world says otherwise' },
};

const LINK = 'text-[var(--primary)] underline underline-offset-2 hover:text-[var(--accent)]';

/** Everything the author wrote and asked for, people by people. */
export function AuthoredOverview({ world, authored }: { world: World; authored: Authored }) {
  const t = usePageText();
  const facts = authored.peoples.flatMap((people) => people.facts);
  const contradicted = facts.filter((fact) => fact.verdict === 'Contradicted').length;
  const carried = authored.schedule.filter((asked) => asked.done).length;

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={t('Written history')}
        title={authored.name ?? t('Written history')}
        meta={<a href={href('/sheets')} className={LINK}>{t('Edit the peoples')}</a>}
      />
      <LastDay world={world} />
      <Panel title="What is what">
        <ul className="space-y-2 text-sm">
          {ORIGINS.map((origin) => (
            <li key={origin} className="flex flex-wrap items-baseline gap-2">
              <OriginBadge origin={origin} />
              <span>{t(ORIGIN_HINTS[origin])}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Peoples" value={t.num(authored.peoples.length)} />
        <Stat label="Facts" value={t.num(facts.length)} />
        <Stat label="Facts contradicted" value={t.num(contradicted)} hint="The simulated world says otherwise" />
        <Stat label="Instructions carried out" value={`${t.num(carried)} / ${t.num(authored.schedule.length)}`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {authored.peoples.map((people) => (
          <Panel key={people.id}>
            <h2 className="text-lg">
              <a href={href(`/authored/${encodeURIComponent(people.id)}`)} className={LINK}>{people.name}</a>
              {people.provisional && <span className="ml-2"><Provisional /></span>}
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-faint)]">
              {t.count(people.eras.length, '{n} era', '{n} eras')} · {t.count(people.facts.length, '{n} fact', '{n} facts')}
              {' · '}
              {people.civilizationId
                ? <EntityLink world={world} id={people.civilizationId} />
                : t('No realm in this world')}
            </p>
            {people.eras.length > 0 && (
              <ol className="mt-3 space-y-1 text-sm">
                {people.eras.map((era) => (
                  <li key={era.id} className="flex gap-3">
                    <Years from={era.fromYear} to={era.toYear} />
                    <span>{era.title}</span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        ))}
      </div>
      <BeforeTheHistory world={world} />
      <FirstPeoples world={world} />
      <SheetLinks world={world} />
      <AdoptionPanel world={world} />
      <Panel title="Schedule" actions={<a href={href('/schedule')} className={LINK}>{t('Edit the schedule')}</a>}>
        <Schedule world={world} schedule={[...authored.schedule].sort((a, b) => a.fromYear - b.fromYear)} />
      </Panel>
    </div>
  );
}

/** One people: its eras, the facts of each, what was scheduled, and the chronicle of its realm. */
export function AuthoredPeoplePage({
  world, authored, people,
}: { world: World; authored: Authored; people: AuthoredPeople }) {
  const t = usePageText();
  const [chosen, setChosen] = useState<string>();
  const era = people.eras.find((one) => one.id === chosen);
  const sections = useMemo(() => factsByEra(people), [people]);
  const events = useMemo(() => {
    const all = people.civilizationId ? world.eventsFor(people.civilizationId) : [];
    return era ? all.filter((event) => isInEra(people.eras, era, event.year)) : all;
  }, [world, people, era]);
  const { startYear } = world.export.meta;

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={t('Written history')}
        title={people.name}
        meta={
          <>
            {people.provisional && <Provisional />}
            {people.civilizationId && (
              <span>
                <span className="text-[var(--ink-faint)]">{t('Realm')}</span>{' '}
                <EntityLink world={world} id={people.civilizationId} />
              </span>
            )}
            {people.cultureId && (
              <span>
                <span className="text-[var(--ink-faint)]">{t('Culture')}</span>{' '}
                <EntityLink world={world} id={people.cultureId} />
              </span>
            )}
            <SummaryLink id={people.civilizationId} />
            <a href={href('/authored')} className={LINK}>{t('All written peoples')}</a>
          </>
        }
      />
      <EntityColumns
        aside={
          <Panel title="Chronicle of its realm">
            {people.eras.length > 0 && (
              <label className="mb-3 flex flex-wrap items-baseline gap-2 text-sm">
                <span className="text-[var(--ink-faint)]">{t('Era')}</span>
                <select
                  value={era?.id ?? ''}
                  onChange={(event) => setChosen(event.target.value || undefined)}
                  className="rounded border border-[var(--rule)] bg-[var(--input)] px-1.5 py-1"
                >
                  <option value="">{t('Every era')}</option>
                  {people.eras.map((one) => <option key={one.id} value={one.id}>{one.title}</option>)}
                </select>
              </label>
            )}
            <EventList
              key={era?.id ?? ''}
              world={world}
              events={events}
              separateRegister
              emptyMessage={t(era && era.toYear <= startYear
                ? 'This era is older than the first simulated year. It is told, not simulated.'
                : 'No event is recorded here.')}
            />
          </Panel>
        }
      >
        {sections.map((section) => (
          <EraPanel key={section.era?.id ?? ''} world={world} {...section} />
        ))}
        <AncestorsOf world={world} people={people} />
        <SheetLinks world={world} only={people} />
        <Panel title="Schedule">
          <Schedule world={world} schedule={instructionsOf(authored, people.id)} />
        </Panel>
      </EntityColumns>
    </div>
  );
}

function EraPanel({ world, era, facts }: { world: World; era?: AuthoredEra; facts: AuthoredFact[] }) {
  const t = usePageText();
  const { startYear, endYear } = world.export.meta;
  return (
    <section className="rounded-lg border border-[var(--rule)] bg-[var(--panel)] p-4">
      <h2 className="he-label">{era ? era.title : t('Throughout')}</h2>
      {era && (
        <p className="mt-1 flex flex-wrap items-baseline gap-3 text-sm text-[var(--ink-faint)]">
          <Years from={era.fromYear} to={era.toYear} />
          {era.invent === 'Minor' && (
            <span title={t('The engine adds no war of its own in this era')}>
              <Badge tone="muted">{t('Small additions only')}</Badge>
            </span>
          )}
          {era.toYear > startYear && era.fromYear <= endYear && (
            <a href={yearHref('map', Math.max(era.fromYear, startYear))} className={LINK}>{t('See on the map')}</a>
          )}
        </p>
      )}
      {facts.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--ink-faint)]">{t('No fact is written for this era.')}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {facts.map((fact) => <Fact key={fact.id} world={world} fact={fact} />)}
        </ul>
      )}
    </section>
  );
}

function Fact({ world, fact }: { world: World; fact: AuthoredFact }) {
  const t = usePageText();
  const other = peopleById(world, fact.with);
  const verdict = VERDICTS[fact.verdict];
  return (
    <li className="border-t border-[var(--rule)] pt-3 text-sm first:border-0 first:pt-0">
      <div className="flex flex-wrap items-baseline gap-2">
        {fact.fromYear !== undefined && <Years from={fact.fromYear} to={fact.toYear ?? fact.fromYear} />}
        <span className="text-[var(--ink-faint)]">{t(`fact:${fact.kind}`)}</span>
        {fact.about ? <EntityLink world={world} id={fact.about} /> : fact.name}
        {fact.about && fact.name && world.nameOf(fact.about) !== fact.name && <span>({fact.name})</span>}
        {fact.what.length > 0 && <span>{fact.what.map((what) => t(`never:${what}`)).join(', ')}</span>}
        {fact.with && <span>{t('with {name}', { name: other?.name ?? fact.with })}</span>}
        <span title={t(verdict.hint)}>
          <Badge tone={fact.verdict === 'Kept' || fact.verdict === 'Contradicted' ? 'accent' : 'muted'}>
            {t(verdict.label)}
          </Badge>
        </span>
        {fact.adopted && (
          <span title={t('Taken over from an earlier world')}><Badge tone="muted">{t('Adopted')}</Badge></span>
        )}
      </div>
      {fact.text && <p className="mt-1 leading-relaxed">{fact.text}</p>}
    </li>
  );
}

function Schedule({ world, schedule }: { world: World; schedule: Instruction[] }) {
  const t = usePageText();
  if (schedule.length === 0) {
    return <p className="text-sm text-[var(--ink-faint)]">{t('Nothing was scheduled.')}</p>;
  }

  const name = (id: string | undefined) => peopleById(world, id)?.name ?? id ?? '';
  return (
    <ul className="space-y-3">
      {schedule.map((asked) => {
        const outcome = outcomeText(t.language, asked.outcome, t.language === 'fr' ? frenchName : undefined);
        const wars = warsOfInstruction(world, asked);
        return (
          <li key={asked.id} className="border-t border-[var(--rule)] pt-3 text-sm first:border-0 first:pt-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <Years from={asked.fromYear} to={asked.toYear} />
              <strong className="font-medium">{t(`do:${asked.do}`)}</strong>
              <span>
                {name(asked.people)}
                {asked.with && ` ${asked.do === 'War' || asked.do === 'Opinion' ? '→' : '–'} ${name(asked.with)}`}
              </span>
              {asked.level !== undefined && (
                <span className="text-[var(--ink-faint)]">{t('level {level}', { level: t.decimal(asked.level) })}</span>
              )}
              <Badge tone={asked.done ? 'accent' : 'muted'}>{t(asked.done ? 'Carried out' : 'Not carried out')}</Badge>
            </div>
            {asked.text && <p className="mt-1 leading-relaxed">{asked.text}</p>}
            {outcome && <p className="mt-1 text-[var(--ink-soft)]">{t('Outcome: {outcome}', { outcome })}</p>}
            {wars.map((war) => (
              <p key={war.id} className="mt-1 text-[var(--ink-soft)]">
                <EntityLink world={world} id={war.id} />
                {' · '}
                <Years from={war.startYear} to={war.endYear} />
                {' · '}
                {t(OUTCOME_LABELS[war.outcome] ?? war.outcome)}
              </p>
            ))}
          </li>
        );
      })}
    </ul>
  );
}

function Provisional() {
  const t = usePageText();
  return (
    <span title={t('The author marked this text as not final')}>
      <Badge tone="muted">{t('Provisional')}</Badge>
    </span>
  );
}

function Years({ from, to }: { from: number; to?: number }) {
  return (
    <span className="he-data shrink-0 text-[var(--ink-faint)]">
      {from === to ? from : `${from} → ${to ?? '…'}`}
    </span>
  );
}
