import { residenceAt } from './residences.ts';
import { translateIn, type Language } from './i18n/translations.ts';
import { frenchArticle, phrase } from './i18n/french.ts';
import { highestPost, lettersTitle } from './letters.ts';
import { loreLabel, frCount, localizedEpithet, standingSentenceFr } from './i18n/lore.ts';
import { hasRecordedStops } from './journey.ts';
import { localizedDataValue, narrate, type NarrationPart } from './narrate.ts';
import { tradeNounPhrase } from './namesakes.ts';
import { CAMPAIGN_ROLE_LABELS, CRAFT_LABELS, OCCUPATION_LABELS, otherRole } from './types.ts';
import {
  interpretationSentenceParts,
  primaryInterpretationTheme,
  type BiographyTheme,
} from './biographyInterpret.ts';
import type {
  Affinity,
  Campaign,
  Dispute,
  EntityId,
  Figure,
  FigureBond,
  HistoryEvent,
  Journey,
  Plot,
  SalientMemory,
  Sex,
  Undertaking,
} from './types.ts';

export interface JourneyGroup {
  key: string;
  firstYear: number;
  lastYear: number;
  journeys: Journey[];
}

/** Recorded routes and exceptional outcomes each keep a line of their own. */
export function groupJourneys(journeys: Journey[], throughYear: number): JourneyGroup[] {
  const ordered = journeys
    .filter((journey) => journey.year <= throughYear)
    .sort(
      (a, b) =>
        a.year - b.year ||
        journeyKey(a).localeCompare(journeyKey(b)),
    );
  const byKey = new Map<string, JourneyGroup>();
  const result: JourneyGroup[] = [];

  for (const journey of ordered) {
    const routine = !hasRecordedStops(journey) && (!journey.outcome || journey.outcome === 'Returned');
    const key = routine ? journeyKey(journey) : `${journeyKey(journey)}:${journey.year}:${result.length}`;
    let group = routine ? byKey.get(key) : undefined;
    if (!group) {
      group = { key, firstYear: journey.year, lastYear: journey.year, journeys: [] };
      result.push(group);
      if (routine) byKey.set(key, group);
    }

    group.journeys.push(journey);
    group.lastYear = journey.year;
  }

  return result.sort((a, b) => a.firstYear - b.firstYear || a.key.localeCompare(b.key));
}

/**
 * A relationship as it stood at the end of a year, or nothing if it had not begun.
 *
 * Exports before schema 71 carry the last state alone. There a relationship that changed later is
 * nothing too: showing it as it ended would leak a role or a reading from the future, and hiding it
 * is the only honest alternative. No version is asked for, because an export that does carry the
 * past always has a state to answer with.
 */
export function bondAt(bond: FigureBond, year: number): FigureBond | undefined {
  if (bond.sinceYear > year) return undefined;
  if (bond.lastChangedYear <= year) return bond;

  const index = bond.earlier.findLastIndex((state) => state.year <= year);
  if (index < 0) return undefined;

  const state = bond.earlier[index];
  return {
    ...bond,
    kinds: state.kinds,
    lastChangedYear: state.year,
    lastCause: state.cause,
    lastEventKind: state.sourceKind,
    lastEntityId: state.sourceEntityId,
    lastLocationId: undefined,
    affection: state.affection ?? 0,
    trust: state.trust ?? 0,
    obligation: state.obligation ?? 0,
    fear: state.fear ?? 0,
    grievance: state.grievance ?? 0,
    earlier: bond.earlier.slice(0, index),
  };
}

/** Everybody a figure had a relationship with in a year, as each stood then. */
export function bondsAt(figure: Figure, year: number): FigureBond[] {
  return (figure.bonds ?? [])
    .map((bond) => bondAt(bond, year))
    .filter((bond): bond is FigureBond => bond !== undefined);
}

/** Whether a relationship had begun by a year and the file cannot say how it stood. */
export function tiesUntoldAt(figure: Figure, year: number): boolean {
  return (figure.bonds ?? []).some((bond) => bond.sinceYear <= year && !bondAt(bond, year));
}

/**
 * The year two people married, or nothing if they never did.
 *
 * The first year the relationship had the role, which is not the year it began: friends of ten
 * years who marry were not married for those ten. An export that carries no past cannot tell the
 * two apart, and the year it began is the only one it offers.
 */
export function weddingYear(bond: FigureBond): number | undefined {
  if (!bond.kinds.includes('Spouse')) return undefined;
  if (bond.earlier.length === 0) return bond.sinceYear;
  return bond.earlier.find((state) => state.kinds.includes('Spouse'))?.year ?? bond.lastChangedYear;
}

export function visibleMemoryAt(memory: SalientMemory, year: number): boolean {
  return memory.year <= year && memory.lastReinforcedYear <= year;
}

export function undertakingAt(
  undertaking: Undertaking,
  year: number,
): Undertaking | undefined {
  if (undertaking.startYear > year) return undefined;

  const steps = undertaking.steps.filter((step) => step.year <= year);
  if (undertaking.endYear !== undefined && undertaking.endYear <= year) {
    return { ...undertaking, steps };
  }

  // An heir who kept a commission going is a step, and not a year of work. Until that step the
  // order was still the first sponsor's, whom the target goes on naming.
  const heirs = steps.filter((step) => step.sourceKind === 'FigureDied');
  return {
    ...undertaking,
    state: 'Active',
    endYear: undefined,
    outcome: undefined,
    productId: undefined,
    sponsorId: undertaking.kind === 'Commission'
      ? heirs.at(-1)?.subjectId ?? undertaking.targetId
      : undertaking.sponsorId,
    // A search has one stage and its steps are leads, so nothing is done until the thing is found.
    progress: undertaking.kind === 'Quest'
      ? 0
      : Math.min(undertaking.requiredProgress, steps.length - heirs.length),
    steps,
  };
}

export function disputeAt(dispute: Dispute, year: number): Dispute | undefined {
  if (dispute.startYear > year) return undefined;

  const acts = dispute.acts.filter((act) => act.year <= year);
  if (dispute.endYear !== undefined && dispute.endYear <= year) return { ...dispute, acts };

  return {
    ...dispute,
    stage: acts.at(-1)?.stage ?? 'Grudge',
    outcome: 'Open',
    resolution: undefined,
    arbiterId: undefined,
    endYear: undefined,
    lastActionYear: acts.at(-1)?.year ?? dispute.startYear,
    acts,
  };
}

/**
 * A friendship as it stood in a given year.
 *
 * The same withholding `disputeAt` does, with one addition: `placeId` is dropped along with the
 * rest of an ending that has not happened yet. It is one mutable slot holding two different facts
 * — the town the two met in, until a betrayal overwrites it with the town the turn happened in —
 * so a record read before its ending must not carry it.
 */
export function affinityAt(affinity: Affinity, year: number): Affinity | undefined {
  if (affinity.startYear > year) return undefined;

  const acts = affinity.acts.filter((act) => act.year <= year);
  if (affinity.endYear !== undefined && affinity.endYear <= year) return { ...affinity, acts };

  return {
    ...affinity,
    stage: acts.at(-1)?.stage ?? 'Acquaintance',
    outcome: 'Open',
    resolution: undefined,
    betrayerId: undefined,
    placeId: undefined,
    endYear: undefined,
    lastActionYear: acts.at(-1)?.year ?? affinity.startYear,
    acts,
  };
}

export function plotVisibleFrom(plot: Plot, figureId: EntityId): number | undefined {
  if (plot.viewpoint === 'Target') return plot.publicYear;

  // Figure pages are retrospective, but the year slider is a contemporary cut through that
  // record. Until the conspiracy became public, even a participant's page must not turn private
  // knowledge into a public biographical fact. The unfiltered final-year page deliberately bypasses
  // this helper so it can still carry the complete retrospective truth promised by #133.
  const participantFrom =
    plot.viewpoint === 'Leader'
      ? plot.startYear
      : plot.members.find((member) => member.figureId === figureId && member.witting)?.joinedYear;
  const retrospectiveFrom = plot.publicYear;
  return participantFrom === undefined || retrospectiveFrom === undefined
    ? undefined
    : Math.max(participantFrom, retrospectiveFrom);
}

export function plotAt(plot: Plot, figureId: EntityId, year: number): Plot | undefined {
  const visibleFrom = plotVisibleFrom(plot, figureId);
  if (visibleFrom === undefined || visibleFrom > year) return undefined;

  const members = plot.members.filter((member) => member.joinedYear <= year);
  const acts = plot.acts.filter((act) => act.year <= year);
  if (plot.endYear !== undefined && plot.endYear <= year) return { ...plot, members, acts };

  return {
    ...plot,
    phase: acts.at(-1)?.phase ?? 'Gathering',
    outcome: 'Ongoing',
    resolution: undefined,
    betrayerId: undefined,
    endYear: undefined,
    publicYear: plot.publicYear !== undefined && plot.publicYear <= year ? plot.publicYear : undefined,
    progress: acts.filter((act) => act.detail.includes('moved a step')).length,
    members,
    acts,
  };
}

export type BiographyEpisodeKind = 'Undertaking' | 'Conflict' | 'Plot' | 'Campaign';

export interface BiographyEpisode {
  key: string;
  kind: BiographyEpisodeKind;
  startYear: number;
  endYear: number;
  score: number;
  primaryId?: EntityId;
  relatedIds: EntityId[];
  sourceEventIds: number[];
}

