import { between, standingLabel } from '../between.ts';
import { bondRoleLabel, type BondKind, type Civilization, type Culture, type EntityId, type Figure, type HistoryEvent, type War } from '../types.ts';
import {
  AFTERLIFE_LABELS, ARTIFACT_LABELS, AUTHORITY_LABELS, CAUSE_LABELS, CLERGY_LABELS, DEITY_LABELS, DIET_LABELS, DOGMA_LABELS, DRESS_LABELS,
  FESTIVAL_LABELS, HOLY_SITE_LABELS, OUTCOME_LABELS, PRAYER_LABELS, SITE_LABELS, SOUL_LABELS, SPECIALIZATION_LABELS, SUCCESSION_LABELS,
  TOME_CONTENT_LABELS, WEALTH_LABELS, type Artifact, type Religion, type Settlement,
} from '../types.ts';
import { bondsAt, historicalSignificance, knownFor, lifeSummary, relationshipImportance, relationshipReading, type LifeContext } from '../biography.ts';
import { livingOf, waterWord } from '../features/herds.ts';
import { landAt, soilWord, woodsWord } from '../features/land.ts';
import { plainLine, presentTelling, taleLine, taleWorld, type TaleSlot, type Telling } from '../features/legends.ts';
import { asEvent, rumoursToldIn, type Rumour } from '../features/rumours.ts';
import { HOUSE_END_LABELS, HOUSE_KIND_LABELS } from '../houseOfLetters.ts';
import { capital } from '../i18n/french.ts';
import { loreLabel } from '../i18n/lore.ts';
import { getNarrationTemplates } from '../i18n/narration.ts';
import { proseHeading, tomePassage } from '../i18n/prose.ts';
import { isLegend } from '../legends.ts';
import { factsByEra, instructionsOf, outcomeText, peopleById, peopleOf } from '../origins.ts';
import { craftName } from '../practices.ts';
import { GOOD_LABELS, realmMarketOf } from '../prices.ts';
import { cultureOf, figureOf, religionOf, settlementOf } from '../store.ts';
import { FAMILIES, tradeName, tradesAt } from '../trades.ts';
import { companiesFor, HOMAGE_CAUSE_LABELS, HOMAGE_END_LABELS, oathsOf } from '../vassals.ts';
import { frenchName } from '../i18n/french.ts';
import {
  centuries, isLived, keepBest, keptLine, MOST_PER_CENTURY, siteOf, standsAtTheEnd, weightOf, type Context, type Truth,
} from './context.ts';
import { entry, line, link, plain, plainPart, words, type Block, type Page, type Section } from './markdown.ts';

/**
 * The pages of one realm. Each function writes one theme from what the file holds, and leaves out a section that would
 * be empty: a page with no section is not written at all.
 */
export type Theme = 'written' | 'chronology' | 'people' | 'places' | 'faith' | 'neighbours' | 'trade' | 'books' | 'legends' | 'daily';

const page = (ctx: Context, key: string, sections: (Section | undefined)[], intro?: string): Page => ({
  name: ctx.w.t(`file.${key}`),
  title: ctx.w.t(`page.${key}`),
  intro,
  sections: sections.filter((section): section is Section => section !== undefined && section.blocks.length > 0),
});

const section = (ctx: Context, key: string, blocks: readonly (Block | undefined)[], values?: Record<string, string | number>): Section => ({
  title: ctx.w.t(`section.${key}`, values), blocks: blocks.filter((block): block is Block => block !== undefined),
});

/** The first of a list, and a last line that says how many there were when some are left out. */
function capped<T>(ctx: Context, items: readonly T[], most: number, write: (item: T) => Block | Block[], key = 'more'): Block[] {
  const shown = items.slice(0, most).flatMap(write);
  return items.length > most ? [...shown, words(`*${ctx.w.t(key, { shown: ctx.w.num(most), all: ctx.w.num(items.length) })}*`)] : shown;
}

const joined = (parts: readonly (string | undefined | false)[], by = '. ') => parts.filter(Boolean).join(by);

// ---- Summary ----

const DIALS = ['aggression', 'expansionism', 'piety', 'tradition', 'mercantile', 'learning'] as const;
const MOODS = ['weariness', 'calamity', 'triumph', 'grievance'] as const;

export function summary(ctx: Context, realm: Civilization, themes: readonly { page: Page; key: Theme }[]): Page {
  const { world, w } = ctx;
  const culture = cultureOf(world, realm.cultureId);
  const towns = ctx.townsOf(realm.id);
  const stands = standsAtTheEnd(ctx, realm);
  const ruler = stands ? figureOf(world, realm.currentRulerId) : undefined;
  const title = ruler?.titles.findLast((one) => one.kind === 'Ruler' && one.civilizationId === realm.id)?.title ?? culture?.rulerTitle;
  const overlord = oathsOf(world, realm.id).filter((one) => one.until === undefined);
  const best = keepBest(ctx, (ctx.eventsOf.get(realm.id) ?? []).filter((event) => weightOf(ctx, event) >= 2.8), 10);
  const kin = world.export.civilizations.filter((other) => other.id !== realm.id && other.cultureId === realm.cultureId);
  const pair = (key: string, value: string | undefined) => (value ? line(w.pair(w.t(`fact.${key}`), value)) : undefined);
  const values = DIALS.flatMap((dial) => {
    const value = realm.effectiveValues?.[dial];
    return value >= 0.62 ? [w.t(`value.${dial}.high`)] : value <= 0.3 ? [w.t(`value.${dial}.low`)] : [];
  });
  const moods = stands ? MOODS.filter((mood) => realm.fortunes?.[mood] >= 0.25).map((mood) => w.t(`mood.${mood}`)) : [];

  return { ...page(ctx, 'summary', [
    section(ctx, 'glance', [
      { text: `- ${w.pair(w.t('fact.years'), stands ? w.t('years.standing', { from: realm.foundedYear }) : w.t('years.ended', { from: realm.foundedYear, to: realm.endedYear }))} ${ctx.mark(ctx.truthOf(realm.id), realm.id)}` },
      pair('culture', culture && [plain(culture.name), kin.length ? w.t('kin', { names: ctx.names(kin.map(({ id }) => id)) }) : ''].filter(Boolean).join(', ')),
      pair('government', culture && `${w.label(culture.government)}. ${w.pair(w.t('fact.succession'), w.label(SUCCESSION_LABELS[culture.successionLaw]))}${culture.termYears > 0 ? `, ${w.count(culture.termYears, 'terms')}` : ''}`),
      pair('ruler', ruler && `${ctx.name(ruler.id)}, ${loreLabel(w.language, title ?? '', ruler.sex).toLocaleLowerCase(w.language)} ${w.t('since', { year: realm.rulerSinceYear })}`),
      pair('house', stands && realm.rulingDynastyId ? ctx.name(realm.rulingDynastyId) : undefined),
      pair('capital', stands && realm.capitalId ? ctx.name(realm.capitalId) : undefined),
      pair('people', stands
        ? w.t('peopleNow', { now: w.num(realm.population), most: w.num(realm.peakPopulation), towns: w.count(towns.length, 'towns') })
        : w.t('peopleMost', { most: w.num(realm.peakPopulation) })),
      pair('faith', stands && realm.stateReligionId ? ctx.name(realm.stateReligionId) : undefined),
      ...overlord.map((one) => pair(one.vassalId === realm.id ? 'overlord' : 'vassal',
        `${ctx.name(one.vassalId === realm.id ? one.overlordId : one.vassalId)}, ${w.t('since', { year: one.since })}`)),
      pair('temper', values.length ? values.join(', ') : undefined),
      pair('mood', moods.length ? moods.join(', ') : undefined),
    ]),
    section(ctx, 'turning', best.kept.map((one) => keptLine(ctx, one, realm.id))),
    culture && namesOf(ctx, culture),
    themes.length ? section(ctx, 'folder', themes.map(({ page: one, key }) => line(w.pair(link(one.ids![0], one.title), w.t(`about.${key}`))))) : undefined,
  ]), ids: [realm.id, realm.cultureId] };
}

