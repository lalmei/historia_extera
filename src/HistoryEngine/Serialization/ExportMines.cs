using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Seams run out, and new ones are found.</summary>
public sealed record ExportMines
{
    internal static ExportMines? Of(WorldState world) => null;
}
