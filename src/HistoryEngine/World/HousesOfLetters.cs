using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// Libraries and universities: who founds one, and on what grounds (#241).
/// </summary>
/// <remarks>
/// <para><b>Founding is a person's goal and not a rate.</b> A town has to have earned the house, and
/// somebody of standing there has to want it. They decide once in their life for each town, likelier the
/// more learned they are, and then it takes years that a death or a war can end.</para>
///
/// <para><b>Everything rolls on forks of the person or the house.</b> Which other towns founded something
/// this year cannot change whether this one does.</para>
///
/// <para>What a house does for the books of its town is in <see cref="Shelves"/>.</para>
/// </remarks>
public static class HousesOfLetters
{
    /// <summary>What must be true of a town before anybody can found this there.</summary>
    /// <param name="Works">Works the town must keep, copies included, until the house is opened.</param>
    /// <param name="People">People it must have in the year the work begins.</param>
    /// <param name="Age">Years the monastery or the library it grows from must have stood.</param>
    /// <param name="Least">Fewest years of work it takes.</param>
    /// <param name="Most">Most years of work it takes.</param>
    internal readonly record struct Grounds(int Works, int People, int Age, int Least, int Most);

    /// <summary>How learned a patron must be to found a library or a university.</summary>
    internal const double LearnedPatron = 0.60;

    /// <summary>Chance that a patron of no learning at all would found a house, given the grounds.</summary>
    private const double UnlearnedChance = 0.05;

    /// <summary>What a patron's learning adds to that, at its fullest.</summary>
    private const double LearnedChance = 0.50;

    /// <summary>Yearly chance that a year of peace takes the work one stage further.</summary>
    private const double ProgressChance = 0.70;

    /// <summary>Chance that whoever comes after a dead founder carries the work on.</summary>
    private const double KeptChance = 0.60;

    /// <summary>Years an unfinished house waits for somebody to carry it on.</summary>
    private const int HeirYears = 5;

    internal static Grounds GroundsFor(HouseOfLettersKind kind) => kind switch
    {
        HouseOfLettersKind.MonasteryLibrary => new Grounds(Works: 2, People: 0, Age: 20, Least: 2, Most: 5),
        HouseOfLettersKind.Library => new Grounds(Works: 5, People: 900, Age: 0, Least: 4, Most: 8),
        _ => new Grounds(Works: 8, People: 900, Age: 25, Least: 6, Most: 12),
    };

    /// <summary>The house standing in a town, or null.</summary>
    public static HouseOfLetters? At(WorldState world, EntityId town)
    {
        foreach (HouseOfLetters house in world.HousesOfLetters)
        {
            if (house.IsStanding && house.SettlementId == town) return house;
        }

        return null;
    }

    /// <summary>
    /// Carries every founding one year on, then lets the towns that have the grounds begin one.
    /// </summary>
    public static void Tick(WorldState world, int year)
    {
        Shelves shelves = Shelves.Count(world);
        foreach (Figure figure in world.Figures)
        {
            if (!figure.IsAlive) continue;
            if (Undertakings.Current(figure) is not { Kind: UndertakingKind.Founding } work) continue;
            if (work.StartYear < year) Continue(world, figure, work, shelves, year);
        }

        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive) continue;

