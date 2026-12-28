using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Food and goods on the roads, in a world made with <see cref="WorldFeatures.MovedGoods"/>. In people: what that many use in a year.</summary>
/// <param name="Stores">Stores sent to starving towns. Absent when there were none.</param>
public sealed record ExportSupply(
    IReadOnlyList<ExportTownSupply> Towns, IReadOnlyList<ExportShipment> Moved, IReadOnlyList<ExportSupplyYear> Years, ExportStoresSent? Stores)
{
    /// <summary>Years between two rows of <see cref="Years"/>. The last year is always there.</summary>
    private const int Step = 10;

    internal static ExportSupply? Of(WorldState world)
    {
        if (world.Features.Supply is not { } state) return null;
        return new ExportSupply(
            state.Towns.Keys.Where(id => world.Settlements[id].IsActive || state.Towns[id].FedByRoads is not null).Select(id =>
            {
                TownSupply one = state.Towns[id];
                bool lives = world.Settlements[id].IsActive;
                return new ExportTownSupply(
                    id, lives ? Whole(one.Made) : null, lives ? Whole(one.Need) : null,
                    lives && one.Effort > 0.0 ? Math.Round(one.Effort, 2) : null, one.FedByRoads);
            }).ToList(),
            state.Last.Where(one => one.Sent >= 1.0).Select(one => new ExportShipment(
                one.FromId, one.ToId, one.Good, (int)Math.Round(one.Sent), (int)Math.Round(one.Arrived), one.Levied ? true : null)).ToList(),
            state.Years.Where((one, i) => one.Year % Step == 0 || i == state.Years.Count - 1).Select(one => new ExportSupplyYear(
                one.Year, (int)Math.Round(one.Made), (int)Math.Round(one.Sent), (int)Math.Round(one.Arrived), (int)Math.Round(one.Levied))).ToList(),
            state.Relieved == 0 ? null
                : new ExportStoresSent(state.Relieved, (int)Math.Round(state.StoresSent), (int)Math.Round(state.StoresArrived)));
    }

    private static IReadOnlyList<int> Whole(double[] amounts) => amounts.Select(one => (int)Math.Round(one)).ToList();
}

/// <summary>One town in the last year.</summary>
/// <param name="Made">Grain, metal, cloth, salt and timber, in this order. Absent once it is abandoned, as is Need.</param>
/// <param name="Effort">What it tills beyond the ordinary for hungry towns, as a share.</param>
/// <param name="FedByRoads">The year it came to eat more from the roads than from its own country.</param>
public sealed record ExportTownSupply(
    EntityId TownId, IReadOnlyList<int>? Made, IReadOnlyList<int>? Need, double? Effort, int? FedByRoads);

/// <summary>One good from one town to another in the last year.</summary>
/// <param name="Levied">True when the realm took it for its seat.</param>
public sealed record ExportShipment(EntityId FromId, EntityId ToId, Good Good, int Sent, int Arrived, bool? Levied);

/// <summary>The food of the whole world in one year.</summary>
public sealed record ExportSupplyYear(int Year, int Made, int Sent, int Arrived, int Levied);

public sealed record ExportStoresSent(int Times, int Sent, int Arrived);
