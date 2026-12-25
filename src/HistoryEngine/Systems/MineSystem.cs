using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Seams run out, and new ones are found. Runs only with <see cref="WorldFeatures.Mines"/>.</summary>
public sealed class MineSystem : ISystem
{
    public string Name => "mines";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
    }
}
