using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>What <see cref="WorldFeatures.Vassals"/> remembers.</summary>
public sealed class VassalState
{
    /// <summary>Every oath ever sworn, in the order they were sworn. An open one has no <see cref="Homage.Until"/>.</summary>
    public List<Homage> Homages { get; } = new();

    /// <summary>Every company ever raised, in order. <see cref="FreeCompany.Number"/> is the place in the list.</summary>
    public List<FreeCompany> Companies { get; } = new();

    /// <summary>The realms that came to a war because of an oath, on either end of it.</summary>
    public List<BannerCall> Calls { get; } = new();

    /// <summary>
    /// What tribute does this year to the number of people a realm can feed. A realm that neither pays
    /// nor receives is absent.
    /// </summary>
    public DetMap<EntityId, double> Purses { get; } = new();
}

/// <summary>How a realm came to swear itself to another.</summary>
public enum HomageCause
{
    /// <summary>It lost a war, and kept its throne at the price of its freedom.</summary>
    Beaten = 0,

    /// <summary>It feared the other, and swore before there was a war.</summary>
    Afraid = 1,

    /// <summary>It feared a third realm more, and wanted a shield.</summary>
    Sheltered = 2,
}

/// <summary>How an oath came to an end.</summary>
public enum HomageEnd
{
    None = 0,

    /// <summary>The vassal stopped paying, and its overlord let it go.</summary>
    Freed = 1,

    /// <summary>The vassal stopped paying, and its overlord went to war over it.</summary>
    Defied = 2,

    /// <summary>The overlord took the realm into its own.</summary>
    Annexed = 3,

    /// <summary>Another realm won the vassal in a war.</summary>
    Wrested = 4,

    /// <summary>The overlord fell, or became a vassal itself.</summary>
    OverlordGone = 5,

    /// <summary>The vassal realm came to an end.</summary>
    VassalGone = 6,
}

/// <summary>One realm sworn to another, from the oath to its end.</summary>
public sealed class Homage
{
    public Homage(EntityId vassal, EntityId overlord, int since, HomageCause cause)
    {
        VassalId = vassal;
        OverlordId = overlord;
        Since = since;
        Cause = cause;
    }

    public EntityId VassalId { get; }

    public EntityId OverlordId { get; }

    public int Since { get; }

    public HomageCause Cause { get; }

    /// <summary>The war it was sworn after, when there was one.</summary>
    public EntityId WarId { get; init; } = EntityId.None;

    public int? Until { get; set; }

    public HomageEnd End { get; set; }

    /// <summary>The war an overlord began when the tribute stopped.</summary>
    public EntityId DefianceWarId { get; set; } = EntityId.None;

    /// <summary>Whether the end of that war has been told yet.</summary>
    public bool DefianceSettled { get; set; }

    public bool IsOpen => Until is null;
}

/// <summary>A realm that entered a war for an oath's sake.</summary>
/// <param name="ForId">Whose oath it was: the overlord a vassal followed, or the vassal an overlord came to defend.</param>
public readonly record struct BannerCall(EntityId WarId, EntityId RealmId, EntityId ForId, bool AsVassal);

/// <summary>What a company is living on.</summary>
public enum CompanyStanding
{
    /// <summary>In camp, looking for a war.</summary>
    Idle = 0,

    /// <summary>In a realm's pay.</summary>
    Hired = 1,

    /// <summary>On the roads, taking what nobody pays it.</summary>
    Robbing = 2,

    Gone = 3,
}

/// <summary>One stretch of service for pay.</summary>
public sealed class CompanyContract
{
    public CompanyContract(EntityId employer, EntityId war, int from)
    {
        EmployerId = employer;
        WarId = war;
        From = from;
    }

    public EntityId EmployerId { get; }

    public EntityId WarId { get; }

    public int From { get; }

    public int? To { get; set; }

    /// <summary>Whether the money stopped before the work did.</summary>
    public bool LeftUnpaid { get; set; }
}

/// <summary>Who led a company, and from when.</summary>
public readonly record struct Captaincy(EntityId FigureId, int From);

/// <summary>Soldiers who fight for whoever pays.</summary>
public sealed class FreeCompany
{
    public FreeCompany(int number, string name, EntityId origin, EntityId town, int raised, int men)
    {
        Number = number;
        Name = name;
        OriginId = origin;
        RaisedAtId = town;
        BaseId = town;
        RaisedYear = raised;
        Men = men;
        PeakMen = men;
        StandingSince = raised;
    }

    public int Number { get; }

    /// <summary>Without its article: "Grey Company of Varn".</summary>
    public string Name { get; }

    /// <summary>The realm whose war its men came out of.</summary>
    public EntityId OriginId { get; }

    public EntityId RaisedAtId { get; }

    /// <summary>The town it camps at, or haunts.</summary>
    public EntityId BaseId { get; set; }

    public int RaisedYear { get; }

    public int? EndedYear { get; set; }

    /// <summary>What ended it, in words that complete a sentence.</summary>
    public string? Ending { get; set; }

    public int Men { get; set; }

    public int PeakMen { get; set; }

    public CompanyStanding Standing { get; set; }

    public int StandingSince { get; set; }

    /// <summary>Whether it ever lived off the roads, which is news the first time.</summary>
    public bool HasRobbed { get; set; }

    public List<Captaincy> Captains { get; } = new();

    public List<CompanyContract> Contracts { get; } = new();

    public bool IsActive => EndedYear is null;

    public EntityId CaptainId => Captains.Count == 0 ? EntityId.None : Captains[Captains.Count - 1].FigureId;

    /// <summary>The work it is being paid for now, if any.</summary>
    public CompanyContract? Current =>
        Standing == CompanyStanding.Hired && Contracts.Count > 0 ? Contracts[Contracts.Count - 1] : null;
}
