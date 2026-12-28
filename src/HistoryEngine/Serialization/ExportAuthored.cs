using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Peoples;

namespace HistoryEngine.Serialization;

/// <summary>
/// What an author wrote or asked for, and what in the world comes of it.
/// </summary>
/// <remarks>
/// <para>Absent from a world made without a pack. Everything not listed here was made up by the
/// engine, and a reader should be told so: it is raw material, not part of the author's history.</para>
///
/// <para>Kept as lists of ids beside the records rather than as a mark on each of them, so a world
/// without an author carries nothing for it.</para>
/// </remarks>
/// <param name="Canon">Entities the author named: peoples, towns, persons, wars.</param>
/// <param name="CanonEvents">Events that are a written fact, by event id.</param>
/// <param name="Scheduled">Entities that exist because the author asked for them.</param>
/// <param name="ScheduledEvents">Events that are an instruction carried out, by event id.</param>
/// <param name="TradeNames">The author's words for the trades renamed or added, by trade id.</param>
public sealed record ExportAuthored(
    string? Name,
    IReadOnlyList<ExportAuthoredPeople> Peoples,
    IReadOnlyList<ExportInstruction> Schedule,
    IReadOnlyList<EntityId> Canon,
    IReadOnlyList<int> CanonEvents,
    IReadOnlyList<EntityId> Scheduled,
    IReadOnlyList<int> ScheduledEvents,
    ExportOrigins? Origins,
    ExportEnding? Ending,
    IReadOnlyDictionary<string, TradeName>? TradeNames = null);

/// <summary>The day the author ends the world, which is in the last year of the run.</summary>
public sealed record ExportEnding(string Name, string Text, int Year);

/// <summary>
/// The eras before the first year: who lived where, and what they became.
/// </summary>
/// <remarks>
/// Every "before" and "since" counts years back from the first year of the run. The author's own account of
/// how a people began stays in its history; this is the other story, and neither corrects the other.
/// </remarks>
/// <param name="CellX">Width of a place, as a share of the map.</param>
/// <param name="Descents">The written peoples in the pack's order, then the small realms.</param>
/// <param name="Kin">For each pair of descents, how long ago they parted.</param>
/// <param name="Groups">Only in a world with <see cref="World.WorldConfig.EarlyCenturies"/>, as are the meetings.</param>
/// <param name="Ties">Which group traded with which town. Only with <see cref="World.WorldFeatures.Contact"/>.</param>
/// <param name="Raids">Which tribe raided which town, only with <see cref="World.WorldFeatures.Raids"/>, as are the answers of the realms.</param>
/// <param name="Tribes">Only with <see cref="World.WorldFeatures.FirstPeoples"/>.</param>
public sealed record ExportOrigins(
    IReadOnlyList<AncientEra> Eras,
    double CellX,
    double CellZ,
    IReadOnlyList<AncientCulture> Cultures,
    IReadOnlyList<AncientPlace> Places,
    IReadOnlyList<AncientHearth> Hearths,
    IReadOnlyList<ExportDescent> Descents,
    IReadOnlyList<ExportKinship> Kin,
    IReadOnlyList<Absorbed> Absorbed,
    IReadOnlyList<ExportEarlyGroup>? Groups = null,
    IReadOnlyList<ExportEarlyMeeting>? Meetings = null,
    IReadOnlyList<ExportTribe>? Tribes = null,
    IReadOnlyList<EarlyCenturies.Tie>? Ties = null,
    IReadOnlyList<EarlyRaid>? Raids = null,
    IReadOnlyList<EarlyAnswer>? Answers = null);

/// <summary>Some forty people who lived together where no realm did yet.</summary>
/// <param name="Culture">Id in <see cref="ExportOrigins.Cultures"/>.</param>
/// <param name="ToYear">Absent for a group that still lived at the end of the run.</param>
/// <param name="Realm">The realm it joined.</param>
/// <param name="Life">What it lived on at first. <paramref name="Lessons"/> says when that changed.</param>
/// <param name="Into">The group that took it in, with <see cref="World.WorldFeatures.FirstPeoples"/>, as are the next four.</param>
/// <param name="Stays">Oldest first. Each lasts until the next one, or until the group ends.</param>
public sealed record ExportEarlyGroup(
    int Id,
    int? Parent,
    int Culture,
    WayOfLife Life,
    int FromYear,
    int? ToYear,
    EarlyEnd? End,
    EntityId? Realm,
    IReadOnlyList<EarlyStay> Stays,
    int? Into = null,
    EarlyCause? Cause = null,
    EarlyTemper? Temper = null,
    IReadOnlyList<EarlyLesson>? Lessons = null,
    IReadOnlyList<EarlyGuests>? Guests = null,
    EntityId? Home = null);