/** Selects a few completed, causal episodes; the full episode ledger remains separate. */
export function buildBiographyEpisodes(
  figure: Figure,
  events: HistoryEvent[],
  throughYear: number,
): BiographyEpisode[] {
  const candidates: BiographyEpisode[] = [];

  for (const undertaking of figure.undertakings ?? []) {
    if (undertaking.endYear === undefined || undertaking.endYear > throughYear) continue;
    const related = compactIds([
      undertaking.targetId,
      undertaking.destinationId,
      undertaking.sponsorId,
      undertaking.productId,
    ]);
    candidates.push({
      key: `undertaking:${undertaking.id}:${undertaking.startYear}`,
      kind: 'Undertaking',
      startYear: undertaking.startYear,
      endYear: undertaking.endYear,
      score: 70 + undertaking.steps.length + (undertaking.state === 'Succeeded' ? 8 : 0),
      primaryId: undertaking.productId ?? undertaking.destinationId ?? undertaking.targetId,
      relatedIds: related,
      sourceEventIds: evidence(events, figure.id, undertaking.startYear, undertaking.endYear, related),
    });
  }

  for (const dispute of figure.disputes ?? []) {
    if (dispute.endYear === undefined || dispute.endYear > throughYear) continue;
    const severity = dispute.outcome === 'Killed' ? 16 : dispute.outcome === 'Wounded' ? 10 : 3;
    candidates.push({
      key: `conflict:${dispute.id}:${dispute.otherId}:${dispute.startYear}`,
      kind: 'Conflict',
      startYear: dispute.startYear,
      endYear: dispute.endYear,
      score: 58 + severity + dispute.acts.length,
      primaryId: dispute.otherId,
      relatedIds: compactIds([dispute.otherId, dispute.sourceEntityId, dispute.arbiterId]),
      sourceEventIds: evidence(
        events,
        figure.id,
        dispute.startYear,
        dispute.endYear,
        compactIds([dispute.otherId, dispute.sourceEntityId]),
      ),
    });
  }

  for (const raw of figure.plots ?? []) {
    const plot = plotAt(raw, figure.id, throughYear);
    if (!plot || plot.endYear === undefined || plot.outcome === 'Abandoned') continue;
    const severity = plot.outcome === 'Succeeded' ? 18 : plot.outcome === 'Failed' ? 10 : 6;
    candidates.push({
      key: `plot:${plot.leaderId}:${plot.id}`,
      kind: 'Plot',
      startYear: plot.startYear,
      endYear: plot.endYear,
      score: 64 + severity + plot.members.length,
      primaryId: plot.viewpoint === 'Target' ? plot.leaderId : plot.targetId,
      relatedIds: compactIds([plot.leaderId, plot.targetId, plot.realmId, plot.betrayerId]),
      sourceEventIds: evidence(
        events,
        figure.id,
        plot.publicYear ?? plot.endYear,
        plot.endYear,
        compactIds([plot.leaderId, plot.targetId]),
      ),
    });
  }

  const seenCampaigns = new Set<string>();
  for (const campaign of figure.campaigns ?? []) {
    if (campaign.year > throughYear || !notableCampaign(campaign)) continue;
    const subject = campaign.battleId ?? campaign.warId;
    const key = `campaign:${subject}`;
    if (seenCampaigns.has(key)) continue;
    seenCampaigns.add(key);

    const severity =
      campaign.fate === 'Killed'
        ? 20
        : campaign.fate === 'Wounded'
          ? 12
          : campaign.role === 'Commanded'
            ? 8
            : 4;
    candidates.push({
      key,
      kind: 'Campaign',
      startYear: campaign.year,
      endYear: campaign.year,
      score: 52 + severity + campaign.renownGained,
      primaryId: subject,
      relatedIds: compactIds([campaign.warId, campaign.battleId, campaign.sideId]),
      sourceEventIds: evidence(events, figure.id, campaign.year, campaign.year, [subject]),
    });
  }

  const ranked = candidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.endYear - a.endYear ||
      a.key.localeCompare(b.key),
  );
  const selected: BiographyEpisode[] = [];
  const kinds = new Set<BiographyEpisodeKind>();

  for (const candidate of ranked) {
    if (kinds.has(candidate.kind)) continue;
    selected.push(candidate);
    kinds.add(candidate.kind);
    if (selected.length === 3) return selected;
  }

  for (const candidate of ranked) {
    if (selected.includes(candidate)) continue;
    selected.push(candidate);
    if (selected.length === 3) break;
  }

  return selected;
}

function journeyKey(journey: Journey): string {
  return [
    journey.kind,
    journey.fromSettlementId,
    journey.toSettlementId,
    journey.viaId ?? '',
    journey.returnSettlementId ?? '',
  ].join(':');
}

function notableCampaign(campaign: Campaign): boolean {
  return (
    campaign.role === 'Commanded' ||
    campaign.fate === 'Wounded' ||
    campaign.fate === 'Killed' ||
    campaign.renownGained > 0 ||
    campaign.traumatized ||
    campaign.deserted
  );
}

function compactIds(ids: Array<EntityId | undefined>): EntityId[] {
  const result: EntityId[] = [];
  for (const id of ids) {
    if (id && !result.includes(id)) result.push(id);
  }
  return result;
}

function evidence(
  events: HistoryEvent[],
  figureId: EntityId,
  fromYear: number,
  toYear: number,
  related: EntityId[],
): number[] {
  return events
    .filter(
      (event) =>
        event.year >= fromYear &&
        event.year <= toYear &&
        references(event, figureId) &&
        (related.length === 0 || related.some((id) => references(event, id))),
    )
    .map((event) => event.id);
}

function references(event: HistoryEvent, id: EntityId): boolean {
  return (
    event.subject === id ||
    event.object === id ||
    event.location === id ||
    (event.extra?.includes(id) ?? false)
  );
}

// ---------------------------------------------------------------------------
// The life as a whole: arc, standing, constellation, reputation, aftermath.
//
// Everything below derives from what the engine already recorded — titles, ranks, bonds,
// memories, campaigns, journeys, affinities and the figure's own slice of the chronicle. None
// of it invents prose. A count the record can defend ("42 years under arms") carries further
// than a sentence a language model could have written about anyone.
// ---------------------------------------------------------------------------

/** What these derivations need from the world, without importing the store into a pure module. */
export interface LifeContext {
  /** Display language only; omitted means the historical English rendering. */
  language?: Language;
  /** The last year the record covers. */
  endYear: number;
  figureOf: (id: EntityId) => Figure | undefined;
  eventsFor: (id: EntityId) => HistoryEvent[];
  nameOf: (id: EntityId) => string;
  /**
   * Which realm held one settlement in a year. Optional: an older export answers it, but a
   * caller that only has figures and events (a test, a compatibility pass) does not, and the
   * derivations that use it fall back to the figure's own realm rather than refusing to run.
   */
  realmAt?: (settlementId: EntityId, year: number) => EntityId | undefined;
  /** The year a war ended. Without it, or while a war is open, no victory in it is claimed. */
  warEndOf?: (warId: EntityId) => number | undefined;
}

export type LifeMomentKind =
  | 'Birth'
  | 'Trade'
  | 'Rank'
  | 'Office'
  | 'Marriage'
  | 'Children'
  | 'Loss'
  | 'Friendship'
  | 'Wound'
  | 'Campaign'
  | 'Death';

export interface LifeMoment {
  key: string;
  year: number;
  age: number;
  kind: LifeMomentKind;
  /** The word that stands in the arc: "Soldiery", "Marriage", "6 children". */
  label: string;
  /** The same moment at length, for the title attribute. */
  detail: string;
  aboutId?: EntityId;
  /** Ranking weight; only used to decide what survives the cap. */
  score: number;
}

export interface LifeArc {
  firstYear: number;
  lastYear: number;
  moments: LifeMoment[];
  /**
   * Years in which anything was recorded, and how heavy each was against the heaviest — a
   * notable event counting for three routine ones. The counts travel with the weight so a bar
   * can say what it is made of rather than only how tall it is.
   */
  density: { year: number; weight: number; count: number; notable: number }[];
  busiestYear?: number;
}

const OFFICE_STANDING: Record<string, number> = {
  Ruler: 6,
  Regent: 5,
  HighPriest: 4,
  Marshal: 4,
  Governor: 3,
  Consort: 2,
};

const RANK_STANDING: Record<string, number> = {
  None: 0,
  Recruit: 1,
  Soldier: 2,
  FileLeader: 3,
  Captain: 4,
  Commander: 5,
};

/**
 * One life reduced to the handful of turns that made it that life.
 *
 * <b>Deliberately retrospective, unlike every panel below it on the page.</b> It is the page's
 * scrubber as well as its summary, and a scrubber that hides where it can scrub to is not one.
 * The year cut still governs the panels; this says so in its caption rather than pretending the
 * death it is drawing has not happened yet.
 *
 * Repetition is collapsed rather than listed: eleven children are one moment, six promotions are
 * the rung they ended on. A life told as forty dots is a timeline, and the reader already has one.
 */
