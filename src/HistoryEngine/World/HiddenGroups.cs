using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>What a hidden group is. Explicit values: part of the export.</summary>
public enum HiddenGroupKind
{
    Brotherhood = 0,
    Smugglers = 1,

    /// <summary>People who pray to what their town forbids.</summary>
    Cult = 2,

    /// <summary>People near a throne who want another one, or another hand on it.</summary>
    Cabal = 3,
}

public enum HiddenGroupEnd
{
    None = 0,

    /// <summary>The last of them died or stopped coming, and nobody else ever knew.</summary>
    DiedOut = 1,

    /// <summary>Found out, and tried.</summary>
    Uncovered = 2,

    /// <summary>Their town was left, and they with it.</summary>
    Scattered = 3,
}

/// <summary>A name no two groups of a world share. The sign that goes with it is in the viewer's words, by the key.</summary>
/// <param name="Name">As the chronicle writes it, with its article.</param>
internal sealed record HiddenName(string Key, HiddenGroupKind Kind, string Name);

/// <summary>One thing a group did in the run.</summary>
/// <param name="Subject">The dead, the thing taken or the town, as the event has it.</param>
public sealed record HiddenAct(int Year, Events.EventKind Kind, EntityId Subject);

/// <summary>A group that acts. Only with <see cref="WorldFeatures.Plots"/>.</summary>
public sealed class HiddenGroup
{
    public HiddenGroup(HiddenGroupKind kind, string key, EntityId townId, EntityId realmId, int year)
    {
        Kind = kind;
        Key = key;
        TownId = townId;
        RealmId = realmId;
        Year = year;
        LastAct = year;
    }

    public HiddenGroupKind Kind { get; }

    /// <summary>Its row in <see cref="HiddenGroups.Names"/>.</summary>
    public string Key { get; }

    public EntityId TownId { get; }

    /// <summary>The realm its town belonged to when it began.</summary>
    public EntityId RealmId { get; }

    public int Year { get; }

    /// <summary>Everybody who was ever of it, and since when, the founder first.</summary>
    public DetMap<EntityId, int> Members { get; } = new();

    public List<HiddenAct> Acts { get; } = new();

    public int LastAct { get; set; }

    /// <summary>How much is whispered, from 0 to 1. What it does raises it, and quiet years lower it.</summary>
    public double Heat { get; set; }

    /// <summary>The year it was found out. The trial follows within a year.</summary>
    public int? UncoveredYear { get; set; }

    public int? EndedYear { get; set; }

    public HiddenGroupEnd End { get; set; }
}

/// <summary>What <see cref="WorldFeatures.Plots"/> remembers.</summary>
public sealed class PlotState
{
    public List<HiddenGroup> All { get; } = new();
}

/// <summary>What the acting groups and the inferred ones have in common.</summary>
internal static class HiddenGroups
{
    internal static readonly HiddenName[] Names =
    {
        new("WetRope", HiddenGroupKind.Brotherhood, "the Brothers of the Wet Rope"),
        new("NinthDoor", HiddenGroupKind.Brotherhood, "the Ninth Door"),
        new("SaltedHands", HiddenGroupKind.Brotherhood, "the Salted Hands"),
        new("LeftGlove", HiddenGroupKind.Brotherhood, "the Left Glove"),
        new("EmptyChair", HiddenGroupKind.Brotherhood, "the Guests of the Empty Chair"),
        new("Lanterns", HiddenGroupKind.Brotherhood, "the Shuttered Lanterns"),
        new("OwedBread", HiddenGroupKind.Brotherhood, "the Owed Bread"),
        new("FourNails", HiddenGroupKind.Brotherhood, "the Four Nails"),
        new("Threshers", HiddenGroupKind.Brotherhood, "the Night Threshers"),

        new("Tallow", HiddenGroupKind.Smugglers, "the Tallow Road"),
        new("DryFord", HiddenGroupKind.Smugglers, "the People of the Dry Ford"),
        new("Cuckoos", HiddenGroupKind.Smugglers, "the Cuckoos"),
        new("LongSpoons", HiddenGroupKind.Smugglers, "the Long Spoons"),
        new("BlindMule", HiddenGroupKind.Smugglers, "the Blind Mule"),
        new("SecondSupper", HiddenGroupKind.Smugglers, "the Second Supper"),
        new("HollowLoaf", HiddenGroupKind.Smugglers, "the Hollow Loaf"),
        new("EelPot", HiddenGroupKind.Smugglers, "the Eel Pot"),
        new("ShortTally", HiddenGroupKind.Smugglers, "the Short Tally"),

        new("LampBelow", HiddenGroupKind.Cult, "the Lamp Below"),
        new("NamelessDay", HiddenGroupKind.Cult, "the Nameless Day"),
        new("WellListeners", HiddenGroupKind.Cult, "the Listeners at the Well"),
        new("AshMothers", HiddenGroupKind.Cult, "the Ash Mothers"),
        new("Moth", HiddenGroupKind.Cult, "the House of the Moth"),
        new("SwallowedKey", HiddenGroupKind.Cult, "the Swallowed Key"),
        new("TurnedFaces", HiddenGroupKind.Cult, "the Turned Faces"),
        new("SleepersTable", HiddenGroupKind.Cult, "the Table of the Sleepers"),
        new("ThirdBell", HiddenGroupKind.Cult, "the Third Bell"),

        new("GreenWax", HiddenGroupKind.Cabal, "the Green Wax"),
        new("BackStairs", HiddenGroupKind.Cabal, "the Back Stairs"),
        new("TableForSix", HiddenGroupKind.Cabal, "the Table for Six"),
        new("FoldedLetter", HiddenGroupKind.Cabal, "the Folded Letter"),
        new("ColdKitchen", HiddenGroupKind.Cabal, "the Cold Kitchen"),
        new("HoodedBird", HiddenGroupKind.Cabal, "the Hooded Bird"),
        new("SilverThimble", HiddenGroupKind.Cabal, "the Silver Thimble"),
        new("BlueCurtain", HiddenGroupKind.Cabal, "the Blue Curtain"),
        new("GoodCousins", HiddenGroupKind.Cabal, "the Good Cousins"),
    };

    internal static string NameOf(string key) => Array.Find(Names, one => one.Key == key)!.Name;

    /// <summary>A name of that kind nobody in this world has had, or null when all are taken.</summary>
    internal static HiddenName? Fresh(HiddenGroupKind kind, ICollection<string> taken, IRng rng)
    {
        var free = new List<HiddenName>();
        foreach (HiddenName name in Names)
        {
            if (name.Kind == kind && !taken.Contains(name.Key)) free.Add(name);
        }

        return free.Count == 0 ? null : free[rng.NextInt(free.Count)];
    }

    // -----------------------------------------------------------------------
    // What an author wrote
    // -----------------------------------------------------------------------

    /// <summary>Whether nothing may be made up about this town: an author wrote its people, and did not say otherwise.</summary>
    internal static bool OffLimits(WorldState world, Settlement town) =>
        !world.Config.Features.HasFlag(WorldFeatures.FreePeoples) && Folklore.Written(world, town);

    /// <summary>The same for a person, a realm, a town or a thing. A world without authored peoples has none.</summary>
    internal static bool OffLimits(WorldState world, EntityId id) =>
        !id.IsNone && !world.Config.Features.HasFlag(WorldFeatures.FreePeoples) && Folklore.Written(world, id);
}
