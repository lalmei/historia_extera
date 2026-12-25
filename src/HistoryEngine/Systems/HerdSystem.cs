using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Herds, fisheries and the sickness of beasts. Runs only with <see cref="WorldFeatures.Herds"/>.</summary>
public sealed class HerdSystem : ISystem
{
    public string Name => "herds";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
    }
}
