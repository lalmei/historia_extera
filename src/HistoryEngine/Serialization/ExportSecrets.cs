using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What <see cref="WorldFeatures.Secrets"/> adds to a world file.</summary>
public sealed record ExportSecrets
{
    internal static ExportSecrets? Of(WorldState world) => null;
}
