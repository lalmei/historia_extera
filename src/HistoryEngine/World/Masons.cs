using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;

namespace HistoryEngine.World;

/// <summary>
/// The masters who raised a built work, and the road a master took to reach one (#257).
/// </summary>
/// <remarks>
/// <para><b>A mason's product is a place, not an object.</b> Walls go up around a town and a great
/// house of worship is raised in it; both were already recorded, and neither named anybody who
/// could cut stone. This names them. The work's own event is unchanged — walls still rise whether
/// or not a mason can be had, because making fortification depend on masons is out of scope for
/// #257 — and each master gets a line of his own, <see cref="EventKind.WorkRaised"/>, dated the
/// year the work went up.</para>
///
/// <para><b>The town's own first, and only from the record.</b> Its senior master mason if the
/// record holds one, and otherwise none of its own. A work does not raise a master through
/// <see cref="Levies"/> the way an object raises its maker: the levy's ceiling — one percent of a
/// recorded world, see <c>LevyTests</c> — holds because a levy fires only on an object, and
/// objects are capped per town by the treasury. Walls and great houses have no such cap, and
/// raising a master for each one put seed 7 at four percent and took the town's one levied place
/// from the goldsmith whose ring then named nobody. A town on stone that never wrote its masons
/// down still had them; the record simply cannot name one, and says so by naming none.</para>
///
/// <para><b>Masons travel.</b> A work whose town gives it no master of its own draws one from the
/// nearest town that can — and a major work, a city's walls or a great house, draws one from
/// outside even when it has its own, which is what the lodges of the great churches were. The
/// traveller makes a <see cref="JourneyKind.Works"/> journey there and home, priced on the same
/// route search a host's march is, and recorded the same way a march is: one journey, one
/// <see cref="EventKind.JourneyMade"/> line. Nothing rolls; the nearest town by travel days wins
/// and the lower id breaks a tie.</para>
/// </remarks>
public static class Masons
{
    /// <summary>The furthest a master will travel to a work, in one-way travel days.</summary>
    /// <remarks>
    /// A season's walk. Masons were the craft most willing to travel, and a cathedral lodge drew
    /// from a long way off; but a master who spent more of the building year on the road than at
    /// the work was not working it. The decision log for #257 has the distances the panel uses.
    /// </remarks>
    public const int MaxWorksDays = 45;

    /// <summary>What kind of work this is, as the chronicle's voice names it.</summary>
    public enum Work
    {
        /// <summary>A town's walls (<see cref="EventKind.SettlementFortified"/>).</summary>
        Walls = 0,

        /// <summary>A house of worship worth a master (<see cref="EventKind.HolySiteFounded"/>).</summary>
        House = 1,
    }

    /// <summary>
    /// Whether a newly founded holy place is a built work a master mason would be named for.
    /// </summary>
    /// <remarks>
    /// A house, not a shrine, and of the middle size or larger: a wayside shrine or a small chapel
    /// is the congregation's own work. The engine keeps no building material — the styles are
    /// prose — and a great house in any tradition stood on a mason's footings, so the tradition is
    /// not asked.
    /// </remarks>
    public static bool IsBuiltWork(HolySite site) =>
        site.Kind != HolySiteKind.Shrine && site.Description.Scale >= HolySiteScale.Medium;

    /// <summary>
    /// Names the masters of a work raised this year at a town, sending for one where the work
    /// needs him, and returns how many were named.
    /// </summary>
    /// <param name="workId">The work itself: the town for its walls, the holy site for a house.</param>
    /// <param name="major">A work large enough to draw a master from outside however well the town is served.</param>
    public static int Raise(
        WorldState world, Settlement town, Work work, EntityId workId, bool major, int year)
    {
        if (!town.IsActive) return 0;

        Dictionary<(EntityId Town, Craft Trade), Figure> guildsmen = Makers.Guildsmen(world, year);

        Figure? own = MasterAt(town, guildsmen);
        int named = 0;
        if (own is not null)
        {
            Name(world, own, town, work, workId, from: EntityId.None, year);
            named++;
        }

        if (own is not null && !major) return named;

        (Figure Master, Settlement Home)? called = Summon(world, town, guildsmen, year);
        if (called is null) return named;

        Travel(world, called.Value.Master, called.Value.Home.Id, town.Id, work, workId, year);
        Name(world, called.Value.Master, town, work, workId, called.Value.Home.Id, year);
        return named + 1;
    }

