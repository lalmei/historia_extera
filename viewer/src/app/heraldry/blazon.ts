import { capital } from '../i18n/french.ts';
import { translateIn, type Language } from '../i18n/translations.ts';
import { isMetal, type Arms, type Band, type Bearing, type Field, type Tincture } from './arms.ts';

/**
 * Arms put into words, in the manner of each language: "Azure, a sun Or", "D'azur au soleil d'or".
 *
 * The words live in the `heraldry` part of the language files. This file holds the order they come
 * in, which differs, and the articles. A noun is written `sun|a|suns` in English and
 * `soleil|m|soleils` in French.
 */
export function blazon(arms: Arms, language: Language): string {
  return language === 'fr' ? inFrench(arms) : inEnglish(arms, language);
}

/** The key a figure is named under. French has one word for a disc of metal and another for one of colour. */
export function figureKey({ figure, tincture }: Bearing): string {
  if (figure !== 'roundel') return `figure.${figure}`;
  return tincture !== 'counterchanged' && isMetal(tincture) ? 'figure.roundelOfMetal' : 'figure.roundel';
}

function noun(language: Language, key: string): { one: string; mark: string; many: string } {
  const [one, mark = '', many = one] = translateIn(language, 'heraldry', key).split('|');
  return { one, mark, many };
}

const word = (language: Language, key: string) => translateIn(language, 'heraldry', key);

function inEnglish(arms: Arms, language: Language): string {
  const t = (key: string) => word(language, key);
  const tincture = (one: Tincture) => t(`tincture.${one}`);

  const field = (of: Field): string => {
    if (of.kind === 'plain') return tincture(of.of[0]);
    if (of.kind === 'divided') {
      return `${t(`division.${of.by}`)}${of.edge ? ` ${t(`edge.${of.edge}`)}` : ''} ${tincture(of.of[0])} and ${tincture(of.of[1])}`;
    }
    return translateIn(language, 'heraldry', `pattern.${of.by}`, { a: tincture(of.of[0]), b: tincture(of.of[1]) });
  };
  const bearing = (one: Bearing): string => {
    const { one: single, mark, many } = noun(language, figureKey(one));
    const what = one.count === 1 ? `${mark} ${single}` : `${t(`count.${one.count}`)} ${many}`;
    return `${what} ${one.tincture === 'counterchanged' ? t('counterchanged') : tincture(one.tincture)}`;
  };
  const named = (one: Band): string => {
    const { one: single, mark } = noun(language, `band.${one.name}`);
    const edge = one.edge ? ` ${t(`edge.${one.edge}`)}` : '';
    return `${mark} ${single}${edge} ${tincture(one.tincture)}`;
  };

  const middle = arms.bands.filter((one) => !beside(one));
  const clauses: string[] = [];
  let rest = arms.bearing;
  for (const one of middle) {
    if (one.bearing) clauses.push(`on ${named(one)} ${bearing(one.bearing)}`);
    else if (rest) {
      clauses.push(`${named(one)} between ${bearing(rest)}`);
      rest = undefined;
    } else clauses.push(named(one));
  }
  if (rest) clauses.unshift(bearing(rest));
  for (const one of arms.bands.filter(beside)) {
    clauses.push(one.bearing ? `on ${named(one)} ${bearing(one.bearing)}`
      : one.name === 'bordure' ? `all within ${named(one)}` : named(one));
  }
  if (arms.crowned) clauses.push(t('crowned'));
  return [field(arms.field), ...clauses].join(', ');
}

/** Bands that stand beside the figures of the field and not among them. */
const beside = ({ name }: Band): boolean =>
  name === 'chief' || name === 'base' || name === 'bordure' || name === 'label';

const vowel = /^[aeiouyàâéèêîôûœ]/i;

/** "au soleil", "à la tour", "à l'épée", "à trois soleils". */
function withA(one: string, gender: string): string {
  return vowel.test(one) ? `à l’${one}` : gender === 'f' ? `à la ${one}` : `au ${one}`;
}

function inFrench(arms: Arms): string {
  const t = (key: string) => word('fr', key);
  const tincture = (one: Tincture) => t(`tincture.${one}`);
  const painted = (one: Bearing) => one.tincture === 'counterchanged' ? t('counterchanged') : tincture(one.tincture);

  const field = (of: Field): string => {
    if (of.kind === 'plain') return tincture(of.of[0]);
    if (of.kind === 'divided') {
      return `${t(`division.${of.by}`)}${of.edge ? ` ${t(`edge.${of.edge}`)}` : ''} ${tincture(of.of[0])} et ${tincture(of.of[1])}`;
    }
    return translateIn('fr', 'heraldry', `pattern.${of.by}`, { a: tincture(of.of[0]), b: tincture(of.of[1]) });
  };
  const standing = (one: Bearing): string => {
    const { one: single, mark, many } = noun('fr', figureKey(one));
    return `${one.count === 1 ? withA(single, mark) : `à ${t(`count.${one.count}`)} ${many}`} ${painted(one)}`;
  };
  /** "d'un soleil d'or", "de trois soleils d'or", after a participle. */
  const by = (one: Bearing): string => {
    const { one: single, mark, many } = noun('fr', figureKey(one));
    return `${one.count === 1 ? `d’${mark === 'f' ? 'une' : 'un'} ${single}` : `de ${t(`count.${one.count}`)} ${many}`} ${painted(one)}`;
  };
  const named = (one: Band): { text: string; e: string } => {
    const { one: single, mark } = noun('fr', `band.${one.name}`);
    const e = mark === 'f' ? 'e' : '';
    return { text: `${withA(single, mark)}${one.edge ? ` ${t(`edge.${one.edge}`)}${e}` : ''} ${tincture(one.tincture)}`, e };
  };
  const whole = (one: Band, around?: Bearing): string => {
    const { text, e } = named(one);
    if (one.bearing) return `${text} chargé${e} ${by(one.bearing)}`;
    return around ? `${text} accompagné${e} ${by(around)}` : text;
  };

  const clauses: string[] = [];
  let rest = arms.bearing;
  for (const one of arms.bands.filter((each) => !beside(each))) {
    clauses.push(whole(one, one.bearing ? undefined : rest));
    if (!one.bearing) rest = undefined;
  }
  if (rest) clauses.unshift(standing(rest));
  clauses.push(...arms.bands.filter(beside).map((one) => whole(one)));
  if (arms.crowned) clauses.push(t('crowned'));

  // The first clause runs on from a plain field, and is set apart from a field of two colours.
  const [head, ...others] = clauses;
  const start = field(arms.field);
  const joined = head ? `${start}${arms.field.kind === 'plain' ? ' ' : ', '}${head}` : start;
  return capital([joined, ...others].join(', '));
}
