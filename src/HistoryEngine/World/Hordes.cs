using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>Why a horde broke up. Explicit values: part of the export format.</summary>
public enum HordeEnd
{
    /// <summary>Nobody followed the next chief.</summary>
    Death = 0,

    /// <summary>It had been beaten off too often.</summary>
    Beaten = 1,

    /// <summary>Its communities settled down, died out or went under a realm at war with the others.</summary>
    Scattered = 2,
}

public sealed record HordeChief(string Name, int FromYear)
{
    public int? ToYear { get; internal set; }
}

/// <param name="Dead">How many townspeople died.</param>
public sealed record HordeStrike(int Year, EntityId TownId, bool Won, int Dead);

/// <summary>A realm that pays, from <paramref name="FromYear"/> until <see cref="Through"/> at the latest.</summary>
public sealed record HordeTribute(EntityId RealmId, int FromYear)
{
    public int Through { get; internal set; }
}

/// <summary>Communities of herders that one chief leads.</summary>
public sealed class Horde
{
    public Horde(EntityId homeId, int fromYear)
    {
        HomeId = homeId;
        FromYear = fromYear;
    }

    /// <summary>The home ground of its first chief.</summary>
    public EntityId HomeId { get; }

    public int FromYear { get; }

    public int? ToYear { get; internal set; }

    public HordeEnd? End { get; internal set; }

    /// <summary>Everybody who joined it, in the order of their settlements.</summary>
    public List<EntityId> Members { get; } = new();

    public List<HordeChief> Chiefs { get; } = new();

    public List<HordeStrike> Strikes { get; } = new();

    public List<HordeTribute> Tributes { get; } = new();

    /// <summary>Defeats since the last success.</summary>
    internal int Beaten { get; set; }

    public bool Rides => ToYear is null;
}

/// <summary>What <see cref="WorldFeatures.Hordes"/> remembers.</summary>
public sealed class HordeState
{
    /// <summary>What is left of a town's living in the years after a horde took what it had, and while its realm pays one.</summary>
    private const double Plundered = 0.88, Paying = 0.95;

    private const int PlunderYears = 3;

    /// <summary>Oldest first.</summary>
    public List<Horde> All { get; } = new();

    /// <summary>The last year this state was looked at.</summary>
    internal int Year { get; set; }

    internal DetMap<EntityId, int> PlunderedIn { get; } = new();

    public Horde? Riding(EntityId townId) => All.Find(one => one.Rides && one.Members.Contains(townId));

    internal bool Pays(EntityId realm, Horde horde) => horde.Tributes.Exists(one => one.RealmId == realm && one.Through >= Year);

    /// <summary>How much of its people a town can feed, after a horde came or while its realm pays one.</summary>
    internal double Purse(Settlement town)
    {
        if (PlunderedIn.TryGetValue(town.Id, out int year) && Year - year < PlunderYears) return Plundered;
        foreach (Horde horde in All)
        {
            if (!horde.Rides) continue;
            if (Pays(town.CivilizationId, horde)) return Paying;

            // What is taken is shared out.
            if (horde.Members.Contains(town.Id) && horde.Tributes.Exists(one => one.Through >= Year)) return 1.15;
        }

        return 1.0;
    }
}
