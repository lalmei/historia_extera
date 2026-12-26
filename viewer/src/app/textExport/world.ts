import { climateWords } from '../features/climate.ts';
import { causeName, partName, partsIn, stateName, traceLine } from '../features/ruinText.ts';
import type { Ruin } from '../features/ruins.ts';
import { endingOf, tollOf } from '../ending.ts';
import { artifactOf, settlementOf } from '../store.ts';
import { capital } from '../i18n/french.ts';
import { APPARITION_LABELS, kindOf, type ApparitionGrade, type EntityId, type HistoryEvent } from '../types.ts';
import { centuries, isLived, keepBest, keptLine, weightOf, type Context } from './context.ts';
import { entry, line, plain, words, type Block, type Page, type Section } from './markdown.ts';

/** What belongs to no realm: the sky, the weather, sickness, disasters and what lies in ruins. */
const page = (ctx: Context, key: string, sections: Section[], intro?: string): Page => ({
  name: ctx.w.t(`file.${key}`), title: ctx.w.t(`page.${key}`), intro, sections: sections.filter(({ blocks }) => blocks.length > 0),
});

const MOST_GREAT = 15, MOST_DISASTERS = 25, MOST_REACHED = 10;

export function worldPages(ctx: Context): Page[] {
  return [map(ctx), timeline(ctx), climate(ctx), plagues(ctx), disasters(ctx), techniques(ctx), ruins(ctx)].filter(({ sections }) => sections.length > 0);
}

