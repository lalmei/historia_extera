using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// The ladder inside the world of letters, and what it takes to climb it (#242).
/// </summary>
/// <remarks>
/// <para><b>The two lower rungs are years served.</b> They write no event, make no roll and change nothing
/// else, so a world without a library has the history it would have had without them.</para>
///
/// <para><b>The upper three are places in a house.</b> A library has one keeper. A university has three masters
/// and one rector, and no keeper: the library it grew from ended when it opened, and its keeper came in as a
/// master. A house with no scribe of standing in its town simply has nobody in the place.</para>
///
/// <para><b>A post lasts as long as the house and the holder's stay beside it.</b> See
/// <see cref="LettersStep"/>.</para>
///
/// <para><b>Every roll is on a fork of the person.</b> Who else is in letters cannot change it.</para>
/// </remarks>
public static class Letters
{
    /// <summary>How a post is lost with a house that burned, or that the last day took.</summary>
    private const string Destroyed = "when it was destroyed";

    /// <summary>Yearly chance that somebody due for an empty place is given it.</summary>
    private const double BasePromotion = 0.25;

    /// <summary>What each point of renown adds to that, as a share of it.</summary>
    private const double RenownWeight = 0.34;

    /// <summary>Years somebody has stood at a rung or above before the next is open to them.</summary>
    internal static int Seasoning(LettersRung rung) => rung switch
    {
        LettersRung.Copyist => 8,
        LettersRung.Secretary => 5,
        LettersRung.Master => 8,
        _ => 0,
    };

    /// <summary>Renown somebody must have before this rung is open to them. See <see cref="Renown"/>.</summary>
    /// <remarks>
    /// A keeper needs none, as a file leader needs none in <see cref="Ranks"/>: somebody has to have the keys.
    /// Of several scribes due in one year, the one with most renown is given the place.
    /// </remarks>
    internal static int NeedsRenown(LettersRung rung) => rung switch
    {
        LettersRung.Master => 1,
        LettersRung.Rector => 2,
        _ => 0,
    };

    /// <summary>How many places of this rung a house of this kind has.</summary>
    public static int Places(HouseOfLettersKind kind, LettersRung rung) => (kind, rung) switch
    {
        (HouseOfLettersKind.University, LettersRung.Master) => 3,
        (HouseOfLettersKind.University, LettersRung.Rector) => 1,
        (HouseOfLettersKind.MonasteryLibrary or HouseOfLettersKind.Library, LettersRung.Keeper) => 1,
        _ => 0,
    };

    /// <summary>What the author's post adds to the yearly chance that their book is copied.</summary>
    internal static double Circulation(TomeAuthorship? author) => author?.Rung switch
    {
        LettersRung.Keeper => 0.02,
        LettersRung.Master => 0.03,
        LettersRung.Rector => 0.04,
        _ => 0.0,
    };

    /// <summary>Where somebody writing a book stands in letters, or null for whoever is not a scribe.</summary>
    internal static TomeAuthorship? Of(WorldState world, EntityId author)
    {
        if (!world.Figures.Contains(author)) return null;

        Figure figure = world.Figures[author];
        return figure.Occupation == Occupation.Scribe && figure.CurrentLetters is { } step
            ? new TomeAuthorship(step.Rung, step.Title, step.HouseId)
            : null;
    }

    /// <summary>What somebody has to show for a life in letters: each book, and each copy made of one.</summary>
    internal static int Renown(WorldState world, Figure figure)
    {
        int renown = 0;
        foreach (Artifact work in world.Artifacts)
        {
            if (work.CreatorId == figure.Id && work.TomeContents is { } contents) renown += 1 + contents.Copies.Count;
        }

        return renown;
    }

    /// <summary>Ends the posts whose holders have gone, raises who has served, and fills empty places.</summary>
    public static void Tick(WorldState world, int year)
    {
        var scribes = new List<Figure>();
        foreach (Figure figure in world.Figures)
        {
            if (!figure.IsAlive) continue;

            if (figure.CurrentLetters is { HouseId.IsNone: false } post
                && Departure(world, figure, world.HousesOfLetters[post.HouseId]) is { } cause)
            {
                Lose(world, figure, year, cause);
            }

            if (figure.Occupation != Occupation.Scribe) continue;

            scribes.Add(figure);
            if (figure.LettersRung == LettersRung.None)
            {
                Step(world, figure, LettersRung.Copyist, null, year);
            }
            else if (figure.LettersRung == LettersRung.Copyist
                && Served(figure, LettersRung.Copyist, year) >= Seasoning(LettersRung.Copyist)
                && LivesInATown(world, figure))
            {
                Step(world, figure, LettersRung.Secretary, null, year);
            }
        }

        foreach (HouseOfLetters house in world.HousesOfLetters)
        {
            if (!house.IsStanding) continue;

            // From the top down, so the place a new rector leaves can be filled in the same year.
            for (LettersRung rung = LettersRung.Rector; rung >= LettersRung.Keeper; rung--)
            {
                Fill(world, house, rung, scribes, year);
            }
        }
    }

    /// <summary>Ends every post in a house that has just been lost.</summary>
    internal static void Close(WorldState world, HouseOfLetters house, int year)
    {
        string cause = house.Ending == HouseOfLettersEnd.Abandoned
            ? "when its town was abandoned"
            : Destroyed;
        foreach (Figure figure in HoldersIn(world, house)) Lose(world, figure, year, cause);
    }

