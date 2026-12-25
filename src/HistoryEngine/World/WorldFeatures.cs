using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>What a world may have beyond the history every world gets. None of it is on by default.</summary>
/// <remarks>
/// <para>Each is off unless asked for, and a world without it stays byte for byte what it was: no system
/// runs, no state is kept, nothing enters <see cref="WorldConfig.ConfigHash"/> or the export.</para>
/// <para><see cref="Omens"/>, <see cref="Ruins"/>, <see cref="Reclaim"/>, <see cref="Rumours"/> and <see cref="Legends"/> only read
/// the history. The others change it.</para>
/// </remarks>
[Flags]
public enum WorldFeatures
{
    None = 0,

    /// <summary>Fields tire and rest, woods are cut and grow back.</summary>
    Land = 1 << 0,

    /// <summary>Seams run out, and new ones are found.</summary>
    Mines = 1 << 1,

    /// <summary>Some centuries are colder, wetter or drier than others.</summary>
    Climate = 1 << 2,

    /// <summary>Herds, fisheries and the sickness of beasts.</summary>
    Herds = 1 << 3,

    /// <summary>Prices, shortages, and coin that loses its worth.</summary>
    Markets = 1 << 4,

    /// <summary>Realms under other realms, and companies that fight for pay.</summary>
    Vassals = 1 << 5,

    /// <summary>Techniques are found, taught and lost.</summary>
    Learning = 1 << 6,

    /// <summary>Forbidden teachings inside a faith, and what is done about them.</summary>
    Heresies = 1 << 7,

    /// <summary>Towns burn, sicken from their water and build again.</summary>
    TownFires = 1 << 8,

    /// <summary>Signs in the last years before an ending somebody wrote.</summary>
    Omens = 1 << 9,

    /// <summary>What each ruin was, how it ended and what is left of it.</summary>
    Ruins = 1 << 10,

    /// <summary>What the wild takes back after everybody has gone.</summary>
    Reclaim = 1 << 11,

    /// <summary>How each people tells an event, and how the telling strays.</summary>
    Rumours = 1 << 12,

    /// <summary>The signs of <see cref="Omens"/> begin a hundred years before the ending, not thirty.</summary>
    OldOmens = 1 << 13,

    /// <summary>What is still told of the dead, the ruins and the lost, and how it changes from town to town.</summary>
    Legends = 1 << 14,

    /// <summary>The <see cref="Legends"/> may also be about the people, the towns and the things an author wrote.</summary>
    FreeLegends = 1 << 15,
}

/// <summary>The names the command line and the export use, and the event kinds that belong to each feature.</summary>
public static class FeatureNames
{
    private readonly record struct Row(WorldFeatures Feature, string Name, int FirstKind, int LastKind);

    /// <summary>In the order of the flags. The kinds are blocks of <see cref="EventKind"/>.</summary>
    private static readonly Row[] Rows =
    {
        new(WorldFeatures.Land, "land", 740, 749),
        new(WorldFeatures.Mines, "mines", 750, 759),
        new(WorldFeatures.Climate, "climate", 760, 769),
        new(WorldFeatures.Herds, "herds", 770, 779),
        new(WorldFeatures.Markets, "markets", 780, 789),
        new(WorldFeatures.Vassals, "vassals", 790, 809),
        new(WorldFeatures.Learning, "learning", 810, 819),
        new(WorldFeatures.Heresies, "heresies", 820, 829),
        new(WorldFeatures.TownFires, "fires", 830, 839),
        new(WorldFeatures.Omens, "omens", 840, 849),
        new(WorldFeatures.Ruins, "ruins", 850, 859),
        new(WorldFeatures.Reclaim, "reclaim", 860, 869),
        new(WorldFeatures.Rumours, "rumours", 870, 879),
        new(WorldFeatures.OldOmens, "old-omens", 0, -1),
        new(WorldFeatures.Legends, "legends", 0, -1),
        new(WorldFeatures.FreeLegends, "free-legends", 0, -1),
    };

    /// <summary>Those that read the history and never change it.</summary>
    public const WorldFeatures ReadOnly =
        WorldFeatures.Omens | WorldFeatures.OldOmens | WorldFeatures.Ruins | WorldFeatures.Reclaim | WorldFeatures.Rumours
        | WorldFeatures.Legends | WorldFeatures.FreeLegends;

    /// <summary>Every name, in order.</summary>
    public static IReadOnlyList<string> All { get; } = Rows.Select(row => row.Name).ToArray();

    /// <summary>The names of the features that are on, in order.</summary>
    public static IReadOnlyList<string> Of(WorldFeatures features) =>
        Rows.Where(row => features.HasFlag(row.Feature)).Select(row => row.Name).ToArray();

    /// <summary>Reads "land,mines", or "all", which is every feature but the leave to retell what an author wrote.</summary>
    /// <exception cref="FormatException">A name is not one of <see cref="All"/>.</exception>
    public static WorldFeatures Parse(string names)
    {
        var features = WorldFeatures.None;
        foreach (string name in names.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            if (name == "all")
            {
                foreach (Row row in Rows) features |= row.Feature;
                features &= ~WorldFeatures.FreeLegends;
                continue;
            }

            Row found = Array.Find(Rows, row => row.Name == name);
            if (found.Feature == WorldFeatures.None)
            {
                throw new FormatException($"there is no feature called '{name}'; choose from {string.Join(", ", All)}, or all");
            }

            features |= found.Feature;
        }

        // How far back the signs go says nothing without the signs, and the same goes for the legends.
        if (features.HasFlag(WorldFeatures.OldOmens)) features |= WorldFeatures.Omens;
        return features.HasFlag(WorldFeatures.FreeLegends) ? features | WorldFeatures.Legends : features;
    }

    /// <summary>The feature an event kind belongs to, or none for the history every world gets.</summary>
    public static WorldFeatures Owner(EventKind kind) =>
        Array.Find(Rows, row => (int)kind >= row.FirstKind && (int)kind <= row.LastKind).Feature;
}
