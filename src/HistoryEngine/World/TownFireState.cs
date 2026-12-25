using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>What struck a town from within.</summary>
public enum TownCalamityKind
{
    Fire = 0,
    FoulWater = 1,
}

/// <summary>One great fire, or one season of bad water, and what was done after it.</summary>
public sealed class TownCalamity
{
    public TownCalamity(EntityId settlementId, int year, TownCalamityKind kind, double share, int lost)
    {
        SettlementId = settlementId;
        Year = year;
        Kind = kind;
        Share = share;
        Lost = lost;
    }

    public EntityId SettlementId { get; }

    public int Year { get; }

    public TownCalamityKind Kind { get; }

    /// <summary>Share of the houses burnt, or of the people the water killed.</summary>
    public double Share { get; }

    public int Lost { get; }

    /// <summary>When the burnt quarters stood again, or clean water was brought in.</summary>
    public int? AnsweredYear { get; set; }

    /// <summary>The burnt quarters were built again in stone.</summary>
    public bool InStone { get; set; }
}

/// <summary>What a town is built of and where its water comes from.</summary>
public sealed class TownFabric
{
    /// <summary>Share of the houses that fire does not take: stone, brick or earth.</summary>
    public double Stone { get; set; }

    /// <summary>When clean water was brought in, if it was.</summary>
    public int? CleanWaterSince { get; set; }

    public int LastFire { get; set; } = int.MinValue / 2;

    public int LastSickness { get; set; } = int.MinValue / 2;

    public int Sicknesses { get; set; }
}

/// <summary>What <see cref="WorldFeatures.TownFires"/> remembers.</summary>
public sealed class TownFireState
{
    /// <summary>Every town that has been a town, from the year it became one.</summary>
    public DetMap<EntityId, TownFabric> Towns { get; } = new();

    public List<TownCalamity> Calamities { get; } = new();

    /// <summary>Calamities whose answer is still to come, by the year it is due.</summary>
    public List<PendingAnswer> Pending { get; } = new();
}

/// <summary>Building that will be finished in a year to come.</summary>
public sealed class PendingAnswer
{
    public PendingAnswer(TownCalamity calamity, int due)
    {
        Calamity = calamity;
        Due = due;
    }

    public TownCalamity Calamity { get; }

    public int Due { get; }
}