function namesOf(ctx: Context, culture: Culture): Section | undefined {
  const { lexicon } = culture;
  if (!lexicon?.sampleNames?.length) return undefined;
  const { w } = ctx;
  return section(ctx, 'names', [
    line(w.pair(w.t('fact.names'), [...new Set(lexicon.sampleNames)].map(plain).join(', '))),
    line(w.pair(w.t('fact.placeNames'), [...new Set(lexicon.samplePlaces)].map(plain).join(', '))),
  ]);
}

// ---- What the author wrote ----

const VERDICTS = { Kept: 'Held [fact]', Shown: 'Told', OutsideTheRun: 'Before the run', Contradicted: 'Contradicted' } as const;

/** The author's own words come first of everything, as they are the only ones that bind a writer. */
export function writtenHistory(ctx: Context, realm: Civilization): Page | undefined {
  const { world, w } = ctx;
  const people = peopleOf(world, realm.id) ?? (world.export.civilizations.filter(({ cultureId }) => cultureId === realm.cultureId).length === 1 ? peopleOf(world, realm.cultureId) : undefined);
  const { authored } = world.export;
  if (!people || !authored) return undefined;
  const asked = instructionsOf(authored, people.id);
  if (!people.facts.length && !asked.length) return undefined;
  const nameOf = (id: string | undefined) => plain(peopleById(world, id)?.name ?? id ?? '');
  const years = (from: number, to: number) => (from === to ? String(from) : w.t('span', { from, to }));

  const eras = factsByEra(people).filter(({ era, facts }) => era || facts.length).map(({ era, facts }): Section => ({
    title: era ? `${plain(era.title)}, ${years(era.fromYear, era.toYear)}` : w.label('Throughout'),
    blocks: facts.length === 0 ? [words(w.label('No fact is written for this era.'))] : facts.map((fact) => {
      const what = [
        w.label(`fact:${fact.kind}`),
        fact.about ? ctx.name(fact.about) : fact.name && plain(fact.name),
        fact.what?.map((one) => w.label(`never:${one}`)).join(', '),
        fact.with && w.from('common', 'with {name}', { name: nameOf(fact.with) }),
      ].filter(Boolean).join(' ');
      const text = `${what}.${fact.text ? ` ${plain(fact.text)}` : ''} ${w.label(VERDICTS[fact.verdict])}.`;
      return fact.fromYear === undefined ? line(`${text} ${ctx.mark('written', fact.about)}`)
        : ctx.dated(years(fact.fromYear, fact.toYear ?? fact.fromYear), text, 'written', [fact.about ?? `fact:${fact.id}`]);
    }),
  }));
  return page(ctx, 'written', [
    ...eras,
    section(ctx, 'schedule', asked.map((one) => {
      const outcome = outcomeText(w.language, one.outcome, w.language === 'fr' ? frenchName : undefined);
      const text = joined([
        `${w.label(`do:${one.do}`)}: ${nameOf(one.people)}${one.with ? ` – ${nameOf(one.with)}` : ''}`.replace(': ', w.language === 'fr' ? '\u00a0: ' : ': '),
        w.label(one.done ? 'Carried out' : 'Not carried out'), one.text && plain(one.text).replace(/\.$/, ''),
        outcome && w.from('common', 'Outcome: {outcome}', { outcome: plain(outcome) }),
      ]);
      return ctx.dated(years(one.fromYear, one.toYear), `${text}.`, 'scheduled', [one.warId ?? `do:${one.id}`]);
    })),
  ], [w.t('writtenIntro'), people.provisional ? w.label('The author marked this text as not final') : ''].filter(Boolean).join(' '));
}

// ---- Chronology ----

export function chronology(ctx: Context, realm: Civilization): Page {
  const { w } = ctx;
  const events = ctx.eventsOf.get(realm.id) ?? [];
  return {
    ...page(ctx, 'chronology', centuries(ctx).map(([from, to]): Section => {
      const { kept, of } = keepBest(ctx, events.filter(({ year }) => year >= from && year <= to), MOST_PER_CENTURY);
      const cut = of > kept.length ? [words(`*${w.t('cutCentury', { shown: w.num(kept.length), all: w.num(of) })}*`)] : [];
      return { title: w.t('span', { from, to }), years: [from, to], blocks: [...cut, ...kept.map((one) => keptLine(ctx, one, realm.id))] };
    }), w.t('chronologyIntro')),
    cut: 'years',
  };
}

// ---- People ----

const MOST_LIVING = 14, MOST_DEAD = 16;

const lifeContext = (ctx: Context): LifeContext => ({
  endYear: ctx.end, language: ctx.w.language, figureOf: (id) => figureOf(ctx.world, id), eventsFor: ctx.world.eventsFor, nameOf: ctx.world.nameOf,
  realmAt: ctx.world.timeline.realmAt, warEndOf: (id) => (ctx.world.byId.get(id) as War | undefined)?.endYear,
});

