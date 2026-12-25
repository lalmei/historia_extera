using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Towns burn, sicken from their water and build again.</summary>
public sealed record ExportTownFires
{
    internal static ExportTownFires? Of(WorldState world) => null;
}
