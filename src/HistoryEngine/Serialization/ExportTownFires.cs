using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Towns burn, sicken from their water and build again.</summary>
public sealed record ExportTownFires(IReadOnlyList<ExportTownFabric> Towns, IReadOnlyList<ExportTownCalamity> Calamities)
{
    internal static ExportTownFires? Of(WorldState world) =>
        world.Features.TownFires is not { } state
            ? null
            : new ExportTownFires(
                state.Towns
                    .Select(town => new ExportTownFabric(
                        town.Key, Math.Round(town.Value.Stone, 2), town.Value.CleanWaterSince))
                    .ToArray(),
                state.Calamities
                    .Select(one => new ExportTownCalamity(
                        one.SettlementId, one.Year, one.Kind, Math.Round(one.Share, 3), one.Lost,
                        one.AnsweredYear, one.InStone ? true : null))
                    .ToArray());
}

/// <param name="Stone">Share of its houses that are of stone, brick or earth, in the last year.</param>
/// <param name="CleanWaterSince">When clean water was brought in. Absent where it never was.</param>
public sealed record ExportTownFabric(EntityId SettlementId, double Stone, int? CleanWaterSince);

/// <param name="Share">Of its houses burnt, or of its people the water killed.</param>
/// <param name="AnsweredYear">When it was built again, or clean water came. Absent when neither happened.</param>
/// <param name="InStone">Present and true when what burnt was built again in stone.</param>
public sealed record ExportTownCalamity(
    EntityId SettlementId, int Year, TownCalamityKind Kind, double Share, int Lost, int? AnsweredYear, bool? InStone);
