using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Some centuries are colder, wetter or drier than others.</summary>
public sealed record ExportClimate
{
    internal static ExportClimate? Of(WorldState world) => null;
}
