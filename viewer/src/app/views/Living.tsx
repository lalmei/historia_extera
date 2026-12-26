import { useMemo, useState, type ReactNode } from 'react';
import { NarratedEvent } from '../components/EventList';
import { Badge, EntityLink, Field, Panel, yearRange } from '../components/common';
import type { Heresy } from '../features/heresies.ts';
import { isOmen } from '../features/omens.ts';
import { asEvent, rumoursAbout, rumoursToldIn, type Rumour } from '../features/rumours.ts';
import { townFabricOf } from '../features/townFires.ts';
import { phrase } from '../i18n/french.ts';
import { useLanguage } from '../i18n/LanguageProvider';
import { translateIn } from '../i18n/translations.ts';
import type { World } from '../store';
import type { Civilization, Religion, Settlement } from '../types';

/**
 * The panels of the optional features that are about people: techniques, heresies, fires, signs and rumours.
 * Each is nothing at all in a world made without its feature.
 */
function useWords() {
  const { language } = useLanguage();
  return {
    language,
    t: (key: string, values?: Record<string, string | number>) => translateIn(language, 'living', key, values),
    percent: (share: number) =>
      share.toLocaleString(language === 'fr' ? 'fr-FR' : 'en', { style: 'percent', maximumFractionDigits: 0 }),
  };
}

/** The first few of a list, and the rest on request. */
function Rows({ rows, shown = 6 }: { rows: ReactNode[]; shown?: number }) {
  const [all, setAll] = useState(false);
  const { t } = useWords();
  return (
    <>
      <ul className="divide-y divide-[var(--rule)] text-sm">
        {(all ? rows : rows.slice(0, shown)).map((row, index) => <li key={index} className="py-2">{row}</li>)}
      </ul>
      {!all && rows.length > shown && (
        <button type="button" className="mt-2 text-sm text-[var(--accent)] underline" onClick={() => setAll(true)}>
          {t('more', { n: rows.length - shown })}
        </button>
      )}
    </>
  );
}

/** What fire and bad water did to a town, and what it is built of now. */
export function TownFirePanel({ world, settlement }: { world: World; settlement: Settlement }) {
  const { t, percent } = useWords();
  const story = townFabricOf(world.export.features?.townFires, settlement.id);
  if (!story) return null;

  const { fabric, fires, sicknesses } = story;
  const rows = [...fires, ...sicknesses].sort((a, b) => a.year - b.year).map((one) => (
    <>
      <span className="font-medium">{one.year}</span>{' '}
      {one.kind === 'Fire'
        ? t('fire.burnt', { share: percent(one.share), lost: one.lost })
        : t('fire.sickened', { lost: one.lost })}{' '}
      <span className="text-[var(--ink-faint)]">
        {one.answeredYear === undefined
          ? one.kind === 'Fire' ? t('fire.never') : ''
          : t(one.kind === 'FoulWater' ? 'fire.water' : one.inStone ? 'fire.stone' : 'fire.wood', { year: one.answeredYear })}
      </span>
    </>
  ));
  return (
    <Panel title={t('fire.title')}>
      <dl>
        <Field label={t('fire.fabric')}>{t('fire.fabricShare', { share: percent(fabric.stone) })}</Field>
        <Field label={t('fire.drinking')}>
          {fabric.cleanWaterSince === undefined ? t('fire.wells') : t('fire.clean', { year: fabric.cleanWaterSince })}
        </Field>
      </dl>
      {rows.length > 0 && <Rows rows={rows} />}
    </Panel>
  );
}

/** The techniques one town knows in the last year. */
export function TownTechniquesPanel({ world, settlement }: { world: World; settlement: Settlement }) {
  const { t } = useWords();
  const techniques = world.export.features?.learning?.techniques;
  const known = techniques?.filter((one) =>
    one.heldBy?.includes(settlement.id) || one.turns?.some((turn) => turn.settlementId === settlement.id)) ?? [];
  if (known.length === 0) return null;

  return (
    <Panel title={t('learning.town')}>
      <Rows rows={known.map((one) => {
        const turns = one.turns?.filter((turn) => turn.settlementId === settlement.id) ?? [];
        return (
          <>
            <span className="font-medium">{t(`technique.${one.technique}`)}</span>
            {turns.length > 0 && (
              <span className="text-[var(--ink-soft)]">
                {' · '}{turns.map((turn) => t(`learning.turn.${turn.kind}`, { year: turn.year })).join(' · ')}
              </span>
            )}
            {one.writtenAt?.includes(settlement.id) && <span className="text-[var(--ink-faint)]"> · {t('learning.treatise')}</span>}
          </>
        );
      })} />
    </Panel>
  );
}