export function buildLifeArc(
  figure: Figure,
  events: HistoryEvent[],
  ctx: LifeContext,
  limit = 9,
): LifeArc {
  const fr = ctx.language === 'fr';
  const lastYear = figure.deathYear ?? ctx.endYear;
  const age = (year: number) => year - figure.birthYear;
  const moments: LifeMoment[] = [];
  const add = (moment: Omit<LifeMoment, 'age'>) => {
    if (moment.year < figure.birthYear || moment.year > lastYear) return;
    moments.push({ ...moment, age: age(moment.year) });
  };

  add({
    key: 'birth',
    year: figure.birthYear,
    kind: 'Birth',
    label: translateIn(ctx.language, 'inline', "Born"),
    detail: translateIn(ctx.language, 'inline', "Born in {v0}", { v0: figure.birthYear }),
    aboutId: figure.birthSettlementId,
    score: 1000,
  });

  const tookUpTrade = events.find((event) => event.kind === 'OccupationTaken');
  if (tookUpTrade) {
    const trade = tradeAt(figure, events, tookUpTrade.year);
    if (trade) {
      add({
        key: 'trade',
        year: tookUpTrade.year,
        kind: 'Trade',
        label: loreLabel(ctx.language, trade),
        detail: translateIn(ctx.language, 'inline', "Took to {e0} in {e1}", { e0: (tookUpTrade.data?.occupation ?? trade).toLowerCase(), e1: tookUpTrade.year, f0: loreLabel('fr', trade), f1: tookUpTrade.year }),
        score: 60,
      });
    }
  }

  // The first office is the entry into public life and the highest is the height of it; the
  // dozen renewals of a term between them are the same fact recorded repeatedly.
  const titles = [...figure.titles].sort((a, b) => a.fromYear - b.fromYear);
  const firstTitle = titles[0];
  const highestTitle = highestOffice(figure);
  if (firstTitle) {
    add({
      key: `office:${firstTitle.fromYear}`,
      year: firstTitle.fromYear,
      kind: 'Office',
      label: loreLabel(ctx.language, firstTitle.title, figure.sex),
      detail: translateIn(ctx.language, 'inline', "Made {e0} in {e1}", { e0: firstTitle.title, e1: firstTitle.fromYear, f0: loreLabel('fr', firstTitle.title, figure.sex), f1: firstTitle.fromYear }),
      aboutId: firstTitle.scopeId ?? firstTitle.civilizationId,
      score: 75 + (OFFICE_STANDING[firstTitle.kind] ?? 0),
    });
  }
  if (highestTitle && highestTitle.fromYear !== firstTitle?.fromYear) {
    add({
      key: `office:${highestTitle.fromYear}`,
      year: highestTitle.fromYear,
      kind: 'Office',
      label: loreLabel(ctx.language, highestTitle.title, figure.sex),
      detail: translateIn(ctx.language, 'inline', "Raised to {e0} in {e1}", { e0: highestTitle.title, e1: highestTitle.fromYear, f0: loreLabel('fr', highestTitle.title, figure.sex), f1: highestTitle.fromYear }),
      aboutId: highestTitle.scopeId ?? highestTitle.civilizationId,
      score: 85 + (OFFICE_STANDING[highestTitle.kind] ?? 0),
    });
  }

  const topRank = [...figure.service].sort(
    (a, b) => (RANK_STANDING[a.rank] ?? 0) - (RANK_STANDING[b.rank] ?? 0) || a.year - b.year,
  ).at(-1);
  if (topRank && (RANK_STANDING[topRank.rank] ?? 0) >= 3) {
    add({
      key: `rank:${topRank.year}`,
      year: topRank.year,
      kind: 'Rank',
      label: loreLabel(ctx.language, topRank.title, figure.sex),
      detail: translateIn(ctx.language, 'inline', "Raised to {e0} in {e1}{e2}", { e0: topRank.title, e1: topRank.year, e2: topRank.claim ? `, ${topRank.claim}` : '', f0: loreLabel('fr', topRank.title, figure.sex), f1: topRank.year, f2: topRank.claim ? ` — ${phrase('fr', 'claim', topRank.claim, figure.sex)}` : '' }),
      aboutId: topRank.civilizationId,
      score: 68 + (RANK_STANDING[topRank.rank] ?? 0),
    });
  }

  const post = highestPost(figure);
  if (post) {
    const title = lettersTitle(ctx.language, post.title, figure.sex);
    add({
      key: `letters:${post.fromYear}`,
      year: post.fromYear,
      kind: 'Office',
      label: title,
      detail: translateIn(ctx.language, 'inline', "Made {e0} in {e1}", { e0: title, e1: post.fromYear, f0: title, f1: post.fromYear }),
      aboutId: post.houseId,
      score: 72,
    });
  }

  const marriages = figure.bonds
    .map((bond) => ({ otherId: bond.otherId, year: weddingYear(bond) }))
    .filter((marriage): marriage is { otherId: EntityId; year: number } => marriage.year !== undefined)
    .sort((a, b) => a.year - b.year);
  for (const [index, marriage] of marriages.slice(0, 2).entries()) {
    add({
      key: `marriage:${marriage.otherId}`,
      year: marriage.year,
      kind: 'Marriage',
      label: fr ? (index === 0 ? 'Mariage' : 'Remariage') : (index === 0 ? 'Marriage' : 'Remarriage'),
      detail: translateIn(ctx.language, 'inline', "Married {v0} in {v1}", { v0: ctx.nameOf(marriage.otherId), v1: marriage.year }),
      aboutId: marriage.otherId,
      score: 80 - index * 4,
    });
  }

  const children = figure.childIds
    .map((id) => ctx.figureOf(id))
    .filter((child): child is Figure => child !== undefined)
    .sort((a, b) => a.birthYear - b.birthYear);
  if (children.length > 0) {
    add({
      key: 'children',
      year: children[0].birthYear,
      kind: 'Children',
      // Dated to the first child, and labelled as the first of them: a chip reading "7 children"
      // that moves the year to a house with one in it is a small lie about the same fact.
      label: fr ? (children.length === 1 ? 'Un enfant' : `Premier de ${children.length}`) : (children.length === 1 ? 'A child' : `First of ${children.length}`),
      detail:
        children.length === 1
          ? (translateIn(ctx.language, 'inline', "{v0} born in {v1}", { v0: children[0].name, v1: children[0].birthYear }))
          : (translateIn(ctx.language, 'inline', "{v0} children, from {v1} to {v2}", { v0: children.length, v1: children[0].birthYear, v2: children.at(-1)!.birthYear })),
      aboutId: children[0].id,
      score: 78,
    });
  }

  const worstLoss = figure.memories
    .filter((memory) => memory.kind === 'Bereavement')
    .sort((a, b) => b.intensity - a.intensity || a.year - b.year)[0];
  if (worstLoss) {
    add({
      key: `loss:${worstLoss.year}:${worstLoss.aboutId ?? ''}`,
      year: worstLoss.year,
      kind: 'Loss',
      label: translateIn(ctx.language, 'inline', "Loss"),
      detail: worstLoss.aboutId
        ? (translateIn(ctx.language, 'inline', "Lost {v0} in {v1}", { v0: ctx.nameOf(worstLoss.aboutId), v1: worstLoss.year }))
        : (translateIn(ctx.language, 'inline', "Bereaved in {v0}", { v0: worstLoss.year })),
      aboutId: worstLoss.aboutId,
      score: 72,
    });
  }

  const longestFriendship = (figure.affinities ?? [])
    .map((affinity) => ({
      affinity,
      years: (affinity.endYear ?? lastYear) - affinity.startYear,
    }))
    .sort((a, b) => b.years - a.years || a.affinity.startYear - b.affinity.startYear)[0];
  if (longestFriendship) {
    const { affinity, years } = longestFriendship;
    add({
      key: `friendship:${affinity.id}`,
      year: affinity.startYear,
      kind: 'Friendship',
      label: translateIn(ctx.language, 'inline', "Friendship"),
      detail: translateIn(ctx.language, 'inline', "{e0}, from {e1}{e2}", { e0: ctx.nameOf(affinity.otherId), e1: affinity.startYear, e2: years > 0 ? ` — ${counted(years, 'year')}` : '', f0: ctx.nameOf(affinity.otherId), f1: affinity.startYear, f2: years > 0 ? ` — ${frCount(years, 'an')}` : '' }),
      aboutId: affinity.otherId,
      score: 66,
    });
  }

  const worstWound = [...figure.injuries].sort(
    (a, b) => Number(b.permanent) - Number(a.permanent) || b.year - a.year,
  )[0];
  if (worstWound) {
    add({
      key: `wound:${worstWound.year}`,
      year: worstWound.year,
      kind: 'Wound',
      label: fr ? (worstWound.permanent ? 'Mutilation' : 'Blessure') : (worstWound.permanent ? 'Maimed' : 'Wounded'),
      detail: translateIn(ctx.language, 'inline', "{v0} in {v1}", { v0: phrase(ctx.language, 'injury', worstWound.detail), v1: worstWound.year }),
      aboutId: worstWound.causeId,
      score: 64 + (worstWound.permanent ? 6 : 0),
    });
  }

  const notableCampaign = [...figure.campaigns]
    .filter((campaign) => campaign.role === 'Commanded' || campaign.renownGained > 0)
    .sort((a, b) => b.renownGained - a.renownGained || a.year - b.year)[0];
  if (notableCampaign) {
    const subject = notableCampaign.battleId ?? notableCampaign.warId;
    add({
      key: `campaign:${subject}`,
      year: notableCampaign.year,
      kind: 'Campaign',
      label: loreLabel(ctx.language, CAMPAIGN_ROLE_LABELS[notableCampaign.role]),
      detail: `${ctx.nameOf(subject)}, ${notableCampaign.year}`,
      aboutId: subject,
      score: 62 + notableCampaign.renownGained,
    });
  }

  if (figure.deathYear !== undefined) {
    add({
      key: 'death',
      year: figure.deathYear,
      kind: 'Death',
      label: translateIn(ctx.language, 'inline', "Died"),
      detail: translateIn(ctx.language, 'inline', "Died in {v0}, aged {v1}", { v0: figure.deathYear, v1: figure.deathYear - figure.birthYear }),
      score: 1000,
    });
  }

  // Weighted by what the chronicle itself calls significance, not by raw count: three births and
  // a move is a quiet year, and a year with a siege in it should not have to compete with one.
  const counts = new Map<number, { weight: number; count: number; notable: number }>();
  for (const event of events) {
    if (event.year < figure.birthYear || event.year > lastYear) continue;
    const notable = event.significance === 'Notable';
    const tally = counts.get(event.year) ?? { weight: 0, count: 0, notable: 0 };
    tally.weight += notable ? 3 : 1;
    tally.count += 1;
    tally.notable += notable ? 1 : 0;
    counts.set(event.year, tally);
  }
  const busiest = [...counts.entries()].sort((a, b) => b[1].weight - a[1].weight || a[0] - b[0])[0];
  const density = [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, tally]) => ({
      year,
      weight: busiest ? tally.weight / busiest[1].weight : 0,
      count: tally.count,
      notable: tally.notable,
    }));

  // Keep the strongest moments, then put them back in the order they happened: the arc is read
  // left to right as a life, not as a ranking.
  const kept = moments
    .sort((a, b) => b.score - a.score || a.year - b.year)
    .slice(0, limit)
    .sort((a, b) => a.year - b.year || b.score - a.score);

  return {
    firstYear: figure.birthYear,
    lastYear,
    moments: kept,
    density,
    busiestYear: busiest?.[0],
  };
}

