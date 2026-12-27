using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Where people went when their town was given up.</summary>
public sealed record ExportRefugees(IReadOnlyList<ExportExodus> Towns, IReadOnlyList<ExportWildGroup> Groups)
{
    internal static ExportRefugees? Of(WorldState world)
    {
        if (world.Features.Refugees is not { } state) return null;

        return new ExportRefugees(
            state.Exoduses.Select(one => new ExportExodus(
                one.TownId,
                one.RealmId,
                one.Year,
                one.Reason,
                one.People,
                one.Stayed,
                one.Crossed,
                one.Wild,
                one.Died,
                one.HadHome,
                one.Arrivals.Select(arrival => new ExportArrival(arrival.TownId, arrival.RealmId, arrival.People)).ToList(),
                one.Refusals)).ToList(),
            state.Groups.Select(group => new ExportWildGroup(
                group.Number, group.TownId, group.Year, group.RegionId, group.X, group.Z, group.People)).ToList());
    }
}

/// <summary>One town given up.</summary>
/// <param name="People">
/// Those still there. Always the sum of <paramref name="Stayed"/>, <paramref name="Crossed"/>, <paramref name="Wild"/>
/// and <paramref name="Died"/>.
/// </param>
/// <param name="HadHome">Whether a town of their own realm was within reach.</param>
/// <param name="Refusals">The realms that turned them away.</param>
public sealed record ExportExodus(
    EntityId TownId,
    EntityId RealmId,
    int Year,
    FlightReason Reason,
    int People,
    int Stayed,
    int Crossed,
    int Wild,
    int Died,
    bool HadHome,
    IReadOnlyList<ExportArrival> Arrivals,
    IReadOnlyList<EntityId> Refusals);

/// <summary>The people one town took in, and the realm it belonged to that year.</summary>
public sealed record ExportArrival(EntityId TownId, EntityId RealmId, int People);

/// <summary>People who went where no realm is.</summary>
public sealed record ExportWildGroup(int Number, EntityId TownId, int Year, EntityId RegionId, int X, int Z, int People);
