import type { World } from './store.ts';
import type {
  Authored, AuthoredEra, AuthoredFact, AuthoredPeople, EntityId, HistoryEvent, Instruction, War,
} from './types.ts';
import { translateIn, type Language } from './i18n/translations.ts';

/**
 * Where a part of the world comes from.
 *
 * `canon` is what the author wrote, `scheduled` what they asked for and the engine carried out, and
 * `generated` what the engine made up. The last is raw material and must never pass for the first.
 */
export type Origin = 'canon' | 'scheduled' | 'generated';

export const ORIGINS: readonly Origin[] = ['canon', 'scheduled', 'generated'];

export const ORIGIN_LABELS: Readonly<Record<Origin, string>> = {
  canon: 'Canon',
  scheduled: 'Scheduled',
  generated: 'Generated',
};

export const ORIGIN_HINTS: Readonly<Record<Origin, string>> = {
  canon: 'Written by the author',
  scheduled: 'Asked for by the author, carried out by the engine',
  generated: 'Made up by the engine: raw material, not part of the written history',
};

interface Marks {
  entities: ReadonlyMap<EntityId, Origin>;
  events: ReadonlyMap<number, Origin>;
}

const marksOf = new WeakMap<Authored, Marks>();

function marks(authored: Authored): Marks {
  const known = marksOf.get(authored);
  if (known) return known;

  // Canon last, so that it wins if a file ever lists the same thing twice.
  const built: Marks = {
    entities: new Map<EntityId, Origin>([
      ...authored.scheduled.map((id) => [id, 'scheduled'] as const),
      ...authored.canon.map((id) => [id, 'canon'] as const),
    ]),
    events: new Map<number, Origin>([
      ...authored.scheduledEvents.map((id) => [id, 'scheduled'] as const),
      ...authored.canonEvents.map((id) => [id, 'canon'] as const),
    ]),
  };
  marksOf.set(authored, built);
  return built;
}

/** Undefined for a world without an author, where the question has no meaning. */
export function originOfEntity(world: World, id: EntityId): Origin | undefined {
  const { authored } = world.export;
  return authored && (marks(authored).entities.get(id) ?? 'generated');
}

/** Undefined for a world without an author, where the question has no meaning. */
export function originOfEvent(world: World, event: HistoryEvent): Origin | undefined {
  const { authored } = world.export;
  return authored && (marks(authored).events.get(event.id) ?? 'generated');
}

/** The written people a realm or a culture belongs to. */
export function peopleOf(world: World, id: EntityId): AuthoredPeople | undefined {
  return world.export.authored?.peoples.find(
    (people) => people.civilizationId === id || people.cultureId === id,
  );
}

export function peopleById(world: World, id: string | undefined): AuthoredPeople | undefined {
  return world.export.authored?.peoples.find((people) => people.id === id);
}

/** What was asked for that this people takes part in, on either side, in order of date. */
export function instructionsOf(authored: Authored, peopleId: string): Instruction[] {
  return authored.schedule
    .filter((asked) => asked.people === peopleId || asked.with === peopleId)
    .sort((a, b) => a.fromYear - b.fromYear);
}

/** Whether a year belongs to an era. The year one ends is the first of the next; the last era keeps it. */
export function isInEra(eras: readonly AuthoredEra[], era: AuthoredEra, year: number): boolean {
  if (year < era.fromYear || year > era.toYear) return false;
  return year < era.toYear || !eras.some((other) => other !== era && other.fromYear === year);
}

export interface EraFacts {
  /** Absent for facts that hold for the whole run, and for those no era covers. */
  era?: AuthoredEra;
  facts: AuthoredFact[];
}