/** Every technique the world has found, for the knowledge page. */
export function TechniquesPanel({ world }: { world: World }) {
  const { t } = useWords();
  const learning = world.export.features?.learning;
  if (!learning) return null;

  const techniques = learning.techniques ?? [];
  return (
    <Panel title={t('learning.world')}>
      <p className="mb-2 text-sm text-[var(--ink-soft)]">{t(techniques.length ? 'learning.about' : 'learning.none')}</p>
      {techniques.length > 0 && <Rows shown={12} rows={techniques.map((one) => {
        const held = one.heldBy?.length ?? 0;
        return (
          <>
            <p className="font-medium">
              {t(`technique.${one.technique}`)}{' '}
              {held === 0 && <Badge tone="muted">{t('learning.lost')}</Badge>}
            </p>
            <p className="text-[var(--ink-soft)]">
              {one.turns?.map((turn, index) => (
                <span key={index}>
                  {index > 0 && ' · '}
                  {t(`learning.turn.${turn.kind}`, { year: turn.year })} (<EntityLink world={world} id={turn.settlementId} />)
                </span>
              ))}
            </p>
            <p className="text-[var(--ink-faint)]">
              {t('learning.reach', { towns: held, realms: one.realms?.length ?? 0, books: one.writtenAt?.length ?? 0 })}
            </p>
          </>
        );
      })} />}
    </Panel>
  );
}

/** What was taught against a faith from inside it. */
export function FaithHeresiesPanel({ world, religion }: { world: World; religion: Religion }) {
  const { t } = useWords();
  const heresies = (world.export.features?.heresies?.all ?? []).filter((one) => one.faithId === religion.id);
  if (heresies.length === 0) return null;
  return (
    <Panel title={`${t('heresy.title')} (${heresies.length})`}>
      <Rows rows={heresies.map((one) => <HeresyRow key={`${one.year}/${one.originId}`} world={world} heresy={one} />)} />
    </Panel>
  );
}

function HeresyRow({ world, heresy }: { world: World; heresy: Heresy }) {
  const { language, t } = useWords();
  const claim = phrase(language, 'heresy', heresy.claim);
  return (
    <>
      <p className="font-medium">« {claim.charAt(0).toUpperCase() + claim.slice(1)} »</p>
      <p className="text-[var(--ink-soft)]">
        {yearRange(heresy.year, heresy.endedYear)} · <EntityLink world={world} id={heresy.originId} />
        {heresy.leaderId && <> · <EntityLink world={world} id={heresy.leaderId} /></>}
      </p>
      <p className="text-[var(--ink-faint)]">
        {t('heresy.reach', { towns: heresy.reached?.length ?? 1 })}
        {(heresy.condemnedBy?.length ?? 0) > 0 && <>
          {' · '}{t('heresy.forbidden')}{' '}
          {heresy.condemnedBy!.map((id, index) => (
            <span key={id}>{index > 0 && ', '}<EntityLink world={world} id={id} /></span>
          ))}
        </>}
        {heresy.trials > 0 && ` · ${t('heresy.trials', { trials: heresy.trials, dead: heresy.dead })}`}
        {' · '}{t(`heresy.end.${heresy.end ?? 'None'}`)}
        {heresy.becameId && <> <EntityLink world={world} id={heresy.becameId} /></>}
      </p>
    </>
  );
}

function RumourRows({ world, rumours }: { world: World; rumours: Rumour[] }) {
  const events = useMemo(() => new Map(world.export.events.map((event) => [event.id, event])), [world]);
  return (
    <Rows rows={rumours.map((one, index) => {
      const about = events.get(one.about);
      return (
        <div key={index}>
          <p><NarratedEvent world={world} event={asEvent(one)} /></p>
          {about && (
            <p className="text-xs text-[var(--ink-faint)]">
              {about.year} · <NarratedEvent world={world} event={about} />
            </p>
          )}
        </div>
      );
    })} />
  );
}

/** How others tell what happened to a town. */
export function TownRumoursPanel({ world, settlement }: { world: World; settlement: Settlement }) {
  const { t } = useWords();
  const told = rumoursAbout(world.export.features?.rumours, settlement.id, world.eventsFor(settlement.id));
  if (told.length === 0) return null;
  return <Panel title={t('rumour.town')}><RumourRows world={world} rumours={told} /></Panel>;
}

/** What a realm tells of the others. */
export function RealmRumoursPanel({ world, civ }: { world: World; civ: Civilization }) {
  const { t } = useWords();
  const told = rumoursToldIn(world.export.features?.rumours, civ.id);
  if (told.length === 0) return null;
  return <Panel title={t('rumour.realm')}><RumourRows world={world} rumours={told} /></Panel>;
}

/** The signs that came before a written ending, the last ones first. */
export function OmensPanel({ world }: { world: World }) {
  const { t } = useWords();
  const omens = world.export.features?.omens;
  const signs = useMemo(() => world.export.events.filter(isOmen).reverse(), [world]);
  if (!omens || signs.length === 0) return null;
  return (
    <Panel title={`${t('omen.title')} (${signs.length})`}>
      <p className="mb-2 text-sm text-[var(--ink-soft)]">{t('omen.about', { year: omens.from })}</p>
      <Rows shown={8} rows={signs.map((event) => (
        <>
          <span className="font-medium">{event.year}</span> <NarratedEvent world={world} event={event} />
        </>
      ))} />
    </Panel>
  );
}
