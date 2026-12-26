using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What <see cref="WorldFeatures.Travel"/> adds to a world file.</summary>
public sealed record ExportTravel
{
    internal static ExportTravel? Of(WorldState world) => null;
}
