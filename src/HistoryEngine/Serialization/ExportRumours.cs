using HistoryEngine.Core;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>How each people tells an event, and how the telling strays.</summary>
public sealed record ExportRumours(IReadOnlyList<ExportRumour> All)
{
    internal static ExportRumours? Of(WorldState world) =>
        new(Rumours.Of(world)
            .Select(one => new ExportRumour(
                one.About,
                one.Kind,
                one.TellerId,
                one.HeardYear,
                one.Object.IsNone ? null : one.Object,
                one.Location.IsNone ? null : one.Location,
                one.Extra,
                one.Data?.ToDictionary(pair => pair.Key, pair => pair.Value)))
            .ToArray());
}

/// <summary>One telling. It reads like an event whose subject is the realm that tells it, and has a template of its own.</summary>
/// <param name="About">The id of the event it is about.</param>
/// <param name="Year">When the news came there.</param>
public sealed record ExportRumour(
    int About,
    EventKind Kind,
    EntityId Subject,
    int Year,
    EntityId? Object,
    EntityId? Location,
    IReadOnlyList<EntityId>? Extra,
    IReadOnlyDictionary<string, string>? Data);
