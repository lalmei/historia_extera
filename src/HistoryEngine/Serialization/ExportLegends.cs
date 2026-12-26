using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What is still told long after somebody saw it.</summary>
public sealed record ExportLegends(IReadOnlyList<ExportLegend> All)
{
    internal static ExportLegends? Of(WorldState world) => new(Folklore.Of(world).Select(one => new ExportLegend(
        one.Kind,
        one.Fact,
        one.SubjectId,
        one.PlaceId,
        Known(one.WhoId),
        one.AboutYear,
        one.Beast,
        one.Events,
        one.Tellings.Select(told => new ExportTelling(
            told.TellerId, told.Year, told.Reason, told.Marvel, told.Custom, Known(told.FoeId), told.Said == 0 ? null : told.Said,
            Known(told.BookId))).ToArray())).ToArray());

    private static EntityId? Known(EntityId id) => id.IsNone ? null : id;
}

/// <summary>One legend. Its sentences are named here and written in the viewer's language files.</summary>
/// <param name="Fact">With the kind, the first sentence.</param>
/// <param name="EventIds">What the chronicle says of it.</param>
public sealed record ExportLegend(
    FolktaleKind Kind, string Fact, EntityId SubjectId, EntityId PlaceId, EntityId? WhoId, int AboutYear, string? Beast,
    IReadOnlyList<int> EventIds, IReadOnlyList<ExportTelling> Tellings);

/// <summary>The legend as one town tells it, the first to do so first.</summary>
public sealed record ExportTelling(
    EntityId TellerId, int Year, string Reason, string Marvel, string Custom, EntityId? FoeId, int? Said, EntityId? BookId);
