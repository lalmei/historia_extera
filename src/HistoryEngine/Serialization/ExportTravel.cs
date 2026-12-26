using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What <see cref="WorldFeatures.Travel"/> adds to a world file.</summary>
/// <param name="UnitsPerDay">World units walked in a day.</param>
/// <param name="Roads">Every road in use in the last year, by the id of its trade route.</param>
/// <param name="Unsaid">The realms an author wrote, of which nothing is made up: no toll, no inn. Absent with <c>free-peoples</c>.</param>
public sealed record ExportTravel(
    double UnitsPerDay, IReadOnlyList<RoadLeg> Roads, IReadOnlyList<RoadTown> Towns, IReadOnlyList<EntityId> Unsaid)
{
    internal static ExportTravel? Of(WorldState world)
    {
        (List<RoadLeg> roads, List<RoadTown> towns) = Wayfaring.Of(world);
        return new ExportTravel(
            world.Config.UnitsPerTravelDay, roads, towns,
            world.Civilizations.Where(realm => !Remedies.IsFree(world, realm.Id)).Select(realm => realm.Id).ToArray());
    }
}
