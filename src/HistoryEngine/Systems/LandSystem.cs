using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Fields tire and rest, woods are cut and grow back. Runs only with <see cref="WorldFeatures.Land"/>.</summary>
public sealed class LandSystem : ISystem
{
    public string Name => "land";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
    }
}
