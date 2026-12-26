import { conflictLine, conflictsOf, leversOf, mayOf, truceLine } from '../conflicts.ts';
import {
  CUSTOM_TYPES, customEvents, customLine, customName, customsOf, feastDate, namesOnly, realmCustoms, type Custom, type CustomSlot,
} from '../features/customs.ts';
import { taleWorld } from '../features/legends.ts';
import { lackText, lifeLine, livingIn, remedyLines, speciesName, WILD_KINDS, type LifeSlot } from '../features/nature.ts';
import { bendLine, goodRows, keptLine, paperText, paperTitle, stateLine, type Paper, type PaperWorld } from '../features/papers.ts';
import { roadsOf } from '../features/roads.ts';
import { aimLine, clueLine, endLine, groupName, leadLine, secretLine, type HiddenGroup, type Secret } from '../features/secrets.ts';
import { byText, daysText, innName } from '../features/travel.ts';
import { capital } from '../i18n/french.ts';
import { civOf, figureOf, settlementOf } from '../store.ts';
import type { Civilization, EntityId } from '../types.ts';
import type { Context } from './context.ts';
import { line, link, plain, words, type Block, type Page, type Section } from './markdown.ts';
import { capped, joined, linked, page, section } from './parts.ts';

/**
 * What the optional features tell of a realm: its customs, how people live, the papers of the time, its secrets and what
 * is still open. All of it is made up around the chronicle, so the entries it rests on stand beside it.
 */

const facts = (ctx: Context, ids: readonly number[] | undefined, own: EntityId): Block[] =>
  (ids ?? []).flatMap((id) => ctx.world.export.events[id] ?? []).map((event) => ctx.event(event, own));

const heading = (text: string, id?: EntityId): Block => ({ text, heading: 1, id });

// ---- Laws, feasts and sayings ----

const TOLD: readonly CustomSlot[] = ['text', 'more', 'eat', 'wear', 'ban'];
const KEPT: readonly CustomSlot[] = ['held', 'since', 'taken', 'fate'];

export function customs(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const all = world.export.features?.customs;
  const own = realmCustoms(all, realm.id);
  if (!all || !own) return page(ctx, 'customs', []);
  const names = namesOnly(world.nameOf);
  const say = (custom: Custom, slots: readonly CustomSlot[]) => joined(slots.map((slot) => {
    const text = linked(ctx, customLine(w.language, names, custom, slot));
    return text && slot === 'more' && custom.type === 'law' ? `${w.from('customs', 'page.broken')} ${text}`
      : text && slot === 'more' && custom.type === 'saying' ? w.pair(w.from('customs', 'page.meaning'), text)
        : text && slot === 'held' ? `${text}.` : text;
  }), ' ');
  const written = (custom: Custom): Block[] => [
    heading(plain(customName(w.language, names, custom))),
    ...(custom.type === 'law' ? [words(`*${w.from('customs', `lawKind.${custom.of.kind}`)}, ${w.from('customs', `state.${custom.of.fate.state}`).toLocaleLowerCase(w.language)}*`)]
      : custom.type === 'feast' ? [words(`*${capital(feastDate(w.language, all, own, custom.of.day))}*`)]
        : [words(`*${w.from('customs', `sayingKind.${custom.of.kind}`)}*`)]),
    words(joined([custom.type === 'saying' ? say(custom, ['more', 'taken']) : `${say(custom, TOLD)} ${say(custom, KEPT)}`, ctx.mark('generated')], ' ')),
    ...facts(ctx, customEvents(custom), realm.id),
  ];
  return page(ctx, 'customs', CUSTOM_TYPES.map((type) => section(ctx, `${type}s`, customsOf(own).filter((one) => one.type === type).flatMap(written))),
    w.t('customsIntro'));
}

// ---- Daily life ----

const MOST_TOWNS = 8, MOST_WILD = 12;
const LIFE: readonly (readonly [string, readonly LifeSlot[]])[] = [
  ['wealth', ['wealth']], ['poor', ['poor']], ['rich', ['rich']], ['drink', ['drink']], ['dress', ['dress', 'finery']], ['house', ['house', 'since']], ['day', ['day']],
];