            foreach (HouseOfLettersKind kind in new[]
            {
                HouseOfLettersKind.University, HouseOfLettersKind.Library, HouseOfLettersKind.MonasteryLibrary,
            })
            {
                if (HasGrounds(world, town, kind, shelves, year) && Begin(world, town, kind, year)) break;
            }
        }
    }

    // -----------------------------------------------------------------------
    // Grounds
    // -----------------------------------------------------------------------

    private static bool HasGrounds(
        WorldState world, Settlement town, HouseOfLettersKind kind, Shelves shelves, int year)
    {
        Grounds grounds = GroundsFor(kind);
        if (shelves.WorksAt(town.Id) < grounds.Works || town.Population < grounds.People) return false;

        HouseOfLetters? standing = shelves.HouseAt(town.Id);
        return kind switch
        {
            HouseOfLettersKind.MonasteryLibrary =>
                standing is null
                && Tomes.ScriptoriumAt(world, town) is { } monastery
                && year - monastery.FoundedYear >= grounds.Age,
            HouseOfLettersKind.Library =>
                standing is not { Kind: not HouseOfLettersKind.MonasteryLibrary }
                && town.Tier >= SettlementTier.Town
                && AtPeace(world, town.CivilizationId),
            _ =>
                standing is { Kind: HouseOfLettersKind.Library }
                && year - standing.FoundedYear >= grounds.Age
                && town.Tier == SettlementTier.City
                && AtPeace(world, town.CivilizationId),
        };
    }

    internal static bool AtPeace(WorldState world, EntityId realm)
    {
        foreach (War war in world.ActiveWars())
        {
            if (war.Attackers.Contains(realm) || war.Defenders.Contains(realm)) return false;
        }

        return true;
    }

    /// <summary>Whether somebody has the standing in a town to found this there.</summary>
    /// <remarks>
    /// The monks' library is theirs to found, so its patron is a cleric of the monastery's faith. The
    /// others need somebody the town answers to: its ruler, its governor, or a high officer who lives there.
    /// </remarks>
    private static bool HasStanding(
        WorldState world, Figure figure, Settlement town, HouseOfLettersKind kind, int year)
    {
        if (!figure.IsAlive || figure.AgeIn(year) < Succession.MajorityAge) return false;
        if (world.ResidenceOf(figure) != town.Id) return false;

        if (kind == HouseOfLettersKind.MonasteryLibrary)
        {
            return figure.Occupation == Occupation.Clergy
                && Tomes.ScriptoriumAt(world, town) is { } monastery
                && figure.ReligionId == monastery.ReligionId;
        }

        return world.Civilizations[town.CivilizationId].CurrentRulerId == figure.Id
            || figure.OpenOffice(OfficeKind.Governor)?.ScopeId == town.Id
            || figure.Holds(OfficeKind.Marshal)
            || figure.Holds(OfficeKind.HighPriest);
    }

    // -----------------------------------------------------------------------
    // Founding
    // -----------------------------------------------------------------------

    /// <summary>Finds somebody to begin this house, or to carry on one whose founder died.</summary>
    /// <returns>Whether a founding is under way in the town, begun this year or before.</returns>
    private static bool Begin(WorldState world, Settlement town, HouseOfLettersKind kind, int year)
    {
        (Figure Founder, FigureUndertaking Work)? last = LastFounding(world, town.Id);
        if (last is { Work.State: UndertakingState.Active }) return true;

        // The body is barely cold: the work waits for somebody rather than starting over.
        bool waiting = last is { Work.State: UndertakingState.Abandoned } left
            && left.Work.Objective == Objective(kind)
            && year - left.Work.EndYear <= HeirYears;

        foreach (Figure figure in world.Figures)
        {
            if (!HasStanding(world, figure, town, kind, year)) continue;
            if (!Undertakings.CanStart(figure, year) || figure.IsAwayAt(world.Now)) continue;
            if (Tried(figure, town.Id, kind)) continue;

            if (waiting ? Keeps(world, figure, town, last!.Value.Founder) : Decides(world, figure, town, kind))
            {
                Start(world, figure, town, kind, year, waiting ? last : null);
                return true;
            }
        }

        return false;
    }

    private static (Figure Founder, FigureUndertaking Work)? LastFounding(WorldState world, EntityId town)
    {
        (Figure Founder, FigureUndertaking Work)? last = null;
        foreach (Figure figure in world.Figures)
        {
            foreach (FigureUndertaking work in figure.Undertakings)
            {
                if (work.Kind != UndertakingKind.Founding || work.DestinationId != town) continue;
                if (last is null || work.StartYear > last.Value.Work.StartYear) last = (figure, work);
            }
        }

        return last;
    }

    private static bool Tried(Figure figure, EntityId town, HouseOfLettersKind kind)
    {
        foreach (FigureUndertaking work in figure.Undertakings)
        {
            if (work.Kind == UndertakingKind.Founding
                && work.DestinationId == town
                && work.Objective == Objective(kind))
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>What this person makes of the idea, which is the same answer in every year of their life.</summary>
    private static bool Decides(WorldState world, Figure figure, Settlement town, HouseOfLettersKind kind)
    {
        double learning = figure.Disposition.Values.Learning;
        if (kind != HouseOfLettersKind.MonasteryLibrary && learning < LearnedPatron) return false;

        return world.Root
            .Fork("house-founding", figure.Id.ToDiscriminator())
            .Fork("town", town.Id.ToDiscriminator())
            .Fork("kind", (int)kind)
            .Chance(UnlearnedChance + (learning * LearnedChance));
    }

    private static bool Keeps(WorldState world, Figure figure, Settlement town, Figure dead) =>
        world.Root
            .Fork("house-heir", figure.Id.ToDiscriminator())
            .Fork("town", town.Id.ToDiscriminator())
            .Fork("founder", dead.Id.ToDiscriminator())
            .Chance(KeptChance);

    private static void Start(
        WorldState world,
        Figure figure,
        Settlement town,
        HouseOfLettersKind kind,
        int year,
        (Figure Founder, FigureUndertaking Work)? inherited)
    {
        Grounds grounds = GroundsFor(kind);
        int required = inherited?.Work.RequiredProgress
            ?? world.Root
                .Fork("house-years", figure.Id.ToDiscriminator())
                .Fork("town", town.Id.ToDiscriminator())
                .Fork("kind", (int)kind)
                .NextInt(grounds.Least, grounds.Most + 1);
        int done = inherited?.Work.Progress ?? 0;
        (EventKind source, EntityId cause) = inherited is { } before
            ? (EventKind.FigureDied, before.Founder.Id)
            : ReasonFor(world, figure, town, kind);

        FigureUndertaking work = Undertakings.Start(
            world,
            figure,
            UndertakingKind.Founding,
            year,
            Objective(kind),
            EntityId.None,
            town.Id,
            kind == HouseOfLettersKind.MonasteryLibrary ? Tomes.ScriptoriumAt(world, town)!.Id : EntityId.None,
            required,
            MemoryKind.Ambition,
            cause,
            source,
            year + ((required - done) * 2) + 1);
        work.Progress = done;

        if (inherited is { } former)
        {
            Undertakings.AddStep(
                world,
                work,
                new UndertakingStep(
                    year, EventKind.FigureDied, town.Id, former.Founder.Id, "carried on what a dead founder had begun"));
        }
    }

    /// <summary>The event that put this person in a position to found the house.</summary>
    private static (EventKind Source, EntityId Cause) ReasonFor(
        WorldState world, Figure figure, Settlement town, HouseOfLettersKind kind) => kind switch
    {
        HouseOfLettersKind.MonasteryLibrary =>
            (EventKind.HolySiteFounded, Tomes.ScriptoriumAt(world, town)!.Id),
        HouseOfLettersKind.University =>
            (EventKind.HouseOfLettersFounded, At(world, town.Id)!.Id),
        _ => world.Civilizations[town.CivilizationId].CurrentRulerId == figure.Id
            ? (EventKind.RulerCrowned, figure.Id)
            : (EventKind.OfficeGranted, figure.Id),
    };

    private static void Continue(
        WorldState world, Figure figure, FigureUndertaking work, Shelves shelves, int year)
    {
        Settlement town = world.Settlements[work.DestinationId];
        HouseOfLettersKind kind = KindOf(work);

        if (!town.IsActive || (kind != HouseOfLettersKind.MonasteryLibrary && town.Tier < SettlementTier.Town))
        {
            Undertakings.Fail(world, figure, work, year, "the town could no longer keep such a house");
            return;
        }

        if (world.ResidenceOf(figure) != town.Id)
        {
            Undertakings.Fail(world, figure, work, year, "its founder had moved away");
            return;
        }

        if (shelves.WorksAt(town.Id) < GroundsFor(kind).Works
            || (kind == HouseOfLettersKind.University && shelves.HouseAt(town.Id) is null))
        {
            Undertakings.Fail(world, figure, work, year, "the books it was meant for were gone");
            return;
        }

        // No stone is laid in a war. One that lasts runs the work past its deadline.
        if (kind != HouseOfLettersKind.MonasteryLibrary && !AtPeace(world, town.CivilizationId)) return;
        if (LifeStories.Fitness(figure, year) <= 0.0 || figure.IsAwayAt(world.Now)) return;
        if (!world.Root
            .Fork("undertaking", figure.Id.ToDiscriminator())
            .Fork("goal", work.Id)
            .Fork("year", year)
            .Chance(ProgressChance))
        {
            return;
        }

        work.Progress++;
        work.LastProgressYear = year;
        if (work.Progress < work.RequiredProgress)
        {
            Undertakings.AddStep(
                world,
                work,
                new UndertakingStep(
                    year, EventKind.UndertakingStarted, town.Id, EntityId.None, "a year of work done"));
            return;
        }

        HouseOfLetters house = Found(world, town, kind, figure, year);
        shelves.Open(house);
        work.ProductId = house.Id;
        Undertakings.AddStep(
            world,
            work,
            new UndertakingStep(
                year, EventKind.HouseOfLettersFounded, town.Id, house.Id, "the house was opened"));

        // The line about the house already says who founded it.
        Undertakings.Complete(world, figure, work, year, record: false);
        LifeStories.Remember(
            figure, MemoryKind.Triumph, year, EventKind.HouseOfLettersFounded, house.Id, town.Id, 0.70);
    }

    /// <summary>Opens the house, taking in the lesser one the town had.</summary>
    internal static HouseOfLetters Found(
        WorldState world, Settlement town, HouseOfLettersKind kind, Figure patron, int year)
    {
        HouseOfLetters? former = At(world, town.Id);
        HolySite? monastery = kind == HouseOfLettersKind.MonasteryLibrary
            ? Tomes.ScriptoriumAt(world, town)
            : null;
        EntityId id = world.HousesOfLetters.NextId;

        var house = new HouseOfLetters(
            id,
            NameFor(world, town, kind, monastery),
            kind,
            town.Id,
            town.RegionId,
            patron.Id,
            year,
            HouseOfLettersProse.Compose(world, id, kind, town),
            monastery?.Id ?? EntityId.None,
            former?.Id ?? EntityId.None);
        world.HousesOfLetters.Add(house);
        former?.End(
            year,
            HouseOfLettersEnd.Raised,
            kind == HouseOfLettersKind.University ? "taken into the university" : "taken into the library");

        var extra = new List<EntityId>();
        if (former is not null) extra.Add(former.Id);
        if (monastery is not null) extra.Add(monastery.Id);

        world.Chronicle.Record(
            year,
            EventKind.HouseOfLettersFounded,
            house.Id,
            obj: patron.Id,
            location: town.Id,
            extra: extra.Count == 0 ? null : extra,
            data: former is null ? null : Chronicle.Data((Narration.VoiceDataKey, "raised")));
        if (former is not null) Letters.Follow(world, former, house, year);
        return house;
    }

    /// <summary>What the goal is called. The town is said by the line around it, as a link.</summary>
    internal static string Objective(HouseOfLettersKind kind) => kind switch
    {
        HouseOfLettersKind.MonasteryLibrary => "a library for the monastery",
        HouseOfLettersKind.Library => "a library for the town",
        _ => "a university for the town",
    };

    /// <summary>Which house a goal is about, read back from its words so it is stored once.</summary>
    internal static HouseOfLettersKind KindOf(FigureUndertaking work)
    {
        foreach (HouseOfLettersKind kind in Enum.GetValues<HouseOfLettersKind>())
        {
            if (work.Objective == Objective(kind)) return kind;
        }

        throw new InvalidOperationException($"No house of letters is called {work.Objective}.");
    }

    /// <summary>A second library in one town is the New Library, and the ones after it are counted.</summary>
    private static string NameFor(
        WorldState world, Settlement town, HouseOfLettersKind kind, HolySite? monastery)
    {
        int before = 0;
        foreach (HouseOfLetters house in world.HousesOfLetters)
        {
            if (house.SettlementId == town.Id && house.Kind == kind) before++;
        }

        string noun = kind == HouseOfLettersKind.University ? "University" : "Library";
        string rank = before switch
        {
            0 => "",
            1 => "New ",
            2 => "Third ",
            3 => "Fourth ",
            4 => "Fifth ",
            _ => "Latest ",
        };

        return rank + noun + " of " + (monastery is null ? town.Name : "the " + monastery.Name);
    }
}
