using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>The signs before a written ending. The signs themselves are in the chronicle.</summary>
/// <param name="From">The first year one could have been seen.</param>
/// <param name="Count">How many there were.</param>
public sealed record ExportOmens(int From, int Count)
{
    internal static ExportOmens? Of(WorldState world)
    {
        int count = world.Chronicle.Events.Count(entry => entry.Kind is EventKind.OmenSeen or EventKind.OmenRemembered);
        return count == 0
            ? null
            : new ExportOmens(
                Math.Max(world.StartYear, world.EndYear - Omens.YearsOf(world.Config.Features)), count);
    }
}
