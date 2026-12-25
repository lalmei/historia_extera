using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Prices, shortages, and coin that loses its worth.</summary>
public sealed record ExportMarkets
{
    internal static ExportMarkets? Of(WorldState world) => null;
}
