using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Biography.Evidence;

/// <summary>What anybody could have known of one person by a year.</summary>
/// <remarks>
/// <para><b>The danger is a secret, not the future.</b> A book is written in the year it is dated,
/// so the engine holds nothing later to leak. What it does hold is private: a plot nobody found out,
/// a grudge nobody spoke of. The figure's own page may show those, since its reader stands outside
/// the world. A scribe stands inside it.</para>
///
/// <para>So a plot counts from the year it became public, and a quarrel, a friendship or a betrayal
/// only once the chronicle has a line about it.</para>
/// </remarks>
public sealed class PublicRecord
{
    private PublicRecord(int year, List<HistoryEvent> events)
    {
        Year = year;
        Events = events;
    }

    public int Year { get; }

    /// <summary>Every line of the chronicle that names this person by the year, oldest first.</summary>
    public IReadOnlyList<HistoryEvent> Events { get; }

    public static PublicRecord Of(WorldState world, Figure figure, int year)
    {
        var events = new List<HistoryEvent>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Year <= year && Names(entry, figure.Id)) events.Add(entry);
        }

        return new PublicRecord(year, events);
    }

    public bool Knows(FigurePlot plot) => plot.PublicYear is int known && known <= Year;

    public bool Knows(FigureDispute dispute) =>
        Tells(EventKind.DisputeOpened, dispute.OpenerId, dispute.RivalId, dispute.StartYear);

    public bool Knows(FigureBetrayal betrayal) =>
        Tells(betrayal.SourceKind, betrayal.BetrayerId, betrayal.BetrayedId, betrayal.Year);

    /// <summary>Whether the two were ever seen to be friends. A first meeting is on no page.</summary>
    public bool Knows(FigureAffinity affinity) =>
        Tells(EventKind.AffinityDeepened, affinity.OpenerId, affinity.FriendId, affinity.StartYear);

    private bool Tells(EventKind kind, EntityId first, EntityId second, int since)
    {
        foreach (HistoryEvent entry in Events)
        {
            if (entry.Kind == kind
                && entry.Year >= since
                && ((entry.Subject == first && entry.Object == second)
                    || (entry.Subject == second && entry.Object == first)))
            {
                return true;
            }
        }

        return false;
    }

    private static bool Names(HistoryEvent entry, EntityId id)
    {
        foreach (EntityId named in entry.References())
        {
            if (named == id) return true;
        }

        return false;
    }
}