export function people(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const life = lifeContext(ctx);
  const isAlive = (figure: Figure) => figure.deathYear === undefined || figure.deathCause === 'WorldEnded';
  const works = new Map<EntityId, number>();
  for (const { ownerId } of world.export.artifacts) if (ownerId) works.set(ownerId, (works.get(ownerId) ?? 0) + 1);
  const ranked = ctx.peopleOf(realm.id).map((figure) => ({
    figure,
    score: (ctx.truthOf(figure.id) === 'generated' ? 0 : 10)
      + historicalSignificance(figure, world.eventsFor(figure.id), Math.min(figure.deathYear ?? ctx.end, ctx.end), life, works.get(figure.id) ?? 0).score,
  })).sort((a, b) => b.score - a.score || a.figure.id.localeCompare(b.figure.id)).map(({ figure }) => figure);
  const living = ranked.filter(isAlive), dead = ranked.filter((figure) => !isAlive(figure));
  const houses = world.export.dynasties.filter((house) => house.originCivilizationId === realm.id
    || house.rulerIds.some((id) => ctx.reignsOf(realm.id).some(({ figure }) => figure.id === id)));

  return page(ctx, 'people', [
    section(ctx, 'living', capped(ctx, living, MOST_LIVING, (figure) => person(ctx, figure, life, true)), { year: ctx.end }),
    section(ctx, 'remembered', capped(ctx, dead, MOST_DEAD, (figure) => person(ctx, figure, life, false))),
    section(ctx, 'rulers', ctx.reignsOf(realm.id).map(({ figure, title }) => ctx.dated(
      title.toYear === undefined ? `${title.fromYear}–` : title.toYear === title.fromYear ? title.fromYear : `${title.fromYear}–${title.toYear}`,
      joined([ctx.name(figure.id), loreLabel(w.language, title.title, figure.sex).toLocaleLowerCase(w.language), title.claim && w.phrase('claim', title.claim, figure.sex)], ', '),
      ctx.truthOf(figure.id), [figure.id], figure.id))),
    section(ctx, 'houses', houses.map((house) => line(`${w.pair(`**${plain(house.name)}** (${house.id})`, joined([
      w.years(house.foundedYear, house.endedYear), w.count(house.rulerIds.length, 'reigns'),
      house.founderId && w.t('houseFounder', { name: ctx.name(house.founderId) }),
    ], ', '))} ${ctx.mark(ctx.truthOf(house.id))}`, house.id))),
  ], w.t('peopleIntro'));
}

/** The ties a story can use come before the ones everybody has. */
const TELLING: readonly BondKind[] = ['Betrayer', 'CoConspirator', 'Enemy', 'Rival', 'Lover', 'Friend', 'Mentor', 'Apprentice', 'Patron', 'Client', 'Spouse'];

function person(ctx: Context, figure: Figure, life: LifeContext, alive: boolean): Block[] {
  const { world, w } = ctx;
  const events = world.eventsFor(figure.id);
  const summed = lifeSummary(figure, events, ctx.end, life, getNarrationTemplates(world.export.narration, w.language))
    .map((part) => (part.type === 'text' ? part.text : world.nameOf(part.id))).join('');
  // The summary says the office already, and most people raised children.
  const known = knownFor(figure, events, Math.min(figure.deathYear ?? ctx.end, ctx.end), life, 6)
    .filter(({ key }) => !['mentions', 'outlived', 'rulers', 'journeys', 'children', 'offices', 'battles'].includes(key)).slice(0, 4)
    .map(({ before, aboutId, after }) => `${plain(before)}${aboutId ? `${/\s$/.test(before) ? ' ' : ''}${ctx.name(aboutId)}` : ''}${after}`);
  const ties = alive ? bondsAt(figure, ctx.end)
    .flatMap((bond) => {
      const other = figureOf(world, bond.otherId);
      const kind = TELLING.find((one) => bond.kinds.includes(one));
      return other && other.deathYear === undefined && kind ? [{ bond, kind }] : [];
    })
    .sort((a, b) => relationshipImportance(b.bond) - relationshipImportance(a.bond)).slice(0, 4)
    .map(({ bond, kind }) => `${ctx.name(bond.otherId)} (${w.label(bondRoleLabel(kind)).toLocaleLowerCase(w.language)}, ${relationshipReading(bond, w.language)})`) : [];
  return [
    entry(figure.id, plain(world.nameOf(figure.id))),
    words(`${plain(summed)} ${ctx.mark(ctx.truthOf(figure.id))}`),
    ...(alive && figure.residenceSettlementId ? [line(w.pair(w.t('fact.lives'), ctx.name(figure.residenceSettlementId)))] : []),
    ...(known.length ? [line(w.pair(w.t('fact.known'), known.join('; ').replaceAll('; ', w.language === 'fr' ? '\u00a0; ' : '; ')))] : []),
    ...(ties.length ? [line(w.pair(w.t('fact.ties'), ties.join(', ')))] : []),
  ];
}

// ---- Places ----

