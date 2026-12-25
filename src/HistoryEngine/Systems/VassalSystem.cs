using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Realms under other realms, and companies that fight for pay. Runs only with <see cref="WorldFeatures.Vassals"/>.</summary>
public sealed class VassalSystem : ISystem
{
    public string Name => "vassals";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
    }
}
