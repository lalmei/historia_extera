using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>The hordes, oldest first, in a world made with <see cref="WorldFeatures.Hordes"/>.</summary>
public sealed record ExportHordes(IReadOnlyList<ExportHorde> All)
{
    internal static ExportHordes? Of(WorldState world) =>
        world.Features.Hordes is not { } state
            ? null
            : new ExportHordes(state.All.Select(one => new ExportHorde(
                one.HomeId, one.FromYear, one.ToYear, one.End, one.Members,
                one.Chiefs.Select(chief => new ExportHordeChief(chief.Name, chief.FromYear, chief.ToYear)).ToList(),
                one.Strikes.Select(strike => new ExportHordeStrike(strike.Year, strike.TownId, strike.Won, strike.Dead)).ToList(),
                one.Tributes.Select(paid => new ExportHordeTribute(paid.RealmId, paid.FromYear, Math.Min(paid.Through, state.Year))).ToList())).ToList());
}

/// <param name="HomeId">The home ground of its first chief.</param>
/// <param name="ToYear">Absent, as is <paramref name="End"/>, while it still rides.</param>
public sealed record ExportHorde(
    EntityId HomeId, int FromYear, int? ToYear, HordeEnd? End, IReadOnlyList<EntityId> MemberIds, IReadOnlyList<ExportHordeChief> Chiefs,
    IReadOnlyList<ExportHordeStrike> Strikes, IReadOnlyList<ExportHordeTribute> Tributes);

public sealed record ExportHordeChief(string Name, int FromYear, int? ToYear);

public sealed record ExportHordeStrike(int Year, EntityId TownId, bool Won, int Dead);

public sealed record ExportHordeTribute(EntityId RealmId, int FromYear, int ToYear);
