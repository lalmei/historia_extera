using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What <see cref="WorldFeatures.Customs"/> adds to a world file.</summary>
public sealed record ExportCustoms
{
    internal static ExportCustoms? Of(WorldState world) => null;
}
