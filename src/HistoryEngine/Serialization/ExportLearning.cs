using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Techniques are found, taught and lost.</summary>
public sealed record ExportLearning
{
    internal static ExportLearning? Of(WorldState world) => null;
}
