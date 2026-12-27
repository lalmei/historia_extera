/**
 * The learned crafts, read from the towns that knew them.
 *
 * A town holds a craft from the year it arrives to the year it is lost, and may learn it again.
 * That is state, not a proposition, so nothing here goes near the claim record: there is no
 * verdict, no evidence and nobody to be right.
 *
 * A realm holds nothing. What its towns knew is worked out here by crossing each holding with
 * whoever held the ground the town stood on, which is how a craft gained by conquest shows on the
 * conqueror's page although no arrival was ever recorded.
 *
 * Knowing a craft is not being able to work it, which also took materials and a market, and the
 * export does not say when a town had those. Nothing below counts, ranks or grades a town or a
 * realm by the crafts it knew.
 */

import { KNOWLEDGE_COLUMNS, type KnowledgeColumn, type KnowledgeIndex } from './knowledge.ts';
import type { World } from './store.ts';
import { translateIn, translateLinked, type Language, type LinkedPart } from './i18n/translations.ts';
import { CRAFT_LABELS, type Craft, type EntityId, type PracticeHolding, type Settlement } from './types.ts';

/** The schema that first carried the holdings. */
export const PRACTICES_SINCE = 70;

/** A stretch of years. `to` is the year it ended, and is absent while it lasted. */
export interface PracticeSpan {
  from: number;
  to?: number;
}

/** One holding, or the part of one that fell under a single realm. */
export interface PracticeTenure extends PracticeSpan {
  settlementId: EntityId;
  realmId: EntityId;
  /** The town already knew the craft when the realm took it. */
  cameWithTown: boolean;
  /** The town still knew the craft when the realm lost it. */
  leftWithTown: boolean;
}

/** What one realm's towns knew of one craft. */
export interface RealmPractice {
  craft: Craft;
  /** Years in which at least one of its towns knew the craft. */
  spans: PracticeSpan[];
  tenures: PracticeTenure[];
}

/** One craft across the whole world. */
export interface CraftRecord {
  craft: Craft;
  /** First year any town knew it, and the last unless one still does. */
  span: PracticeSpan;
  /** Every town that ever knew it, in the order they first did. */
  settlementIds: EntityId[];
}

export interface PracticeIndex {
  /** Whether this file carries the holdings at all. Without them, silence says nothing. */
  recorded: boolean;
  crafts: CraftRecord[];
  byRealm: ReadonlyMap<EntityId, RealmPractice[]>;
}

const cache = new WeakMap<World, PracticeIndex>();

/** One reading per loaded world, shared by the pages that show it. */
export function readPractices(world: World): PracticeIndex {
  const existing = cache.get(world);
  if (existing) return existing;

  const crafts = new Map<Craft, { spans: PracticeSpan[]; towns: { id: EntityId; from: number }[] }>();
  const realms = new Map<EntityId, Map<Craft, PracticeTenure[]>>();

  for (const settlement of world.export.settlements) {
    for (const holding of settlement.practices) {
      let record = crafts.get(holding.craft);
      if (!record) crafts.set(holding.craft, (record = { spans: [], towns: [] }));
      record.spans.push({ from: holding.sinceYear, to: holding.lostYear });
      if (!record.towns.some((town) => town.id === settlement.id)) {
        record.towns.push({ id: settlement.id, from: holding.sinceYear });
      }

      for (const tenure of tenuresOf(world, settlement, holding)) {
        let known = realms.get(tenure.realmId);
        if (!known) realms.set(tenure.realmId, (known = new Map()));
        const tenures = known.get(holding.craft);
        if (tenures) tenures.push(tenure);
        else known.set(holding.craft, [tenure]);
      }
    }
  }

  const index: PracticeIndex = {
    recorded: (world.schema.version ?? 0) >= PRACTICES_SINCE,
    crafts: [...crafts].map(([craft, { spans, towns }]) => ({
      craft,
      span: {
        from: Math.min(...spans.map((span) => span.from)),
        to: spans.some((span) => span.to === undefined)
          ? undefined
          : Math.max(...spans.map((span) => span.to!)),
      },
      settlementIds: towns.sort((a, b) => a.from - b.from).map((town) => town.id),
    })),
    byRealm: new Map(
      [...realms].map(([realmId, known]) => [
        realmId,
        [...known].map(([craft, tenures]) => ({
          craft,
          spans: joinSpans(tenures),
          tenures: tenures.sort((a, b) => a.from - b.from),
        })),
      ]),
    ),
  };

  cache.set(world, index);
  return index;
}

/**
 * One holding, cut wherever the town changed realm.
 *
 * Asked of the timeline only at the years the ground changed hands, because between two of them
 * the answer cannot move. A town taken and lost again inside one year belongs to whoever held it
 * at the year's end, the rule the timeline itself follows.
 */
