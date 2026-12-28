using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Stores, hunger and hard winters, in a world made with <see cref="WorldFeatures.HardSeasons"/>.</summary>
public sealed record ExportHardSeasons(
    IReadOnlyList<ExportTownStores> Towns, IReadOnlyList<ExportRealmStores> Realms, IReadOnlyList<ExportBadSeason> Bad)
{
    internal static ExportHardSeasons? Of(WorldState world)
    {
        if (world.Features.HardSeasons is not { } state) return null;
        return new ExportHardSeasons(
            state.Towns.Keys.Select(id =>
            {
                TownStores one = state.Towns[id];
                SeasonPlace place = world.SeasonPlaceOf(world.Regions[world.Settlements[id].RegionId]);
                bool lives = world.Settlements[id].IsActive;
                return new ExportTownStores(
                    id, place.Harvest, place.Hungry, place.Winter, lives ? Math.Round(one.Filled, 2) : null,
                    lives ? Math.Round(state.Room(world.Settlements[id]), 2) : null,
                    Some(one.HungerDead), Some(one.WinterDead), Some(one.Saved));
            }).ToList(),
            state.Realms.Keys.Select(id =>
            {
                RealmStores one = state.Realms[id];
                return new ExportRealmStores(id, Math.Round(one.Readiness, 2), one.HardYears, one.Reached.Count == 0 ? null : one.Reached);
            }).ToList(),
            state.Bad.Select(one => new ExportBadSeason(one.Year, one.RealmId, one.Cause, one.Towns, one.Dead)).ToList());
    }

    private static int? Some(int count) => count == 0 ? null : count;
}

/// <summary>One settlement.</summary>
/// <param name="Harvest">The quarter of the year, from 0, when the crops are brought in.</param>
/// <param name="Hungry">The quarter when the stores are lowest.</param>
/// <param name="Winter">The coldest quarter. Absent where no winter kills.</param>
/// <param name="Stores">Food put by at the end, in shares of a year's need. Absent once it is abandoned.</param>
/// <param name="Room">The most it could put by.</param>
/// <param name="Saved">People failed harvests would have cost it without the stores.</param>
public sealed record ExportTownStores(
    EntityId TownId, int Harvest, int Hungry, int? Winter, double? Stores, double? Room, int? HungerDead, int? WinterDead, int? Saved);

/// <summary>One realm.</summary>
/// <param name="Readiness">What it has learned about getting through a year, from 0 to 1.</param>
/// <param name="HardYears">Years in which hunger or cold killed among its people.</param>
/// <param name="Reached">The years it came to keep larger stores, then to be ready for hard winters.</param>
public sealed record ExportRealmStores(EntityId RealmId, double Readiness, int HardYears, IReadOnlyList<int>? Reached);

/// <summary>A hungry quarter or a hard winter of one realm.</summary>
/// <param name="Cause">What spoiled the harvest of its largest hungry town. Absent for a winter.</param>
public sealed record ExportBadSeason(int Year, EntityId RealmId, Spoiler? Cause, int Towns, int Dead);
