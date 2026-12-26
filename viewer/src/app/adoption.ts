import { originOfEntity, originOfEvent, peopleOf } from './origins.ts';
import { realmsOf } from './between.ts';
import type { World } from './store.ts';
import type { AuthoredPeople, Civilization, EntityId, Figure, HistoryEvent, Settlement, War } from './types.ts';

/**
 * Turning an event of a generated world into something the next one must hold true.
 *
 * The engine reads the result from a pack's `adopted/` folder. An event it can bring about again
 * becomes that; any other keeps its sentence and is told without effect.
 */
export interface AdoptedFact {
  id: string;
  kind: string;
  at?: number;
  from?: number;
  to?: number;
  name?: string;
  text?: string;
  with?: string;
  over?: string;
  x?: number;
  z?: number;
  sex?: string;
  age?: number;
  dies?: number;
}

export interface AdoptedInstruction {
  id: string;
  do: string;
  people: string;
  with: string;
  from: number;
  to: number;
}

export interface Piece {
  /** The people whose history it joins. */
  people: AuthoredPeople;
  facts: AdoptedFact[];
  schedule: AdoptedInstruction[];
}

export interface AdoptedFile {
  source: string;
  facts: Record<string, AdoptedFact[]>;
  schedule: AdoptedInstruction[];
}

/** A year of the run as the pack counts it: back from the end, 0 being the last year. */
export function dateOf(endYear: number, year: number): number {
  return year >= endYear ? 0 : year - endYear - 1;
}

/**
 * What an event becomes, or undefined when it cannot be adopted: it is the author's already, or no
 * written people has a part in it.
 *
 * `tell` gives the event's sentence, `reignOf` the words for a ruler's reign.
 */
export function pieceOf(
  world: World, event: HistoryEvent, tell: (event: HistoryEvent) => string, reignOf: (name: string) => string,
): Piece | undefined {
  if (originOfEvent(world, event) !== 'generated') return undefined;

  const { endYear } = world.export.meta;
  const at = dateOf(endYear, event.year);
  const acted = again(world, event, at, reignOf);
  if (acted) return acted;

  const people = [...realmsOf(world, event)].map((id) => peopleOf(world, id)).find((one) => one !== undefined);
  const text = tell(event).trim();
  if (!people || !text) return undefined;
  return only(people, { id: `text${at}-${hash(text)}`, kind: 'Text', at, text });
}

const only = (people: AuthoredPeople, ...facts: AdoptedFact[]): Piece => ({ people, facts, schedule: [] });

/** The event as something the engine can make happen, when it can. */
function again(
  world: World, event: HistoryEvent, at: number, reignOf: (name: string) => string,
): Piece | undefined {
  switch (event.kind) {
    case 'WarDeclared': return ofWar(world, world.byId.get(event.location ?? '') as War | undefined);
    case 'WarEnded': return ofWar(world, world.byId.get(event.subject ?? '') as War | undefined);
    case 'SettlementFounded':
    case 'SettlementAbandoned': return ofTown(world, world.byId.get(event.subject ?? '') as Settlement | undefined);
    case 'RulerCrowned': return ofReign(world, event, reignOf);
    case 'AllianceFormed': return ofPact(world, event);
    case 'PlagueBegan': {
      const people = event.object ? peopleOf(world, event.object) : undefined;
      const name = event.data?.name;
      return people && name ? only(people, { id: `plague${at}-${people.id}`, kind: 'Plague', at, name }) : undefined;
    }
    default: return undefined;
  }
}

/** A war comes back at its date and over its cause, with its peace. Who wins is rolled again. */
function ofWar(world: World, war: War | undefined): Piece | undefined {
  const people = war && peopleOf(world, war.aggressorId);
  const enemy = war && peopleOf(world, war.defenderId);
  if (!war || !people || !enemy || originOfEntity(world, war.id) !== 'generated') return undefined;

  const { endYear } = world.export.meta;
  const at = dateOf(endYear, war.startYear);
  const facts: AdoptedFact[] = [{
    id: `war${at}-${people.id}-${enemy.id}`,
    kind: 'War',
    at,
    with: enemy.id,
    // The pack takes no war over a relic: it could not say which.
    ...(war.cause !== 'Unknown' && war.cause !== 'RelicClaim' ? { over: war.cause } : {}),
  }];
  if (war.endYear !== undefined) {
    const peace = dateOf(endYear, war.endYear);
    if (peace > at) facts.push({ id: `peace${peace}-${people.id}-${enemy.id}`, kind: 'Peace', at: peace, with: enemy.id });
  }
  return only(people, ...facts);
}

/**
 * A town comes back where it stood. One that changed hands does not: the engine keeps a written town
 * with the people that founded it, so adopting it would undo the conquest.
 */
function ofTown(world: World, town: Settlement | undefined): Piece | undefined {
  const people = town?.foundedBy ? peopleOf(world, town.foundedBy) : undefined;
  if (!town || !people || originOfEntity(world, town.id) !== 'generated') return undefined;
  if (town.civilizationId !== town.foundedBy) return undefined;

  // The first town comes with the people, and only its author can name it, in the pack itself.
  const realm = world.byId.get(town.foundedBy!) as Civilization | undefined;
  if (!realm || town.foundedYear <= realm.foundedYear) return undefined;

  const { endYear } = world.export.meta;
  const at = dateOf(endYear, town.foundedYear);
  const facts: AdoptedFact[] = [
    { id: `town${at}-${hash(town.name)}`, kind: 'TownFounded', at, name: town.name, x: town.x, z: town.z },
  ];
  if (town.abandonedYear !== undefined) {
    const lost = dateOf(endYear, town.abandonedYear);
    facts.push({ id: `lost${lost}-${hash(town.name)}`, kind: 'TownLost', at: lost, name: town.name });
  }
  return only(people, ...facts);
}

