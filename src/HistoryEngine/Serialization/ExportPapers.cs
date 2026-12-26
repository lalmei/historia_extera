using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What <see cref="WorldFeatures.Papers"/> adds to a world file.</summary>
public sealed record ExportPapers
{
    internal static ExportPapers? Of(WorldState world) => null;
}
