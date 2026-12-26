using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What <see cref="WorldFeatures.Nature"/> adds to a world file.</summary>
public sealed record ExportNature
{
    internal static ExportNature? Of(WorldState world) => null;
}
