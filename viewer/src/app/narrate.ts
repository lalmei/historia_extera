import { kindOf, type EntityId, type HistoryEvent, type Sex } from './types.ts';
import { translateIn } from './i18n/translations.ts';
import {
  frenchArticle,
  frenchDesignation,
  frenchNumber,
  frenchPhrase,
  type ArticleMark,
} from './i18n/french.ts';
import { frenchEpithet } from './i18n/lore.ts';
import { phrase } from './i18n/french.ts';

/**
 * Renders an event using the template the engine shipped for its kind.
 *
 * This is the payoff of putting templates in the export: the viewer has no
 * per-event-kind knowledge at all. When Milestone 6 adds wars and battles, or
 * Milestone 8 adds plagues and artifacts, they render correctly here without a
 * line of viewer code changing. A `switch` on event kind would have to be kept in
 * sync across a language boundary, and would not be.
 *
 * The grammar is small and must match `HistoryEngine.Events.Narration` exactly:
 *
 *   - `{subject}` `{object}` `{location}` — entity slots, emitted as segments so
 *     the caller can turn them into cross-links.
 *   - `{data:key}` — plain text from the event's data payload.
 *   - `{extra:kind}` — the first entity of that short kind prefix (`hol`, `rel`, `civ`, …) among
 *     the event's `extra` ids, emitted as a link like the named slots. Absent when the event
 *     carries none of that kind, which is what lets one template hold several mutually exclusive
 *     clauses — a journey's reason is a holy site, a faith or a realm depending on the errand.
 *   - `{self}` `{other}` — the figure whose page is being read, and the other
 *     figure among subject and object.
 *   - `{as:key}` `{not:key}` `{self:subject}` (also object, location, extra) —
 *     role tests that succeed as empty text.
 *   - `{cap}` — capitalize the next letter. A leading `the`/`a`/`an` is also
 *     capitalized, so a house line can start `{the}{subject}`. A dropped prefix
 *     still needs `{cap}`.
 *   - `{a}` `{an}` — the indefinite article matching the next word. `{the}` is `the`,
 *     unless that word is already `the`.
 *   - `{they:slot}` `{them:slot}` `{their:slot}` — a pronoun for the named figure
 *     in that slot. Absent sex falls back to they/them/their.
 *   - `[ ... ]` — optional segment, dropped whole if any placeholder inside it is
 *     absent. Segments nest.
 *
 * A `Kind.self` template, when present, is the same fact told from that figure's
 * point of view. Numbered keys (`Kind.1`) and a `voice` data field (`Kind.elective`)
 * are other wordings of the same fact, selected by the engine; a voice may carry numbered
 * wordings of its own (`Kind.elective.1`). The viewer only looks them up.
 *
 * `meta.narrationSyntaxVersion` guards against the grammar changing under us.
 */
export const NARRATION_SYNTAX_VERSION = 4;

export const SELF_KEY_SUFFIX = '.self';

export const VOICE_DATA_KEY = 'voice';

/** Must match `Narration.VariantMix` so numbered templates pick the same line. */
export const VARIANT_MIX = 2654435761;

export type NarrationPart =
  | { type: 'text'; text: string }
  | { type: 'entity'; id: EntityId };

type Mark = 'cap' | 'a' | 'the' | ArticleMark;

type RawPart =
  | NarrationPart
  | { type: 'mark'; mark: Mark };

/**
 * Renders to parts rather than a string, so entity slots can become links.
 * `narrateText` wraps this for the plain-text cases.
 */
export function narrate(
  event: HistoryEvent,
  templates: Record<string, string>,
  nameOf: (id: EntityId) => string,
  viewpoint?: EntityId,
  sexOf?: (id: EntityId) => Sex | undefined,
  campaignRole?: string,
): NarrationPart[] {
  const template = templateFor(event, templates, viewpoint, campaignRole);
  const parts = renderTemplate(template, event, nameOf, viewpoint, sexOf);

  if (viewpoint && parts.length === 0) {
    return renderTemplate(templateFor(event, templates), event, nameOf, viewpoint, sexOf);
  }

  return parts;
}

