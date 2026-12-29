using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>The communities that live with their herds, and those that used to.</summary>
public sealed record ExportNomads(IReadOnlyList<ExportCamp> Camps)
{
    internal static ExportNomads? Of(WorldState world) =>
        world.Features.Nomads is not { } state
            ? null
            : new ExportNomads(state.Camps.Values.Select(camp => new ExportCamp(
                camp.TownId,
                camp.WinterId,
                camp.Kind,
                camp.Kind == CampKind.Coast ? null : camp.Beast,
                camp.StartYear,
                camp.Years.Select(one => new ExportHerdingYear(one.FromYear, one.Quarters)).ToList(),
                camp.IsMoving ? Math.Round(camp.Herd, 2) : null,
                camp.MarketId.IsNone ? null : camp.MarketId,
                camp.MarketSince,
                camp.SettledYear,
                camp.Reason,
                camp.Caravans.Count == 0 ? null : camp.Caravans.Select(one => new ExportCaravan(one.FromId, one.ToId, one.FromYear, one.ToYear)).ToList())).ToList());
}

/// <summary>One community.</summary>
/// <param name="TownId">Its winter place, a settlement.</param>
/// <param name="Beast">What it herds. Absent on the coast, where it keeps no herd.</param>
/// <param name="Years">Where it was in each quarter. An entry holds until the next one, or until the community settled down.</param>
/// <param name="Herd">The herd in the last year, against what its pastures carry in an ordinary one.</param>
/// <param name="MarketId">The town it comes to every year.</param>
public sealed record ExportCamp(
    EntityId TownId,
    EntityId WinterId,
    CampKind Kind,
    Beast? Beast,
    int FromYear,
    IReadOnlyList<ExportHerdingYear> Years,
    double? Herd,
    EntityId? MarketId,
    int? MarketSince,
    int? SettledYear,
    SettledFor? Reason,
    IReadOnlyList<ExportCaravan>? Caravans);

/// <summary>Goods carried between two towns every year. Without <paramref name="ToYear"/> it still goes.</summary>
public sealed record ExportCaravan(EntityId FromId, EntityId ToId, int FromYear, int? ToYear);

/// <param name="Quarters">The region where most of the people and the herds were in each quarter of the calendar.</param>
public sealed record ExportHerdingYear(int FromYear, IReadOnlyList<EntityId> Quarters);