export interface LifeVantage {
  key: 'Youth' | 'Peak' | 'Death' | 'Latest';
  label: string;
  year: number;
  hint: string;
}

/**
 * Three or four years worth comparing, so the slider reads as an instrument rather than a filter.
 *
 * Youth is the year they entered adult life, height is the year of their highest standing — the
 * office if they held one, otherwise the year the record has most to say about them — and death
 * is death. A reader who drags between them is doing the comparison the temporal model exists for.
 */
export function lifeVantages(figure: Figure, arc: LifeArc, ctx: LifeContext): LifeVantage[] {
  const fr = ctx.language === 'fr';
  const vantages: LifeVantage[] = [];
  const entryYear = arc.moments.find(
    (moment) => moment.kind === 'Trade' || moment.kind === 'Rank' || moment.kind === 'Office',
  )?.year;
  // A child who died at two has no youth to stand at, and offering one would date it to their
  // death — which is how the same three buttons end up saying the same year three times.
  const youth = entryYear ?? (figure.birthYear + 16 <= arc.lastYear ? figure.birthYear + 16 : undefined);
  if (youth !== undefined && youth > figure.birthYear) {
    vantages.push({
      key: 'Youth',
      label: translateIn(ctx.language, 'inline', "At youth"),
      year: youth,
      hint: fr ? (entryYear ? 'L’année du début de la vie adulte' : 'À seize ans') : (entryYear ? 'The year adult life began' : 'Sixteen years old'),
    });
  }

  const peak = highestOffice(figure)?.fromYear ?? arc.busiestYear;
  if (
    peak !== undefined &&
    peak > figure.birthYear &&
    !vantages.some((vantage) => vantage.year === peak)
  ) {
    vantages.push({
      key: 'Peak',
      label: translateIn(ctx.language, 'inline', "At height"),
      year: peak,
      hint: highestOffice(figure)
        ? (translateIn(ctx.language, 'inline', "The year they first became {e0}", { e0: highestOffice(figure)!.title, f0: loreLabel('fr', highestOffice(figure)!.title, figure.sex) }))
        : (translateIn(ctx.language, 'inline', "The year the record has most to say about them")),
    });
  }

  if (figure.deathYear !== undefined) {
    vantages.push({
      key: 'Death',
      label: translateIn(ctx.language, 'inline', "At death"),
      year: figure.deathYear,
      hint: translateIn(ctx.language, 'inline', "Aged {v0}", { v0: figure.deathYear - figure.birthYear }),
    });
  } else {
    vantages.push({
      key: 'Latest',
      label: translateIn(ctx.language, 'inline', "Last year"),
      year: ctx.endYear,
      hint: translateIn(ctx.language, 'inline', "Still living where the record ends"),
    });
  }

  // Death outranks the two vantages before it where they land on the same year: standing "at
  // youth" in the year somebody died is not a comparison.
  return vantages.filter(
    (vantage, index, all) => all.findLastIndex((other) => other.year === vantage.year) === index,
  );
}

export interface LifeStanding {
  year: number;
  age: number;
  alive: boolean;
  /** Office, else rank, else trade. */
  position?: string;
  /** "married", "widowed", "unmarried". */
  household: string;
  childCount: number;
  closest?: { id: EntityId; reading: string };
  /** Top biography interpretation theme, when evidence and dials support one. */
  interpretationTheme?: BiographyTheme;
  activeMemories: number;
}

/**
 * Who this person was in one year, in five lines.
 *
 * The panels underneath already carry all of it, spread across four sections and a ledger. The
 * point of saying it again in one block is that a reader dragging the year needs something small
 * enough to watch change.
 */
export function standingAt(figure: Figure, requestedYear: number, ctx: LifeContext): LifeStanding {
  const dead = figure.deathYear !== undefined && figure.deathYear <= requestedYear;
  // Every lookup below reads the year they were last alive in. A page left on the record's final
  // year would otherwise report a woman six centuries dead as holding no office and knowing
  // nobody, which is true and useless: what a reader wants from a dead person is who they were
  // when they stopped.
  const year = dead ? figure.deathYear! : requestedYear;
  const rank = figure.service.filter((step) => step.year <= year).at(-1);
  const trade = tradeAt(figure, ctx.eventsFor(figure.id), year);
  const office = activeOffice(figure, year);

  const spouses = figure.bonds
    .filter((bond) => (weddingYear(bond) ?? Infinity) <= year)
    .map((bond) => ctx.figureOf(bond.otherId));
  const living = spouses.filter(
    (spouse) => spouse && (spouse.deathYear === undefined || spouse.deathYear > year),
  );
  const household =
    spouses.length === 0 ? 'unmarried' : living.length > 0 ? 'married' : 'widowed';

  const childCount = figure.childIds
    .map((id) => ctx.figureOf(id))
    .filter((child) => child !== undefined && child.birthYear <= year).length;

  const closest = bondsAt(figure, year)
    .sort((a, b) => relationshipImportance(b) - relationshipImportance(a))[0];

  return {
    year: requestedYear,
    age: year - figure.birthYear,
    alive: !dead,
    position: office?.title ?? rank?.title ?? trade,
    household,
    childCount,
    closest: closest ? { id: closest.otherId, reading: relationshipReading(closest, ctx.language) } : undefined,
    interpretationTheme: primaryInterpretationTheme(figure, year),
    activeMemories: figure.memories.filter((memory) => visibleMemoryAt(memory, year)).length,
  };
}

/** A sentence in pieces, so the names inside it can be links rather than text. */
export type StandingPart = { type: 'text'; text: string } | { type: 'entity'; id: EntityId };

const PRONOUNS: Record<Sex, { subject: string; object: string }> = {
  Female: { subject: 'She', object: 'her' },
  Male: { subject: 'He', object: 'him' },
};

/**
 * The standing readout said as a sentence, for the reader who wants the year in one breath.
 *
 * <b>Composed, not written.</b> Every clause is a field of {@link LifeStanding} in a fixed frame
 * — there is no adjective here that the simulation did not produce, and nothing is inferred to
 * fill a gap: a person with no recorded position gets a shorter sentence, not a guessed one. That
 * is the line this stays on the right side of. The moment a clause starts characterising a life
 * rather than reporting a count, it belongs in the engine or nowhere.
 *
 * Pronouns come from the recorded sex, and fall back to they/them for anything else.
 */
export function standingSentence(
  figure: Figure,
  standing: LifeStanding,
  ctx: LifeContext,
  place?: string,
): StandingPart[] {
  if (ctx.language === 'fr') {
    const interpretationParts = interpretationSentenceParts(figure, standing.year, ctx, 3);
    return standingSentenceFr(figure, standing, ctx, place, interpretationParts);
  }
  const parts: StandingPart[] = [];
  const text = (value: string) => parts.push({ type: 'text', text: value });
  const pronoun = PRONOUNS[figure.sex] ?? { subject: 'They', object: 'them' };
  const plural = !PRONOUNS[figure.sex];

  text(`At age ${standing.age}, ${figure.name} `);
  if (standing.position) {
    text(`${plural ? 'were' : 'was'} ${article(standing.position)}${lower(standing.position)}`);
    text(place ? ` in ${place}. ` : '. ');
  } else {
    text(`held no position the record names. `);
  }

  const children =
    standing.childCount === 0
      ? 'no children'
      : standing.childCount === 1
        ? 'one child'
        : `${count(standing.childCount)} children`;
  text(`${pronoun.subject} ${plural ? 'were' : 'was'} ${standing.household} with ${children}`);

  if (standing.closest) {
    text(`, and the person closest to ${pronoun.object} was `);
    parts.push({ type: 'entity', id: standing.closest.id });
    // Parenthesised because the reading is sometimes an adjective ("deeply trusted") and
    // sometimes a noun the engine last moved the bond by ("bereavement"), and only one of
    // those two survives being appended to a name with a comma.
    text(` (${standing.closest.reading}). `);
  } else {
    text('. ');
  }

  const interpretationParts = interpretationSentenceParts(figure, standing.year, ctx, 3);
  if (interpretationParts.length > 0) {
    parts.push(...interpretationParts);
    parts.push({ type: 'text', text: ' ' });
  }

  if (standing.activeMemories > 0) {
    const carried = `${standing.activeMemories === 1 ? 'one' : count(standing.activeMemories)} formative ${
      standing.activeMemories === 1 ? 'memory' : 'memories'
    }`;
    // Always a new sentence: every interpretation line ends in a full stop of its own.
    text(`${pronoun.subject} ${plural ? 'were' : 'was'} still carrying ${carried}. `);
  }

  if (!standing.alive && figure.deathYear !== undefined) {
    const outlived = ctx.endYear - figure.deathYear;
    text(
      `${pronoun.subject} died in ${figure.deathYear}${
        outlived > 0 ? `, and the record runs ${outlived} ${outlived === 1 ? 'year' : 'years'} past ${pronoun.object}` : ''
      }.`,
    );
  }

  return parts;
}