function ofReign(world: World, event: HistoryEvent, reignOf: (name: string) => string): Piece | undefined {
  const people = event.object ? peopleOf(world, event.object) : undefined;
  const ruler = world.byId.get(event.subject ?? '') as Figure | undefined;
  if (!people || !ruler || originOfEntity(world, ruler.id) !== 'generated') return undefined;

  const reign = ruler.titles.find((title) =>
    title.kind === 'Ruler' && title.civilizationId === event.object && title.fromYear === event.year);
  if (!reign) return undefined;

  // The year one ruler leaves is the first of the next. A reign that short is only told.
  const { endYear } = world.export.meta;
  const last = reign.toYear === undefined ? endYear : reign.toYear - 1;
  if (last <= event.year) return undefined;

  const from = dateOf(endYear, event.year);
  const age = event.year - ruler.birthYear;
  return only(people, {
    id: `reign${from}-${people.id}`,
    kind: 'Ruler',
    from,
    to: dateOf(endYear, last),
    // The engine counts namesakes itself, so the number is not part of the name.
    name: ruler.name.replace(/ [IVXLC]+$/, ''),
    text: reignOf(ruler.name),
    sex: ruler.sex,
    ...(age >= 16 && age <= 95 ? { age } : {}),
    ...(ruler.deathYear !== undefined ? { dies: dateOf(endYear, ruler.deathYear) } : {}),
  });
}

/** An alliance is no fact of a pack. It comes back as an instruction, for as long as it lasted. */
function ofPact(world: World, event: HistoryEvent): Piece | undefined {
  const people = event.subject ? peopleOf(world, event.subject) : undefined;
  const ally = event.object ? peopleOf(world, event.object) : undefined;
  if (!people || !ally) return undefined;

  const { endYear } = world.export.meta;
  const broken = world.export.events.find((later) => later.kind === 'AllianceBroken' && later.year >= event.year
    && ((later.subject === event.subject && later.object === event.object)
      || (later.subject === event.object && later.object === event.subject)));
  const from = dateOf(endYear, event.year);
  const to = broken ? dateOf(endYear, broken.year) : 0;
  if (to <= from) return undefined;
  return {
    people,
    facts: [],
    schedule: [{ id: `pact${from}-${people.id}-${ally.id}`, do: 'Alliance', people: people.id, with: ally.id, from, to }],
  };
}

/** The file for the pack. A war ticked at both its ends is one war. */
export function adoptedFile(world: World, pieces: readonly Piece[]): AdoptedFile {
  const facts: Record<string, AdoptedFact[]> = {};
  const schedule: AdoptedInstruction[] = [];
  const seen = new Set<string>();
  const fresh = (id: string) => !seen.has(id) && seen.add(id);

  for (const { people, facts: taken, schedule: asked } of pieces) {
    for (const fact of taken) if (fresh(`${people.id}/${fact.id}`)) (facts[people.id] ??= []).push(fact);
    for (const one of asked) if (fresh(one.id)) schedule.push(one);
  }
  const { seed, configHash } = world.export.meta;
  return { source: `seed ${seed}, config ${configHash}`, facts, schedule };
}

/** Named by content, so saving the same choice twice gives the same file and not two that clash. */
export function adoptedFileName(world: World, text: string): string {
  return `seed-${world.export.meta.seed}-${hash(text)}.json`;
}

/** Short and stable, for ids. Nothing depends on its strength. */
function hash(text: string): string {
  let value = 5381;
  for (let i = 0; i < text.length; i++) value = (Math.imul(value, 33) ^ text.charCodeAt(i)) >>> 0;
  return value.toString(36);
}

// ---- What is ticked, kept by this browser for each world. ----

const listeners = new Set<() => void>();
const chosen = new Map<string, readonly number[]>();

const keyOf = (world: World) => `historia-extera.adopt.${world.export.meta.seed}.${world.export.meta.configHash}`;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The same array until something is ticked, as React needs. */
export function chosenIn(world: World): readonly number[] {
  const key = keyOf(world);
  let ids = chosen.get(key);
  if (!ids) {
    ids = [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(saved)) ids = saved.filter((id): id is number => Number.isInteger(id));
    } catch { /* A browser that keeps nothing still lets one choose. */ }
    chosen.set(key, ids);
  }
  return ids;
}

export function choose(world: World, id: number, on: boolean): void {
  const now = chosenIn(world).filter((one) => one !== id);
  keep(world, on ? [...now, id].sort((a, b) => a - b) : now);
}

export function clearChosen(world: World): void {
  keep(world, []);
}

function keep(world: World, ids: readonly number[]): void {
  chosen.set(keyOf(world), ids);
  try {
    localStorage.setItem(keyOf(world), JSON.stringify(ids));
  } catch { /* As above. */ }
  for (const listener of listeners) listener();
}

/** Every realm that stands for a written people, for the pairs a sheet can be made of. */
export function writtenRealms(world: World): { people: AuthoredPeople; realm: Civilization }[] {
  return (world.export.authored?.peoples ?? []).flatMap((people) => {
    const realm = people.civilizationId && world.byId.get(people.civilizationId as EntityId) as Civilization;
    return realm ? [{ people, realm }] : [];
  });
}
