using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>How a heresy ended.</summary>
public enum HeresyEnd
{
    None = 0,

    /// <summary>Nobody held it any more.</summary>
    DiedOut = 1,

    /// <summary>Nobody held it any more, after trials.</summary>
    PutDown = 2,

    /// <summary>The faith took its teaching in.</summary>
    Accepted = 3,

    /// <summary>Its followers left and became a faith of their own.</summary>
    BecameFaith = 4,
}

/// <summary>A teaching some of a faith's own people hold against it.</summary>
public sealed class Heresy
{
    public Heresy(EntityId faithId, EntityId originId, EntityId leaderId, int year, string claim, double appeal)
    {
        FaithId = faithId;
        OriginId = originId;
        LeaderId = leaderId;
        Year = year;
        Claim = claim;
        Appeal = appeal;
    }

    public EntityId FaithId { get; }

    public EntityId OriginId { get; }

    /// <summary>Whoever taught it first, when the record knows them.</summary>
    public EntityId LeaderId { get; }

    public int Year { get; }

    /// <summary>What it says, to be read after "that".</summary>
    public string Claim { get; }

    public double Appeal { get; }

    /// <summary>Share of the faithful who hold it, in each town that has any.</summary>
    public DetMap<EntityId, double> Following { get; } = new();

    public int PeakTowns { get; set; }

    /// <summary>The most towns it was ever in, and those it was in then or since.</summary>
    public List<EntityId> Reached { get; } = new();

    /// <summary>The realms that forbade it.</summary>
    public List<EntityId> CondemnedBy { get; } = new();

    public int LastTrial { get; set; } = int.MinValue / 2;

    public int Trials { get; set; }

    public int Dead { get; set; }

    public int? EndedYear { get; set; }

    public HeresyEnd End { get; set; }

    /// <summary>The faith it became, when it became one.</summary>
    public EntityId BecameId { get; set; } = EntityId.None;
}

/// <summary>What <see cref="WorldFeatures.Heresies"/> remembers.</summary>
public sealed class HeresyState
{
    public List<Heresy> All { get; } = new();
}
