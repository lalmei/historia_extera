import { EventList } from '../components/EventList';
import { EntityColumns } from '../components/EntityColumns';
import {
  Badge,
  type Column,
  DataTable,
  EntityLink,
  Field,
  NotInThisExport,
  PageTitle,
  Panel,
  Stat,
  yearRange,
} from '../components/common';
import {
  HOUSE_END_LABELS, HOUSE_KIND_LABELS, HOUSES_SINCE, shelfOf, successorOf,
} from '../houseOfLetters';
import { RuinPanel } from './Ruins';
import { SecretsHere } from './Secrets';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations';
import { FATE_WORDS } from '../lost';
import { dataText } from '../narrate';
import type { World } from '../store';
import { SACRED_TRADITION_LABELS, type Artifact, type HouseOfLetters } from '../types';

function useWords() {
  const { language } = useLanguage();
  return {
    language,
    t: (key: string, values?: Record<string, string | number>) =>
      translateIn(language, 'housesOfLetters', key, values),
  };
}

/** A library or a university: who founded it, how it looked, what it kept and how it ended. */
export function HouseOfLettersPage({ world, house }: { world: World; house: HouseOfLetters }) {
  const { language, t } = useWords();
  const { kept, lost } = shelfOf(world, house.id);
  const successor = successorOf(world, house);
  const { description } = house;

  return (
    <div className="space-y-5">
      <PageTitle
        eyebrow={`${t(HOUSE_KIND_LABELS[house.kind])} · ${world.nameOf(house.settlementId)}`}
        title={house.name}
        meta={
          <>
            <Badge tone={house.ending ? 'muted' : 'accent'}>
              {house.ending ? t(HOUSE_END_LABELS[house.ending], { year: house.endYear! }) : t('Standing')}
            </Badge>
            <Badge>{t(SACRED_TRADITION_LABELS[description.tradition])}</Badge>
            <span className="text-[var(--ink-faint)]">{yearRange(house.foundedYear, house.endYear)}</span>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label={t('Kind')} value={t(HOUSE_KIND_LABELS[house.kind])} />
        <Stat label={t('Founded')} value={house.foundedYear} />
        <Stat label={t('Works kept')} value={house.ending ? '—' : kept.length} />
        <Stat label={t('Works lost')} value={lost.length > 0 ? lost.length : '—'} />
      </div>

      <EntityColumns
        aside={
          <Panel title="Chronicle">
            <EventList world={world} events={world.eventsFor(house.id)} />
          </Panel>
        }
      >
        <Panel title={t('The place')}>
          <div className="space-y-5">
            <Passage heading={t('The building')} text={translateIn(language, 'housePassages', description.building)} />
            <Passage heading={t('The books')} text={translateIn(language, 'housePassages', description.shelves)} />
            <Passage heading={t('The air of it')} text={translateIn(language, 'housePassages', description.atmosphere)} />
          </div>
        </Panel>

        <RuinPanel world={world} id={house.id} />

        <Panel title="Details">
          <dl>
            <Field label={t('Town')}>
              <EntityLink world={world} id={house.settlementId} />
            </Field>
            <Field label={t('Region')}>
              <EntityLink world={world} id={house.regionId} />
            </Field>
            <Field label={t('Founded by')}>
              <EntityLink world={world} id={house.patronId} />
            </Field>
            {house.holySiteId && (
              <Field label={t('Monastery')}>
                <EntityLink world={world} id={house.holySiteId} />
              </Field>
            )}
            {house.formerId && (
              <Field label={t('Took in')}>
                <EntityLink world={world} id={house.formerId} />
              </Field>
            )}
            {successor && (
              <Field label={t('Became')}>
                <EntityLink world={world} id={successor.id} />
              </Field>
            )}
            {house.endCause && !successor && (
              <Field label={t('How it ended')}>{dataText(language, 'cause', house.endCause)}</Field>
            )}
          </dl>
        </Panel>

        {!house.ending && (
          <Panel title={t('Works kept here ({count})', { count: kept.length })}>
            {kept.length === 0 ? (
              <p className="text-sm text-[var(--ink-faint)]">{t('Its shelves are empty.')}</p>
            ) : (
              <WorkList
                world={world}
                works={kept.map(({ work, original }) => ({ work, note: t(original ? 'original' : 'copy') }))}
              />
            )}
          </Panel>
        )}

        {lost.length > 0 && (
          <Panel title={t('Works lost with it ({count})', { count: lost.length })}>
            <WorkList
              world={world}
              works={lost.map(({ work, original, fate }) => ({
                work,
                // One key for both words, which have to agree in French.
                note: t(`${original ? 'original' : 'copy'}, ${FATE_WORDS[fate ?? 'Unknown']}`),
              }))}
            />
          </Panel>
        )}

        <SecretsHere world={world} id={house.id} />
      </EntityColumns>
    </div>
  );
}

function Passage({ heading, text }: { heading: string; text: string }) {
  return (
    <article>
      <h3 className="text-lg font-medium">{heading}</h3>
      <p className="mt-1 text-sm leading-relaxed text-[var(--ink-soft)]">{text}</p>
    </article>
  );
}

function WorkList({ world, works }: { world: World; works: { work: Artifact; note: string }[] }) {
  return (
    <ul className="space-y-1.5 text-sm">
      {works.map(({ work, note }) => (
        <li key={work.id} className="flex items-baseline gap-3">
          <span className="w-14 shrink-0 text-right tabular-nums text-[var(--ink-faint)]">{work.createdYear}</span>
          <span>
            <EntityLink world={world} id={work.id} />
            <span className="ml-2 text-[var(--ink-faint)]">{note}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function HouseOfLettersTable({
  world,
  houses,
  inTown = false,
}: {
  world: World;
  houses: HouseOfLetters[];
  /** On a town's own page, where the town goes without saying. */
  inTown?: boolean;
}) {
  const { t } = useWords();
  const columns: Column<HouseOfLetters>[] = [
    {
      key: 'name',
      header: t('Name'),
      cell: (house) => <EntityLink world={world} id={house.id} />,
      sort: (house) => house.name,
    },
    {
      key: 'kind',
      header: t('Kind'),
      cell: (house) => t(HOUSE_KIND_LABELS[house.kind]),
      sort: (house) => house.kind,
    },
    ...(inTown ? [] : [{
      key: 'town',
      header: t('Town'),
      cell: (house: HouseOfLetters) => <EntityLink world={world} id={house.settlementId} />,
      sort: (house: HouseOfLetters) => world.nameOf(house.settlementId),
    }]),
    {
      key: 'founder',
      header: t('Founded by'),
      cell: (house) => <EntityLink world={world} id={house.patronId} />,
      sort: (house) => world.nameOf(house.patronId),
    },
    {
      key: 'founded',
      header: t('Founded'),
      cell: (house) => house.foundedYear,
      sort: (house) => house.foundedYear,
      align: 'right',
    },
    {
      key: 'works',
      header: t('Works kept'),
      cell: (house) => (house.ending ? '—' : shelfOf(world, house.id).kept.length),
      sort: (house) => (house.ending ? -1 : shelfOf(world, house.id).kept.length),
      align: 'right',
    },
    {
      key: 'end',
      header: t('End'),
      cell: (house) =>
        house.ending ? (
          <Badge tone="muted">{t(HOUSE_END_LABELS[house.ending], { year: house.endYear! })}</Badge>
        ) : (
          t('Standing')
        ),
      sort: (house) => house.endYear ?? Number.MAX_SAFE_INTEGER,
    },
  ];

  return (
    <DataTable
      rows={houses}
      columns={columns}
      searchText={(house) =>
        `${house.name} ${t(HOUSE_KIND_LABELS[house.kind])} ${world.nameOf(house.settlementId)} ${world.nameOf(house.patronId)}`}
      placeholder={t('Search libraries…')}
      initialSort={{ key: 'founded' }}
      emptyMessage={t('No town in this world founded a library.')}
    />
  );
}

export function HouseOfLettersList({ world }: { world: World }) {
  const { language, t } = useWords();
  const { houses } = world.export;
  const recorded = (world.schema.version ?? 0) >= HOUSES_SINCE;

  return (
    <div className="space-y-5">
      <PageTitle eyebrow={translateIn(language, 'lists', 'index')} title={t('Libraries and universities')} />
      {recorded ? (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label={t('Ever founded')} value={houses.length} />
            <Stat label={t('Still standing')} value={houses.filter((house) => !house.ending).length} />
            <Stat label={t('Universities')} value={houses.filter((house) => house.kind === 'University').length} />
            <Stat
              label={t('Destroyed or abandoned')}
              value={houses.filter((house) => house.ending && house.ending !== 'Raised').length}
            />
          </div>
          <Panel>
            <HouseOfLettersTable world={world} houses={houses} />
          </Panel>
        </>
      ) : (
        <Panel>
          <NotInThisExport what={t('Libraries and universities')} since={HOUSES_SINCE} version={world.schema.version} />
        </Panel>
      )}
    </div>
  );
}