export function narrateText(
  event: HistoryEvent,
  templates: Record<string, string>,
  nameOf: (id: EntityId) => string,
  viewpoint?: EntityId,
  sexOf?: (id: EntityId) => Sex | undefined,
  campaignRole?: string,
): string {
  return narrate(event, templates, nameOf, viewpoint, sexOf, campaignRole)
    .map((part) => (part.type === 'text' ? part.text : nameOf(part.id)))
    .join('');
}

/** Consecutive events of the same year, in the order they were given. */
export function stitchYears(events: HistoryEvent[]): HistoryEvent[][] {
  const groups: HistoryEvent[][] = [];

  for (const event of events) {
    const last = groups[groups.length - 1];
    if (last && last[0].year === event.year) last.push(event);
    else groups.push([event]);
  }

  return groups;
}

/**
 * Whether a stitched year-group needs a hard line break between its events rather
 * than a plain joining space.
 *
 * A figure's own `.self` templates are deliberately subjectless ("Moved to
 * Viitanes.") because the page they appear on already supplies the subject. That
 * is the right call read alone, but stitched with a bare space right after a
 * fully-subjected third-party sentence from the same year ("Pentius died, of old
 * age."), it reads as a continuation of that sentence rather than a second, unrelated
 * event — a garden path a reader has to backtrack out of. Off a figure's page every
 * event carries its own explicit subject, so the same space-joined stitching reads
 * as connected prose (`"X was founded by Y. Y rose under Z."`) and is left alone.
 * Mirrors the `self` test `templateFor` uses to pick `.self` templates in the first
 * place, so the two stay in lockstep.
 */
export function separateStitchedEvents(viewpoint?: EntityId): boolean {
  return Boolean(viewpoint) && kindOf(viewpoint!) === 'fig';
}

/**
 * The template key the engine selected: a role the caller supplied, a factual voice, a
 * numbered variant mixed from the event id, a `.self` line, or the world wording.
 *
 * `campaignRole` is how a commander, a soldier and a besieged townsman read the same
 * `BattleFought` event differently — a `CampaignRole` (see `types.ts`) lowercased with
 * no separators (`'enduredsiege'`), looked up by the caller from that figure's own
 * `campaigns` list rather than carried in the event's data, because one shared event
 * cannot hold three people's different relationships to it. Must match the same
 * priority `Narration.TemplateFor(HistoryEvent, EntityId, string?)` gives it.
 */
export function templateFor(
  event: HistoryEvent,
  templates: Record<string, string>,
  viewpoint?: EntityId,
  campaignRole?: string,
): string {
  const kind = event.kind;
  const voice = event.data?.[VOICE_DATA_KEY];
  const self = viewpoint !== undefined && kindOf(viewpoint) === 'fig';

  if (self && campaignRole && templates[`${kind}.${campaignRole}${SELF_KEY_SUFFIX}`]) {
    return templates[`${kind}.${campaignRole}${SELF_KEY_SUFFIX}`];
  }

  if (voice && self && templates[`${kind}.${voice}${SELF_KEY_SUFFIX}`]) {
    return variant(event.id, numberedKeys(`${kind}.${voice}`, SELF_KEY_SUFFIX, templates), templates);
  }

  if (self && templates[`${kind}${SELF_KEY_SUFFIX}`]) {
    return variant(event.id, numberedKeys(kind, SELF_KEY_SUFFIX, templates), templates);
  }

  if (voice && templates[`${kind}.${voice}`]) {
    return variant(event.id, numberedKeys(`${kind}.${voice}`, '', templates), templates);
  }

  const keys = numberedKeys(kind, '', templates);
  if (keys.length > 1) return templates[keys[variantIndex(event.id, keys.length)]];

  return templates[kind] ?? templates.Unknown ?? 'Something happened.';
}

/** One of a family of wordings, chosen by event id exactly as `Narration.Variant` chooses it. */
function variant(eventId: number, keys: string[], templates: Record<string, string>): string {
  return templates[keys[variantIndex(eventId, keys.length)]];
}

