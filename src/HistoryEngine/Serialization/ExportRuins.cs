using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What each ruin was, how it ended and what is left of it.</summary>
public sealed record ExportRuins
{
    internal static ExportRuins? Of(WorldState world) => null;
}