/** Small numbers read better as words in a sentence; past twelve the digits are clearer. */
const NUMBER_WORDS = [
  'no',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];

function count(value: number): string {
  return NUMBER_WORDS[value] ?? `${value}`;
}

function article(word: string): string {
  return /^[aeiou]/i.test(word) ? 'an ' : 'a ';
}

/** Lowercases a label unless it is a proper name the engine capitalised for its own reasons. */
function lower(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1);
}

export type ConstellationTie = 'kin' | 'friend' | 'rival';

export interface ConstellationNode {
  id: EntityId;
  tie: ConstellationTie;
  /** 0–1, for line weight. */
  strength: number;
  roles: string[];
  reading: string;
}

/**
 * The five to eight people who mattered in one year, as a shape rather than a list.
 *
 * <b>The point is what disappears.</b> A list of relationships read at two different years looks
 * much the same; the same relationships drawn as lines from one person show a household emptying
 * as the people in it die, which is the fact the social model is actually producing.
 */
export function buildConstellation(
  figure: Figure,
  year: number,
  ctx: LifeContext,
  limit = 8,
): ConstellationNode[] {
  const strongest = bondsAt(figure, year)
    .filter((bond) => {
      const other = ctx.figureOf(bond.otherId);
      // Somebody not yet born is not a relationship, and somebody already dead is not one either:
      // their line going out is the thing this drawing is for.
      if (!other) return false;
      return other.birthYear <= year && (other.deathYear === undefined || other.deathYear > year);
    })
    .sort((a, b) => relationshipImportance(b) - relationshipImportance(a))
    .slice(0, limit);

  const peak = strongest.reduce(
    (most, bond) => Math.max(most, relationshipImportance(bond)),
    0.0001,
  );

  return strongest.map((bond) => ({
    id: bond.otherId,
    tie: tieOf(bond),
    strength: Math.min(1, relationshipImportance(bond) / peak),
    roles: bond.kinds.map(otherRole),
    reading: relationshipReading(bond, ctx.language),
  }));
}

/**
 * How many rulers took a throne over the figure while they were alive under it.
 *
 * <b>Where they lived, not where they ended.</b> `figure.civilizationId` is the realm they held
 * at death; counting a whole life against it charges a woman who married across a border, or
 * whose town changed hands under her, with accessions in a chronicle she was never living in.
 * The residences say where she was in each year and the timeline says who held that ground, so
 * the count walks the two together and only counts a crowning in a realm she was under that year.
 *
 * Where the record cannot answer that — no residences, or a caller without a timeline — it falls
 * back to the old reading against the ending realm, which is right for the majority who never
 * moved and no worse than what it replaces for those who did.
 */
function accessionsLivedUnder(figure: Figure, throughYear: number, ctx: LifeContext): number {
  const lastYear = Math.min(throughYear, figure.deathYear ?? throughYear);
  const realmAt = ctx.realmAt;
  const residences = figure.residences ?? [];

  const crownings = (realmId: EntityId, holds: (year: number) => boolean) =>
    ctx
      .eventsFor(realmId)
      .filter(
        (event) =>
          event.kind === 'RulerCrowned' &&
          event.year > figure.birthYear &&
          event.year <= lastYear &&
          holds(event.year),
      ).length;

  if (!realmAt || residences.length === 0) {
    return crownings(figure.civilizationId, () => true);
  }

  // A lifetime is at most a couple of hundred years, and both lookups are a binary search, so
  // the honest thing is also cheap: ask where they were and who held it, year by year.
  const yearsUnder = new Map<EntityId, Set<number>>();
  for (let year = figure.birthYear + 1; year <= lastYear; year++) {
    const residence = residenceAt(figure, year);
    if (!residence) continue;

    const realmId = realmAt(residence.settlementId, year);
    if (!realmId) continue;

    const years = yearsUnder.get(realmId);
    if (years) years.add(year);
    else yearsUnder.set(realmId, new Set([year]));
  }

  if (yearsUnder.size === 0) return crownings(figure.civilizationId, () => true);

  let accessions = 0;
  for (const [realmId, years] of yearsUnder) {
    accessions += crownings(realmId, (year) => years.has(year));
  }

  return accessions;
}

export interface KnownForLine {
  key: string;
  /** Text before an entity link, the entity, then the rest. Most lines are text alone. */
  before: string;
  aboutId?: EntityId;
  after: string;
}

/**
 * What the record can say about a life without writing a sentence about it.
 *
 * Every line is a count taken from the simulation, which is why they are worth reading: "outlived
 * four close relatives" is a fact the engine produced and nobody wrote. Counted through the
 * selected year like everything else on the page, so a life reads shorter earlier in it.
 */
export function knownFor(
  figure: Figure,
  events: HistoryEvent[],
  throughYear: number,
  ctx: LifeContext,
  limit = 5,
): KnownForLine[] {
  const lines: { line: KnownForLine; score: number }[] = [];
  const push = (score: number, key: string, before: string, aboutId?: EntityId, after = '') =>
    lines.push({ score, line: { key, before, aboutId, after } });

  const service = [
    ...figure.service.map((step) => step.year),
    ...figure.campaigns.map((campaign) => campaign.year),
  ].filter((year) => year <= throughYear);
  if (service.length > 0) {
    const years = Math.max(...service) - Math.min(...service);
    push(
      90,
      'service',
      years >= 2
        ? (translateIn(ctx.language, 'inline', "{e0} under arms", { e0: counted(years, 'year'), f0: frCount(years, 'an') }))
        : (translateIn(ctx.language, 'inline', "Took to arms in {v0}", { v0: Math.min(...service) })),
    );
  }

  pushDeeds(figure, events, throughYear, ctx, push);

  const offices = figure.titles.filter((title) => title.fromYear <= throughYear);
  if (offices.length > 0) {
    const distinct = new Set(offices.map((title) => title.title));
    push(
      // A crown is the one office that outranks the deeds below it: it is the first thing a
      // chronicle says about anyone who wore one.
      offices.some((title) => title.kind === 'Ruler') ? 98 : 88,
      'offices',
      distinct.size === 1
        ? (translateIn(ctx.language, 'inline', "{e0} of ", { e0: offices[0].title, f0: loreLabel('fr', offices[0].title, figure.sex) }))
        : (translateIn(ctx.language, 'inline', "Held {e0}, latterly in ", { e0: counted(distinct.size, 'office'), f0: frCount(distinct.size, 'fonction'), f1: distinct.size === 1 ? 'exercée' : 'exercées' })),
      offices.at(-1)!.civilizationId,
    );
  }

  const accessions = accessionsLivedUnder(figure, throughYear, ctx);
  if (accessions >= 2) {
    push(70, 'rulers', (translateIn(ctx.language, 'inline', "Lived under {e0}", { e0: counted(accessions, 'ruler'), f0: frCount(accessions, 'souverain') })));
  }

  const children = figure.childIds
    .map((id) => ctx.figureOf(id))
    .filter((child): child is Figure => child !== undefined && child.birthYear <= throughYear);
  if (children.length > 0) {
    push(84, 'children', (translateIn(ctx.language, 'inline', "Raised {e0}", { e0: counted(children.length, 'child', 'children'), f0: frCount(children.length, 'enfant') })));
  }

  const closeKin = [
    figure.motherId,
    figure.fatherId,
    ...figure.childIds,
    ...figure.spouseIds,
  ]
    .map((id) => (id ? ctx.figureOf(id) : undefined))
    .filter(
      (kin): kin is Figure =>
        kin !== undefined &&
        kin.deathYear !== undefined &&
        kin.deathYear <= Math.min(throughYear, figure.deathYear ?? throughYear),
    );
  if (closeKin.length > 0) {
    push(80, 'outlived', (translateIn(ctx.language, 'inline', "Outlived {e0}", { e0: counted(closeKin.length, 'close relative'), f0: frCount(closeKin.length, 'proche') })));
  }

  const friendship = (figure.affinities ?? [])
    .filter((affinity) => affinity.startYear <= throughYear)
    .map((affinity) => ({
      affinity,
      years: Math.min(affinity.endYear ?? throughYear, throughYear) - affinity.startYear,
    }))
    .sort((a, b) => b.years - a.years)[0];
  if (friendship && friendship.years >= 1) {
    push(
      76,
      'friendship',
      (translateIn(ctx.language, 'inline', "Friendship with ")),
      friendship.affinity.otherId,
      (translateIn(ctx.language, 'inline', " lasted {e0}", { e0: counted(friendship.years, 'year'), f0: frCount(friendship.years, 'an') })),
    );
  }

  const battles = figure.campaigns.filter(
    (campaign) => campaign.year <= throughYear && campaign.battleId !== undefined,
  );
  if (battles.length > 0) {
    push(72, 'battles', (translateIn(ctx.language, 'inline', "Stood in {e0}", { e0: counted(battles.length, 'engagement'), f0: frCount(battles.length, 'engagement') })));
  }

  const wounds = figure.injuries.filter((injury) => injury.year <= throughYear);
  if (wounds.length > 0) {
    push(
      68,
      'wounds',
      (translateIn(ctx.language, 'inline', "Wounded {e0}{e1}", { e0: counted(wounds.length, 'time'), e1: wounds.some((wound) => wound.permanent) ? ', one of them for good' : '', f0: frCount(wounds.length, 'blessure'), f1: wounds.some((wound) => wound.permanent) ? ', dont une aux séquelles permanentes' : '' })),
    );
  }

  const journeys = figure.journeys.filter((journey) => journey.year <= throughYear);
  if (journeys.length >= 3) {
    const places = new Set(journeys.map((journey) => journey.toSettlementId));
    push(60, 'journeys', (translateIn(ctx.language, 'inline', "Travelled to {e0}", { e0: counted(places.size, 'town'), f0: frCount(places.size, 'ville') })));
  }

  const claims = figure.claims.filter((claim) => claim.year <= throughYear);
  if (claims.length > 0) {
    const borneOut = claims.filter(
      (claim) => claim.verdict === 'Confirmed' && (claim.settledYear ?? throughYear) <= throughYear,
    ).length;
    push(
      64,
      'sky',
      borneOut > 0
        ? (translateIn(ctx.language, 'inline', "Read the sky, and was borne out {e0}", { e0: counted(borneOut, 'time'), f0: frCount(borneOut, 'interprétation'), f1: borneOut === 1 ? 'confirmée' : 'confirmées' }))
        : (translateIn(ctx.language, 'inline', "Set down {e0} of the sky", { e0: counted(claims.length, 'reading'), f0: frCount(claims.length, 'interprétation'), f1: claims.length === 1 ? 'consignée' : 'consignées' })),
    );
  }

  const mentions = events.filter(
    (event) => event.year <= throughYear && event.subject !== figure.id,
  ).length;
  if (mentions >= 12) {
    push(56, 'mentions', (translateIn(ctx.language, 'inline', "Named in {e0}", { e0: counted(mentions, "other person's record", "other people's records"), f0: frCount(mentions, 'autre personne', 'autres personnes') })));
  }

  return lines
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.line);
}