/** A people's facts under the era each begins in. Undated ones come first, then any left over. */
export function factsByEra(people: AuthoredPeople): EraFacts[] {
  const eras = [...people.eras].sort((a, b) => a.fromYear - b.fromYear);
  const dated = people.facts
    .filter((fact) => fact.fromYear !== undefined)
    .sort((a, b) => a.fromYear! - b.fromYear!);
  const eraOf = (fact: AuthoredFact) => eras.find((era) => isInEra(eras, era, fact.fromYear!));
  const loose = [
    ...people.facts.filter((fact) => fact.fromYear === undefined),
    ...dated.filter((fact) => !eraOf(fact)),
  ];

  return [
    ...(loose.length > 0 ? [{ facts: loose }] : []),
    ...eras.map((era) => ({ era, facts: dated.filter((fact) => eraOf(fact) === era) })),
  ];
}

/** The wars that came of an instruction: its own, or those fought under a tension. */
export function warsOfInstruction(world: World, asked: Instruction): War[] {
  if (asked.warId) return world.export.wars.filter((war) => war.id === asked.warId);
  if (asked.do !== 'Tension' || !asked.done) return [];

  const one = peopleById(world, asked.people)?.civilizationId;
  const other = peopleById(world, asked.with)?.civilizationId;
  if (!one || !other) return [];
  return world.export.wars.filter((war) =>
    war.startYear >= asked.fromYear && war.startYear <= asked.toYear &&
    ((war.aggressorId === one && war.defenderId === other) ||
      (war.aggressorId === other && war.defenderId === one)));
}

/** The engine's account of a war inside an outcome. A page links to the war instead. */
const WAR_TOLD = /^.+, from -?\d+ to (?:the end|-?\d+), battles: \d+, .+ \(.+ attacked\)$/;

const OUTCOMES: readonly (readonly [RegExp, string])[] = [
  [/^they lived (\d+) units apart$/, 'apart'],
  [/^they were within reach of each other already$/, 'near'],
  [/^it was ([+-]?\d+\.\d+) before$/, 'before'],
  [/^applied$/, 'applied'],
  [/^'(.+)' had no realm$/, 'noRealm'],
  [/^they had been fighting since (-?\d+)$/, 'already'],
  [/^one side was fighting a written war, (.+)$/, 'busy'],
  [/^the other side held no land$/, 'noLand'],
  [/^a written fact allowed no war between them$/, 'noWar'],
  [/^a written fact keeps the two apart$/, 'keptApart'],
  [/^a scheduled truce or alliance was still running$/, 'pledged'],
  [/^a written war was still running, (.+)$/, 'writtenWar'],
  [/^it ended (.+)$/, 'ended'],
  [/^no war was running$/, 'noneRunning'],
  [/^sworn$/, 'sworn'],
  [/^nobody reigned$/, 'nobody'],
  [/^the written history keeps (.+) alive$/, 'spared'],
  [/^(.+), aged (\d+)$/, 'aged'],
  [/^dated before the first year of the run$/, 'tooEarly'],
  [/^it did not happen$/, 'never'],
  [/^opinions were ([+-]?\d+\.\d+) and ([+-]?\d+\.\d+) when it began$/, 'opinions'],
  [/^no war came of it$/, 'noWarCame'],
  [/^done$/, 'done'],
];

/**
 * What came of an instruction, in the reader's language, without the wars it names.
 *
 * The engine writes it in English. A sentence this does not know is shown as it is written.
 */
export function outcomeText(
  language: Language, outcome: string, warName: (name: string) => string = (name) => name,
): string {
  const told = outcome.split('; ').filter((piece) => piece !== '' && !WAR_TOLD.test(piece));
  if (language === 'en') return told.join('; ');

  return told.map((piece) => {
    for (const [pattern, key] of OUTCOMES) {
      const found = pattern.exec(piece);
      if (!found) continue;
      const names = key === 'busy' || key === 'writtenWar' || key === 'ended';
      const decimal = key === 'before' || key === 'opinions';
      const [a, b] = found.slice(1).map((value) =>
        names ? warName(value) : decimal && language === 'fr' ? value.replace('.', ',') : value);
      const text = translateIn(language, 'authoredOutcomes', key, { a, b });
      if (text !== key) return text;
    }
    return piece;
  }).join(language === 'fr' ? ' ; ' : '; ');
}
