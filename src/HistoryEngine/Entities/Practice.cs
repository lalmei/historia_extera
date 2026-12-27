using HistoryEngine.Core;

namespace HistoryEngine.Entities;

/// <summary>How a settlement came to hold a learned craft.</summary>
public enum PracticeOrigin
{
    /// <summary>Held from the town's founding, by the people who founded it: a root.</summary>
    Founding = 0,

    /// <summary>Brought by a named craftsman who came to live there.</summary>
    Carried = 1,

    /// <summary>
    /// Followed a trade route from a town that keeps a company of the craft: one of its
    /// journeymen set up at the other end. The company is in the population, not the record, so
    /// no carrier is named; the town it came from is.
    /// </summary>
    Followed = 2,

    /// <summary>
    /// Grew up in the town itself, with nobody to bring it: a great harbour city's boatwrights
    /// worked their way to seagoing hulls (#259). A root like <see cref="Founding"/>, and a
    /// second origin of a craft already held elsewhere is a separate root with nothing between
    /// them (#210).
    /// </summary>
    Arose = 3,

    /// <summary>
    /// Taught by a group outside the realms that had learned it from another town (#427). That town is named.
    /// </summary>
    Neighbours = 4,
}

/// <summary>Why a settlement stopped holding a learned craft.</summary>
public enum PracticeLoss
{
    /// <summary>Still held.</summary>
    None = 0,

    /// <summary>The town was abandoned, and the workshops with it.</summary>
    Abandoned = 1,

    /// <summary>A sack took enough of the town that its workshops did not reopen.</summary>
    Sacked = 2,

    /// <summary>A generation without the wealth to keep a workshop or bind an apprentice.</summary>
    Decline = 3,
}

/// <summary>
/// A settlement's hold on a learned craft: when it arrived, who brought it, and how it ended (#251).
/// </summary>
/// <remarks>
/// <para><b>State, not a proposition</b> (#210). There is no verdict, no evidence and no register:
/// a town can work gold or it cannot. What is kept is provenance — the carrier and the town they
/// came from — so a reader can follow the craft from place to place.</para>
///
/// <para><b>Never deleted.</b> A lost holding keeps its arrival and gains a loss, so "held 144–231,
/// lost when the town was sacked" stays answerable, and a town that never had the craft is told
/// apart from one that had it and lost it. A town that later relearns the craft gets a second
/// holding rather than a reopened first one.</para>
/// </remarks>
public sealed class PracticeHolding
{
    public PracticeHolding(
        Craft craft, int since, PracticeOrigin origin, EntityId carrierId, EntityId fromSettlementId)
    {
        Craft = craft;
        Since = since;
        Origin = origin;
        CarrierId = carrierId;
        FromSettlementId = fromSettlementId;
    }

    public Craft Craft { get; }

    public int Since { get; }

    public PracticeOrigin Origin { get; }

    /// <summary>The craftsman who brought it: none for a root, or for a craft that followed a route.</summary>
    public EntityId CarrierId { get; }

    /// <summary>
    /// Where it came from: the carrier's last home where the record knows it, or the town at the
    /// other end of the route.
    /// </summary>
    public EntityId FromSettlementId { get; }

    public int? LostYear { get; set; }

    public PracticeLoss Loss { get; set; } = PracticeLoss.None;

    public bool IsHeld => LostYear is null;

    /// <summary>
    /// Consecutive years the town has lacked the wealth to keep the craft. Reset whenever the
    /// wealth returns; a holding is lost to <see cref="PracticeLoss.Decline"/> when it runs out.
    /// </summary>
    public int YearsWithoutMarket { get; set; }
}
