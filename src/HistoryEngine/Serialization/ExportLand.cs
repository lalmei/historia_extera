using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Fields tire and rest, woods are cut and grow back.</summary>
public sealed record ExportLand
{
    internal static ExportLand? Of(WorldState world) => null;
}