/**
 * The things a life did that the rest of the record remembers it for, scored above everything
 * `knownFor` counts.
 *
 * <p>The counted lines (years under arms, children raised, relatives outlived) are true of
 * thousands of people and are what made every page read alike. A founder of a faith was listed
 * by how many children she raised, because nothing looked at the events where she is the founder
 * rather than the subject. These read the chronicle for the person as founder (object of
 * `ReligionFounded` and `DynastyFounded`), as the leader of a settling party (in the extras of
 * `SettlementFounded`), as the one an artefact was made for, as master of a work, plotter,
 * commander, or bearer of an epithet, and put the first of each at the head of the list.</p>
 *
 * <p>Scores sit between 85 and 100 so a deed always outranks a count, and in an order a chronicler
 * would keep: a faith outlasts a byname, which outlasts a town, a house, a victory, a plot.</p>
 */
export interface Deed {
  key: 'faith' | 'epithet' | 'town' | 'house' | 'victory' | 'command' | 'plot' | 'works' | 'commission';
  score: number;
  /** The faith, town, house, war, victim, place or work the deed is about. */
  aboutId?: EntityId;
  /** How many more of the same there were, beyond the one named. */
  more: number;
  /** For an epithet: the byname and why it was given. */
  epithet?: string;
  reason?: string;
  /** For commands: battles commanded and battles won. */
  battles?: number;
  won?: number;
}

/** Every deed in `deedsOf`'s list, best first. */
export function deedsOf(
  figure: Figure,
  events: HistoryEvent[],
  throughYear: number,
  ctx: Pick<LifeContext, 'warEndOf'>,
): Deed[] {
  const deeds: Deed[] = [];
  const seen = events.filter((event) => event.year <= throughYear);
  const all = (match: (event: HistoryEvent) => boolean) => seen.filter(match);
  const add = (deed: Omit<Deed, 'more'> & { more?: number }) => deeds.push({ more: 0, ...deed });

  const faiths = all((event) => event.kind === 'ReligionFounded' && event.object === figure.id);
  if (faiths.length > 0) add({ key: 'faith', score: 100, aboutId: faiths[0].subject });

  const epithet = seen.find((event) => event.kind === 'EpithetEarned' && event.subject === figure.id);
  if (epithet?.data?.epithet) {
    add({ key: 'epithet', score: 99, epithet: epithet.data.epithet, reason: epithet.data.reason });
  }

  const towns = all(
    (event) => event.kind === 'SettlementFounded' && (event.extra ?? []).includes(figure.id),
  );
  if (towns.length > 0) add({ key: 'town', score: 97, aboutId: towns[0].subject, more: towns.length - 1 });

  const houses = all((event) => event.kind === 'DynastyFounded' && event.object === figure.id);
  if (houses.length > 0) add({ key: 'house', score: 95, aboutId: houses[0].subject });

  const campaigns = figure.campaigns.filter((campaign) => campaign.year <= throughYear);
  // Only the ruler's record holds the war's own outcome. A commander's says who won that battle,
  // which is no evidence about the war. A ruler's is dated from when the war found them, so its
  // outcome waits for the year the war ended.
  const wars = [
    ...new Set(
      campaigns
        .filter((campaign) => campaign.role === 'Ruled' && campaign.triumphant)
        .map((campaign) => campaign.warId)
        .filter((id) => (ctx.warEndOf?.(id) ?? Infinity) <= throughYear),
    ),
  ];
  if (wars.length > 0) add({ key: 'victory', score: 94, aboutId: wars[0], more: wars.length - 1 });

  const commanded = campaigns.filter(
    (campaign) => campaign.role === 'Commanded' && campaign.battleId !== undefined,
  );
  if (commanded.length > 0) {
    add({
      key: 'command',
      score: 93,
      battles: commanded.length,
      won: commanded.filter((campaign) => campaign.triumphant).length,
    });
  }

  const plots = all(
    (event) =>
      (event.kind === 'ConspiracyAttempted' || event.kind === 'ConspiracyExposed') &&
      event.subject === figure.id &&
      event.object !== undefined,
  );
  if (plots.length > 0) add({ key: 'plot', score: 91, aboutId: plots[0].object });

  const works = all((event) => event.kind === 'WorkRaised' && event.subject === figure.id);
  if (works.length > 0) {
    add({ key: 'works', score: 86, aboutId: works[0].location ?? works[0].object, more: 0 });
  }

  const commissions = all((event) => event.kind === 'ArtifactCreated' && event.object === figure.id);
  if (commissions.length > 0) {
    add({ key: 'commission', score: 85, aboutId: commissions[0].subject, more: commissions.length - 1 });
  }

  return deeds.sort((x, y) => y.score - x.score);
}

/** A deed as a Known-for line: a noun phrase, since the panel is a list of facts. */
function pushDeeds(
  figure: Figure,
  events: HistoryEvent[],
  throughYear: number,
  ctx: LifeContext,
  push: (score: number, key: string, before: string, aboutId?: EntityId, after?: string) => void,
): void {
  const lang = ctx.language;
  for (const deed of deedsOf(figure, events, throughYear, ctx)) {
    switch (deed.key) {
      case 'faith':
        push(deed.score, deed.key, translateIn(lang, 'inline', 'First preached '), deed.aboutId);
        break;
      case 'epithet': {
        const name = localizedEpithet(lang, deed.epithet!, figure.sex);
        const reason = deed.reason ? localizedDataValue(lang, 'reason', deed.reason) : undefined;
        push(
          deed.score,
          deed.key,
          reason
            ? translateIn(lang, 'inline', 'Remembered as {v0}, {v1}', { v0: name, v1: reason })
            : translateIn(lang, 'inline', 'Remembered as {v0}', { v0: name }),
        );
        break;
      }
      case 'town':
        push(deed.score, deed.key, translateIn(lang, 'inline', 'Led the settlers who founded '), deed.aboutId,
          andMore(deed.more, 'other town', 'autre ville', 'autres villes', lang));
        break;
      case 'house':
        push(deed.score, deed.key, translateIn(lang, 'inline', 'Founded '), deed.aboutId);
        break;
      case 'victory':
        push(deed.score, deed.key, translateIn(lang, 'inline', 'Victorious in '), deed.aboutId,
          andMore(deed.more, 'other war', 'autre guerre', 'autres guerres', lang));
        break;
      case 'command': {
        const values = { e0: counted(deed.battles!, 'battle'), f0: frCount(deed.battles!, 'bataille'), v0: deed.won! };
        push(deed.score, deed.key, deed.won! > 0
          ? translateIn(lang, 'inline', 'Commanded in {e0}, winning {v0}', values)
          : translateIn(lang, 'inline', 'Commanded in {e0}', values));
        break;
      }
      case 'plot':
        push(deed.score, deed.key, translateIn(lang, 'inline', 'Plotted against '), deed.aboutId);
        break;
      case 'works':
        push(deed.score, deed.key, translateIn(lang, 'inline', 'Master of the works at '), deed.aboutId);
        break;
      case 'commission':
        push(deed.score, deed.key, translateIn(lang, 'inline', 'Commissioned '), deed.aboutId,
          andMore(deed.more, 'other work', 'autre œuvre', 'autres œuvres', lang));
        break;
    }
  }
}

/**
 * The paragraph a page should open with: who they were, what they did, how it ended.
 *
 * <p>Everything below it on the page is a ledger, and a ledger is where a reader goes after they
 * know why they should. Three sentences at most, all of them facts the record already holds:
 * the highest place they reached (a crown, then an office, then a trade, then only a birthplace),
 * the two deeds `deedsOf` ranks first, and the chronicle's own line for their death, so the
 * cause reads exactly as it does in the chronicle beside it. Read at `throughYear` like the rest
 * of the page, so a reader who has not reached the crown does not meet it here.</p>
 */