export function places(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const towns = ctx.townsOf(realm.id);
  const sites = ctx.sitesOf(realm.id).map((id) => siteOf(ctx, id));
  const own = new Set(towns.map(({ id }) => id));
  const lost = ctx.emptyOf(realm.id);
  const houses = world.export.houses.filter((house) => own.has(house.settlementId) || lost.some(({ id }) => id === house.settlementId));
  const taken = world.export.settlements.filter((town) => town.foundedBy === realm.id && town.civilizationId !== realm.id && isLived(ctx, town));
  const lands = new Map<string, string[]>();
  for (const id of realm.territoryRegionIds) {
    const region = world.byId.get(id);
    if (!region || !('biome' in region) || !region.isLand) continue;
    lands.set(region.biome, [...(lands.get(region.biome) ?? []), region.name]);
  }

  return page(ctx, 'places', [
    section(ctx, 'towns', towns.flatMap((town) => townOf(ctx, town)), { year: ctx.end }),
    section(ctx, 'sites', sites.flatMap((site) => {
      const { description } = site;
      const told = !description ? [] : (description.byAuthor ? [description.dedication]
        : [description.dedication, description.style, description.atmosphere, description.focalPoint, description.offering])
        .filter(Boolean).map((text) => ctx.prose(text.replace(/^Yes\. /, ''), { figure: description.dedicateeId }));
      const where = site.settlementId && w.t('siteIn', { name: ctx.name(site.settlementId) });
      return [
        entry(site.id, plain(site.name)),
        words(`${joined([w.label(HOLY_SITE_LABELS[site.kind]), where || w.t('siteAlone', { name: plain(world.nameOf(site.regionId)) }), w.t('sacredTo', { name: ctx.name(site.religionId) }), w.t('founded', { year: site.foundedYear })], ', ')}. ${ctx.mark(ctx.truthOf(site.id))}`),
        ...(told.length ? [words(told.join(' '))] : []),
      ];
    })),
    section(ctx, 'letters', houses.flatMap((house) => [
      entry(house.id, plain(house.name)),
      words(`${joined([
        w.from('housesOfLetters', HOUSE_KIND_LABELS[house.kind]), w.t('siteIn', { name: ctx.name(house.settlementId) }), w.t('founded', { year: house.foundedYear }),
        house.ending && w.from('housesOfLetters', HOUSE_END_LABELS[house.ending], { year: house.endYear }).toLocaleLowerCase(w.language),
      ], ', ')}. ${ctx.mark(ctx.truthOf(house.id))}`),
      words([house.description.building, house.description.shelves, house.description.atmosphere].map((text) => passage(ctx, text)).join(' ')),
    ])),
    section(ctx, 'lostTowns', lost.map((town) => line(`${ctx.name(town.id)}, ${w.years(town.foundedYear, town.abandonedYear)}`))),
    section(ctx, 'taken', taken.map((town) => line(w.t('nowOf', { town: ctx.name(town.id), realm: ctx.name(town.civilizationId) })))),
    section(ctx, 'country', [...lands].sort((a, b) => b[1].length - a[1].length)
      .map(([biome, names]) => line(w.pair(`${w.label(biomeLabel(w.language, biome))} (${w.num(names.length)})`, some([...new Set(names)].map(plain)))))),
  ]);
}

const some = (names: readonly string[]) => (names.length > 12 ? `${names.slice(0, 12).join(', ')}…` : names.join(', '));

