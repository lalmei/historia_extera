using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Births, deaths and moves, in a world made with <see cref="WorldFeatures.BirthsAndDeaths"/>.</summary>
public sealed record ExportDemography(IReadOnlyList<ExportTownPeople> Towns)
{
    internal static ExportDemography? Of(WorldState world)
    {
        if (world.Features.Demography is not { } state) return null;
        return new ExportDemography(state.Towns.Keys.Select(id =>
        {
            TownPeople one = state.Towns[id];
            return new ExportTownPeople(
                id, world.Settlements[id].IsActive ? one.Ages.Select(share => Math.Round(share, 3)).ToList() : null, one.Came, one.Born,
                state.RowsOf(world.Settlements[id]).Select(row => (IReadOnlyList<int>)new[] { row.Year, row.Births, row.Deaths, row.Arrivals, row.Departures, row.Other }).ToList());
        }).ToList());
    }
}

/// <summary>One town.</summary>
/// <param name="Ages">Shares under 1, from 1 to 14, from 15 to 59, and of 60 or more. Absent once it is abandoned.</param>
/// <param name="Came">Everybody who came since it was founded.</param>
/// <param name="Born">Everybody born there.</param>
/// <param name="Rows">One for every ten years: its first year, births, deaths, arrivals, departures, and what everything else did, which can be a gain or a
/// loss. The last five add up to the change over those years,
/// and all of them to its people.</param>
public sealed record ExportTownPeople(
    EntityId TownId, IReadOnlyList<double>? Ages, int Came, int Born, IReadOnlyList<IReadOnlyList<int>> Rows);