function map(ctx: Context): Page {
  const { world, w } = ctx;
  const { world: body, regions, cosmology } = { ...world.export, cosmology: world.export.world.cosmology };
  const land = regions.filter(({ isLand }) => isLand);
  const biomes = new Map<string, number>();
  for (const { biome } of land) biomes.set(biome, (biomes.get(biome) ?? 0) + 1);
  const biome = (key: string) => w.label(w.language === 'fr' ? key : key.replace(/([a-z])([A-Z])/, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`));
  const free = land.filter(({ owner }) => !owner).length;
  const fact = (key: string, value: string) => line(w.pair(w.t(`fact.${key}`), value));
  const comets = new Map<ApparitionGrade, number[]>();
  for (const { year, grade } of cosmology?.apparitions ?? []) if (year >= ctx.start && year <= ctx.end) comets.set(grade, [...(comets.get(grade) ?? []), year]);

  return page(ctx, 'map', [
    { title: w.t('section.world'), blocks: [
      ...(body.designation ? [fact('worldName', plain(body.designation))] : []),
      fact('size', w.t('units', { width: w.num(body.width), height: w.num(body.height) })),
      ...(cosmology ? [
        fact('yearLength', w.count(cosmology.orbitalPeriodDays, 'days')),
        ...(cosmology.homeMoons?.length ? [fact('moons', cosmology.homeMoons.map(({ name }) => plain(name)).join(', '))] : []),
      ] : []),
      fact('landShare', w.t('landShare', { share: w.percent(land.length / Math.max(1, regions.length)), regions: w.num(land.length) })),
      ...(free ? [fact('free', w.t('freeLand', { n: w.num(free) }))] : []),
    ] },
    { title: w.t('section.biomes'), blocks: [...biomes].sort((a, b) => b[1] - a[1]).map(([key, n]) => line(w.pair(biome(key), w.t('ofLand', { share: w.percent(n / land.length) })))) },
    { title: w.t('section.comets'), blocks: [...comets].map(([grade, years]) => line(`${w.pair(capital(w.label(APPARITION_LABELS[grade])), years.join(', '))} ${ctx.mark('generated')}`)) },
  ]);
}

/** The greatest events of every realm side by side. */
function timeline(ctx: Context): Page {
  const { world, w } = ctx;
  const ending = endingOf(world), toll = tollOf(world);
  const great = world.export.events.filter((event) => weightOf(ctx, event) >= 2.4);
  return page(ctx, 'timeline', [
    ...(ending && toll ? [{ title: `${plain(ending.name)}, ${ending.year}`, blocks: [
      words(`${plain(ending.text)} ${ctx.mark('written')}`),
      ...([['Towns destroyed', toll.towns], ['Died that day', toll.died], ['Reached a boat', toll.atSea], ['Fate unknown', toll.unknown], ['Survived', toll.survived]] as const)
        .map(([label, n]) => line(w.pair(w.label(label), w.num(n)))),
    ] }] : []),
    ...centuries(ctx).map(([from, to]): Section => {
      const { kept, of } = keepBest(ctx, great.filter(({ year }) => year >= from && year <= to), MOST_GREAT);
      const cut = of > kept.length ? [words(`*${w.t('cutCentury', { shown: w.num(kept.length), all: w.num(of) })}*`)] : [];
      return { title: w.t('span', { from, to }), blocks: [...cut, ...kept.map((one) => keptLine(ctx, one))] };
    }),
  ], w.t('timelineIntro'));
}

function climate(ctx: Context): Page {
  const { world, w } = ctx;
  const known = world.export.features?.climate;
  // A sky that was ordinary all along is not worth a page.
  if (!known?.periods?.length && !known?.ash?.length) return page(ctx, 'climate', []);
  const words_ = climateWords(known, ctx.end).map((word) => w.from('climate', word));
  const events = world.export.events;
  const began = (year: number, kind: string) => events.find((event) => event.kind === kind && event.year === year);
  return page(ctx, 'climate', [
    { title: w.t('section.weatherNow', { year: ctx.end }), blocks: [words(`${words_.length ? w.list(words_).replace(/^./, (first) => first.toUpperCase()) : w.from('climate', 'ordinary')}. ${ctx.mark('generated')}`)] },
    { title: w.t('section.periods'), blocks: (known.periods ?? []).map((one) => {
      const event = began(one.startYear, 'ClimatePeriodBegan');
      return ctx.dated(w.years(one.startYear, one.endYear), `${ctx.given(one.name)}, ${w.from('climate', `kind.${one.kind}`)}.`, 'generated', [event ? `event:${event.id}` : `year:${one.startYear}`]);
    }) },
    { title: w.t('section.ash'), blocks: (known.ash ?? []).map((one) => ctx.dated(one.year, `${w.from('climate', 'ash')} ${ctx.name(one.settlementId)}.`, 'generated', [one.settlementId])) },
  ], w.from('climate', 'note'));
}

function plagues(ctx: Context): Page {
  const { world, w } = ctx;
  // Two plagues of one name are told apart by the town they began in, as the event of their end is.
  const open = new Map<string, { began: HistoryEvent; reached: EntityId[]; ended?: HistoryEvent }[]>();
  const all: { began: HistoryEvent; reached: EntityId[]; ended?: HistoryEvent }[] = [];
  for (const event of world.export.events) {
    const name = event.data?.name;
    if (!name || !event.subject) continue;
    const running = open.get(name)?.filter(({ ended }) => !ended) ?? [];
    if (event.kind === 'PlagueBegan') {
      const one = { began: event, reached: [event.subject] };
      open.set(name, [...(open.get(name) ?? []), one]);
      all.push(one);
    } else if (event.kind === 'PlagueSpread') running.find(({ reached }) => reached.includes(event.location!))?.reached.push(event.subject);
    else if (event.kind === 'PlagueEnded') {
      const one = running.find(({ began }) => began.subject === event.subject);
      if (one) one.ended = event;
    }
  }
  const towns = (ids: readonly EntityId[]) => {
    const places = [...new Set(ids)];
    return places.length > MOST_REACHED ? `${places.slice(0, MOST_REACHED).map(ctx.name).join(', ')} ${w.t('andMore', { n: w.num(places.length - MOST_REACHED) })}` : ctx.names(places);
  };
  const murrains = world.export.features?.herds?.murrains ?? [];
  return page(ctx, 'plagues', [
    { title: w.t('section.plagues'), blocks: all.map(({ began, reached, ended }) => ctx.dated(
      w.years(began.year, ended?.year), `**${ctx.given(began.data!.name)}**. ${ended?.data?.dead ? `${w.pair(w.label('Dead [toll]'), w.phrase('dead', ended.data.dead))}. ` : ''}${w.pair(w.t('fact.reached'), towns(reached))}.`,
      ctx.truthOfEvent(began), [`event:${began.id}`])) },
    { title: w.from('herds', 'murrains'), blocks: murrains.map((one) => ctx.dated(
      w.years(one.startYear, one.endYear), `**${ctx.given(one.name)}**. ${w.pair(w.from('herds', 'beasts'), w.from('herds', `beast.${one.beast}`).toLocaleLowerCase(w.language))}. ${w.pair(w.t('fact.reached'), towns([one.originId, ...one.towns.map(({ settlementId }) => settlementId)]))}.`,
      'generated', [one.originId])) },
  ]);
}

function disasters(ctx: Context): Page {
  const { world, w } = ctx;
  const { events } = world.export;
  const lost = (event: HistoryEvent) => Number((event.data?.lost ?? '0').replaceAll(',', ''));
  const worst = (kinds: readonly string[], most: number): Block[] => {
    const all = events.filter((event) => kinds.includes(event.kind));
    const kept = [...all].sort((a, b) => lost(b) - lost(a) || a.id - b.id).slice(0, most).sort((a, b) => a.id - b.id);
    return [...(all.length > most ? [words(`*${w.t('worst', { shown: w.num(most), all: w.num(all.length) })}*`)] : []), ...kept.map((event) => ctx.event(event))];
  };
  return page(ctx, 'disasters', [
    { title: w.t('section.disasters'), blocks: worst(['DisasterStruck'], MOST_DISASTERS) },
    { title: w.t('section.fires'), blocks: worst(['TownBurned'], MOST_DISASTERS) },
    { title: w.t('section.famines'), blocks: worst(['SettlementFamine'], MOST_DISASTERS) },
    { title: w.t('section.worn'), blocks: worst(['FieldsWornOut', 'LastWoodFelled', 'MineWorkedOut', 'FisheryFailed'], MOST_DISASTERS * 2) },
  ]);
}

function techniques(ctx: Context): Page {
  const { world, w } = ctx;
  const all = world.export.features?.learning?.techniques ?? [];
  return page(ctx, 'techniques', [{ title: w.from('living', 'learning.world'), blocks: all.flatMap((one) => [
    { text: w.from('living', `technique.${one.technique}`), heading: 1 },
    ...(one.turns ?? []).map((turn) => ctx.dated(turn.year, `${w.t(`turn.${turn.kind}`, { town: ctx.name(turn.settlementId) })}${turn.figureId ? ` ${w.pair(w.t('fact.byWhom'), ctx.name(turn.figureId))}.` : ''}`, 'generated', [turn.settlementId])),
    words(`${w.from('living', 'learning.reach', { towns: one.heldBy?.length ?? 0, realms: one.realms?.length ?? 0, books: one.writtenAt?.length ?? 0 })}.`),
  ]) }]);
}

/** Every town, holy site and house of letters nobody keeps any more, the latest first. */
function ruins(ctx: Context): Page {
  const { world, w } = ctx;
  const told = new Map((world.export.features?.ruins?.places ?? []).map((ruin) => [ruin.id, ruin]));
  const towns = world.export.settlements.filter((town) => !isLived(ctx, town)).sort((a, b) => b.abandonedYear! - a.abandonedYear! || a.id.localeCompare(b.id));
  const others = [...told.values()].filter(({ id }) => kindOf(id) !== 'set').sort((a, b) => b.year - a.year);
  return page(ctx, 'ruins', [
    { title: w.t('section.ruinedTowns'), blocks: towns.flatMap((town) => {
      const ruin = told.get(town.id);
      return [
        entry(town.id, plain(town.name)),
        words(`${capital([w.t('livedIn', { from: town.foundedYear, to: town.abandonedYear }), w.t('soulsMost', { most: w.num(town.peakPopulation) }), w.t('lastOf', { realm: ctx.name(town.civilizationId) })].join(', '))}. ${ctx.mark(ctx.truthOf(town.id))}`),
        ...(ruin ? ruinOf(ctx, ruin) : []),
      ];
    }) },
    { title: w.t('section.otherRuins'), blocks: others.map((ruin) => ctx.dated(ruin.year, `${ctx.name(ruin.id)}. ${w.pair(w.from('ruins', 'cause'), causeName(ruin, w.language).toLocaleLowerCase(w.language))}. ${w.pair(w.from('ruins', 'whatIsLeft'), remains(ctx, ruin))}.`, ctx.truthOf(ruin.id), [ruin.id])) },
  ], told.size ? w.from('ruins', 'intro', { year: ctx.end }) : undefined);
}

function remains(ctx: Context, ruin: Ruin): string {
  const { w } = ctx;
  const states = new Map<string, string[]>();
  for (const { kind, state } of partsIn(ruin.remains, ctx.end)) {
    states.set(state, [...(states.get(state) ?? []), partName(kind, w.language).toLocaleLowerCase(w.language)]);
  }
  return [...states].map(([state, parts]) => `${parts.join(', ')} (${stateName(state as Ruin['state'], w.language)})`).join('; ').replaceAll('; ', w.language === 'fr' ? '\u00a0; ' : '; ');
}

function ruinOf(ctx: Context, ruin: Ruin): Block[] {
  const { world, w } = ctx;
  const { events } = world.export;
  const say = (key: string) => w.from('ruins', key);
  const things = (ruin.leftBehind ?? []).filter(({ workId }) => artifactOf(world, workId));
  return [
    line(`${w.pair(say('cause'), causeName(ruin, w.language).toLocaleLowerCase(w.language))}. ${w.pair(say('whatIsLeft'), remains(ctx, ruin))}.`),
    ...(ruin.traces?.length ? [line(w.pair(say('traces'), ruin.traces.map((trace) => traceLine(trace, events, w.language)).join(' ')))] : []),
    ...(ruin.refugeId ? [line(`${say('refuge')} ${ctx.name(ruin.refugeId)}.`)] : []),
    ...(ruin.builtOverBy && settlementOf(world, ruin.builtOverBy) ? [line(`${say('builtOver')} ${ctx.name(ruin.builtOverBy)}.`)] : []),
    ...(things.length ? [line(w.pair(say('leftBehind'), `${ctx.names(things.slice(0, 5).map(({ workId }) => workId))}${things.length > 5 ? ` ${w.t('andMore', { n: w.num(things.length - 5) })}` : ''}`))] : []),
  ];
}
