using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What the wild takes back after everybody has gone.</summary>
public sealed record ExportReclaim
{
    internal static ExportReclaim? Of(WorldState world) => null;
}