/** What `nature` and `travel` add to the page on daily life. */
export function living(ctx: Context, realm: Civilization): Section[] {
  const { world, w } = ctx;
  const { nature } = world.export.features ?? {};
  const towns = ctx.townsOf(realm.id);
  const made: Section[] = [];

  if (nature) {
    const lives = towns.flatMap((town) => nature.towns?.find(({ id }) => id === town.id) ?? []);
    made.push(section(ctx, 'tables', capped(ctx, lives, MOST_TOWNS, (life) => [
      heading(plain(world.nameOf(life.id))),
      line(w.pair(w.t('town'), ctx.name(life.id))),
      ...LIFE.flatMap(([label, slots]) => {
        const said = joined(slots.map((slot) => linked(ctx, lifeLine(w.language, life, slot, world.nameOf))), ' ');
        return said ? [line(w.pair(w.from('nature', `page.${label}`), `${said} ${ctx.mark('generated')}`))] : [];
      }),
      ...(life.lacks?.length ? [line(w.pair(w.from('nature', 'page.lack', { year: ctx.end }), plain(life.lacks.map((lack) => lackText(w.language, lack)).join(' ; '))))] : []),
    ])));

    const cures = (nature.remedies ?? []).filter(({ realmId }) => realmId === realm.id);
    made.push(section(ctx, 'remedies', cures.length ? [
      words(`*${w.t('notAdvice')}*`),
      ...cures.flatMap((set) => [
        ...(cures.length > 1 ? [{ text: w.list([...set.regions.slice(0, 3).map((id) => plain(world.nameOf(id))), ...(set.regions.length > 3 ? [w.t('otherCountry', { n: w.num(set.regions.length - 3) })] : [])]), heading: 1 }] : []),
        ...set.cures.map((one) => line(`${w.pair(w.from('nature', `ail.${one.ail}`),
        remedyLines(w.language, set, one, world.nameOf).map((parts) => linked(ctx, parts)).join(' '))} ${ctx.mark('generated')}`)),
      ]),
    ] : []));

    // What lives in most of the country first: the reader wants the beasts people meet, not all of them.
    const held = new Set(realm.territoryRegionIds);
    const often = new Map<string, number>();
    const kinds = new Map<string, string>();
    world.export.regions.forEach(({ id }, index) => {
      if (!held.has(id)) return;
      for (const name of new Set(livingIn(nature, index).flatMap(({ species }) => species.map((one) => { kinds.set(one.name, one.kind); return one.name; })))) {
        often.set(name, (often.get(name) ?? 0) + 1);
      }
    });
    made.push(section(ctx, 'wild', WILD_KINDS.flatMap((kind) => {
      const names = [...often].filter(([name]) => kinds.get(name) === kind).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, MOST_WILD);
      return names.length ? [line(w.pair(w.from('nature', `kind.${kind}`), names.map(([name]) => plain(speciesName(w.language, name))).join(', ')))] : [];
    })));
  }

  const roads = roadsOf(world);
  if (roads) {
    made.push(section(ctx, 'journeys', capped(ctx, towns.filter(({ id }) => roads.net.from(id).length), MOST_TOWNS * 2, ({ id }) => line(w.pair(ctx.name(id),
      roads.net.from(id).slice(0, 5).map(({ leg, to }) => `${ctx.name(to)} (${daysText(w.language, leg.days)}, ${byText(w.language, leg)})`).join(' ; '))))));
    made.push(section(ctx, 'inns', capped(ctx, towns.flatMap(({ id }) => (roads.known.travel.towns?.find((one) => one.id === id)?.inns ?? []).map((inn) => ({ id, inn }))),
      MOST_TOWNS * 2, ({ id, inn }) => line(`**${plain(innName(w.language, inn))}** (${ctx.name(id)}). ${plain(w.from('travel', `note.${inn.note}`))} ${ctx.mark('generated')}`))));
  }
  return made;
}

// ---- Papers of the time ----

const paperId = (index: number) => `paper:${index}`;

