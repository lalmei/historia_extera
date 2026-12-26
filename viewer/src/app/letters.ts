import { frenchArticle, capital, phrase } from './i18n/french.ts';
import type { Language } from './i18n/translations.ts';
import type { World } from './store.ts';
import type { EntityId, Figure, LettersRung, LettersStep, Sex } from './types.ts';

const RUNGS: readonly LettersRung[] = ['None', 'Copyist', 'Secretary', 'Keeper', 'Master', 'Rector'];

/** The realm's word for a rung, on its own line. A people's own word is kept as its author wrote it. */
export function lettersTitle(language: Language | undefined, title: string, sex?: Sex): string {
  return capital(phrase(language, 'post', title, sex));
}

/**
 * What goes before the link to the house a post is in: "Keeper of the " or « Conservatrice de la ».
 */
export function beforeHouse(world: World, language: Language | undefined, title: string, house: EntityId, sex?: Sex): string {
  const said = lettersTitle(language, title, sex);
  return language === 'fr' ? `${said} ${frenchArticle('de', world.nameOf(house)).prefix}` : `${said} of the `;
}

/** A career as a reader standing in `year` knows it: what was lost later is not lost yet. */
export function lettersAt(figure: Figure, year: number): LettersStep[] {
  return figure.letters
    .filter((step) => step.fromYear <= year)
    .map((step) => (step.toYear !== undefined && step.toYear > year ? { ...step, toYear: undefined, cause: undefined } : step));
}

/** The highest post in a house somebody ever had, the first time they had it. */
export function highestPost(figure: Figure): LettersStep | undefined {
  return figure.letters
    .filter((step) => step.houseId !== undefined)
    .sort((a, b) => RUNGS.indexOf(b.rung) - RUNGS.indexOf(a.rung) || a.fromYear - b.fromYear)[0];
}
