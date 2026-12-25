using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Prices, shortages, and coin that loses its worth. Runs only with <see cref="WorldFeatures.Markets"/>.</summary>
public sealed class MarketSystem : ISystem
{
    public string Name => "markets";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
    }
}
