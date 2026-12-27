import { translateIn, translationTree } from './translations.ts';

/**
 * French wording for phrases and names the engine composes in English.
 *
 * The export is identical whatever the reader's language, so these are translated on display.
 * All vocabulary lives in `fr.json`: `narrationData` for phrases, `names` for the nouns that
 * proper names are built on. This file only holds the grammar that joins them.
 */

export type ArticleMark = 'le' | 'de' | 'au';

type Tree = Readonly<Record<string, unknown>>;

interface Pattern {
  source: RegExp;
  slots: string[];
  target: string;
}

const patterns = new Map<string, Pattern[]>();
/** Vowels, and the few catalog words whose h is silent. Invented names keep theirs aspirated. */
const vowel = /^(?:[aeiouàâäéèêëîïôöùûüœæ]|h(?:abitants|omme|oplite|iérophante)\b)/i;

function group(name: string): Tree {
  const found = translationTree('fr', 'narrationData')[name];
  return typeof found === 'object' && found !== null ? found as Tree : {};
}

/** Nouns that head a translated name, with their gender: `Bataille` → `f`. */
const genders = new Map<string, string>();
const nouns = new Map<string, string>();
for (const [english, entry] of Object.entries(translationTree('fr', 'names'))) {
  if (typeof entry !== 'string') continue;
  const [french, gender] = entry.split('|');
  nouns.set(english, french);
  genders.set(french, gender);
}

/** Realms that an author named after a whole people: "l’armée des Tobbins". */
const peoples = new Set<string>();

export function namePeople(name: string): void {
  if (/s$/.test(name)) peoples.add(name);
}

/** Whether `text`, a name or the rest of a sentence, begins with such a realm. */
function startsWithPeople(text: string): boolean {
  const word = /^[\p{L}’'-]+(?: [\p{L}’'-]+)*/u.exec(text)?.[0] ?? '';
  for (const name of peoples) if (word === name || word.startsWith(`${name} `)) return true;
  return false;
}

/**
 * The article or contraction to put before `text`, and how many of its characters it replaces.
 *
 * `de` before "la peste" gives "de ", before "le croup" gives "du " in place of "le ", before a
 * vowel gives "d’". A translated name takes the article of its noun: "de la Bataille de Sonka".
 * An invented name takes none.
 */
export function frenchArticle(mark: ArticleMark, text: string): { prefix: string; drop: number } {
  if (mark !== 'le') {
    if (startsWithPeople(text)) return { prefix: mark === 'de' ? 'des ' : 'aux ', drop: 0 };
    // An author may describe a person where a name was lost: "Le premier gardien".
    const described = /^L(?:es?|a) (?=\p{Ll})/u.exec(text)?.[0].toLowerCase();
    if (described === 'le ') return { prefix: mark === 'de' ? 'du ' : 'au ', drop: 3 };
    if (described === 'les ') return { prefix: mark === 'de' ? 'des ' : 'aux ', drop: 4 };
    if (described) return { prefix: mark === 'de' ? 'de la ' : 'à la ', drop: 3 };
    if (text.startsWith('le ')) return { prefix: mark === 'de' ? 'du ' : 'au ', drop: 3 };
    if (text.startsWith('les ')) return { prefix: mark === 'de' ? 'des ' : 'aux ', drop: 4 };
  }

  const [first = '', second = ''] = text.split(/\s+/, 2);
  const gender = genders.get(first) ??
    (/^(?:\d+e|\p{Lu}\p{L}+ième|Nouve(?:au|l|lle))$/u.test(first) ? genders.get(capital(second)) : undefined);
  const elided = vowel.test(text);

  if (gender) {
    const article = elided ? 'l’' : gender === 'f' ? 'la ' : 'le ';
    if (mark === 'le') return { prefix: article, drop: 0 };
    if (article === 'le ') return { prefix: mark === 'de' ? 'du ' : 'au ', drop: 0 };
    return { prefix: `${mark === 'de' ? 'de' : 'à'} ${article}`, drop: 0 };
  }

  if (mark === 'le') return { prefix: '', drop: 0 };
  if (mark === 'au') return { prefix: 'à ', drop: 0 };
  return { prefix: elided ? 'd’' : 'de ', drop: 0 };
}