export function variantIndex(eventId: number, count: number): number {
  if (count <= 1) return 0;
  return ((Math.imul(eventId, VARIANT_MIX) >>> 0) % count);
}

/**
 * The parts of an event no template prints: leftover data, and the entities it is only
 * indexed under.
 *
 * Templates are prose and are allowed to leave things out — a coronation reads better without
 * the new king's age in it, and a battle without the id of the war it belongs to. Everything
 * they leave out is still in the export, and this is what lets the chronicle show it on
 * request without the viewer learning what any particular event kind carries.
 *
 * A `{data:key}` inside a dropped optional segment counts as unprinted, because it is.
 */
export function unnarrated(
  event: HistoryEvent,
  templates: Record<string, string>,
  nameOf: (id: EntityId) => string,
  viewpoint?: EntityId,
  sexOf?: (id: EntityId) => Sex | undefined,
  campaignRole?: string,
): { data: [string, string][]; extra: EntityId[] } {
  const template = templateFor(event, templates, viewpoint, campaignRole);
  const printed = new Set<string>();
  const named = new Set<EntityId | undefined>([
    event.subject,
    event.object,
    event.location,
    viewpoint,
  ]);

  walkPrinted(template, event, nameOf, viewpoint, sexOf, printed, named);

  return {
    data: Object.entries(event.data ?? {}).filter(([key]) => !printed.has(key)),
    extra: (event.extra ?? []).filter((id) => !named.has(id)),
  };
}

function numberedKeys(kind: string, suffix: string, templates: Record<string, string>): string[] {
  const keys: string[] = [];
  const primary = kind + suffix;
  if (templates[primary]) keys.push(primary);

  for (let n = 1; ; n++) {
    const key = `${kind}.${n}${suffix}`;
    if (!templates[key]) break;
    keys.push(key);
  }

  return keys;
}

function walkPrinted(
  template: string,
  event: HistoryEvent,
  nameOf: (id: EntityId) => string,
  viewpoint: EntityId | undefined,
  sexOf: ((id: EntityId) => Sex | undefined) | undefined,
  printed: Set<string>,
  named: Set<EntityId | undefined>,
): boolean {
  let i = 0;
  while (i < template.length) {
    if (template[i] === '[') {
      const close = findSegmentEnd(template, i);
      if (close < 0) break;
      const innerPrinted = new Set<string>();
      const innerNamed = new Set<EntityId | undefined>();
      if (walkPrinted(
        template.slice(i + 1, close),
        event,
        nameOf,
        viewpoint,
        sexOf,
        innerPrinted,
        innerNamed,
      )) {
        for (const key of innerPrinted) printed.add(key);
        for (const id of innerNamed) named.add(id);
      }
      i = close + 1;
      continue;
    }

    if (template[i] === '{') {
      const close = template.indexOf('}', i);
      if (close < 0) break;
      const token = template.slice(i + 1, close);
      if (resolve(token, event, nameOf, viewpoint, sexOf) === null) return false;
      if (token.startsWith('data:')) printed.add(token.slice(5));
      if (token.startsWith('frdata:')) printed.add(token.split(':')[1]);
      if (token.startsWith('extra:')) named.add(firstExtraOfKind(event, token.slice(6)));
      i = close + 1;
      continue;
    }

    i++;
  }

  return true;
}

function renderTemplate(
  template: string,
  event: HistoryEvent,
  nameOf: (id: EntityId) => string,
  viewpoint: EntityId | undefined,
  sexOf: ((id: EntityId) => Sex | undefined) | undefined,
): NarrationPart[] {
  const raw = walk(template, event, nameOf, viewpoint, sexOf, false) ?? [];
  return merge(finish(raw, nameOf));
}

