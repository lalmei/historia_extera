import { usePageText } from '../i18n/pageText';
import { campFrom, campsIn, exodusOf, FLIGHT_LABELS, takenInBy } from '../refugees';
import type { World } from '../store';
import type { EntityId } from '../types';
import { EntityLink, Field, Panel } from './common';

/** On a town's page: where its people went when it was given up, or whom it took in. */
export function TownRefugees({ world, town }: { world: World; town: EntityId }) {
  const t = usePageText();
  const exodus = exodusOf(world, town);
  const camp = campFrom(world, town);
  const taken = takenInBy(world, town);
  if (!exodus && taken.length === 0) return null;

  const arrivals = (own: boolean) => exodus?.arrivals?.filter((one) => (one.realmId === exodus.realmId) === own) ?? [];
  const Way = ({ label, people, own }: { label: string; people: number; own: boolean }) => (
    <Field label={label}>
      {t.num(people)}
      {arrivals(own).map((one) => (
        <span key={one.townId} className="ml-3 whitespace-nowrap">
          <EntityLink world={world} id={one.townId} />
          <span className="ml-1 text-[var(--ink-faint)]">{t.num(one.people)}</span>
        </span>
      ))}
    </Field>
  );

  return (
    <>
      {exodus && (
        <Panel title="Where its people went">
          <dl>
            <Field label="Still there">{t('{n} in {year}', { n: t.num(exodus.people), year: exodus.year })}</Field>
            <Field label="They were leaving">{t(FLIGHT_LABELS[exodus.reason])}</Field>
            <Way label="To their own realm" people={exodus.stayed} own />
            <Way label="To another realm" people={exodus.crossed} own={false} />
            <Field label="Into the wild">
              {t.num(exodus.wild)}
              {camp && <span className="ml-3"><EntityLink world={world} id={camp.regionId} /></span>}
            </Field>
            <Field label="Died on the road">{t.num(exodus.died)}</Field>
            {(exodus.refusals?.length ?? 0) > 0 && (
              <Field label="Turned away by">
                {exodus.refusals!.map((id, i) => <span key={id}>{i > 0 && ', '}<EntityLink world={world} id={id} /></span>)}
              </Field>
            )}
          </dl>
        </Panel>
      )}
      {taken.length > 0 && (
        <Panel title="People it took in">
          <ul className="space-y-1 text-sm">
            {taken.map(({ from, people }) => (
              <li key={from.townId}>
                {from.year} · {t.rich('{n} from {town}', {
                  n: t.num(people), town: <EntityLink world={world} id={from.townId} />,
                })}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

/** On a region's page: those who came to live there outside every realm. */
export function RegionCamps({ world, region }: { world: World; region: EntityId }) {
  const t = usePageText();
  const camps = campsIn(world, region);
  if (camps.length === 0) return null;

  return (
    <Panel title="People who took to the wild here">
      <ul className="space-y-1 text-sm">
        {camps.map((camp) => (
          <li key={camp.number}>
            {camp.year} · {t.rich('{n} from {town}', {
              n: t.num(camp.people), town: <EntityLink world={world} id={camp.townId} />,
            })}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-[var(--ink-faint)]">{t('What became of them is not recorded.')}</p>
    </Panel>
  );
}