/** Whether the noun that heads a translated name is feminine: "Lame de Volus", not "Livre de Tobbin". */
export function isFeminineName(name: string): boolean {
  return genders.get(name.split(' ', 1)[0]) === 'f';
}

/** `que`, its compounds and `de`, alone at the end of what was said so far: not the end of "revendique". */
const beforeVowel = /(?<!\p{L})((?:(?:lors|puis|quoi|jus)?qu|d))e $/iu;

/** What comes before `said`, with "que" and "de" cut short before a vowel: "ce qu’Aurel vit". */
export function elide(before: string, said: string): string {
  return vowel.test(said) ? before.replace(beforeVowel, '$1’') : before;
}

export function withArticle(mark: ArticleMark, text: string): string {
  const { prefix, drop } = frenchArticle(mark, text);
  return prefix + text.slice(drop);
}

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const ordinals: Readonly<Record<string, string>> = {
  Second: 'Deuxième', Third: 'Troisième', Fourth: 'Quatrième', Fifth: 'Cinquième',
  Sixth: 'Sixième', Seventh: 'Septième', Eighth: 'Huitième', Ninth: 'Neuvième', Tenth: 'Dixième',
  // Only a library or a university is named so, and both nouns are feminine.
  New: 'Nouvelle', Latest: 'Dernière',
};

/** "Second Siege of Przeg" → "Deuxième siège de Przeg". Anything else is returned as written. */
export function frenchName(name: string): string {
  const plague = /^(\w+) (\w+)$/.exec(name);
  if (plague) {
    const noun = nouns.get(plague[2]);
    const key = `adjective.${plague[1]}`;
    const adjective = translateIn('fr', 'names', key);
    if (noun && adjective !== key) return `${noun} ${adjective}`;
  }

  const match = /^(?:(\w+) )?(\w+) of (.+)$/.exec(name);
  if (!match) return name;
  const noun = nouns.get(match[2]);
  if (!noun) return name;

  const numeral = /^(\d+)(?:st|nd|rd|th)$/.exec(match[1] ?? '');
  const ordinal = match[1] === undefined ? '' : numeral ? `${numeral[1]}e` : ordinals[match[1]];
  if (ordinal === undefined) return name;

  const succession = /^the (.+) Succession$/.exec(match[3]);
  const subject = succession
    ? `de succession ${withArticle('de', succession[1])}`
    : withArticle('de', frenchName(match[3].replace(/^the (?=\w+ of )/, '')));
  return `${ordinal ? `${ordinal} ${noun.toLowerCase()}` : noun} ${subject}`;
}

/** "Balgrimsalmi, the 3rd moon of Isafjordvik" → "Balgrimsalmi, 3e lune d’Isafjordvik". */
export function frenchDesignation(value: string): string {
  const moon = /^(.+), the (\d+)(?:st|nd|rd|th) moon of (.+)$/.exec(value);
  if (moon) {
    return translateIn('fr', 'names', 'designation.moon', {
      name: moon[1],
      index: moon[2] === '1' ? '1re' : `${moon[2]}e`,
      parent: withArticle('de', moon[3]),
    });
  }
  const system = /^The planet (.+) of the (.+) system$/.exec(value);
  if (system) {
    return translateIn('fr', 'names', 'designation.system', {
      name: system[1], parent: withArticle('de', system[2]),
    });
  }
  const planet = /^The planet (.+)$/.exec(value);
  return planet ? translateIn('fr', 'names', 'designation.planet', { name: planet[1] }) : value;
}

function patternsIn(name: string): Pattern[] {
  const known = patterns.get(name);
  if (known) return known;

  const found: Pattern[] = [];
  for (const [source, target] of Object.entries(group(name))) {
    if (typeof target !== 'string' || !source.includes('{')) continue;
    const slots: string[] = [];
    const expression = source.split(/(\{\w+\})/).map((piece) => {
      const slot = /^\{(\w+)\}$/.exec(piece)?.[1];
      if (!slot) return piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      slots.push(slot);
      return slot === 'n' ? '([\\d,]+)' : '(.+?)';
    }).join('');
    found.push({ source: new RegExp(`^${expression}$`), slots, target });
  }
  patterns.set(name, found);
  return found;
}

