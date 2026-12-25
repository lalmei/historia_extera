using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Techniques are found, taught and lost. Runs only with <see cref="WorldFeatures.Learning"/>.</summary>
public sealed class LearningSystem : ISystem
{
    public string Name => "learning";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
    }
}