function walk(
  template: string,
  event: HistoryEvent,
  nameOf: (id: EntityId) => string,
  viewpoint: EntityId | undefined,
  sexOf: ((id: EntityId) => Sex | undefined) | undefined,
  optional: boolean,
): RawPart[] | null {
  const parts: RawPart[] = [];
  let i = 0;

  while (i < template.length) {
    const c = template[i];

    if (c === '[') {
      const close = findSegmentEnd(template, i);
      if (close < 0) {
        parts.push({ type: 'text', text: template.slice(i) });
        break;
      }

      const inner = walk(template.slice(i + 1, close), event, nameOf, viewpoint, sexOf, true);
      if (inner) parts.push(...inner);
      i = close + 1;
      continue;
    }

    if (c === '{') {
      const close = template.indexOf('}', i);
      if (close < 0) {
        parts.push({ type: 'text', text: template.slice(i) });
        break;
      }

      const resolved = resolve(template.slice(i + 1, close), event, nameOf, viewpoint, sexOf);
      if (resolved === null) {
        if (optional) return null;
      } else {
        parts.push(...(Array.isArray(resolved) ? resolved : [resolved]));
      }

      i = close + 1;
      continue;
    }

    let end = i;
    while (end < template.length && template[end] !== '{' && template[end] !== '[') end++;
    parts.push({ type: 'text', text: template.slice(i, end) });
    i = end;
  }

  return parts;
}

function findSegmentEnd(template: string, openIndex: number): number {
  let depth = 1;
  for (let i = openIndex + 1; i < template.length; i++) {
    if (template[i] === '[') depth++;
    else if (template[i] === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }

  return -1;
}

function finish(parts: RawPart[], nameOf: (id: EntityId) => string): NarrationPart[] {
  const out: NarrationPart[] = [];
  let capNext = false;

  const peekWord = (from: number): string => {
    let text = '';
    for (let i = from; i < parts.length; i++) {
      const part = parts[i];
      if (part.type === 'mark') continue;
      text += part.type === 'text' ? part.text : nameOf(part.id);
      if (text.trim().length > 0) break;
    }

    return text.trim().split(/\s+/, 1)[0] ?? '';
  };

  const following = (from: number): string => {
    let text = '';
    for (let i = from; i < parts.length && text.trim().length < 40; i++) {
      const part = parts[i];
      if (part.type !== 'mark') text += part.type === 'text' ? part.text : nameOf(part.id);
    }
    return text;
  };

  /** Characters a French contraction has absorbed from the text after it: "de" + "le croup". */
  let absorbed = 0;

  const pushText = (text: string) => {
    if (absorbed) {
      text = text.slice(absorbed);
      absorbed = 0;
    }
    if (!text) return;
    if (capNext) {
      const idx = [...text].findIndex((ch) => /\p{L}/u.test(ch));
      if (idx >= 0) {
        text = text.slice(0, idx) + text.charAt(idx).toUpperCase() + text.slice(idx + 1);
        capNext = false;
      }
    }

    out.push({ type: 'text', text });
  };

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.type === 'mark') {
      if (part.mark === 'cap') {
        capNext = true;
        continue;
      }

      if (part.mark === 'le' || part.mark === 'de' || part.mark === 'au') {
        const { prefix, drop } = frenchArticle(part.mark, following(i + 1));
        pushText(prefix);
        absorbed = drop;
        continue;
      }

      const word = peekWord(i + 1);
      if (part.mark === 'the') {
        if (word.toLowerCase() !== 'the') pushText('the ');
      } else if (word.toLowerCase() !== 'a' && word.toLowerCase() !== 'an') {
        pushText(/^[aeiou]/i.test(word) ? 'an ' : 'a ');
      }

      continue;
    }

    if (part.type === 'text') {
      pushText(part.text);
      continue;
    }

    capNext = false;
    absorbed = 0;
    out.push(part);
  }

  const merged = merge(out.filter((part) => part.type !== 'text' || part.text.length > 0));
  if (merged.length > 0 && merged[0].type === 'text') {
    merged[0].text = merged[0].text.trimStart();
    const lead = merged[0].text;
    if (/^(the|an?) /i.test(lead) && lead.charAt(0) === lead.charAt(0).toLowerCase()) {
      merged[0].text = lead.charAt(0).toUpperCase() + lead.slice(1);
    }
  }

  const last = merged[merged.length - 1];
  if (last?.type === 'text') last.text = last.text.trimEnd();

  return merged.filter((part) => part.type !== 'text' || part.text.length > 0);
}

