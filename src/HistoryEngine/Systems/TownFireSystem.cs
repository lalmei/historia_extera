using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Towns burn, sicken from their water and build again. Runs only with <see cref="WorldFeatures.TownFires"/>.</summary>
public sealed class TownFireSystem : ISystem
{
    public string Name => "fires";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
    }
}
