import { capital, frenchArticle, type ArticleMark } from '../i18n/french.ts';
import { translateIn, translationTree, type Language, type LinkedPart } from '../i18n/translations.ts';
import type { EntityId } from '../types.ts';

/**
 * Lines about a place, with names and common nouns put into them.
 *
 * `{x}` is a name or a noun alone, `{de:x}` joins "de" to it ("d’orge", "de loups"), `{du:x}` some of it ("de l’orge",
 * "des loups"), `{le:x}` the noun with its article, `{au:x}` "to it", and `{cap:…}` starts a sentence. English lines
 * have `{the:x}`, for a name that takes one: a shrine or a house of letters, never a realm. French nouns are kept with
 * their article in the language file, because nothing else says their gender.
 */
export type Value = { id: EntityId } | { name: string } | { noun: string };
export type Values = Record<string, Value | undefined>;

const ARTICLE = /^(?:les |le |la |l’)/;
/** Vowels, and the nouns in our lists whose h is silent. */
const ELIDED = /^(?:[aeiouàâéèêëîïôûœ]|h(?:uî|ui|ipp|yè|erb|ibi))/i;
const SOME: Record<string, string> = { 'le ': 'du ', 'la ': 'de la ', 'l’': 'de l’', 'les ': 'des ' };
const TO: Record<string, string> = { 'le ': 'au ', 'la ': 'à la ', 'l’': 'à l’', 'les ': 'aux ' };

function nounText(language: Language, mark: string | undefined, noun: string): string {
  if (language !== 'fr') return mark === 'the' ? `the ${noun}` : noun;
  const article = ARTICLE.exec(noun)?.[0] ?? '';
  const bare = noun.slice(article.length);
  if (mark === 'le') return noun;
  if (mark === 'de') return (ELIDED.test(bare) ? 'd’' : 'de ') + bare;
  if (mark === 'du') return (SOME[article] ?? 'de ') + bare;
  if (mark === 'au') return (TO[article] ?? 'à ') + bare;
  return bare;
}

/** What stands before a name, and how much of the name it swallows. */
function before(language: Language, mark: string | undefined, name: string, id?: EntityId): { prefix: string; drop: number } {
  if (language === 'fr') {
    if (!mark || mark === 'the') return { prefix: '', drop: 0 };
    return frenchArticle((mark === 'du' ? 'de' : mark) as ArticleMark, name);
  }
  return { prefix: mark === 'the' && !id?.startsWith('civ:') && !/^the /i.test(name) ? 'the ' : '', drop: 0 };
}

export function fill(language: Language, template: string, values: Values, nameOf: (id: EntityId) => string): LinkedPart[] {
  const parts: LinkedPart[] = [];
  const say = (text: string) => {
    const last = parts.at(-1);
    if (last?.type === 'text') last.text += text;
    else if (text) parts.push({ type: 'text', text });
  };
  let end = 0;
  for (const token of template.matchAll(/\{(cap:)?(?:(the|le|de|du|au):)?(\w+)\}/g)) {
    say(template.slice(end, token.index));
    end = token.index + token[0].length;
    const [whole, cap, mark, key] = token;
    const value = values[key];
    if (!value) {
      say(whole);
      continue;
    }

    if ('noun' in value) {
      const text = nounText(language, mark, value.noun);
      say(cap ? capital(text) : text);
      continue;
    }

    const name = 'id' in value ? nameOf(value.id) : value.name;
    const { prefix, drop } = before(language, mark, name, 'id' in value ? value.id : undefined);
    if ('id' in value && !drop) {
      say(cap ? capital(prefix) : prefix);
      parts.push({ type: 'entity', id: value.id });
    } else say(cap ? capital(prefix + name.slice(drop)) : prefix + name.slice(drop));
  }

  say(template.slice(end));
  return parts;
}

export function plain(parts: LinkedPart[], nameOf: (id: EntityId) => string): string {
  return parts.map((part) => (part.type === 'text' ? part.text : nameOf(part.id))).join('');
}

function at(language: Language, namespace: string, key: string): unknown {
  let node: unknown = translationTree(language, namespace);
  for (const step of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[step];
  return node;
}

export function hasWords(language: Language, namespace: string, key: string): boolean {
  return at(language, namespace, key) !== undefined;
}

/** How often each way of saying a line was used, so that a text does not repeat itself while others are left. */
export type Said = Map<string, number>;

/**
 * A line that may be said in several ways, always the same one for the same `of`.
 *
 * With `said` it takes the one used least in the text so far. `fits` leaves out ways that would be wrong here.
 */
export function variant(
  language: Language, namespace: string, key: string, of: string, fits: (way: string) => boolean = () => true, said?: Said,
): string {
  const node = at(language, namespace, key);
  if (typeof node !== 'object' || node === null) return translateIn(language, namespace, key);
  let sum = 7;
  for (const letter of of) sum = (sum * 31 + letter.charCodeAt(0)) % 99991;
  const ways = Object.keys(node).filter(fits);
  let best = `${key}.${ways[sum % ways.length]}`;
  if (said) {
    for (let i = 1; i < ways.length; i++) {
      const other = `${key}.${ways[(sum + i) % ways.length]}`;
      if ((said.get(other) ?? 0) < (said.get(best) ?? 0)) best = other;
    }
    said.set(best, (said.get(best) ?? 0) + 1);
  }
  return translateIn(language, namespace, best);
}