function resolve(
  token: string,
  event: HistoryEvent,
  nameOf: (id: EntityId) => string,
  viewpoint: EntityId | undefined,
  sexOf: ((id: EntityId) => Sex | undefined) | undefined,
): RawPart | RawPart[] | null {
  if (token === 'le' || token === 'de' || token === 'au') return { type: 'mark', mark: token };
  if (token === 'cap') return { type: 'mark', mark: 'cap' };
  if (token === 'a' || token === 'an') return { type: 'mark', mark: 'a' };
  if (token === 'the') return { type: 'mark', mark: 'the' };

  if (token.startsWith('fr:')) {
    const value = frenchAgreement(token, event, viewpoint, sexOf);
    return value === null ? null : { type: 'text', text: value };
  }

  if (token.startsWith('frdata:')) {
    const [, key, vocabulary = key, slot = 'subject'] = token.split(':');
    const value = event.data?.[key];
    if (!value) return null;
    const id = slotId(slot, event, viewpoint);
    const sex = id ? sexOf?.(id) : undefined;
    if (key === 'epithet') return { type: 'text', text: frenchEpithet(value, sex) };
    return markedText(frenchDataValue(vocabulary, value, sex));
  }

  if (token.startsWith('data:')) {
    const value = event.data?.[token.slice(5)];
    return value ? { type: 'text', text: value } : null;
  }

  if (token.startsWith('extra:')) {
    const found = firstExtraOfKind(event, token.slice(6));
    return found ? { type: 'entity', id: found } : null;
  }

  if (token.startsWith('as:')) {
    if (!viewpoint) return null;
    return event.data?.[token.slice(3)] === nameOf(viewpoint) ? { type: 'text', text: '' } : null;
  }

  if (token.startsWith('not:')) {
    if (!viewpoint) return null;
    return event.data?.[token.slice(4)] === nameOf(viewpoint)
      ? null
      : { type: 'text', text: '' };
  }

  if (token.startsWith('self:')) {
    if (!viewpoint) return null;

    const slot = token.slice(5);
    const holds =
      slot === 'subject'
        ? viewpoint === event.subject
        : slot === 'object'
          ? viewpoint === event.object
          : slot === 'location'
            ? viewpoint === event.location
            : slot === 'extra'
              ? (event.extra ?? []).includes(viewpoint)
              : false;

    return holds ? { type: 'text', text: '' } : null;
  }

  if (token.startsWith('they:') || token.startsWith('them:') || token.startsWith('their:')) {
    const colon = token.indexOf(':');
    const id = slotId(token.slice(colon + 1), event, viewpoint);
    if (!id) return null;
    return { type: 'text', text: pronoun(token.slice(0, colon), sexOf?.(id)) };
  }

  const id = slotId(token, event, viewpoint);
  if (!id) return null;
  return { type: 'entity', id };
}

function pronoun(form: string, sex: Sex | undefined): string {
  const female = sex === 'Female';
  const male = sex === 'Male';
  if (form === 'they') return female ? 'she' : male ? 'he' : 'they';
  if (form === 'them') return female ? 'her' : male ? 'him' : 'them';
  if (form === 'their') return female ? 'her' : male ? 'his' : 'their';
  return 'they';
}

function slotId(
  slot: string,
  event: HistoryEvent,
  viewpoint: EntityId | undefined,
): EntityId | undefined {
  if (slot === 'subject') return event.subject;
  if (slot === 'object') return event.object;
  if (slot === 'location') return event.location;
  if (slot === 'self') return viewpoint;
  if (slot === 'other') return otherFigure(event, viewpoint);
  if (slot === 'extra') return (event.extra ?? []).find((id) => kindOf(id) === 'fig');
  return undefined;
}

/** The first extra id of the given short kind prefix, in the order the engine wrote them. */
function firstExtraOfKind(event: HistoryEvent, prefix: string): EntityId | undefined {
  return (event.extra ?? []).find((id) => kindOf(id) === prefix);
}