function tenuresOf(world: World, settlement: Settlement, holding: PracticeHolding): PracticeTenure[] {
  const { sinceYear, lostYear } = holding;
  const turns = new Set([sinceYear]);

  for (const held of world.timeline.historyOf(settlement.regionId)) {
    for (const year of [held.since, held.until]) {
      if (year !== undefined && year > sinceYear && year < (lostYear ?? Infinity)) turns.add(year);
    }
  }

  const tenures: PracticeTenure[] = [];
  for (const year of [...turns].sort((a, b) => a - b)) {
    const realmId = world.timeline.realmAt(settlement.id, year);
    const current = tenures.at(-1);
    if (current && current.to === undefined) {
      if (current.realmId === realmId) continue;
      current.to = year;
      current.leftWithTown = true;
    }
    if (!realmId) continue;

    tenures.push({
      settlementId: settlement.id,
      realmId,
      from: year,
      cameWithTown: year > sinceYear,
      leftWithTown: false,
    });
  }

  const last = tenures.at(-1);
  if (last && last.to === undefined) last.to = lostYear;
  return tenures;
}

/** Overlapping and touching stretches as one. */
function joinSpans(spans: readonly PracticeSpan[]): PracticeSpan[] {
  const joined: PracticeSpan[] = [];

  for (const { from, to } of [...spans].sort((a, b) => a.from - b.from)) {
    const last = joined.at(-1);
    if (!last || from > (last.to ?? Infinity)) joined.push({ from, to });
    else if (last.to !== undefined && (to === undefined || to > last.to)) last.to = to;
  }

  return joined;
}

/**
 * The columns the overview shows: those with a claim in them, and Practice where a town knew a
 * craft.
 */
export function overviewColumns(claims: KnowledgeIndex, practices: PracticeIndex): KnowledgeColumn[] {
  return KNOWLEDGE_COLUMNS.filter(
    (column) =>
      claims.columns.includes(column) || (column === 'Practice' && practices.crafts.length > 0),
  );
}

/** What the crafts have to say for themselves where there is nothing to list. */
export type PracticeSilence = 'NotInThisFile' | 'NoneKnown';

export function silenceOf(index: PracticeIndex, known: number): PracticeSilence | undefined {
  if (known > 0) return undefined;
  return index.recorded ? 'NoneKnown' : 'NotInThisFile';
}

// ---------------------------------------------------------------------------
// Wording
// ---------------------------------------------------------------------------

export function craftName(craft: Craft, language: Language): string {
  return translateIn(language, 'lore', CRAFT_LABELS[craft] ?? craft);
}

export function spanLabel({ from, to }: PracticeSpan, language: Language): string {
  if (to === undefined) return translateIn(language, 'practices', 'years.open', { from });
  if (to === from) return String(from);
  return translateIn(language, 'practices', 'years.closed', { from, to });
}

/** By name and by nothing else: any other order would read as a ranking. */
export function byCraftName<T extends { craft: Craft }>(records: readonly T[], language: Language): T[] {
  return [...records].sort((a, b) =>
    craftName(a.craft, language).localeCompare(craftName(b.craft, language), language),
  );
}

export interface PracticeLine {
  title: string;
  /** How it came, and how it ended. */
  parts: LinkedPart[];
}

/** One line per holding, in the order the crafts arrived. */
export function townPracticeLines(settlement: Pick<Settlement, 'practices'>, language: Language): PracticeLine[] {
  return settlement.practices.map((holding) => {
    const parts = originParts(holding, language);
    if (holding.loss) {
      parts.push({ type: 'text', text: ` ${translateIn(language, 'practices', `loss.${holding.loss}`)}` });
    }

    return {
      title: `${craftName(holding.craft, language)}, ${spanLabel(
        { from: holding.sinceYear, to: holding.lostYear },
        language,
      )}`,
      parts,
    };
  });
}

function originParts(holding: PracticeHolding, language: Language): LinkedPart[] {
  const { origin, carrierId: carrier, fromSettlementId: from } = holding;
  const links = { ...(carrier && { carrier }), ...(from && { from }) };
  const key = (origin === 'Carried' || origin === 'Followed' || origin === 'Neighbours') && !from ? `${origin}.unknown` : `${origin}.known`;
  return translateLinked(language, 'practices', `origin.${key}`, undefined, links);
}

/** One town's part in what its realm knew. */
export function tenureParts(tenure: PracticeTenure, language: Language): LinkedPart[] {
  const parts = translateLinked(
    language,
    'practices',
    tenure.cameWithTown ? 'tenure.cameWith' : 'tenure.learned',
    { years: spanLabel(tenure, language) },
    { town: tenure.settlementId },
  );
  if (tenure.leftWithTown) {
    parts.push({ type: 'text', text: translateIn(language, 'practices', 'tenure.leftWith') });
  }
  return parts;
}