export function papers(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const all = world.export.features?.papers?.all ?? [];
  const known: PaperWorld = { nameOf: world.nameOf, sexOf: (id) => figureOf(world, id)?.sex };
  const say = (parts: Parameters<typeof linked>[1]) => linked(ctx, parts);

  const written = (paper: Paper, index: number): Block[] => {
    const text = paperText(w.language, known, paper);
    const other = paper.answersTo === undefined ? undefined : all[paper.answersTo];
    const body = text.lines.flatMap((one, at) => {
      const numbered = paper.kind === 'Treaty' && at > 0 && one.slot !== 'close';
      return [
        `${numbered ? `${at}. ` : ''}${say(one.parts)}`,
        ...(paper.kind === 'Account' && at === 0 ? goodRows(w.language, paper)
          .map((row) => w.pair(plain(`${row.name}${row.count && ` × ${row.count}`}`), row.got ? `+${row.got}` : `−${row.paid}`)) : []),
      ];
    });
    return [
      heading(plain(text.title), paperId(index)),
      words(`*${say(text.dated)}* ${ctx.mark('generated')}`),
      words([...body, ...text.signed.map(say), ...(text.note ? [`(${plain(text.note)})`] : [])].map((one) => `> ${one}`).join('\n>\n')),
      line(w.pair(w.from('papers', 'ui.bend'), say(bendLine(w.language, known, paper)))),
      line(w.pair(w.from('papers', 'ui.kept'), `${say(keptLine(w.language, known, paper))} ${say(stateLine(w.language, known, paper))}`)),
      ...(other ? [line(w.pair(w.t('otherSide'), link(paperId(paper.answersTo!), plain(paperTitle(w.language, known, other)))))] : []),
      ...facts(ctx, paper.eventIds, realm.id),
    ];
  };
  return page(ctx, 'papers', [
    section(ctx, 'papers', all.flatMap((paper, index) => (paper.realmId === realm.id ? written(paper, index) : []))),
  ], w.t('papersIntro'));
}

// ---- Secrets, hidden groups and open conflicts ----

/** The realm a person, a place or a realm belongs to. */
function realmAt(ctx: Context, id: EntityId | undefined): EntityId | undefined {
  if (id === undefined) return undefined;
  const { world } = ctx;
  return civOf(world, id)?.id ?? settlementOf(world, id)?.civilizationId ?? figureOf(world, id)?.civilizationId;
}

const secretId = (index: number) => `secret:${index}`;
const truthId = (index: number) => `truth:${index}`;
const groupId = (index: number) => `group:${index}`;

const secretsOf = (ctx: Context, realm: Civilization): { secret: Secret; index: number }[] =>
  (ctx.world.export.features?.secrets?.all ?? []).map((secret, index) => ({ secret, index }))
    .filter(({ secret }) => (realmAt(ctx, secret.placeId) ?? realmAt(ctx, secret.subjectId)) === realm.id);

const groupsOf = (ctx: Context, realm: Civilization): { group: HiddenGroup; index: number }[] =>
  (ctx.world.export.features?.secrets?.groups ?? []).map((group, index) => ({ group, index }))
    .filter(({ group }) => realmAt(ctx, group.townId) === realm.id);

/** What can be read without giving anything away. */
export function secrets(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const made = world.export.features?.secrets;
  if (!made) return page(ctx, 'secrets', []);
  const known = taleWorld(world);
  const t = (key: string, values?: Record<string, string | number>) => w.from('secrets', `page.${key}`, values);
  const open = conflictsOf(world).filter((one) => realmAt(ctx, one.a) === realm.id || realmAt(ctx, one.b) === realm.id);

  return page(ctx, 'secrets', [
    section(ctx, 'open', open.flatMap((one): Block[] => {
      const say = (slot: Parameters<typeof conflictLine>[3]) => linked(ctx, conflictLine(w.language, world, one, slot));
      return [
        heading(plain(conflictLine(w.language, world, one, 'title').map((part) => (part.type === 'text' ? part.text : world.nameOf(part.id))).join(''))),
        words(joined([say('why'), truceLine(w.language, one), ctx.mark('generated')], ' ')),
        ...(['a', 'b'] as const).map((side) => line(`${say(side)} ${w.pair(w.t('levers'), leversOf(w.language, world, one, side).map((parts) => linked(ctx, parts).replace(/\.$/, '')).join(' ; '))}.`)),
        line(w.pair(t('may'), mayOf(one).map(say).join(' '))),
        ...facts(ctx, one.eventIds, realm.id),
      ];
    }), { year: ctx.end }),
    section(ctx, 'trails', secretsOf(ctx, realm).flatMap(({ secret, index }): Block[] => {
      const lead = (from: number) => {
        const parts = leadLine(w.language, known, made, secret, from);
        return parts ? ` *${linked(ctx, parts)}*` : '';
      };
      return [
        heading(secretTitle(ctx, index), secretId(index)),
        words(`*${w.from('secrets', `kind.${secret.kind}`)}, ${secret.year}*`),
        ...facts(ctx, secret.eventIds, realm.id),
        line(w.pair(t('said'), `${linked(ctx, secretLine(w.language, known, made, secret, 'cover'))} ${ctx.mark('rumour')}`)),
        ...secret.clues.map((clue, at) => line(w.pair(w.t('clue', { n: at + 1 }), `${linked(ctx, clueLine(w.language, known, made, secret, clue))}${lead(at)}`))),
        ...(secret.next === undefined ? [] : [line(w.pair(w.t('leadsTo'), link(secretId(secret.next), secretTitle(ctx, secret.next))))]),
        line(w.pair(t('truth'), link(truthId(index), w.t('truthThere')))),
      ];
    })),
    section(ctx, 'groups', groupsOf(ctx, realm).map(({ group, index }) => line(joined([
      `**${link(groupId(index), plain(capital(groupName(w.language, group))))}** (${w.from('secrets', `groupKind.${group.kind}`)}, ${ctx.name(group.townId)}, ${w.years(group.year, group.endedYear)})`,
      w.pair(t('sign'), plain(w.from('secrets', `sign.${group.key}`))),
    ])))),
  ], w.t('secretsIntro'));
}