function otherFigure(event: HistoryEvent, self: EntityId | undefined): EntityId | undefined {
  if (!self) return undefined;

  if (event.subject && kindOf(event.subject) === 'fig' && event.subject !== self) {
    return event.subject;
  }

  if (event.object && kindOf(event.object) === 'fig' && event.object !== self) {
    return event.object;
  }

  return undefined;
}

function merge(parts: NarrationPart[]): NarrationPart[] {
  const merged: NarrationPart[] = [];

  for (const part of parts) {
    const last = merged[merged.length - 1];
    if (part.type === 'text' && last?.type === 'text') {
      last.text += part.text;
    } else if (part.type !== 'text' || part.text.length > 0) {
      merged.push({ ...part });
    }
  }

  return merged;
}

/**
 * Viewer-only extensions for the local French catalogue.
 * They do not alter the version-4 grammar of templates stored in engine exports.
 *
 * {fr:subject:né|née|né(e)} selects masculine, feminine, or unknown-sex wording.
 * {frdata:aged} translates a supported value for display without changing event.data.
 * {frdata:act:acted} looks the value up in another vocabulary, and {frdata:result::object}
 * agrees it with that slot instead of the subject.
 * {le} {de} {au} write the article or contraction the next words call for.
 * French catalogue entries must be authored explicitly: this is not an automatic
 * translator for English templates, articles, or pronouns.
 */
function frenchAgreement(
  token: string,
  event: HistoryEvent,
  viewpoint: EntityId | undefined,
  sexOf: ((id: EntityId) => Sex | undefined) | undefined,
): string | null {
  const separator = token.indexOf(':', 3);
  if (separator < 0) return null;

  const slot = token.slice(3, separator);
  const forms = token.slice(separator + 1).split('|');
  if (forms.length !== 3) return null;

  const id = slotId(slot, event, viewpoint);
  if (!id) return null;

  const sex = sexOf?.(id);
  return forms[sex === 'Male' ? 0 : sex === 'Female' ? 1 : 2];
}

/** A phrase may end on a mark, so that "en pèlerinage {au}" joins the place that follows it. */
function markedText(text: string): RawPart[] {
  return text.split(/(\{(?:le|de|au)\})/).filter(Boolean).map((piece): RawPart => {
    const mark = /^\{(le|de|au)\}$/.exec(piece)?.[1];
    return mark ? { type: 'mark', mark: mark as ArticleMark } : { type: 'text', text: piece };
  });
}

/**
 * A data value as the reader's language says it: French reads the engine's English phrase
 * through `narrationData`, every other language takes it as written. One that still carries a
 * preposition mark sheds it, and one that agrees takes the masculine when the sex is not given.
 */
export function localizedDataValue(language: string | undefined, key: string, value: string, sex?: Sex): string {
  return language === 'fr'
    ? frenchDataValue(key, value, sex).split('|')[0].replace(/\s*\{(?:le|de|au)\}$/, '')
    : value;
}

/**
 * One of the engine's short phrases outside a sentence, such as a goal's objective, in the
 * reader's language. A phrase the catalogue does not hold stays as the engine wrote it.
 */
export function dataText(language: string | undefined, key: string, value: string): string {
  return phrase(language, key, value);
}

/** One value of `event.data` in French. `vocabulary` is its key, or the one a template names. */
export function frenchDataValue(vocabulary: string, value: string, sex?: Sex): string {
  if (vocabulary === 'reason') {
    // Epithets.Judge spells small counts out: "for three wars won and none lost".
    const spelled = /^for (\w+) (?:wars|pilgrimages) /.exec(value)?.[1];
    const word = spelled && translateIn('fr', 'narrationData', `number.${spelled}`);
    if (word && word !== `number.${spelled}`) {
      const known = frenchPhrase(vocabulary, value.replace(spelled, '0'), sex);
      if (known) return known.replace('0', word);
    }
  }
  if (vocabulary === 'designation') return frenchDesignation(value);
  return frenchNumber(value) ?? frenchPhrase(vocabulary, value, sex) ?? value;
}
