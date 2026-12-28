using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>What <see cref="WorldFeatures.WorkingLives"/> remembers of the people it has told of.</summary>
public sealed class WorkingLifeState
{
    internal SortedDictionary<EntityId, WorkingLife> Lives { get; } = new();

    internal WorkingLife Of(Figure figure) =>
        Lives.TryGetValue(figure.Id, out WorkingLife? life) ? life : Lives[figure.Id] = new WorkingLife();
}

/// <summary>Where one person stands in their work.</summary>
internal sealed class WorkingLife
{
    /// <summary>Years this person was named on a work, or their own work took a turn.</summary>
    public List<int> Turns { get; } = new();

    /// <summary>The town of their workshop, their fields or their flock, or none.</summary>
    public EntityId Shop { get; set; }

    /// <summary>The town they write for, or none.</summary>
    public EntityId Desk { get; set; }

    /// <summary>The holy place in their care, or none.</summary>
    public EntityId Keeps { get; set; }

    public EntityId Partner { get; set; }

    /// <summary>To whom they owe money since <see cref="OwedSince"/>, or nobody.</summary>
    public EntityId Owes { get; set; }

    public int OwedSince { get; set; }

    public bool Rich { get; set; }

    public bool Ruined { get; set; }
}

/// <summary>
/// Names a person on the work that was already recorded: a road, walls, a trade route, a holy place, a seam (#144).
/// </summary>
/// <remarks>
/// <para>Only with <see cref="WorldFeatures.WorkingLives"/>. It names somebody the record already follows, who lives there and
/// does that kind of work. If nobody does, the line names nobody, as before. <b>Nobody is invented for it.</b></para>
///
/// <para>Whoever is named remembers it, so the choices of their later life can differ. A people an author wrote keeps the
/// lives it was given, unless the world has <see cref="WorldFeatures.FreePeoples"/>.</para>
/// </remarks>
public static class WorkingLives
{
    /// <summary>The most times one life is told of here.</summary>
    internal const int MostTurns = 3;

    /// <summary>Years between two of them.</summary>
    internal const int Between = 6;

    private const int Grown = 18;

    /// <summary>Whether this person's work may be told of at all.</summary>
    internal static bool May(WorldState world, Figure figure, int year) =>
        figure.IsAlive && figure.AgeIn(year) >= Grown
        && (world.Config.Features.HasFlag(WorldFeatures.FreePeoples) || world.Peoples?.IsWritten(figure.CivilizationId) != true);

    /// <summary>Whether this person has room for one more turn this year.</summary>
    internal static bool Ready(WorkingLife life, int year) =>
        life.Turns.Count < MostTurns && (life.Turns.Count == 0 || year - life.Turns[^1] >= Between);

    /// <summary>
    /// Who stood at the head of a work in one of these towns, as the extra of its event, or null when the record knows nobody.
    /// </summary>
    /// <param name="fits">How well a person fits the work. Zero or less is not at all.</param>
    internal static EntityId[]? Lead(
        WorldState world, EventKind source, Settlement town, Settlement? other, int year, Func<Figure, double> fits)
    {
        if (!world.Config.Features.HasFlag(WorldFeatures.WorkingLives)) return null;

        WorkingLifeState state = world.Features.WorkingLives ??= new WorkingLifeState();
        Figure? chosen = null;
        double best = 0.0;
        foreach (Figure figure in world.Figures)
        {
            if (!May(world, figure, year)) continue;
            double fit = fits(figure);
            if (fit <= 0.0) continue;
            EntityId home = world.ResidenceOf(figure);
            if (home != town.Id && home != other?.Id) continue;
            if (state.Lives.TryGetValue(figure.Id, out WorkingLife? told))
            {
                if (!Ready(told, year)) continue;

                // The work goes round: whoever has led none comes before whoever has.
                fit /= 1 + told.Turns.Count;
            }

            if (fit > best) (chosen, best) = (figure, fit);
        }

        if (chosen is null) return null;

        state.Of(chosen).Turns.Add(year);
        LifeStories.Remember(chosen, MemoryKind.Triumph, year, source, town.Id, town.Id, 0.45);
        return new[] { chosen.Id };
    }

    internal static double Roadwork(Figure figure) => figure.Craft switch
    {
        Craft.Mason => 3.0,
        Craft.Carpenter => 2.0,
        _ => figure.Occupation == Occupation.Official ? 1.5 : 0.0,
    };

    internal static double Defence(Figure figure) => figure.Occupation switch
    {
        Occupation.Soldiery => 2.0,
        Occupation.Official => 1.5,
        _ => 0.0,
    };

    internal static double Trade(Figure figure) => figure.Occupation == Occupation.Merchant ? 1.0 : 0.0;

    internal static double Mining(Figure figure) => figure.Occupation == Occupation.Miner ? 1.0 : 0.0;

    internal static double Fishing(Figure figure) =>
        figure.Occupation == Occupation.Fisher ? 2.0 : figure.Craft == Craft.Sailor ? 1.0 : 0.0;
}
