using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Some centuries are colder, wetter or drier than others. Runs only with <see cref="WorldFeatures.Climate"/>.</summary>
public sealed class ClimateSystem : ISystem
{
    public string Name => "climate";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
    }
}
