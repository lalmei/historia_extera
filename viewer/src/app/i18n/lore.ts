import type { Figure, Sex } from '../types.ts';
import type { LifeContext, LifeStanding, StandingPart } from '../biography.ts';
import { capital, frenchPhrase } from './french.ts';
import { translateIn, type Language } from './translations.ts';

/**
 * A label the engine or the viewer words in English, for display on its own.
 *
 * `lore` comes first, then the words the pages share, then the phrases the engine composes:
 * titles, causes of death, grades. `sex` agrees the last of these. Anything unknown, a proper
 * name above all, is returned as written.
 */
export function loreLabel(language: Language | undefined, value: string, sex?: Sex): string {
  const found = translateIn(language, 'lore', value);
  if (language !== 'fr' || found !== value) return found;

  const shared = translateIn('fr', 'common', value);
  if (shared !== value) return shared;

  for (const field of ['title', 'cause', 'grade', 'rank', 'craft']) {
    const composed = frenchPhrase(field, value, sex);
    if (composed !== undefined) return capital(composed);
  }
  return value;
}

/**
 * A byname from Epithets.Judge in French, agreed with the one who bore it. The catalogue holds
 * `masculine|feminine`; an unknown sex takes the masculine, as the source's own register does.
 * A byname the catalogue does not know is returned as written.
 */
export function frenchEpithet(epithet: string, sex: Sex | undefined): string {
  const key = `epithet.${epithet}`;
  const forms = translateIn('fr', 'narrationData', key);
  if (forms === key) return epithet;
  const [masculine, feminine = masculine] = forms.split('|');
  return sex === 'Female' ? feminine : masculine;
}

/** The byname as the reader's language gives it. */
export function localizedEpithet(language: Language | undefined, epithet: string, sex: Sex | undefined): string {
  return language === 'fr' ? frenchEpithet(epithet, sex) : epithet;
}

export function frCount(value: number, singular: string, plural = `${singular}s`): string {
  const unit = value === 1 ? singular : plural;
  const count = value.toLocaleString(translateIn('fr', 'meta', 'numberLocale'));
  return translateIn('fr', 'count', 'format', { count, unit });
}

function localizedCount(value: number, unit: string): string {
  const form = new Intl.PluralRules('fr').select(value);
  const label = translateIn('fr', 'count', `units.${unit}.${form}`);
  const count = value.toLocaleString(translateIn('fr', 'meta', 'numberLocale'));
  return translateIn('fr', 'count', 'format', { count, unit: label });
}

export function standingSentenceFr(
  figure: Figure,
  standing: LifeStanding,
  ctx: LifeContext,
  place: string | undefined,
  interpretationParts: StandingPart[],
): StandingPart[] {
  const parts: StandingPart[] = [];
  const text = (key: string, values: Readonly<Record<string, string | number>> = {}) =>
    parts.push({ type: 'text', text: translateIn('fr', 'biography', key, values) });
  const female = figure.sex === 'Female';
  const subject = translateIn('fr', 'biography', female ? 'subject.female' : 'subject.male');

  text('standing.opening', { age: standing.age, name: figure.name });
  if (standing.position) {
    text('standing.position', { position: loreLabel('fr', standing.position, figure.sex) });
    text(place ? 'standing.place' : 'standing.noPlace', place ? { place } : {});
  } else {
    text('standing.noPosition');
  }

  const household = translateIn(
    'fr',
    'biography',
    `standing.household.${standing.household}.${female ? 'female' : 'male'}`,
  );
  const children = standing.childCount === 0
    ? translateIn('fr', 'biography', 'standing.children.none')
    : standing.childCount === 1
      ? translateIn('fr', 'biography', 'standing.children.one')
      : translateIn('fr', 'biography', 'standing.children.many', {
        count: standing.childCount.toLocaleString(translateIn('fr', 'meta', 'numberLocale')),
      });
  text('standing.householdAndChildren', { subject, household, children });

  if (standing.closest) {
    text('standing.closest', { subject });
    parts.push({ type: 'entity', id: standing.closest.id });
    text('standing.closestReading', { reading: loreLabel('fr', standing.closest.reading) });
  } else {
    text('standing.period');
  }

  if (interpretationParts.length > 0) {
    parts.push(...interpretationParts, {
      type: 'text',
      text: translateIn('fr', 'biography', 'standing.space'),
    });
  }
  if (standing.activeMemories > 0) {
    text('standing.memories', {
      subject,
      count: localizedCount(standing.activeMemories, 'memory'),
    });
  }
  if (!standing.alive && figure.deathYear !== undefined) {
    const past = ctx.endYear - figure.deathYear;
    text('standing.death', {
      subject,
      form: translateIn('fr', 'biography', female ? 'standing.deathForm.female' : 'standing.deathForm.male'),
      year: figure.deathYear,
    });
    text(
      past > 0 ? 'standing.deathAftermath' : 'standing.period',
      past > 0 ? {
        count: localizedCount(past, 'year'),
        subject: translateIn('fr', 'biography', female ? 'standing.deathPossessive.female' : 'standing.deathPossessive.male'),
      } : {},
    );
  }
  return parts;
}

/** The terrain fields a world measured. The engine writes its flag names in one comma-separated list. */
export function terrainFields(language: Language | undefined, value: string): string {
  return value.split(', ').map((field) => loreLabel(language, field)).join(', ');
}