const biomeLabel = (language: string, biome: string) => (language === 'fr' ? biome : biome.replace(/([a-z])([A-Z])/, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`));

/** The halls of books are described with the sentences of `housePassages`. */
const passage = (ctx: Context, text: string) => plain(ctx.w.from('housePassages', text));

/** Where a town stands. Two grounds were chosen for a reason the shared labels do not say as a place. */
function standing({ w }: Context, { site }: Settlement): string {
  const ground: string = site;
  return ground === 'Mine' || ground === 'Strategic' ? w.t(`ground.${ground}`) : w.label(SITE_LABELS[site] ?? ground);
}

/** The worst a town went through: a chronicle of one flood after another says less than one of each kind. */
function markedYears(ctx: Context, town: Settlement): Block[] {
  const best = new Map<string, HistoryEvent>();
  for (const event of ctx.world.eventsFor(town.id)) {
    const about = event.subject === town.id || (event.location === town.id && event.kind !== 'PlagueSpread');
    if (!about || event.kind === 'SettlementFounded' || weightOf(ctx, event) < 2) continue;
    const before = best.get(event.kind);
    if (!before || weightOf(ctx, event) > weightOf(ctx, before)) best.set(event.kind, event);
  }
  return keepBest(ctx, [...best.values()].sort((a, b) => a.id - b.id), 3).kept.map(({ event }) => ctx.event(event, town.id));
}

function townOf(ctx: Context, town: Settlement): Block[] {
  const { w } = ctx;
  const facts = [
    joined([w.label(town.tier) + (town.isCapital ? ` (${w.t('isCapital')})` : ''), town.population >= town.peakPopulation ? w.t('soulsNow', { now: w.num(town.population) }) : w.t('souls', { now: w.num(town.population), most: w.num(town.peakPopulation) }), w.t('founded', { year: town.foundedYear })], ', '),
    `${standing(ctx, town)}${town.isFortified ? `, ${w.t('walled')}` : ''}`,
    town.specialization !== 'None' && w.pair(w.t('fact.lives by'), town.specialization === 'Military' ? w.t('ground.garrison') : w.label(SPECIALIZATION_LABELS[town.specialization]).toLocaleLowerCase(w.language)),
    town.religionId && w.pair(w.t('fact.faith'), ctx.name(town.religionId)),
    town.foundedBy && town.foundedBy !== town.civilizationId && w.t('foundedBy', { name: ctx.name(town.foundedBy) }),
  ];
  return [
    entry(town.id, plain(town.name)),
    words(`${joined(facts)}. ${ctx.mark(ctx.truthOf(town.id))}`),
    ...markedYears(ctx, town),
  ];
}

// ---- Faith ----

export function faith(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const followed = new Map<EntityId, number>();
  for (const { religionId } of ctx.townsOf(realm.id)) if (religionId) followed.set(religionId, (followed.get(religionId) ?? 0) + 1);
  const own = ctx.faithsOf(realm.id);
  const ids = new Set(own.map(({ id }) => id));
  const heresies = (world.export.features?.heresies?.all ?? []).filter((one) => ids.has(one.faithId));
  const alive = own.filter((one) => one.endedYear === undefined), gone = own.filter((one) => one.endedYear !== undefined);

  return page(ctx, 'faith', [
    section(ctx, 'followed', [...followed].sort((a, b) => b[1] - a[1]).map(([id, towns]) => line(joined([
      ctx.name(id), w.count(towns, 'towns'), id === realm.stateReligionId && w.t('stateFaith'),
    ], ', '))), { year: ctx.end }),
    section(ctx, 'faiths', alive.flatMap((one) => faithOf(ctx, one))),
    section(ctx, 'heresies', heresies.map((one) => ctx.dated(w.years(one.year, one.endedYear), joined([
      `${w.language === 'fr' ? '« ' : '“'}${capital(plain(w.phrase('heresy', one.claim)))}${w.language === 'fr' ? ' »' : '”'}`,
      w.t('againstFaith', { faith: ctx.name(one.faithId), town: ctx.name(one.originId) }),
      one.leaderId && w.pair(w.t('fact.leader'), ctx.name(one.leaderId)),
      one.trials > 0 && `${w.count(one.trials, 'trials')}, ${w.count(one.dead, 'dead')}`,
      `${capital(w.from('living', `heresy.end.${one.end ?? 'None'}`))}${one.becameId ? ` ${ctx.name(one.becameId)}` : ''}`,
    ]) + '.', 'generated', [one.originId]))),
    section(ctx, 'deadFaiths', gone.map((one) => line(`${w.pair(`**${plain(one.name)}** (${one.id})`, joined([
      w.years(one.foundedYear, one.endedYear), one.parentId && w.t('brokeFrom', { name: ctx.name(one.parentId) }), w.count(one.peakSettlements, 'atMost'),
    ], ', '))} ${ctx.mark(ctx.truthOf(one.id))}`, one.id))),
  ]);
}

function faithOf(ctx: Context, one: Religion): Block[] {
  const { w } = ctx;
  const { character, canon } = one;
  const own = (label: string, value: string) => w.pair(w.label(label), w.label(value).toLocaleLowerCase(w.language));
  // An author who said what is believed and nothing more does not want the engine's doctrines beside it.
  const engine = canon?.only ? [] : [
    joined([own('Gods', DEITY_LABELS[character.deity]), own('Afterlife', AFTERLIFE_LABELS[character.afterlife]), own('Soul', SOUL_LABELS[character.soul]), own('Virtue', DOGMA_LABELS[character.dogma])]),
    joined([(character.clergy === 'Open' ? w.t('openClergy') : own('Clergy', CLERGY_LABELS[character.clergy])) + (character.celibateClergy ? `, ${w.label('celibate')}` : ''), own('Authority', AUTHORITY_LABELS[character.authority]), own('Wealth', WEALTH_LABELS[character.wealth])]),
    customsOf(ctx, one),
  ];
  return [
    entry(one.id, plain(one.name)),
    words(`${joined([
      w.t('preached', { year: one.foundedYear, town: ctx.name(one.originSettlementId) }),
      one.founderId && w.pair(w.label('Founder'), ctx.name(one.founderId)),
      one.parentId && capital(w.t('brokeFrom', { name: ctx.name(one.parentId) })),
      w.count(one.settlementIds.length, 'followedIn'),
    ])}. ${ctx.mark(ctx.truthOf(one.id))}`),
    ...(canon?.gods ?? []).map((god) => line(`**${plain(god.name)}**${god.title ? `, ${plain(god.title)}` : ''}${god.text ? `. ${plain(god.text)}` : ''} ${ctx.mark('written')}`)),
    ...(canon?.beliefs ?? []).map((belief) => line(`${w.pair(`**${plain(belief.title)}**`, plain(belief.text))} ${ctx.mark('written')}`)),
    ...engine.map((text) => line(`${text}.`)),
  ];
}

function customsOf(ctx: Context, { character }: Religion): string {
  const { w } = ctx;
  const own = (label: string, value: string) => w.pair(w.label(label), w.label(value).toLocaleLowerCase(w.language));
  return joined([
    own('Prayer', PRAYER_LABELS[character.prayer]),
    character.diet !== 'None' && own('Diet', DIET_LABELS[character.diet]),
    character.dress !== 'None' && own('Dress', DRESS_LABELS[character.dress]),
    own('Festival', FESTIVAL_LABELS[character.festival]),
  ]);
}

// ---- Wars and neighbours ----

const MOST_BATTLES = 12;

export function neighbours(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const others = world.export.civilizations.filter((other) => other.id !== realm.id
    && (realm.relations.some(({ civilizationId }) => civilizationId === other.id)
      || world.export.wars.some((war) => [war.aggressorId, war.defenderId].includes(realm.id) && [war.aggressorId, war.defenderId].includes(other.id))));
  const pairs = others.map((other) => between(world, realm, other));
  const wars = world.export.wars.filter((war) => war.aggressorId === realm.id || war.defenderId === realm.id);
  const helped = world.export.wars.filter((war) => !wars.includes(war) && (war.attackers.includes(realm.id) || war.defenders.includes(realm.id)));
  const oaths = oathsOf(world, realm.id);
  const pacts = pairs.flatMap(({ dealings }) => dealings.filter(({ kind }) => kind === 'AllianceFormed' || kind === 'AllianceBroken')).sort((a, b) => a.id - b.id);
  const companies = companiesFor(world, realm.id);
  const stands = standsAtTheEnd(ctx, realm);

  const quarrels = pairs.flatMap(({ other, quarrels: open }) => (standsAtTheEnd(ctx, other) && stands ? open : []).flatMap((one) => {
    const who = ctx.name(other.id), told = (year: number, text: string, truth: Truth, id: EntityId) => [{ year, block: ctx.dated(year, text, truth, [id]) }];
    switch (one.kind) {
      case 'land':
      case 'relic': {
        const id = one.kind === 'land' ? one.region : one.artifact;
        return told(one.year, w.t('heldFrom', { thing: ctx.name(id), from: ctx.name(one.from), to: ctx.name(one.heldBy) }), 'generated', id);
      }
      case 'war': return told(one.year, w.t('stillFought', { war: ctx.name(one.war), realm: who }), ctx.truthOf(one.war), one.war);
      case 'truce': return told(one.until, w.t('truceEnds', { realm: who }), 'generated', other.id);
      case 'alliance': return told(one.year, w.t('allianceLost', { realm: who }), 'generated', other.id);
    }
  })).sort((a, b) => a.year - b.year).map(({ block }) => block);

  return page(ctx, 'neighbours', [
    section(ctx, 'stand', stands ? pairs.filter(({ other }) => standsAtTheEnd(ctx, other))
      .sort((a, b) => (a.sides[0].relation?.opinion ?? 0) - (b.sides[0].relation?.opinion ?? 0))
      .map(({ other, sides, wars: fought, marriages, routes }) => {
        const opinion = (relation: typeof sides[0]['relation']) => w.label(standingLabel(relation?.opinion ?? 0));
        const open = routes.filter((route) => route.endedYear === undefined).length;
        return line(`${w.pair(ctx.name(other.id), joined([
          opinion(sides[0].relation) === opinion(sides[1].relation) ? w.t('opinionBoth', { ours: opinion(sides[0].relation) })
            : w.t('opinions', { ours: opinion(sides[0].relation), theirs: opinion(sides[1].relation) }),
          sides[0].alliedSince !== undefined && w.from('common', 'allied since {year}', { year: sides[0].alliedSince }),
          fought.length > 0 && w.count(fought.length, 'warsFought'), marriages.length > 0 && w.count(marriages.length, 'marriages'),
          open > 0 && w.count(open, 'openRoutes'),
        ], ', '))}.`);
      }) : [], { year: ctx.end }),
    section(ctx, 'quarrels', quarrels),
    section(ctx, 'oaths', oaths.map((one) => ctx.dated(w.years(one.since, one.until), `${w.t('swore', { vassal: ctx.name(one.vassalId), overlord: ctx.name(one.overlordId) })}, ${w.label(HOMAGE_CAUSE_LABELS[one.cause])}.${one.end ? ` ${w.pair(w.t('fact.end'), w.label(HOMAGE_END_LABELS[one.end]))}.` : ''}`, 'generated', [one.vassalId, one.overlordId]))),
    section(ctx, 'wars', wars.flatMap((war) => warOf(ctx, war))),
    section(ctx, 'helped', helped.map((war) => ctx.dated(w.years(war.startYear, war.endYear ?? ctx.end), w.t('beside', {
      war: ctx.name(war.id), realm: ctx.name(war.attackers.includes(realm.id) ? war.aggressorId : war.defenderId),
    }), ctx.truthOf(war.id), [war.id]))),
    section(ctx, 'pacts', pacts.map((event) => ctx.event(event, realm.id))),
    section(ctx, 'companies', companies.map((one) => ctx.dated(w.years(one.raisedYear, one.endedYear), `${joined([
      plain(w.language === 'en' ? one.name : w.title('company', `the ${one.name}`)), w.t('raisedAt', { town: ctx.name(one.raisedAtId), men: w.num(one.peakMen) }),
      one.contracts?.length ? w.pair(w.t('fact.paidBy'), ctx.names([...new Set(one.contracts.map(({ employerId }) => employerId))])) : undefined,
    ])}.`, 'generated', [one.raisedAtId]))),
  ]);
}

function warOf(ctx: Context, war: War): Block[] {
  const { world, w } = ctx;
  const helpers = [...war.attackers, ...war.defenders].filter((id) => id !== war.aggressorId && id !== war.defenderId);
  const battles = war.battleIds.flatMap((id) => world.eventsFor(id).filter((event) => event.subject === id && ['BattleFought', 'SiegeLifted'].includes(event.kind)));
  return [
    entry(war.id, plain(war.name)),
    words(`${joined([
      w.t('warYears', { years: w.years(war.startYear, war.endYear), one: ctx.name(war.aggressorId), other: ctx.name(war.defenderId) }),
      w.pair(w.label('Cause'), w.label(CAUSE_LABELS[war.cause]).toLocaleLowerCase(w.language)),
      w.label(OUTCOME_LABELS[war.outcome]),
      w.t('warDead', { one: w.num(war.attackerLosses), other: w.num(war.defenderLosses) }),
      war.cededRegionIds.length > 0 && w.pair(w.t('fact.ceded'), war.cededRegionIds.map((id) => plain(world.nameOf(id))).join(', ')),
      helpers.length > 0 && w.pair(w.t('fact.helpers'), ctx.names(helpers)),
    ])}. ${ctx.mark(ctx.truthOf(war.id))}`),
    ...capped(ctx, battles, MOST_BATTLES, (event) => ctx.event(event)),
  ];
}

// ---- Trade and crafts ----

const MOST_ROUTES = 12, MOST_SHORTAGES = 8;

export function trade(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const { features } = world.export;
  const towns = ctx.townsOf(realm.id), own = new Set(towns.map(({ id }) => id));
  const routes = world.export.tradeRoutes.filter((route) => route.endedYear === undefined && (own.has(route.settlementAId) || own.has(route.settlementBId)))
    .sort((a, b) => b.traffic - a.traffic);
  const market = realmMarketOf(world, realm.id);
  const goods = features?.markets?.goods ?? [];
  const now = market?.prices.map((prices) => prices.at(-1)) ?? [];
  const scarce = [...(market?.shortages ?? [])].sort((a, b) => (b.to ?? ctx.end) - (a.to ?? ctx.end));
  const crafts = new Map<string, EntityId[]>();
  for (const town of towns) {
    for (const holding of town.practices ?? []) {
      if (holding.lostYear !== undefined && holding.lostYear < ctx.end) continue;
      const name = craftName(holding.craft, w.language);
      crafts.set(name, [...(crafts.get(name) ?? []), town.id]);
    }
  }
  const techniques = (features?.learning?.techniques ?? []).flatMap((one) => {
    const reached = one.realms?.find(({ civilizationId }) => civilizationId === realm.id);
    return reached ? [{ one, year: reached.year }] : [];
  }).sort((a, b) => a.year - b.year);
  const seams = (features?.mines?.deposits ?? []).flatMap((deposit) => {
    const place = settlementOf(world, deposit.townId ?? deposit.seams[0]?.foundBy);
    return place?.civilizationId === realm.id ? deposit.seams.map((seam) => ({ seam, place, worked: deposit.townId !== undefined })) : [];
  }).sort((a, b) => a.seam.foundYear - b.seam.foundYear);

  return page(ctx, 'trade', [
    section(ctx, 'routes', capped(ctx, routes, MOST_ROUTES, (route) => line(`${joined([
      `**${ctx.name(route.settlementAId)} – ${ctx.name(route.settlementBId)}**`, w.label(route.mode).toLocaleLowerCase(w.language), w.label(route.status).toLocaleLowerCase(w.language), w.t('since', { year: route.foundedYear }),
      route.road && w.t(route.road.grade === 'Paved' ? 'paved' : 'track'),
    ], ', ')} ${ctx.mark(ctx.truthOf(route.id), route.id)}`))),
    section(ctx, 'prices', now.length ? goods.map((good, index) => {
      const price = now[index];
      if (price === undefined) return undefined;
      const word = price >= 140 ? 'veryDear' : price >= 112 ? 'dear' : price > 88 ? 'usual' : 'cheap';
      return line(w.pair(w.label(GOOD_LABELS[good]), w.t(`price.${word}`, { price: w.num(price) })));
    }) : [], { year: market ? market.fromYear + (market.prices[0]?.length ?? 1) - 1 : ctx.end }),
    section(ctx, 'shortages', capped(ctx, scarce, MOST_SHORTAGES, (one) => ctx.dated(w.years(one.from, one.to), `${w.label(GOOD_LABELS[one.good])}.`, 'generated', [realm.id]))),
    section(ctx, 'coin', market?.coin ? [
      line(w.t(market.coin.silver >= 0.995 ? 'coinWhole' : 'coinNow', { year: market.coin.since, share: w.percent(market.coin.silver) })),
      ...(market.coin.changes ?? []).map((one) => ctx.dated(one.year, `${one.reform ? w.label('Good silver again') : w.from('common', 'Down to {share} of the first silver', { share: w.percent(one.silver) })}.`, 'generated', [one.rulerId ?? realm.id])),
    ] : []),
    section(ctx, 'crafts', [...crafts].sort((a, b) => a[0].localeCompare(b[0], w.language)).map(([name, where]) => line(w.pair(name, where.length > 5
      ? `${where.slice(0, 5).map(ctx.name).join(', ')} ${w.t('andMore', { n: w.num(where.length - 5) })}` : where.map(ctx.name).join(', ')))), { year: ctx.end }),
    section(ctx, 'techniques', techniques.map(({ one, year }) => {
      const held = one.heldBy?.filter((id) => own.has(id)).length ?? 0;
      const found = one.turns?.find((turn) => turn.year === year && turn.kind === 'Found');
      return ctx.dated(year, `${w.from('living', `technique.${one.technique}`)}. ${found ? w.t('foundHere', { town: ctx.name(found.settlementId) }) : w.t('cameHere')} ${held ? w.count(held, 'heldBy') : w.t('heldByNone')}`, 'generated', [found?.settlementId ?? realm.id]);
    })),
    section(ctx, 'mines', seams.map(({ seam, place, worked }) => ctx.dated(seam.foundYear, `${joined([
      `${w.from('mines', `metal.${seam.metal}`)}, ${w.t(worked ? 'at' : 'foundNear', { town: ctx.name(place.id) })}`,
      w.from('mines', `grade.${seam.grade}`),
      capital(seam.workedFrom === undefined ? w.t('neverWorked') : seam.gaveOutYear !== undefined ? w.from('mines', 'workedUntil', { from: seam.workedFrom, to: seam.gaveOutYear })
        : `${w.from('mines', 'workedSince', { from: seam.workedFrom })}, ${w.from('mines', 'left', { share: w.percent(Math.max(0.01, seam.left)) })}`),
    ])}.`, 'generated', [place.id]))),
  ]);
}

// ---- Books and works ----

/** Entries copied from the chronicle, year after year: the chronology has them already. */
const COPIED = /^(?:Selected entries|Continuation(?:, .*)?|Recorded journey|Last record|Itinerary)$/;

export function books(ctx: Context, realm: Civilization): Page {
  const { w } = ctx;
  const works = ctx.worksOf(realm.id);
  const tomes = works.filter((work) => work.tomeContents && !isLegend(work));
  return page(ctx, 'books', [
    section(ctx, 'tomes', tomes.flatMap((book) => bookOf(ctx, book))),
    section(ctx, 'treasures', works.filter((work) => !work.tomeContents).map((work) => line(`${w.pair(`**${plain(work.name)}** (${work.id})`, workFacts(ctx, work))}. ${ctx.mark(ctx.truthOf(work.id))}`, work.id))),
  ], tomes.length ? w.t('booksIntro') : undefined);
}

function workFacts(ctx: Context, work: Artifact): string {
  const { w } = ctx;
  const last = work.provenance.at(-1), kept = work.lostYear === undefined;
  return joined([
    w.label(work.tomeContents ? TOME_CONTENT_LABELS[work.tomeContents.kind] : ARTIFACT_LABELS[work.kind]).toLocaleLowerCase(w.language),
    w.t('madeAt', { year: work.createdYear, town: ctx.name(work.originSettlementId) }),
    work.creatorId && w.t('madeBy', { name: ctx.name(work.creatorId) }),
    kept ? work.holderId && w.t('keptAt', { town: ctx.name(work.holderId) }) : w.t(`lost.${last?.fate ?? 'Unknown'}`, { year: work.lostYear }),
  ], ', ');
}

function bookOf(ctx: Context, book: Artifact, truth = ctx.truthOf(book.id)): Block[] {
  const { world, w } = ctx;
  const contents = book.tomeContents!;
  const told = contents.sections.filter(({ heading }) => !COPIED.test(heading));
  return [
    entry(book.id, plain(book.name)),
    words(`${capital(workFacts(ctx, book))}. ${ctx.mark(truth)}`),
    ...told.map((one) => line(w.pair(`*${plain(proseHeading(w.language, one.heading))}*`, plain(tomePassage(world, w.language, book, one))))),
    ...(told.length < contents.sections.length ? [line(`*${w.t('copiedOut')}*`)] : []),
  ];
}

// ---- Legends and rumours ----

const MOST_RUMOURS = 20;

/** The tales of a realm's people and places: each as it is told now, what the chronicle has of it, and who else told it. */
function folkTales(ctx: Context, realm: Civilization): Block[] {
  const { world, w } = ctx;
  const known = taleWorld(world);
  const own = new Set([realm.id, ...[...ctx.townsOf(realm.id), ...ctx.emptyOf(realm.id)].map(({ id }) => id)]);
  return (world.export.features?.legends?.all ?? []).filter(({ placeId, subjectId }) => own.has(placeId) || own.has(subjectId)).flatMap((legend) => {
    const now = presentTelling(legend, known);
    const say = (telling: Telling, slots: readonly TaleSlot[]) => slots
      .map((slot) => taleLine(w.language, known, legend, telling, slot).map((part) => (part.type === 'text' ? plainPart(part.text) : ctx.name(part.id))).join(''))
      .filter(Boolean).join(' ');
    const facts = (legend.eventIds ?? []).flatMap((id) => world.export.events[id] ?? []);
    return [
      { text: plain(plainLine(taleLine(w.language, known, legend, now, 'title'), known)), heading: 1 },
      words(`${say(now, ['opening', 'core', 'reason', 'said', 'marvel', 'custom'])} ${ctx.mark('legend')}`),
      ...facts.map((event) => line(w.pair(w.t('chronicleSays'), `**${event.year}** · ${ctx.tell(event)} ${ctx.mark(ctx.truthOfEvent(event))}`))),
      ...legend.tellings.filter((one) => one !== now)
        .map((one) => ctx.dated(one.year, say(one, ['reason', 'said', 'marvel', 'custom']), 'legend', [one.tellerId])),
    ];
  });
}

export function legends(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const { events, features } = world.export;
  const rumours = features?.rumours;
  const rumour = (one: Rumour): Block[] => {
    const about = events[one.about];
    return [
      ctx.dated(one.year, ctx.tell(asEvent(one)), 'rumour', [one.subject === realm.id ? undefined : one.subject, one.location, one.object].filter((id) => id !== undefined && id !== realm.id)),
      ...(about ? [{ text: `  - ${w.pair(w.t('chronicleSays'), `**${about.year}** · ${ctx.tell(about)} ${ctx.mark(ctx.truthOfEvent(about))}`)}` }] : []),
    ];
  };
  const own = new Set(ctx.townsOf(realm.id).map(({ id }) => id));
  const about = (rumours?.all ?? []).filter((one) => {
    if (one.subject === realm.id) return false;
    const event = events[one.about];
    return [event?.subject, event?.object, one.object].some((id) => id === realm.id || (id && own.has(id)));
  });
  const weightiest = (all: readonly Rumour[]): Block[] => {
    const weight = (one: Rumour) => (events[one.about] ? weightOf(ctx, events[one.about]) : 0);
    const kept = [...all].sort((a, b) => weight(b) - weight(a) || a.year - b.year).slice(0, MOST_RUMOURS).sort((a, b) => a.year - b.year);
    return [...(kept.length < all.length ? [words(`*${w.t('more', { shown: w.num(kept.length), all: w.num(all.length) })}*`)] : []), ...kept.flatMap(rumour)];
  };
  return page(ctx, 'legends', [
    section(ctx, 'tales', [...folkTales(ctx, realm), ...ctx.worksOf(realm.id).filter(isLegend).flatMap((book) => bookOf(ctx, book, 'legend'))]),
    section(ctx, 'toldHere', weightiest(rumoursToldIn(rumours, realm.id))),
    section(ctx, 'toldOfThem', weightiest(about)),
  ], w.t('legendsIntro'));
}

// ---- Daily life ----

export function daily(ctx: Context, realm: Civilization): Page {
  const { world, w } = ctx;
  const { features, authored } = world.export;
  const towns = ctx.townsOf(realm.id);
  if (!towns.length || !standsAtTheEnd(ctx, realm)) return page(ctx, 'daily', []);
  // The last day of a written ending empties every town: what they lived by is read on its eve.
  const eve = authored?.ending?.year === ctx.end ? ctx.end - 1 : ctx.end;

  const families = new Map<string, Map<string, number>>();
  for (const town of towns) {
    for (const { trade: id, family, count } of tradesAt({ ...town, abandonedYear: undefined }, eve).here) {
      const trades = families.get(family) ?? new Map<string, number>();
      families.set(family, trades.set(id, (trades.get(id) ?? 0) + count));
    }
  }
  const beasts = new Map<string, number>(), waters = new Map<string, number>();
  let atSea = 0, onLakes = 0;
  const herds = features?.herds;
  for (const town of herds ? towns : []) {
    const living = livingOf(herds!, town.id);
    if (!living) continue;
    beasts.set(living.herd.beast, (beasts.get(living.herd.beast) ?? 0) + 1);
    if (!living.water) continue;
    if (living.water.lake) onLakes++; else atSea++;
    const word = waterWord(living.water.stocks?.at(-1) ?? 100);
    waters.set(word, (waters.get(word) ?? 0) + 1);
  }
  const soils = new Map<string, number>(), woods = new Map<string, number>();
  const held = new Set(realm.territoryRegionIds);
  for (const country of features?.land?.countries ?? []) {
    if (!held.has(country.regionId) || country.leftYear !== undefined) continue;
    const now = landAt(country, ctx.end);
    if (!now) continue;
    soils.set(soilWord(now.soil), (soils.get(soilWord(now.soil)) ?? 0) + 1);
    const word = now.woods === undefined ? 'never' : woodsWord(now.woods);
    woods.set(word, (woods.get(word) ?? 0) + 1);
  }
  const own = new Set(towns.map(({ id }) => id));
  const fabric = (features?.townFires?.towns ?? []).filter((one) => own.has(one.settlementId));
  const clean = fabric.filter((one) => one.cleanWaterSince !== undefined).length;
  const stone = fabric.length ? fabric.reduce((sum, one) => sum + one.stone, 0) / fabric.length : 0;
  const state = religionOf(world, realm.stateReligionId);
  const hunger = (ctx.eventsOf.get(realm.id) ?? []).filter((event) => event.kind === 'SettlementFamine' && event.year > ctx.end - 100);
  const counted = (groups: Map<string, number>, word: (key: string) => string) => [...groups].sort((a, b) => b[1] - a[1])
    .map(([key, n]) => `${word(key).toLocaleLowerCase(w.language)} (${w.num(n)})`).join(', ');

  return page(ctx, 'daily', [
    section(ctx, 'trades', FAMILIES.flatMap((family) => {
      const trades = [...(families.get(family) ?? [])].sort((a, b) => b[1] - a[1]);
      return trades.length === 0 ? [] : [line(w.pair(w.from('trades', `family.${family}`), trades.slice(0, 6)
        .map(([id, n]) => `${plain(tradeName(id, w.language, authored?.tradeNames)).toLocaleLowerCase(w.language)} (${w.num(n)})`).join(', ')))];
    })),
    section(ctx, 'food', [
      beasts.size ? line(w.pair(w.t('fact.beasts'), counted(beasts, (key) => w.from('herds', `beast.${key}`)))) : undefined,
      atSea ? line(w.pair(w.t('fact.sea'), w.count(atSea, 'towns'))) : undefined,
      onLakes ? line(w.pair(w.t('fact.lake'), w.count(onLakes, 'towns'))) : undefined,
      waters.size ? line(w.pair(w.t('fact.catch'), counted(waters, (key) => w.from('herds', `water.${key}`)))) : undefined,
      hunger.length ? line(w.count(hunger.length, 'hunger', { last: hunger.at(-1)!.year, town: ctx.name(hunger.at(-1)!.subject) })) : undefined,
    ]),
    section(ctx, 'land', [
      soils.size ? line(w.pair(w.t('fact.soil'), counted(soils, (key) => w.from('land', `soilState.${key}`)))) : undefined,
      woods.size ? line(w.pair(w.t('fact.woods'), counted(woods, (key) => w.from('land', `woodState.${key}`)))) : undefined,
    ]),
    section(ctx, 'homes', fabric.length ? [
      line(w.t('stone', { share: w.percent(stone) })),
      line(clean === 0 ? w.t('wells') : w.t('cleanWater', { n: w.num(clean), all: w.num(fabric.length) })),
    ] : []),
    section(ctx, 'customs', state && !state.canon?.only ? [line(`${customsOf(ctx, state)}. ${w.t('customsOf', { name: ctx.name(state.id) })}`)] : []),
  ], w.t('dailyIntro', { year: eve }));
}