function exact(name: string, value: string): string | undefined {
  const entries = group(name);
  const found = Object.prototype.hasOwnProperty.call(entries, value) ? entries[value] : undefined;
  return typeof found === 'string' ? found : undefined;
}

function translated(name: string, value: string): string | undefined {
  const fixed = exact(name, value);
  if (fixed !== undefined) return fixed;

  for (const { source, slots, target } of patternsIn(name)) {
    const match = source.exec(value);
    if (!match) continue;

    const filled: Record<string, string> = {};
    let complete = true;
    slots.forEach((slot, index) => {
      const text = match[index + 1];
      if (slot === 'n') filled[slot] = text.replaceAll(',', '\u202f');
      else if (slot === 'name') filled[slot] = frenchName(text);
      // Any text at all, kept as written: a file name, a status, a second message.
      else if (slot.startsWith('raw')) filled[slot] = text;
      else if (slot === 'known') {
        // A name only counts here if the catalog can translate it: "the Bitter Sickness".
        filled[slot] = frenchName(text);
        if (filled[slot] === text) complete = false;
      }
      else {
        const word = translated(slot, text);
        if (word === undefined) complete = false;
        else filled[slot] = word;
      }
    });
    if (!complete) continue;

    return target.replace(/\{(?:(le|de|au):)?(\w+)\}/g, (_, mark: ArticleMark | undefined, slot) =>
      mark ? withArticle(mark, filled[slot]) : filled[slot]);
  }
  return undefined;
}

/**
 * One engine phrase in French, or undefined when the catalog does not know it.
 *
 * `field` names the `event.data` key or the vocabulary to look in first; the shared `text`
 * vocabulary comes next. An entry written `masculin|féminin` agrees with `sex`.
 */
export function frenchPhrase(field: string, value: string, sex?: string): string | undefined {
  const found = translated(field, value) ?? translated('text', value);
  if (found === undefined) return undefined;
  const [masculine, feminine = masculine] = found.split('|');
  return sex === 'Female' ? feminine : masculine;
}

/** A figure the engine wrote as "4,100", "6.94" or "40%", spaced and pointed as in French. */
export function frenchNumber(value: string): string | undefined {
  if (!/^\d[\d,]*(?:\.\d+)?%?$/.test(value)) return undefined;
  return value.replaceAll(',', '\u202f').replace('.', ',').replace('%', '\u00a0%');
}

/** Measures the viewer formatted with a decimal point, "6.94 km/s", as the reader writes them. */
export function decimals(language: string | undefined, text: string): string {
  return language === 'fr' ? text.replace(/(\d)\.(?=\d)/g, '$1,') : text;
}

/** An engine phrase in the reader's language, as written when it has no translation. */
export function phrase(
  language: string | undefined,
  field: string,
  value: string,
  sex?: string,
): string {
  if (language !== 'fr') return value;
  // An act is catalogued with the preposition its object takes: "prend la défense {de}". Shown
  // without that object, it ends where the mark stood.
  return (frenchPhrase(field, value, sex) ?? value).replace(/\s*\{(?:le|de|au)\}$/, '').trimEnd();
}

/** A message about a file, a run or the server, in the reader's language where it is known. */
export function errorMessage(language: string | undefined, message: string): string {
  return phrase(language, 'error', message);
}

/**
 * What the engine found wrong in the reader's own files. English when it is a fault the catalog does
 * not know, which is better than saying nothing of it.
 */
export function faultMessage(language: string | undefined, message: string): string {
  const said = phrase(language, 'dataFault', message);
  // A file is called what it is called, at the start of a sentence too.
  return /^\S+\.\w+/.test(said) ? said : said.charAt(0).toUpperCase() + said.slice(1);
}