    /// <summary>The town's senior recorded master mason, or none.</summary>
    private static Figure? MasterAt(
        Settlement town, Dictionary<(EntityId Town, Craft Trade), Figure> guildsmen)
    {
        return guildsmen.TryGetValue((town.Id, Craft.Mason), out Figure? found) && found.Grade >= Grades.Top
            ? found
            : null;
    }

    /// <summary>The master of the nearest other town that can send one, by travel days.</summary>
    private static (Figure, Settlement)? Summon(
        WorldState world,
        Settlement town,
        Dictionary<(EntityId Town, Craft Trade), Figure> guildsmen,
        int year)
    {
        RouteGraph.SettlementReach reach = Itineraries.ReachFrom(world, town.Id, year);

        var candidates = new List<(int Days, int Index)>();
        foreach (Settlement other in world.Settlements)
        {
            if (!other.IsActive || other.Id == town.Id) continue;
            if (reach.CostTo(other.Id) is not int days || days > MaxWorksDays) continue;
            if (!Crafts.Supports(world, other, Craft.Mason)) continue;

            candidates.Add((days, other.Id.Index));
        }

        candidates.Sort();

        foreach ((int _, int index) in candidates)
        {
            Settlement home = world.Settlements[EntityId.Settlement(index)];
            Figure? master = MasterAt(home, guildsmen);
            if (master is not null) return (master, home);
        }

        return null;
    }

    /// <summary>The journey to the work and home again, recorded as a march is.</summary>
    private static void Travel(
        WorldState world, Figure master, EntityId fromId, EntityId toId, Work work, EntityId workId, int year)
    {
        Itinerary? itinerary = Itineraries.ReachFrom(world, fromId, year).To(toId);
        int durationDays = TravelSystem.DurationDays(world, fromId, toId, itinerary, year);
        Stamp departed = world.Now;
        Stamp expectedReturn = world.Config.Calendar.Plus(departed, durationDays);

        EntityId via = work == Work.House ? workId : EntityId.None;
        var journey = new Journey(
            JourneyKind.Works, departed, fromId, toId, via, durationDays, expectedReturn, itinerary);
        master.Journeys.Add(journey);

        var extra = new List<EntityId> { fromId };
        if (!via.IsNone) extra.Add(via);

        world.Chronicle.Record(
            year,
            EventKind.JourneyMade,
            master.Id,
            location: toId,
            extra: extra.ToArray(),
            data: Chronicle.Data(
                ("purpose", "to the works"),
                ("kind", journey.Kind.ToString()),
                (Narration.VoiceDataKey, "works")),
            significance: Significance.Routine);
    }

    /// <summary>The master's own line: this work, this year, and where he came from if not here.</summary>
    private static void Name(
        WorldState world, Figure master, Settlement town, Work work, EntityId workId, EntityId from, int year)
    {
        var extra = new List<EntityId>();
        if (!from.IsNone) extra.Add(from);

        world.Chronicle.Record(
            year,
            EventKind.WorkRaised,
            master.Id,
            obj: workId,
            location: town.Id,
            extra: extra.Count == 0 ? null : extra.ToArray(),
            data: Chronicle.Data(
                (Narration.VoiceDataKey, work == Work.Walls ? "walls" : "house"),
                ("craft", Crafts.Label(Craft.Mason))),
            significance: Significance.Notable);
    }
}
