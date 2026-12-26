import { standingLabel, type Between } from './between.ts';
import type { PageText } from './i18n/pageText';
import { ORIGIN_LABELS, originOfEntity, originOfEvent, type Origin } from './origins.ts';
import type { World } from './store.ts';
import { CAUSE_LABELS, OUTCOME_LABELS, type EntityId, type HistoryEvent, type War } from './types.ts';

/** One line of a sheet: an event told as the chronicle tells it, an entity with a remark, or words. */
export interface SheetLine {
  event?: HistoryEvent;
  id?: EntityId;
  text?: string;
  origin?: Origin;
}

export interface SheetSection {
  title: string;
  lines: SheetLine[];
  /** Said instead of the lines when there are none. */
  empty?: string;
  /** Long and seldom read through: folded on the page. */
  folded?: boolean;
}

/**
 * The words of a tension sheet, once, for the page and for the file it is saved as.
 */
export function sheetSections(world: World, sheet: Between, t: PageText): SheetSection[] {
  const { one, other } = sheet;
  const name = (id: EntityId) => world.nameOf(id);
  const ofEvent = (event: HistoryEvent): SheetLine => ({ event, origin: originOfEvent(world, event) });
  const ofEntity = (id: EntityId, text: string): SheetLine => ({ id, text, origin: originOfEntity(world, id) });

  const war = (one_: War) => ofEntity(one_.id, [
    `${one_.startYear}–${one_.endYear ?? '…'}`,
    t(CAUSE_LABELS[one_.cause]),
    t('declared by {name}', { name: name(one_.aggressorId) }),
    t(OUTCOME_LABELS[one_.outcome]),
    t.count(one_.battleIds.length, '{n} battle', '{n} battles'),
    t('dead: {a} against {b}', { a: t.num(one_.attackerLosses), b: t.num(one_.defenderLosses) }),
  ].join(' · '));

  return [
    {
      title: t('Where they stand in {year}', { year: world.export.meta.endYear }),
      lines: sheet.sides.map(({ realm, towards, relation, alliedSince }) => ({
        text: [
          relation
            ? t('{a} → {b}: opinion {opinion}, {standing}', {
              a: realm.name, b: towards.name, opinion: signed(t, relation.opinion), standing: t(standingLabel(relation.opinion)),
            })
            : t('{a} → {b}: no opinion recorded', { a: realm.name, b: towards.name }),
          ...(alliedSince === undefined ? [] : [t('allied since {year}', { year: alliedSince })]),
        ].join(' · '),
      })),
    },
    {
      title: t('Open quarrels'),
      lines: sheet.quarrels.map((quarrel): SheetLine => {
        switch (quarrel.kind) {
          case 'land':
            return ofEntity(quarrel.region, t('taken from {from} in {year}, still held by {to}', {
              from: name(quarrel.from), to: name(quarrel.heldBy), year: quarrel.year,
            }));
          case 'relic':
            return ofEntity(quarrel.artifact, t('taken from {from} in {year}, still held by {to}', {
              from: name(quarrel.from), to: name(quarrel.heldBy), year: quarrel.year,
            }));
          case 'war': return ofEntity(quarrel.war, t('still being fought since {year}', { year: quarrel.year }));
          case 'truce': return { text: t('A truce forbids war until {year}. Nothing holds them after it.', { year: quarrel.until }) };
          case 'alliance': return { text: t('Their alliance was broken in {year} and never sworn again.', { year: quarrel.year }) };
        }
      }),
      empty: t('Nothing recorded is left unsettled.'),
    },
    {
      title: t('First recorded dealing'),
      lines: sheet.first ? [ofEvent(sheet.first)] : [],
      empty: t('No dealing between them is recorded.'),
    },
    {
      title: t('Wars'),
      lines: [
        ...sheet.wars.map(war),
        ...sheet.sideWars.map((side) => ofEntity(side.id, `${side.startYear}–${side.endYear ?? '…'} · ${t('on opposite sides, as allies of others')}`)),
      ],
      empty: t('They never fought each other.'),
    },
    ...sheet.sides.map(({ realm, towards, grievances }) => ({
      title: t('What {a} suffered from {b}', { a: realm.name, b: towards.name }),
      lines: grievances.map(ofEvent),
      empty: t('Nothing recorded.'),
    })),
    {
      title: t('Faiths'),
      lines: one.stateReligionId && one.stateReligionId === other.stateReligionId
        ? [ofEntity(one.stateReligionId, t('followed by both'))]
        : [one, other].flatMap((realm) =>
          realm.stateReligionId ? [ofEntity(realm.stateReligionId, t('followed by {name}', { name: realm.name }))] : []),
      empty: t('Nothing recorded.'),
    },
    {
      title: t('Trade between their towns'),
      lines: sheet.routes.map((route) => ofEntity(route.id, route.endedYear === undefined
        ? t('open since {year}', { year: route.foundedYear })
        : t('from {from} to {to}', { from: route.foundedYear, to: route.endedYear }))),
      empty: t('No route joined them.'),
      folded: true,
    },
    {
      title: t('Marriages'),
      lines: sheet.marriages.map(ofEvent),
      empty: t('Nobody married across.'),
      folded: true,
    },
    {
      title: t('Everything between them, in order'),
      lines: sheet.dealings.map(ofEvent),
      empty: t('Nothing recorded.'),
      folded: true,
    },
  ];
}

function signed(t: PageText, value: number): string {
  return `${value < 0 ? '−' : '+'}${t.decimal(Math.abs(value))}`;
}

/** The sheet as a Markdown file, for whoever has no viewer at hand. */
export function sheetMarkdown(
  world: World, sheet: Between, t: PageText, tell: (event: HistoryEvent) => string,
): string {
  const out = [
    `# ${sheet.one.name} – ${sheet.other.name}`,
    '',
    t('Drawn from a generated world, seed {seed}. Only what is marked {canon} was written by the author.', {
      seed: world.export.meta.seed, canon: t(ORIGIN_LABELS.canon),
    }),
  ];
  for (const { title, lines, empty } of sheetSections(world, sheet, t)) {
    out.push('', `## ${escaped(title)}`, '');
    if (lines.length === 0) out.push(empty ?? '');
    for (const { event, id, text, origin } of lines) {
      const words = event ? `${event.year}${t.language === 'fr' ? ' ' : ''}: ${tell(event)}` : [id && world.nameOf(id), text].filter(Boolean).join(' · ');
      out.push(`- ${escaped(words)}${origin ? ` *(${t(ORIGIN_LABELS[origin])})*` : ''}`);
    }
  }
  return `${out.join('\n')}\n`;
}

/** Names are free text: keep one from turning into markup. */
export function escaped(text: string): string {
  return text.replace(/[\\`*_[\]<>#|]/g, '\\$&').replace(/\s*\n\s*/g, ' ');
}