/// <summary>Groups that joined under a name and a chief when a realm drew near.</summary>
/// <param name="Realm">The realm they drew together against.</param>
/// <param name="ToYear">Absent for one that still stood at the end of the run.</param>
public sealed record ExportTribe(
    int Id,
    string Name,
    int Culture,
    EntityId Realm,
    int FromYear,
    int? ToYear,
    TribeEnd? End,
    IReadOnlyList<EarlyChief> Chiefs,
    IReadOnlyList<EarlyMember> Members);

/// <param name="Groups">Ids of the groups that came, at some time or other.</param>
/// <param name="ToYear">Absent for one still visited at the end of the run. A monument outlasts it.</param>
public sealed record ExportEarlyMeeting(
    int Id,
    MeetingKind Kind,
    decimal X,
    decimal Z,
    int FromYear,
    int? ToYear,
    MeetingSeason Season,
    IReadOnlyList<int> Groups,
    EarlyMonument? Monument);

/// <param name="People">The people's id in the pack; absent for a small realm of the earlier populations.</param>
/// <param name="CivilizationId">None when it was never founded in this run.</param>
/// <param name="Came">Nobody lived in its homeland, so its ancestors came from the nearest people.</param>
/// <param name="Line">Ids of the cultures it comes from, latest first.</param>
public sealed record ExportDescent(
    string? People,
    EntityId CivilizationId,
    bool Came,
    WayOfLife Life,
    int Since,
    IReadOnlyList<int> Line);

/// <param name="One">Index in <see cref="ExportOrigins.Descents"/>.</param>
/// <param name="Before">Absent when they share no ancestor. Zero when they are the same culture.</param>
public sealed record ExportKinship(int One, int Other, int? Before);

/// <param name="Provisional">The author marked its text as not final.</param>
public sealed record ExportAuthoredPeople(
    string Id,
    string Name,
    EntityId CivilizationId,
    EntityId CultureId,
    bool Provisional,
    IReadOnlyList<ExportEra> Eras,
    IReadOnlyList<ExportFact> Facts);

/// <summary>A named stretch of a people's history. The year it ends belongs to the next one.</summary>
/// <remarks>Years may fall before the first of the run: what is that old is told, not simulated.</remarks>
public sealed record ExportEra(string Id, string Title, int FromYear, int ToYear, Invention Invent);

/// <param name="FromYear">Absent when the fact holds for the whole run.</param>
/// <param name="What">What a <see cref="FactKind.Never"/> rules out.</param>
/// <param name="With">The other people, by its id in the pack.</param>
/// <param name="Adopted">Taken over from an earlier world, rather than written in the history.</param>
/// <param name="About">The person, town or war of the simulation the fact is about.</param>
public sealed record ExportFact(
    string Id,
    FactKind Kind,
    int? FromYear,
    int? ToYear,
    string? Name,
    string? Text,
    IReadOnlyList<Prohibition> What,
    string? With,
    Verdict Verdict,
    EntityId? About,
    bool Adopted);

/// <param name="People">The people it is about, by its id in the pack. In a war, the attacker.</param>
/// <param name="Values">Only the ones the author gave.</param>
/// <param name="Adopted">Taken over from an earlier world, so kept in a file of its own.</param>
/// <param name="Outcome">What came of it, or why it could not be done, in English.</param>
public sealed record ExportInstruction(
    string Id,
    InstructionKind Do,
    string People,
    string? With,
    int FromYear,
    int ToYear,
    double? Level,
    string? Text,
    bool Done,
    string Outcome,
    EntityId? WarId,
    CasusBelli? Over,
    AuthoredValues? Values,
    string? Note,
    bool Adopted);
