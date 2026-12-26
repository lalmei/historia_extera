import type { World } from './store.ts';
import type { Settlement } from './types.ts';

/** The day the author ends the world, or undefined when the history simply stops. */
export const endingOf = (world: World) => world.export.authored?.ending;

/** Whether a town stood until that day. No town outlasts it. */
export function endedWithWorld(world: World, town: Settlement): boolean {
  const ending = endingOf(world);
  return ending !== undefined && town.abandonedYear === ending.year;
}

/** Whether a town stands when the history stops, or stood on the eve of the last day. */
export const stoodAtTheEnd = (world: World, town: Settlement): boolean =>
  town.abandonedYear === undefined || endedWithWorld(world, town);

/** Whether nobody was left in a town before the history stopped. The last day itself empties no town in this sense. */
export const emptied = (world: World, town: Settlement | undefined): boolean =>
  town !== undefined && !stoodAtTheEnd(world, town);

export interface Toll {
  towns: number;
  died: number;
  atSea: number;
  unknown: number;
  survived: number;
}

/** What the last day took, and who is known to have come out of it. */
export function tollOf(world: World): Toll | undefined {
  const ending = endingOf(world);
  if (!ending) return undefined;

  const toll: Toll = { towns: 0, died: 0, atSea: 0, unknown: 0, survived: 0 };
  for (const town of world.export.settlements) if (endedWithWorld(world, town)) toll.towns++;
  for (const figure of world.export.figures) {
    if (figure.deathCause === 'WorldEnded') toll.died++;
    else if (figure.fate === 'AtSea') toll.atSea++;
    else if (figure.fate === 'Unknown') toll.unknown++;
    else if (figure.fate === 'Survived') toll.survived++;
  }

  return toll;
}
