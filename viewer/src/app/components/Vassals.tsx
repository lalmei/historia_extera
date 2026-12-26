import type { FreeCompany, Homage } from '../features/vassals';
import { usePageText, type PageText } from '../i18n/pageText';
import type { World } from '../store';
import type { Civilization, War } from '../types';
import {
  companiesFor, companiesOf, helpersIn, HOMAGE_CAUSE_LABELS, HOMAGE_END_LABELS, oathsOf, STANDING_LABELS,
} from '../vassals';
import { type Column, DataTable, EntityLink, Field, Panel, yearRange } from './common';

/** Whom a realm swore to and who swore to it, through the years. Nothing for a realm that never did either. */
export function RealmOaths({ world, civ }: { world: World; civ: Civilization }) {
  const oaths = oathsOf(world, civ.id);
  const sworn = oaths.filter((one) => one.vassalId === civ.id);
  const received = oaths.filter((one) => one.overlordId === civ.id);
  if (oaths.length === 0) return null;

  return (
    <Panel title="Overlords and vassals">
      <dl>
        {sworn.length > 0 && <Field label="Vassal of"><Oaths world={world} oaths={sworn} other="overlordId" /></Field>}
        {received.length > 0 && <Field label="Its vassals"><Oaths world={world} oaths={received} other="vassalId" /></Field>}
      </dl>
    </Panel>
  );
}

function Oaths({ world, oaths, other }: { world: World; oaths: Homage[]; other: 'vassalId' | 'overlordId' }) {
  const t = usePageText();
  return (
    <ul className="space-y-1">
      {oaths.map((one) => (
        <li key={`${one.vassalId}-${one.since}`}>
          <EntityLink world={world} id={one[other]} />
          <span className="ml-2 tabular-nums text-[var(--ink-soft)]">{yearRange(one.since, one.until)}</span>
          <span className="ml-2 text-[var(--ink-faint)]">
            {t(HOMAGE_CAUSE_LABELS[one.cause])}{one.end && ` · ${t(HOMAGE_END_LABELS[one.end])}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Who else came to a war, as a line or two among its belligerents. */
export function WarHelpers({ world, war }: { world: World; war: War }) {
  const t = usePageText();
  const { calls, hired } = helpersIn(world, war.id);
  const duty = (asVassal: boolean) => calls.filter((one) => one.asVassal === asVassal);

  return (
    <>
      {([['Came as vassal', duty(true)], ['Came for its vassal', duty(false)]] as const).map(([label, rows]) => rows.length > 0 && (
        <Field key={label} label={label}>
          <ul>
            {rows.map((one) => (
              <li key={one.realmId}>
                {t.rich('{realm}, for {other}', {
                  realm: <EntityLink world={world} id={one.realmId} />,
                  other: <EntityLink world={world} id={one.forId} />,
                })}
              </li>
            ))}
          </ul>
        </Field>
      ))}
      {hired.length > 0 && (
        <Field label="Fought for pay">
          <ul>
            {hired.map(({ company, employerId, unpaid }) => (
              <li key={`${company.name}-${employerId}`}>
                {t.rich('{realm}, for {other}', {
                  realm: companyName(company, t),
                  other: <EntityLink world={world} id={employerId} />,
                })}
                {unpaid && <span className="ml-2 text-[var(--ink-faint)]">{t('left unpaid')}</span>}
              </li>
            ))}
          </ul>
        </Field>
      )}
    </>
  );
}

export function RealmCompanies({ world, civ }: { world: World; civ: Civilization }) {
  return <Companies world={world} companies={companiesFor(world, civ.id)} />;
}

/** Every company there was, for the page of wars. */
export function AllCompanies({ world }: { world: World }) {
  return <Companies world={world} companies={companiesOf(world)} />;
}

function Companies({ world, companies }: { world: World; companies: FreeCompany[] }) {
  const t = usePageText();
  if (companies.length === 0) return null;

  const columns: Column<FreeCompany>[] = [
    { key: 'name', header: 'Company', cell: (one) => companyName(one, t), sort: (one) => one.name },
    {
      key: 'span', header: 'Span', cell: (one) => yearRange(one.raisedYear, one.endedYear),
      sort: (one) => one.raisedYear,
    },
    {
      key: 'from', header: 'Raised in', cell: (one) => <EntityLink world={world} id={one.originId} />,
      sort: (one) => world.nameOf(one.originId),
    },
    {
      key: 'captain', header: 'Captains', cell: (one) => (
        <span className="flex flex-wrap gap-x-2">
          {one.captains?.map((each) => <EntityLink key={`${each.figureId}-${each.from}`} world={world} id={each.figureId} />)}
        </span>
      ),
    },
    {
      key: 'employers', header: 'Paid by', cell: (one) => (
        <span className="flex flex-wrap gap-x-2">
          {[...new Set(one.contracts?.map((work) => work.employerId))]
            .map((id) => <EntityLink key={id} world={world} id={id} />)}
        </span>
      ),
    },
    { key: 'men', header: 'Soldiers', cell: (one) => t.num(one.peakMen), sort: (one) => one.peakMen, align: 'right' },
    {
      key: 'end', header: 'At the end', cell: (one) => (
        <span className="text-[var(--ink-soft)]">
          {one.ending ? t.phrase('cause', one.ending) : t(STANDING_LABELS[one.standing])}
        </span>
      ),
    },
  ];

  return (
    <Panel title="Companies of hired soldiers">
      <DataTable
        rows={companies}
        columns={columns}
        searchText={(one) => `${one.name} ${companyName(one, t)} ${world.nameOf(one.originId)}`}
        placeholder="Search companies…"
        initialSort={{ key: 'span' }}
      />
    </Panel>
  );
}

function companyName(company: FreeCompany, t: PageText): string {
  return t.language === 'en' ? company.name : t.label('company', `the ${company.name}`);
}