export function lifeSummary(
  figure: Figure,
  events: HistoryEvent[],
  throughYear: number,
  ctx: LifeContext,
  templates: Record<string, string>,
): NarrationPart[] {
  const lang = ctx.language;
  const parts: NarrationPart[] = [];
  const text = (value: string) => parts.push({ type: 'text', text: value });
  const link = (id: EntityId) => parts.push({ type: 'entity', id });

  const dead = figure.deathYear !== undefined && figure.deathYear <= throughYear;
  const years = dead
    ? `${figure.birthYear}–${figure.deathYear}`
    : translateIn(lang, 'inline', figure.sex === 'Female' ? 'summary.b. {v0} [f]' : 'summary.b. {v0}', { v0: figure.birthYear });
  const who = { v0: figure.name, v1: years };

  const titles = figure.titles.filter((title) => title.fromYear <= throughYear);
  const crown = titles.filter((title) => title.kind === 'Ruler').at(-1);
  const office = crown ?? titles.at(-1);
  const working = events.some(
    (event) => event.kind === 'OccupationTaken' && event.subject === figure.id && event.year <= throughYear,
  );
  const trade = working ? tradeNounPhrase(figure, lang) : undefined;

  if (office) {
    text(translateIn(lang, 'inline', crown ? 'summary.{v0} ({v1}) ruled ' : 'summary.{v0} ({v1}) served ', who));
    link(office.civilizationId);
    text(translateIn(lang, 'inline', 'summary. as {v0}.', { v0: loreLabel(lang, office.title) }));
  } else if (trade) {
    text(translateIn(lang, 'inline', 'summary.{v0} ({v1}) was {v2} of ', { ...who, v2: trade }));
    link(figure.civilizationId);
    text('.');
  } else if (figure.birthSettlementId) {
    text(translateIn(lang, 'inline', 'summary.{v0} ({v1}) was born in ', who));
    link(figure.birthSettlementId);
    text('.');
  } else {
    text(translateIn(lang, 'inline', 'summary.{v0} ({v1}) was born to ', who));
    link(figure.civilizationId);
    text('.');
  }

  const pronoun = translateIn(lang, 'inline', figure.sex === 'Female' ? 'summary.She' : 'summary.He');
  const told = deedsOf(figure, events, throughYear, ctx)
    .filter((deed) => deed.aboutId !== undefined && deed.key in SUMMARY_VERBS)
    .slice(0, 2);
  told.forEach((deed, index) => {
    text(index === 0 ? ` ${pronoun} ` : translateIn(lang, 'inline', 'summary.and'));
    text(translateIn(lang, 'inline', SUMMARY_VERBS[deed.key]!));
    // French names a war or a work with its article: "remporta la Guerre de Sonka".
    if (lang === 'fr' && (deed.key === 'victory' || deed.key === 'commission')) text(frenchArticle('le', ctx.nameOf(deed.aboutId!)).prefix);
    link(deed.aboutId!);
  });
  if (told.length > 0) text('.');

  const death = dead
    ? events.find((event) => event.kind === 'FigureDied' && event.subject === figure.id)
    : undefined;
  if (death) {
    text(' ');
    parts.push(...narrate(death, templates, ctx.nameOf, undefined, (id) => ctx.figureOf(id)?.sex));
  } else if (!dead) {
    text(' ');
    text(translateIn(lang, 'inline', 'summary.{v0} was still living in {v1}, aged {v2}.', {
      v0: pronoun,
      v1: throughYear,
      v2: throughYear - figure.birthYear,
    }));
  }

  return parts;
}

/** The verb each deed takes in the summary, as an `inline` key. Deeds with no link have none. */
const SUMMARY_VERBS: Partial<Record<Deed['key'], string>> = {
  faith: 'summary.first preached ',
  town: 'summary.led the settlers who founded ',
  house: 'summary.founded ',
  victory: 'summary.won ',
  plot: 'summary.plotted against ',
  works: 'summary.was master of the works at ',
  commission: 'summary.commissioned ',
};

/** " and 2 other towns", or nothing for none. French agrees the adjective, so its plural is given. */
function andMore(
  count: number,
  en: string,
  fr: string,
  frPlural: string,
  language: Language | undefined,
): string {
  if (count <= 0) return '';
  return translateIn(language, 'inline', ' and {e0}', { e0: counted(count, en), f0: frCount(count, fr, frPlural) });
}

export interface Significance {
  /** 0–1. Most people sit near the bottom, which is what makes the top worth finding. */
  score: number;
  band: 'Ordinary' | 'Recorded' | 'Notable' | 'Consequential' | 'Influential';
  /** What put them there, largest contribution first. */
  reasons: string[];
}

const SIGNIFICANCE_BANDS: [floor: number, band: Significance['band']][] = [
  [0.82, 'Influential'],
  [0.6, 'Consequential'],
  [0.38, 'Notable'],
  [0.18, 'Recorded'],
  [0, 'Ordinary'],
];

/**
 * How far one life reaches into the rest of the record.
 *
 * Not a rating of the person: a measure of how much of the history runs through them. Offices,
 * command, artefacts, conspiracies and being written into other people's records all count, and
 * the total is squashed through a saturating curve so that the ordinary case — a townsman with a
 * trade, a marriage and four children — stays ordinary. Finding somebody at the top of this scale
 * should mean something, which it cannot if half the population reads as influential.
 */
export function historicalSignificance(
  figure: Figure,
  events: HistoryEvent[],
  throughYear: number,
  ctx: LifeContext,
  artifactCount = 0,
): Significance {
  const fr = ctx.language === 'fr';
  const contributions: { weight: number; reason: string }[] = [];
  const contribute = (weight: number, reason: string) => {
    if (weight > 0) contributions.push({ weight, reason });
  };

  const offices = figure.titles.filter((title) => title.fromYear <= throughYear);
  const officeWeight = offices.reduce(
    (sum, title) => sum + (OFFICE_STANDING[title.kind] ?? 1) * 1.6,
    0,
  );
  contribute(officeWeight, offices.length === 1 ? loreLabel(ctx.language, offices[0].title, figure.sex) : (translateIn(ctx.language, 'inline', "{v0} offices held", { v0: offices.length })));

  const commands = figure.campaigns.filter(
    (campaign) => campaign.year <= throughYear && campaign.role === 'Commanded',
  );
  contribute(commands.length * 2.4, (translateIn(ctx.language, 'inline', "{e0} in the field", { e0: counted(commands.length, 'command'), f0: frCount(commands.length, 'commandement') })));

  const battles = figure.campaigns.filter(
    (campaign) => campaign.year <= throughYear && campaign.battleId !== undefined,
  );
  contribute(battles.length * 0.9, (fr ? frCount(battles.length, 'engagement') : `${counted(battles.length, 'engagement')}`));

  const topRank = figure.service
    .filter((step) => step.year <= throughYear)
    .reduce((best, step) => Math.max(best, RANK_STANDING[step.rank] ?? 0), 0);
  contribute(topRank * 0.8, fr ? (topRank >= 4 ? 'hautes responsabilités militaires' : 'service dans l’armée') : (topRank >= 4 ? 'raised high in the army' : 'served in the army'));

  contribute(artifactCount * 2.2, (translateIn(ctx.language, 'inline', "{e0} held", { e0: counted(artifactCount, 'treasure'), f0: frCount(artifactCount, 'trésor') })));

  const plots = figure.plots.filter((plot) => plot.startYear <= throughYear);
  contribute(plots.length * 2.6, (fr ? frCount(plots.length, 'complot') : `${counted(plots.length, 'conspiracy', 'conspiracies')}`));

  const undertakings = figure.undertakings.filter(
    (undertaking) => undertaking.startYear <= throughYear,
  );
  contribute(undertakings.length * 1.2, (fr ? frCount(undertakings.length, 'entreprise') : `${counted(undertakings.length, 'undertaking')}`));

  const rulersKnown = bondsAt(figure, throughYear).filter((bond) =>
    // Somebody who took a throne later was not yet a ruler to know.
    (ctx.figureOf(bond.otherId)?.titles ?? []).some(
      (title) => title.kind === 'Ruler' && title.fromYear <= throughYear,
    ),
  );
  contribute(rulersKnown.length * 1.5, (translateIn(ctx.language, 'inline', "known to {e0}", { e0: counted(rulersKnown.length, 'ruler'), f0: frCount(rulersKnown.length, 'souverain') })));

  const descendants = figure.childIds
    .map((id) => ctx.figureOf(id))
    .filter((child): child is Figure => child !== undefined && child.birthYear <= throughYear);
  contribute(descendants.length * 0.4, (fr ? frCount(descendants.length, 'enfant') : `${counted(descendants.length, 'child', 'children')}`));

  const journeys = figure.journeys.filter((journey) => journey.year <= throughYear);
  contribute(journeys.length * 0.25, (fr ? frCount(journeys.length, 'voyage') : `${counted(journeys.length, 'journey')}`));

  const claims = figure.claims.filter((claim) => claim.year <= throughYear);
  contribute(claims.length * 1.4, (translateIn(ctx.language, 'inline', "{e0} of the sky", { e0: counted(claims.length, 'reading'), f0: frCount(claims.length, 'interprétation') })));

  // Being written into somebody else's year is the one measure here that no single system
  // produces: it is the history noticing them.
  const mentions = events.filter(
    (event) => event.year <= throughYear && event.subject !== figure.id,
  ).length;
  contribute(mentions * 0.14, (translateIn(ctx.language, 'inline', "named in {e0}", { e0: counted(mentions, 'other record'), f0: frCount(mentions, 'autre récit', 'autres récits') })));

  const total = contributions.reduce((sum, entry) => sum + entry.weight, 0);
  // Saturating rather than linear: the difference between a king and a general should be small,
  // and the difference between a farmer and a general large.
  // Divisor tuned against every saved world rather than by taste: at 30, between 45% and 82% of
  // a world's people read Ordinary and at most 1.3% read Influential, across seventeen runs from
  // schema 21 to 50. A scale that calls a quarter of the population influential says nothing.
  const score = 1 - Math.exp(-total / 30);
  const band = SIGNIFICANCE_BANDS.find(([floor]) => score >= floor)![1];

  return {
    score,
    band,
    reasons: contributions
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 4)
      .map((entry) => entry.reason),
  };
}

export interface Ripple {
  key: string;
  before: string;
  aboutId?: EntityId;
  after: string;
}

