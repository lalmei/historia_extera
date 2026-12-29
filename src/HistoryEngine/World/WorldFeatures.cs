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
public enum WorldFeatures : long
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

    /// <summary>Hidden groups, what is kept from others, the clues that lead to it, and what the last year leaves open.</summary>
    Secrets = 1 << 16,

    /// <summary>The hidden groups of <see cref="Secrets"/> act: they strike, steal and smuggle.</summary>
    Plots = 1 << 17,

    /// <summary>Laws, feasts, customs and sayings that grew from what happened.</summary>
    Customs = 1 << 18,

    /// <summary>The beasts, plants and remedies of each country, and how people eat, dress and build there.</summary>
    Nature = 1 << 19,

    /// <summary>How long the roads take, what is met on them, and where to sleep.</summary>
    Travel = 1 << 20,

    /// <summary>Letters, treaties, trials, notices and travel notes, each from where its author stood.</summary>
    Papers = 1 << 21,

    /// <summary>Secrets, customs, sayings and papers may also be made up for the peoples an author wrote.</summary>
    FreePeoples = 1 << 22,

    /// <summary>The people of a dead town choose where to go: their realm, another one, or the wild.</summary>
    Refugees = 1 << 23,


    /// <summary>Those the early centuries follow learn, leave and join together as tribes.</summary>
    FirstPeoples = 1 << 24,

    /// <summary>The <see cref="FirstPeoples"/> trade with towns, marry into them and teach them.</summary>
    Contact = 1 << 25,

    /// <summary>The tribes of the <see cref="FirstPeoples"/> raid towns, and the realms answer.</summary>
    Raids = 1 << 26,

    /// <summary>A person's name on a road, a wall or a seam, and the turning points of ordinary work.</summary>
    WorkingLives = 1 << 27,

    /// <summary>People the chronicle follows may be miners, fishers, farmers and shepherds.</summary>
    CommonTrades = 1 << 28,

    /// <summary>Armies and settlers wait for the seasons a place really has, the rains among them.</summary>
    LocalSeasons = 1 << 29,

    /// <summary>Peoples of the steppe, the desert and the ice move with the seasons.</summary>
    Nomads = 1 << 30,

    /// <summary>Harvests fail for a reason, hunger comes before the next one, and winters kill.</summary>
    HardSeasons = 1L << 31,

    /// <summary>Food and goods travel the roads, and what one town receives another has sent.</summary>
    MovedGoods = 1L << 32,

    /// <summary>People are born, die and move from one town to another, and towns grow no faster than that allows.</summary>
    BirthsAndDeaths = 1L << 33,

    /// <summary>Now and then a chief unites the herders of <see cref="Nomads"/>, and they plunder towns or are paid to stay away.</summary>
    Hordes = 1L << 34,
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
        new(WorldFeatures.Secrets, "secrets", 0, -1),
        new(WorldFeatures.Plots, "plots", 880, 899),
        new(WorldFeatures.Customs, "customs", 0, -1),
        new(WorldFeatures.Nature, "nature", 0, -1),
        new(WorldFeatures.Travel, "travel", 0, -1),
        new(WorldFeatures.Papers, "papers", 0, -1),
        new(WorldFeatures.FreePeoples, "free-peoples", 0, -1),
        new(WorldFeatures.Refugees, "refugees", 900, 909),
        new(WorldFeatures.FirstPeoples, "first-peoples", 910, 919),
        new(WorldFeatures.Contact, "contact", 920, 929),
        new(WorldFeatures.Raids, "raids", 930, 939),
        new(WorldFeatures.WorkingLives, "working-lives", 940, 959),
        new(WorldFeatures.CommonTrades, "common-trades", 0, -1),
        new(WorldFeatures.LocalSeasons, "local-seasons", 0, -1),
        new(WorldFeatures.Nomads, "nomads", 960, 969),
        new(WorldFeatures.HardSeasons, "hard-seasons", 970, 979),
        new(WorldFeatures.MovedGoods, "moved-goods", 980, 989),
        new(WorldFeatures.BirthsAndDeaths, "births-and-deaths", 990, 999),
        new(WorldFeatures.Hordes, "hordes", 1000, 1009),
    };

    /// <summary>Those that read the history and never change it.</summary>
    public const WorldFeatures ReadOnly =
        WorldFeatures.Omens | WorldFeatures.OldOmens | WorldFeatures.Ruins | WorldFeatures.Reclaim | WorldFeatures.Rumours
        | WorldFeatures.Legends | WorldFeatures.FreeLegends | WorldFeatures.Secrets | WorldFeatures.Customs | WorldFeatures.Nature
        | WorldFeatures.Travel | WorldFeatures.Papers | WorldFeatures.FreePeoples | WorldFeatures.FirstPeoples;

    /// <summary>Every name, in order.</summary>
    public static IReadOnlyList<string> All { get; } = Rows.Select(row => row.Name).ToArray();

    /// <summary>The names of the features that are on, in order.</summary>
    public static IReadOnlyList<string> Of(WorldFeatures features) =>
        Rows.Where(row => features.HasFlag(row.Feature)).Select(row => row.Name).ToArray();

    /// <summary>Reads "land,mines", or "all", which is every feature but the two that make things up about an author's own peoples.</summary>
    /// <exception cref="FormatException">A name is not one of <see cref="All"/>.</exception>
    public static WorldFeatures Parse(string names)
    {
        var features = WorldFeatures.None;
        foreach (string name in names.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            if (name == "all")
            {
                foreach (Row row in Rows) features |= row.Feature;
                features &= ~(WorldFeatures.FreeLegends | WorldFeatures.FreePeoples);
                continue;
            }

            Row found = Array.Find(Rows, row => row.Name == name);
            if (found.Feature == WorldFeatures.None)
            {
                throw new FormatException($"there is no feature called '{name}'; choose from {string.Join(", ", All)}, or all");
            }

            features |= found.Feature;
        }

        // How far back the signs go says nothing without the signs, and the same goes for the legends and the hidden groups.
        if (features.HasFlag(WorldFeatures.OldOmens)) features |= WorldFeatures.Omens;
        if (features.HasFlag(WorldFeatures.Plots)) features |= WorldFeatures.Secrets;
        if (features.HasFlag(WorldFeatures.Contact) || features.HasFlag(WorldFeatures.Raids)) features |= WorldFeatures.FirstPeoples;
        if (features.HasFlag(WorldFeatures.Hordes)) features |= WorldFeatures.Nomads;
        return features.HasFlag(WorldFeatures.FreeLegends) ? features | WorldFeatures.Legends : features;
    }

    /// <summary>The feature an event kind belongs to, or none for the history every world gets.</summary>
    public static WorldFeatures Owner(EventKind kind) =>
        Array.Find(Rows, row => (int)kind >= row.FirstKind && (int)kind <= row.LastKind).Feature;
}
