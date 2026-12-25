using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Forbidden teachings inside a faith, and what is done about them. Runs only with <see cref="WorldFeatures.Heresies"/>.</summary>
public sealed class HeresySystem : ISystem
{
    public string Name => "heresies";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
    }
}
