import { translateIn } from './i18n/translations.ts';
import type { ExportWorld, FormationStage, WorldBirth } from './types.ts';

export interface ToldStage {
  kind: FormationStage['kind'];
  title: string;
  text: string;
  when: string;
  /** Absent for a moment rather than a stretch of time. */
  lasting?: string;
}

/** A finished world's birth, from its own export. Undefined for exports older than the account. */
export function birthOf(world: ExportWorld): WorldBirth | undefined {
  const { name, kind, designation, parentName, formation, cosmology: c } = world;
  if (!formation?.length) return;
  return {
    name, kind, designation, parentName, formation,
    galaxy: c.galaxy,
    star: { class: c.starClass, radiusSolar: c.starRadiusSolar, luminositySolar: c.luminositySolar },
    home: { semiMajorAxisAu: c.orbitalDistanceAu, massEarth: c.parentGiantMassEarth ?? c.worldMassEarth },
    neighbours: c.companions.filter((body) => body.role !== 'HostGiant'),
    moons: c.homeMoons,
  };
}

/** The birth up to the land the plates start from, where its animation ends. */
export function beforePlates(birth: WorldBirth): WorldBirth {
  return { ...birth, formation: birth.formation.filter(({ kind }) => kind !== 'ComplexLife') };
}

/** Two figures are all these ages are good for. */
const rough = (value: number) => Number(value.toPrecision(2));

/** A length of time given in millions of years, in the unit a reader would use. */
export function deepTime(myr: number, language: string): string {
  let [unit, value] = ['years', rough(myr * 1e6)];
  if (value >= 1e9) [unit, value] = ['billion', value / 1e9];
  else if (value >= 1e6) [unit, value] = ['million', value / 1e6];
  const n = value.toLocaleString(language);
  return translateIn(language, 'formation', unit === 'years' ? unit : `${unit}.${value < 2 ? 'one' : 'other'}`, { n });
}

/** The engine's formation stages in words. */
export function tellFormation(
  { name, parentName, formation }: Pick<WorldBirth, 'name' | 'parentName' | 'formation'>,
  language: string,
): ToldStage[] {
  const tr = (key: string, values?: Record<string, string | number>) =>
    translateIn(language, 'formation', key, values);
  return formation.map(({ kind, startMyr, durationMyr, massEarth = 0, count = 0 }) => {
    const span = deepTime(durationMyr, language);
    const values = {
      name,
      parent: parentName ?? name,
      span,
      count,
      mass: rough(massEarth).toLocaleString(language),
      percent: rough(massEarth * 100).toLocaleString(language),
    };
    const text = `stage.${kind}.text`;
    return {
      kind,
      title: tr(`stage.${kind}.title`, values),
      text: tr(kind === 'HomeMoons' ? `${text}.${count === 1 ? 'one' : 'other'}` : text, values),
      when: startMyr ? tr('after', { span: deepTime(startMyr, language) }) : tr('start'),
      lasting: durationMyr ? tr('during', { span }) : undefined,
    };
  });
}