    /// <summary>Ends the post of somebody who outlived the world it was in.</summary>
    /// <remarks>Nothing is chronicled: the last day is told once, not once for each post.</remarks>
    internal static void Outlive(WorldState world, Figure figure, int year)
    {
        if (figure.CurrentLetters is { HouseId.IsNone: false })
        {
            Step(world, figure, LettersRung.Secretary, null, year, Destroyed);
        }
    }

    /// <summary>Takes whoever kept a house into the greater one that took it in.</summary>
    internal static void Follow(WorldState world, HouseOfLetters former, HouseOfLetters house, int year)
    {
        LettersRung rung = house.Kind == HouseOfLettersKind.University ? LettersRung.Master : LettersRung.Keeper;
        foreach (Figure figure in HoldersIn(world, former))
        {
            // The year's moves have been made and not yet looked at.
            if (Departure(world, figure, former) is { } cause) Lose(world, figure, year, cause);
            else Appoint(world, figure, rung, house, year);
        }
    }

    private static List<Figure> HoldersIn(WorldState world, HouseOfLetters house)
    {
        var holders = new List<Figure>();
        foreach (Figure figure in world.Figures)
        {
            if (figure.IsAlive && figure.CurrentLetters?.HouseId == house.Id) holders.Add(figure);
        }

        return holders;
    }

    /// <summary>Why somebody can no longer hold a post in this house, or null while they can.</summary>
    private static string? Departure(WorldState world, Figure figure, HouseOfLetters house)
    {
        if (figure.Occupation != Occupation.Scribe) return "on leaving letters for another calling";
        if (world.ResidenceOf(figure) == house.SettlementId) return null;

        // Still at the old address, in a town their realm no longer has.
        return figure.ResidenceSettlementId == house.SettlementId
            ? "when the town changed hands"
            : "on moving away";
    }

    private static bool LivesInATown(WorldState world, Figure figure)
    {
        EntityId home = world.ResidenceOf(figure);
        return world.Settlements.Contains(home) && world.Settlements[home].Tier >= SettlementTier.Town;
    }

    /// <summary>Years since they first stood this high, so whoever lost a post does not begin again.</summary>
    private static int Served(Figure figure, LettersRung rung, int year)
    {
        foreach (LettersStep step in figure.Letters)
        {
            if (step.Rung >= rung) return year - step.FromYear;
        }

        return 0;
    }

    private static void Fill(
        WorldState world, HouseOfLetters house, LettersRung rung, List<Figure> scribes, int year)
    {
        int places = Places(house.Kind, rung);
        foreach (Figure figure in scribes)
        {
            if (figure.CurrentLetters is { } step && step.Rung == rung && step.HouseId == house.Id) places--;
        }

        if (places <= 0) return;

        LettersRung from = rung == LettersRung.Rector ? LettersRung.Master : LettersRung.Secretary;
        var due = new List<(Figure Figure, int Renown, double Tie)>();
        foreach (Figure figure in scribes)
        {
            if (figure.LettersRung != from || Served(figure, from, year) < Seasoning(from)) continue;
            if (from == LettersRung.Master
                ? figure.CurrentLetters!.HouseId != house.Id
                : world.ResidenceOf(figure) != house.SettlementId)
            {
                continue;
            }

            int renown = Renown(world, figure);
            if (renown < NeedsRenown(rung)) continue;

            IRng rng = world.Root.Fork("letters", figure.Id.ToDiscriminator()).Fork("year", year);
            double chance = BasePromotion * (1.0 + (RenownWeight * renown)) * LifeStories.Fitness(figure, year);
            if (rng.Fork("post", (int)rung).Chance(DetMath.Clamp01(chance)))
            {
                due.Add((figure, renown, rng.Fork("tie").NextDouble()));
            }
        }

        due.Sort(static (a, b) =>
        {
            int order = b.Renown.CompareTo(a.Renown);
            if (order == 0) order = b.Tie.CompareTo(a.Tie);
            return order != 0 ? order : a.Figure.Id.CompareTo(b.Figure.Id);
        });

        for (int i = 0; i < due.Count && i < places; i++) Appoint(world, due[i].Figure, rung, house, year);
    }

    /// <summary>Puts somebody on a rung, ending the one they stood on.</summary>
    private static LettersStep Step(
        WorldState world, Figure figure, LettersRung rung, HouseOfLetters? house, int year, string? lost = null)
    {
        Culture culture = world.CultureOf(world.Civilizations[figure.CivilizationId]);
        figure.CurrentLetters?.End(year, lost);
        var step = new LettersStep(
            rung,
            culture.LettersTitle(rung, house?.Kind == HouseOfLettersKind.MonasteryLibrary),
            house?.Id ?? EntityId.None,
            year);
        figure.Letters.Add(step);
        return step;
    }

    private static void Appoint(WorldState world, Figure figure, LettersRung rung, HouseOfLetters house, int year)
    {
        LettersStep post = Step(world, figure, rung, house, year);
        world.Chronicle.Record(
            year,
            EventKind.LettersPostGranted,
            figure.Id,
            obj: house.Id,
            location: house.SettlementId,
            data: Chronicle.Data(("post", post.Title)));
    }

    private static void Lose(WorldState world, Figure figure, int year, string cause)
    {
        LettersStep post = figure.CurrentLetters!;
        HouseOfLetters house = world.HousesOfLetters[post.HouseId];
        Step(world, figure, LettersRung.Secretary, null, year, cause);
        world.Chronicle.Record(
            year,
            EventKind.LettersPostLost,
            figure.Id,
            obj: house.Id,
            location: house.SettlementId,
            data: Chronicle.Data(("post", post.Title), ("cause", cause)));
    }
}
