/** Annals and realm chronicles beside the record (#209): what each passage tells, what it leaves out, what came after. */
import type { World } from './store.ts';
import type { Artifact, EntityId, HistoryEvent, TomeEntry, TomeEntryKind, TomeSection, War } from './types.ts';

export interface ComparedPassage {
  section: TomeSection;
  year: number;
  /** The first year it covers. */
  from: number;
  continuation: boolean;
  told: TomeEntry[];
  left: TomeEntry[];
}

export interface ComparedBook {
  artifact: Artifact;
  survives: boolean;
  /** Only those with something in their years. */
  passages: ComparedPassage[];
  told: number;
  left: TomeEntry[];
  /** The year of the last passage. */
  lastYear: number;
  after: TomeEntry[];
  /** Surviving books on the same town or realm that tell something this one leaves out or came too early for. */
  fuller: { artifact: Artifact; adds: number }[];
  /** Surviving chronicles of the other side, with the wars that both tell. */
  otherSide: { artifact: Artifact; wars: EntityId[] }[];
}

/** The events that are the record of an entry. A war, a hunger and a sickness are read from the entry instead. */
const EVENTS: Partial<Record<TomeEntryKind, readonly string[]>> = {
  Reign: ['RulerCrowned'],
  House: ['DynastyAscended'],
  Deposed: ['RulerDeposed'],
  Seat: ['CapitalMoved'],
  Faith: ['StateFaithChanged', 'ReligionAdopted', 'HolySiteFounded'],
  Revolt: ['RevoltBroke'],
  Disaster: ['DisasterStruck'],
  Fire: ['TownBurned'],
  Sack: ['SettlementSacked', 'SettlementOccupied', 'SettlementRestored'],
  Siege: ['SiegeLifted'],
  Levy: ['GrainLevied'],
  Homage: ['HomageSworn', 'VassalFreed'],
  Alliance: ['AllianceFormed'],
  Horde: ['HordeStruck', 'HordePaid'],
  Town: ['SettlementFounded', 'SettlementPromoted'],
  Growth: ['SettlementPromoted'],
  Walls: ['SettlementFortified'],
  Lord: ['RegionCeded'],
  Letters: ['HouseOfLettersFounded', 'HouseOfLettersLost'],
  Road: ['RoadBuilt'],
  Abandoned: ['SettlementAbandoned'],
  Fallen: ['CivilizationFell'],
};
const RISINGS = ['RevoltCrushed', 'RevoltPrevailed', 'RevoltUsurped'];

const names = (event: HistoryEvent, id: EntityId) =>
  event.subject === id || event.object === id || event.location === id || (event.extra?.includes(id) ?? false);

/** What the record says of one entry of a book about `subject`. A sack that is among `others` has its own line, and is not repeated under its war. */
export function recordOf(world: World, subject: EntityId, entry: TomeEntry, others: readonly TomeEntry[] = []): HistoryEvent[] {
  if (entry.kind === 'War') {
    // Only the sacks: the war itself has a line of its own.
    return world.eventsFor(entry.aboutId).filter((event) => event.kind === 'SettlementSacked' &&
      !others.some((other) => other.kind === 'Sack' && other.aboutId === event.subject && other.year === event.year));
  }
  const kinds = EVENTS[entry.kind];
  if (!kinds) return [];
  const those = world.eventsFor(entry.aboutId).filter((event) => event.year === entry.year && kinds.includes(event.kind));
  const ours = those.filter((event) => names(event, subject));
  const found = ours.length ? ours : those;
  if (entry.kind !== 'Revolt' || !found.length) return found.slice(0, 1);

  const [rising] = found;
  const next = world.eventsFor(rising.subject!).find((event) => event.id > rising.id && event.subject === rising.subject &&
    (event.kind === 'RevoltBroke' || RISINGS.includes(event.kind)));
  return next && next.kind !== 'RevoltBroke' ? [rising, next] : [rising];
}

/** The war of an entry, and who had the better of it: nobody where neither side prevailed or it never ended. */
export function warOf(world: World, entry: TomeEntry): { war: War; winner?: EntityId } | undefined {
  const war = entry.kind === 'War' ? world.byId.get(entry.aboutId) as War | undefined : undefined;
  if (!war) return undefined;
  return { war, winner: war.outcome === 'AggressorVictory' ? war.aggressorId : war.outcome === 'DefenderVictory' ? war.defenderId : undefined };
}

const keyOf = (entry: TomeEntry) => `${entry.kind}|${entry.aboutId}|${entry.year}`;
const cache = new WeakMap<World, ComparedBook[]>();

/** Every book that can be compared. Empty for a world made before schema 94, which does not say what a passage could have told. */
export function comparedBooks(world: World): ComparedBook[] {
  const cached = cache.get(world);
  if (cached) return cached;
  const books: ComparedBook[] = [];
  const tells = new Map<ComparedBook, Set<string>>();
  const wars = new Map<ComparedBook, Set<EntityId>>();
  for (const artifact of world.export.artifacts) {
    const contents = artifact.tomeContents;
    if (contents?.kind !== 'Annals' && contents?.kind !== 'RealmChronicle') continue;
    if (!contents.after && !contents.sections.some((section) => section.entries)) continue;
    const passages: ComparedPassage[] = [];
    let since: number | undefined;
    let lastYear = artifact.createdYear;
    for (const section of contents.sections) {
      const year = section.year || artifact.createdYear;
      if (section.entries?.length) {
        passages.push({
          section, year, continuation: year > artifact.createdYear, from: since === undefined ? section.entries[0].year : since + 1,
          told: section.entries.filter((entry) => entry.told), left: section.entries.filter((entry) => !entry.told),
        });
      }
      if (year > artifact.createdYear || section.entries) since = year;
      lastYear = Math.max(lastYear, year);
    }
    const all = passages.flatMap((passage) => passage.told);
    const book: ComparedBook = {
      artifact, passages, told: all.length, left: passages.flatMap((passage) => passage.left), lastYear,
      after: contents.after ?? [], fuller: [], otherSide: [],
      survives: artifact.lostYear === undefined || (contents.copies ?? []).some((copy) => copy.lostYear === undefined),
    };
    books.push(book);
    tells.set(book, new Set(all.map(keyOf)));
    wars.set(book, new Set(all.filter((entry) => entry.kind === 'War').map((entry) => entry.aboutId)));
  }

  for (const book of books) {
    const missing = new Set([...book.left, ...book.after].map(keyOf));
    const { subjectId, kind } = book.artifact.tomeContents!;
    for (const other of books) {
      if (other === book || !other.survives) continue;
      const theirs = other.artifact.tomeContents!;
      if (theirs.subjectId === subjectId) {
        const adds = [...tells.get(other)!].filter((key) => missing.has(key)).length;
        if (adds) book.fuller.push({ artifact: other.artifact, adds });
      } else if (kind === 'RealmChronicle' && theirs.kind === 'RealmChronicle') {
        const both = [...wars.get(other)!].filter((id) => {
          const war = world.byId.get(id) as War | undefined;
          return wars.get(book)!.has(id) && war && war.attackers.includes(subjectId) !== war.attackers.includes(theirs.subjectId);
        });
        if (both.length) book.otherSide.push({ artifact: other.artifact, wars: both });
      }
    }
  }
  cache.set(world, books);
  return books;
}

/** How many of each kind, the most frequent first. */
export function countKinds(entries: readonly TomeEntry[]): [TomeEntryKind, number][] {
  const counts = new Map<TomeEntryKind, number>();
  for (const { kind } of entries) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
