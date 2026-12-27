using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>What <see cref="WorldFeatures.Refugees"/> remembers.</summary>
public sealed class RefugeeState
{
    /// <summary>Every town that was given up, in the order it happened.</summary>
    public List<Exodus> Exoduses { get; } = new();

    /// <summary>Everybody who took to the wild. <see cref="WildGroup.Number"/> is the place in the list.</summary>
    public List<WildGroup> Groups { get; } = new();
}

/// <summary>What the people of a dead town were leaving behind. Explicit values: part of the export format.</summary>
public enum FlightReason
{
    /// <summary>Nothing in particular. The town had been shrinking for years.</summary>
    Decline = 0,

    Hunger = 1,

    /// <summary>An army took the town, and they flee whoever sent it.</summary>
    Sack = 2,

    /// <summary>They had risen against their own crown.</summary>
    Revolt = 3,

    /// <summary>Their faith is not the one of their realm.</summary>
    Faith = 4,

    Plague = 5,

    Disaster = 6,
}

/// <summary>Where the people of one town went when it was given up.</summary>
/// <remarks>The four numbers always add up to <see cref="People"/>.</remarks>
public sealed class Exodus
{
    public Exodus(EntityId town, EntityId realm, int year, FlightReason reason, int people)
    {
        TownId = town;
        RealmId = realm;
        Year = year;
        Reason = reason;
        People = people;
    }

    public EntityId TownId { get; }

    /// <summary>The realm the town belonged to.</summary>
    public EntityId RealmId { get; }

    public int Year { get; }

    public FlightReason Reason { get; }

    /// <summary>How many were still there.</summary>
    public int People { get; }

    /// <summary>Those who reached a town of their own realm.</summary>
    public int Stayed { get; set; }

    /// <summary>Those who reached a town of another realm.</summary>
    public int Crossed { get; set; }

    /// <summary>Those who went where no realm is.</summary>
    public int Wild { get; set; }

    /// <summary>Those who died on the road.</summary>
    public int Died { get; set; }

    /// <summary>Whether a town of their own realm was near enough to walk to.</summary>
    public bool HadHome { get; set; }

    /// <summary>The towns that took people in, the one that took most first.</summary>
    public List<Arrival> Arrivals { get; } = new();

    /// <summary>The realms that turned them away.</summary>
    public List<EntityId> Refusals { get; } = new();
}

/// <summary>The people one town took in.</summary>
public readonly record struct Arrival(EntityId TownId, EntityId RealmId, int People);

/// <summary>People who left a dead town and live outside every realm.</summary>
/// <remarks>Only that they went, and where. What becomes of them is for whoever builds on it (#427).</remarks>
public sealed record WildGroup(int Number, EntityId TownId, int Year, EntityId RegionId, int X, int Z, int People);
