import type { Figure, Residence } from './types.ts';

/** The recorded residence at the end of an in-lifespan year, if the record reaches that year. */
export function residenceAt(
  figure: Pick<Figure, 'birthYear' | 'deathYear' | 'residences'>,
  year: number,
): Residence | undefined {
  if (year < figure.birthYear || (figure.deathYear !== undefined && year > figure.deathYear)) {
    return undefined;
  }

  // The export orders spans by start year. An upper bound also resolves same-year moves
  // in record order, leaving the person at the final place of residence for that year.
  const spans = figure.residences ?? [];
  let low = 0;
  let high = spans.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (spans[middle].fromYear <= year) low = middle + 1;
    else high = middle;
  }
  return spans[low - 1];
}