/** Without links: a heading that holds one has no address a link could lead to. */
function secretTitle(ctx: Context, index: number): string {
  const made = ctx.world.export.features!.secrets!;
  const parts = secretLine(ctx.w.language, taleWorld(ctx.world), made, made.all![index], 'title');
  return plain(parts.map((part) => (part.type === 'text' ? part.text : ctx.world.nameOf(part.id))).join(''));
}

/** The answers, in a file of their own, so that nobody reads one by accident. */
export function truths(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const made = world.export.features?.secrets;
  if (!made) return page(ctx, 'truths', []);
  const known = taleWorld(world);
  const t = (key: string, values?: Record<string, string | number>) => w.from('secrets', `page.${key}`, values);
  const somebody = (id: EntityId) => {
    const one = figureOf(world, id);
    return `${ctx.name(id)} (${one?.deathYear === undefined ? t('alive') : t(one.sex === 'Female' ? 'deadF' : 'dead', { year: one.deathYear })})`;
  };

  return page(ctx, 'truths', [
    section(ctx, 'truths', secretsOf(ctx, realm).flatMap(({ secret, index }): Block[] => {
      const others = (secret.knows ?? []).filter((id) => id !== secret.liarId);
      const group = secret.group === undefined ? undefined : made.groups?.[secret.group];
      return [
        heading(secretTitle(ctx, index), truthId(index)),
        words(`${linked(ctx, secretLine(w.language, known, made, secret, 'truth'))} *(${t(secret.recorded ? 'recorded' : 'imagined').toLocaleLowerCase(w.language)})*`),
        line(w.pair(t('knows'), others.length ? others.map(somebody).join(', ') : t('nobody'))),
        line(w.pair(t('lies'), somebody(secret.liarId))),
        line(w.pair(t('trail'), link(secretId(index), secretTitle(ctx, index)))),
        ...(group ? [line(t('behind', { group: link(groupId(secret.group!), plain(groupName(w.language, group))) }))] : []),
      ];
    })),
    section(ctx, 'groups', groupsOf(ctx, realm).flatMap(({ group, index }): Block[] => [
      heading(plain(capital(groupName(w.language, group))), groupId(index)),
      words(`${t('home', { place: ctx.name(group.townId), year: group.year })} ${linked(ctx, endLine(w.language, known, group))} *(${t(group.acted ? 'recorded' : 'imagined').toLocaleLowerCase(w.language)})*`),
      line(w.pair(t('aim'), linked(ctx, aimLine(w.language, known, group)))),
      ...(group.members ?? []).map((one) => line(`${somebody(one.figureId)}, ${w.from('secrets', `role.${one.role}`)}, ${t('since', { year: one.year })}`)),
      ...facts(ctx, group.eventIds, realm.id),
    ])),
  ], w.t('truthsIntro'));
}
