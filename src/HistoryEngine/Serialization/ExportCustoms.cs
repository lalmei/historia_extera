using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What <see cref="WorldFeatures.Customs"/> adds to a world file: laws, feasts and sayings, realm by realm.</summary>
/// <param name="DaysPerYear">As the chronicle counts, which is not how long the world takes to go around its star.</param>
public sealed record ExportCustoms(int DaysPerYear, int SeasonsPerYear, IReadOnlyList<ExportRealmCustoms> Realms)
{
    internal static ExportCustoms? Of(WorldState world) => new(
        world.Config.Calendar.DaysPerYear,
        world.Config.Calendar.SeasonsPerYear,
        Ways.Of(world).Select(one => new ExportRealmCustoms(
            one.RealmId,
            one.Seasons.Count == 0 ? null : one.Seasons,
            one.Laws.Select(law => new ExportLaw(
                law.Kind, law.Line, Source(law.Source), law.Year, Known(law.RulerId), Known(law.HeldIn), Fate(law.Fate), Taken(law.Taken))).ToArray(),
            one.Feasts.Select(feast => new ExportFeast(
                feast.Line, Source(feast.Source), feast.Since, feast.Day, feast.Dated, feast.Food, Said(feast.Wear), Said(feast.Ban),
                Known(feast.HeldIn), Fate(feast.Fate), Taken(feast.Taken))).ToArray(),
            one.Sayings.Select(saying => new ExportSaying(
                saying.Kind, saying.Line, Source(saying.Source), Taken(saying.Taken))).ToArray())).ToArray());

    private static ExportWaySource Source(WaySource from) => new(
        from.Fact, Entry(from.EventId), from.Year, Known(from.PlaceId), Known(from.WhoId), Known(from.FoeId), from.What);

    private static ExportWayFate Fate(WayFate fate) => new(
        fate.State, fate.Why, fate.EventId < 0 ? null : fate.Year, Entry(fate.EventId), Known(fate.ById), Known(fate.PlaceId));

    private static ExportWayTaken? Taken(WayTaken? taken) =>
        taken is null ? null : new(taken.FromId, taken.Through, taken.Year, taken.EventId);

    private static EntityId? Known(EntityId id) => id.IsNone ? null : id;

    private static int? Entry(int id) => id < 0 ? null : id;

    private static string? Said(string line) => line.Length == 0 ? null : line;
}

/// <summary>The customs of one realm. The words are in the viewer's language files, by the names used here.</summary>
/// <param name="Seasons">What each part of the year is at its seat. Absent where the year has no seasons.</param>
public sealed record ExportRealmCustoms(
    EntityId RealmId, IReadOnlyList<string>? Seasons, IReadOnlyList<ExportLaw> Laws, IReadOnlyList<ExportFeast> Feasts,
    IReadOnlyList<ExportSaying> Sayings);

/// <summary>The fact something grew from. Without an event it is the country itself.</summary>
/// <param name="FoeId">The other realm in it, which may be an ally.</param>
/// <param name="What">A good, a beast or a trade.</param>
public sealed record ExportWaySource(
    string Fact, int? EventId, int Year, EntityId? PlaceId, EntityId? WhoId, EntityId? FoeId, string? What);

/// <summary>How a law or a feast stands in the last year.</summary>
/// <param name="Why">With the state, the sentence that says it.</param>
/// <param name="Year">When it changed, where something changed it, with the event, and the ruler or the faith behind it.</param>
public sealed record ExportWayFate(WayState State, string Why, int? Year, int? EventId, EntityId? ById, EntityId? PlaceId);

/// <summary>The realm something was taken from, and the event that brought the two together.</summary>
public sealed record ExportWayTaken(EntityId FromId, string Through, int Year, int EventId);

/// <param name="HeldIn">The only town where it holds. Absent for the whole realm.</param>
public sealed record ExportLaw(
    string Kind, string Line, ExportWaySource Source, int Year, EntityId? RulerId, EntityId? HeldIn, ExportWayFate Fate, ExportWayTaken? Taken);

/// <param name="Day">Of the year as the chronicle counts it.</param>
/// <param name="Dated">Whether the chronicle gives that day. If not, it gives only the year.</param>
public sealed record ExportFeast(
    string Line, ExportWaySource Source, int Since, int Day, bool Dated, string Food, string? Wear, string? Ban, EntityId? HeldIn,
    ExportWayFate Fate, ExportWayTaken? Taken);

public sealed record ExportSaying(string Kind, string Line, ExportWaySource Source, ExportWayTaken? Taken);