/**
 * What went on because they had been there.
 *
 * The reason generated history is worth reading is that it has consequences, and consequences are
 * exactly what a page about one person hides: their record stops at their death, and the part
 * that mattered is on other people's pages. This walks two generations down and reports what the
 * chronicle did with them.
 */
export function ripplesAfter(figure: Figure, ctx: LifeContext, limit = 5): Ripple[] {
  if (figure.deathYear === undefined) return [];
  const death = figure.deathYear;
  const ripples: { ripple: Ripple; score: number }[] = [];
  const push = (score: number, key: string, before: string, aboutId?: EntityId, after = '') =>
    ripples.push({ score, ripple: { key, before, aboutId, after } });

  const children = figure.childIds
    .map((id) => ctx.figureOf(id))
    .filter((child): child is Figure => child !== undefined);
  const survivors = children.filter(
    (child) => child.deathYear === undefined || child.deathYear > death,
  );

  for (const child of survivors
    .filter((child) => child.childIds.length > 0)
    .sort((a, b) => b.childIds.length - a.childIds.length)
    .slice(0, 2)) {
    push(
      90 + child.childIds.length,
      `line:${child.id}`,
      '',
      child.id,
      (translateIn(ctx.language, 'inline', " continued the line — {e0}", { e0: counted(child.childIds.length, 'child', 'children'), f0: frCount(child.childIds.length, 'enfant') })),
    );
  }

  const outlivedBy = survivors.filter((child) => child.childIds.length === 0);
  if (outlivedBy.length > 0 && survivors.length > 0) {
    push(
      70,
      'survived',
      (translateIn(ctx.language, 'inline', "Outlived by {e0}", { e0: counted(survivors.length, 'child', 'children'), f0: frCount(survivors.length, 'enfant'), f1: survivors.length === 1 ? 'a' : 'ont' })),
      undefined,
      survivors.some((child) => child.deathYear === undefined)
        ? (translateIn(ctx.language, 'inline', ", of whom the record loses none"))
        : '',
    );
  }

  // One friendship, not every friendship: two people outliving them by a year each is a list,
  // and the longest survival is the one that says something.
  const carried = (figure.affinities ?? [])
    .filter((affinity) => affinity.endYear === undefined || affinity.endYear >= death)
    .map((affinity) => ({ affinity, other: ctx.figureOf(affinity.otherId) }))
    .filter((entry) => entry.other !== undefined && (entry.other.deathYear ?? ctx.endYear) > death)
    .sort(
      (a, b) => (b.other!.deathYear ?? ctx.endYear) - (a.other!.deathYear ?? ctx.endYear),
    )[0];
  if (carried) {
    const carriedTo = carried.other!.deathYear;
    push(
      80,
      `friendship:${carried.affinity.id}`,
      '',
      carried.affinity.otherId,
      carriedTo === undefined
        ? (translateIn(ctx.language, 'inline', " carried their friendship past the end of the record"))
        : (translateIn(ctx.language, 'inline', " carried their friendship {e0} longer, to their own death", { e0: counted(carriedTo - death, 'year'), f0: frCount(carriedTo - death, 'an') })),
    );
  }

  // Two generations is far enough to show a line continuing and near enough that the count is
  // still about this person rather than about the realm.
  const descendants = new Set<EntityId>();
  for (const child of children) {
    descendants.add(child.id);
    for (const grandchild of child.childIds) descendants.add(grandchild);
  }
  const laterEvents = [...descendants]
    .flatMap((id) => ctx.eventsFor(id))
    .filter((event) => event.year > death && event.significance === 'Notable');
  const laterIds = new Set(laterEvents.map((event) => event.id));
  if (laterIds.size > 0) {
    push(
      86,
      'descendants',
      (translateIn(ctx.language, 'inline', "Descendants stood in {e0}", { e0: counted(laterIds.size, 'later recorded event'), f0: frCount(laterIds.size, 'événement ultérieur consigné', 'événements ultérieurs consignés') })),
    );
  }

  // Naming the successor rather than saying the seat "passed on": the whole point of a ripple is
  // that it lands on somebody, and the realm's own chronicle knows exactly who.
  const seat = figure.titles.find((title) => title.kind === 'Ruler');
  if (seat) {
    const successor = ctx
      .eventsFor(seat.civilizationId)
      .filter((event) => event.kind === 'RulerCrowned' && event.year >= death)
      .sort((a, b) => a.year - b.year)[0];
    if (successor?.subject && successor.subject !== figure.id) {
      push(
        84,
        'successor',
        '',
        successor.subject,
        (translateIn(ctx.language, 'inline', " took the seat in {v0}, in {v1}", { v0: ctx.nameOf(seat.civilizationId), v1: successor.year })),
      );
    }
  }

  return ripples
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.ripple);
}

/**
 * How much weight to give a relationship, for ordering and for line weight.
 *
 * Shared by the constellation and by every panel that has to pick three people out of forty:
 * a page that ranks the same bonds two different ways is a page that contradicts itself.
 */
export function relationshipImportance(bond: FigureBond): number {
  const roleWeight = bond.kinds.some((kind) =>
    [
      'Spouse',
      'Parent',
      'Child',
      'Sibling',
      'Friend',
      'Lover',
      'Mentor',
      'Guardian',
      'Ward',
      'Patron',
      'Rival',
      'Enemy',
      'CoConspirator',
    ].includes(kind),
  )
    ? 0.8
    : 0.2;
  return (
    roleWeight +
    Math.abs(bond.affection) +
    Math.abs(bond.trust) +
    bond.obligation +
    bond.fear +
    bond.grievance
  );
}

/**
 * Which of the three kinds of line to draw.
 *
 * Kin outranks a grievance on purpose: a son a man is afraid of is still his son, and drawing
 * that as a rivalry loses the fact the drawing exists to show. What the bond feels like is in
 * its reading beside the name; what it *is* is the line.
 */
function tieOf(bond: FigureBond): ConstellationTie {
  if (bond.kinds.some((kind) => ['Rival', 'Enemy', 'Betrayer'].includes(kind))) return 'rival';
  if (
    bond.kinds.some((kind) =>
      ['Kin', 'Spouse', 'Parent', 'Child', 'Sibling', 'Guardian', 'Ward'].includes(kind),
    )
  ) {
    return 'kin';
  }
  if (bond.grievance >= 0.5 || bond.fear >= 0.5) return 'rival';
  return 'friend';
}

/** How a bond reads in a few words: the strongest feeling in it, or the last thing that moved it. */
export function relationshipReading(bond: FigureBond, language: Language = 'en'): string {
  if (bond.grievance >= 0.65) return loreLabel(language, 'a bitter grievance');
  if (bond.fear >= 0.55) return loreLabel(language, 'feared');
  if (bond.trust <= -0.45) return loreLabel(language, 'deeply distrusted');
  if (bond.obligation >= 0.55) return loreLabel(language, 'bound by duty');
  if (bond.trust >= 0.55) return loreLabel(language, 'deeply trusted');
  if (bond.affection >= 0.45) return loreLabel(language, 'held dear');
  if (bond.affection <= -0.35) return loreLabel(language, 'disliked');
  return loreLabel(language, bond.lastCause.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());
}

/**
 * The trade they were following in a year.
 *
 * The chronicle writes an occupation as prose ("took to a craft") while the figure carries the
 * engine's own name for it ("Guild"). Where the year is past their last change of trade the two
 * describe the same thing, and the rest of the page says "Guild" — so this prefers the label and
 * falls back to the sentence only where an earlier trade is being read.
 */
function tradeAt(figure: Figure, events: HistoryEvent[], year: number): string | undefined {
  const taken = events.filter((event) => event.kind === 'OccupationTaken');
  const current = taken.filter((event) => event.year <= year).at(-1);
  if (!current) return undefined;
  if (current === taken.at(-1) && figure.occupation && figure.occupation !== 'None') {
    // A craft is the more particular fact and outlives the guild membership, so a guildsman
    // reads as a smith rather than as a guild wherever the export carries one.
    if (figure.craft && figure.craft !== 'None') {
      return CRAFT_LABELS[figure.craft] ?? figure.craft;
    }

    return OCCUPATION_LABELS[figure.occupation];
  }
  return current.data?.occupation ? sentenceCase(current.data.occupation) : undefined;
}

/**
 * The highest office they ever held, dated to the first time they held it.
 *
 * A consul elected six times reached the height of his life at the first election, not the last;
 * ordering by year alone would put the height of every repeated office at its final renewal.
 */
function highestOffice(figure: Figure) {
  return [...figure.titles].sort(
    (a, b) =>
      (OFFICE_STANDING[a.kind] ?? 0) - (OFFICE_STANDING[b.kind] ?? 0) || b.fromYear - a.fromYear,
  ).at(-1);
}

/** The office held in a year, highest first — a governor who is also consort is a governor. */
function activeOffice(figure: Figure, year: number) {
  return figure.titles
    .filter((title) => title.fromYear <= year && (title.toYear === undefined || title.toYear >= year))
    .sort((a, b) => (OFFICE_STANDING[a.kind] ?? 0) - (OFFICE_STANDING[b.kind] ?? 0))
    .at(-1);
}

/** The engine writes some values as prose ("a craft"); a label wants them capitalised. */
function sentenceCase(text: string): string {
  return text.length === 0 ? text : text[0].toUpperCase() + text.slice(1);
}

// Reuse the locale formatter: discovery composes these reasons for thousands of lives.
const countFormat = new Intl.NumberFormat();

/** "3 children", "1 child" — the plural is irregular often enough to be worth passing in. */
function counted(count: number, singular: string, plural = `${singular}s`): string {
  return `${countFormat.format(count)} ${count === 1 ? singular : plural}`;
}
