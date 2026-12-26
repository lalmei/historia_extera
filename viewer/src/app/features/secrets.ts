import { capital, phrase } from '../i18n/french.ts';
import { translateIn, type Language, type LinkedPart } from '../i18n/translations.ts';
import type { EntityId } from '../types.ts';
import { fillLine, PRONOUNS, type TaleWorld } from './legends.ts';

export type HiddenGroupKind = 'Brotherhood' | 'Smugglers' | 'Cult' | 'Cabal';
export const HIDDEN_GROUP_KINDS: HiddenGroupKind[] = ['Brotherhood', 'Smugglers', 'Cult', 'Cabal'];

export type SecretKind =
  | 'Murder' | 'Plot' | 'Informer' | 'Road' | 'Theft' | 'LeftBehind' | 'Revolt' | 'Fire' | 'Heresy' | 'Conversion' | 'Schism'
  | 'Crown' | 'Deathbed' | 'Gate' | 'War' | 'Well' | 'Hunger' | 'Chair' | 'Goods';

export interface HiddenGroup {
  kind: HiddenGroupKind;
  /** Names its sign in the `secrets` part of the language files. */
  key: string;
  /** In English, with its article. French takes it from `narrationData.group`. */
  name: string;
  townId: EntityId;
  aim: number;
  year: number;
  endedYear?: number;
  end?: 'DiedOut' | 'Uncovered' | 'Scattered';
  /** It acted in the run. The others only explain what happened. */
  acted?: boolean;
  members?: { figureId: EntityId; role: 'Founder' | 'Purse' | 'Hand' | 'Ear'; year: number }[];
  eventIds?: number[];
}

/** One step of a trail. The words are `clue.<kind>.<line>`, or `tell.<secret>.<truth>` for the last one. */
export interface Clue {
  kind: string;
  line: number;
  /** Who or what holds it. */
  atId: EntityId;
  whoId?: EntityId;
  aboutId?: EntityId;
  year: number;
  eventId?: number;
}

export interface Secret {
  kind: SecretKind;
  year: number;
  placeId: EntityId;
  subjectId: EntityId;
  whoId?: EntityId;
  otherId?: EntityId;
  truth: string;
  /** The history itself holds it. */
  recorded?: boolean;
  /** Index in `groups`. */
  group?: number;
  knows?: EntityId[];
  liarId: EntityId;
  cover: number;
  eventIds?: number[];
  clues: Clue[];
  /** Index in `all` of the secret its trail goes on to. */
  next?: number;
}

/** What the engine writes of this feature. Mirrors ExportSecrets.cs. */
export interface ExportSecrets {
  groups?: HiddenGroup[];
  all?: Secret[];
}

export const groupName = (language: Language, group: HiddenGroup): string => phrase(language, 'group', group.name);

function pronouns(language: Language, world: TaleWorld, who: EntityId | undefined): Record<string, string> {
  return PRONOUNS[language][who && world.sexOf(who) === 'Female' ? 'Female' : 'Male'];
}

function line(
  language: Language, world: TaleWorld, key: string,
  ids: Record<string, EntityId | undefined>, texts: Record<string, string | number | undefined>, speaker?: EntityId,
): LinkedPart[] {
  const said = Object.fromEntries(Object.entries(texts).map(([name, value]) => [name, value?.toString()]));
  return fillLine(language, translateIn(language, 'secrets', key), world.nameOf, ids, { ...pronouns(language, world, speaker), ...said });
}

/** The slots every sentence about one secret may use. */
function slots(language: Language, world: TaleWorld, made: ExportSecrets, secret: Secret) {
  const group = secret.group === undefined ? undefined : made.groups?.[secret.group];
  return {
    ids: { subject: secret.subjectId, place: secret.placeId, who: secret.whoId, other: secret.otherId, liar: secret.liarId },
    texts: {
      group: group && groupName(language, group),
      sign: group && translateIn(language, 'secrets', `sign.${group.key}`),
      when: secret.year,
      year: secret.year,
      se: world.sexOf(secret.subjectId) === 'Female' ? 'e' : '',
    },
  };
}

export type SecretSlot = 'title' | 'truth' | 'cover';

/** The title gives nothing away. `truth` does, and is for a reader who asked. */
export function secretLine(language: Language, world: TaleWorld, made: ExportSecrets, secret: Secret, slot: SecretSlot): LinkedPart[] {
  const { ids, texts } = slots(language, world, made, secret);
  const key = slot === 'title' ? `title.${secret.kind}`
    : slot === 'truth' ? `truth.${secret.kind}.${secret.truth}` : `cover.${secret.kind}.${secret.cover}`;
  return line(language, world, key, ids, texts, slot === 'cover' ? secret.liarId : secret.whoId);
}

export function clueLine(language: Language, world: TaleWorld, made: ExportSecrets, secret: Secret, clue: Clue): LinkedPart[] {
  const { ids, texts } = slots(language, world, made, secret);
  const key = clue.kind === 'Tell' ? `tell.${secret.kind}.${secret.truth}` : `clue.${clue.kind}.${clue.line}`;
  return line(language, world, key, { ...ids, at: clue.atId, who: clue.whoId, about: clue.aboutId }, { ...texts, year: clue.year }, clue.whoId);
}

/** What sends a reader from one clue to the next, or from the last clue to another secret. Null at the end of a trail. */
export function leadLine(language: Language, world: TaleWorld, made: ExportSecrets, secret: Secret, from: number): LinkedPart[] | null {
  const clue = secret.clues[from + 1];
  const { ids, texts } = slots(language, world, made, secret);
  if (clue) {
    return line(language, world, `lead.${clue.kind}.${(secret.year + from) % 2}`, { ...ids, at: clue.atId, who: clue.whoId }, texts);
  }
  const next = secret.next === undefined ? undefined : made.all?.[secret.next];
  return next ? line(language, world, `lead.Next.${secret.year % 2}`, { place: next.placeId }, { year: next.year }) : null;
}

export function aimLine(language: Language, world: TaleWorld, group: HiddenGroup): LinkedPart[] {
  const parts = line(language, world, `aim.${group.kind}.${group.aim}`, { place: group.townId }, {});
  const [first] = parts;
  if (first?.type === 'text') parts[0] = { type: 'text', text: capital(first.text) };
  return [...parts, { type: 'text', text: '.' }];
}

export function endLine(language: Language, world: TaleWorld, group: HiddenGroup): LinkedPart[] {
  return line(language, world, `end.${group.end ?? 'None'}`, { place: group.townId }, { year: group.endedYear });
}

/** The trails that have a clue on this page, with that clue, and those about what the page is about. */
export function trailsAt(made: ExportSecrets | undefined, id: EntityId): { secret: Secret; index: number; clue?: Clue }[] {
  return (made?.all ?? []).flatMap((secret, index) => {
    const clue = secret.clues.find((one) => one.atId === id || one.whoId === id);
    return clue || secret.subjectId === id || secret.placeId === id ? [{ secret, index, clue }] : [];
  });
}

export const groupsAt = (made: ExportSecrets | undefined, town: EntityId): HiddenGroup[] =>
  (made?.groups ?? []).filter((one) => one.townId === town);
