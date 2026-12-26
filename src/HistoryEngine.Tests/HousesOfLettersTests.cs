using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>Libraries and universities: what earns one, what it does, and what its loss leaves (#241).</summary>
public sealed class HousesOfLettersTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<HistoryRun[]> Runs = new(
        () => Panel.AsParallel().AsOrdered()
            .Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed))).ToArray());

    private static IEnumerable<WorldState> Worlds => Runs.Value.Select(run => run.World);

    private readonly ITestOutputHelper _out;

    public HousesOfLettersTests(ITestOutputHelper output) => _out = output;

    // -----------------------------------------------------------------------
    // Over the panel
    // -----------------------------------------------------------------------

    [Fact]
    public void EveryHouseHadItsGroundsAndSomebodyWhoFoundedIt()
    {
        var founded = new int[3];
        foreach (WorldState world in Worlds)
        {
            foreach (HouseOfLetters house in world.HousesOfLetters)
            {
                founded[(int)house.Kind]++;
                Figure patron = world.Figures[house.PatronId];
                FigureUndertaking work = Assert.Single(patron.Undertakings, one => one.ProductId == house.Id);
                Assert.Equal(UndertakingKind.Founding, work.Kind);
                Assert.Equal(UndertakingState.Succeeded, work.State);
                Assert.Equal(house.FoundedYear, work.EndYear);

                HousesOfLetters.Grounds grounds = HousesOfLetters.GroundsFor(house.Kind);
                Assert.True(
                    WorksIn(world, house.SettlementId, house.FoundedYear) >= grounds.Works,
                    $"{house.Name} was founded with too few works");
                Assert.True(PeopleIn(world, house.SettlementId, work.StartYear) >= grounds.People * 0.8);

                bool inherited = work.Steps[0].SourceKind == EventKind.FigureDied;
                if (house.Kind == HouseOfLettersKind.MonasteryLibrary)
                {
                    int age = work.StartYear - world.HolySites[house.HolySiteId].FoundedYear;
                    Assert.True(age >= grounds.Age);
                    continue;
                }

                Assert.True(house.HolySiteId.IsNone);
                Assert.True(inherited || patron.Disposition.Values.Learning >= HousesOfLetters.LearnedPatron);

                // A war that began before the year and was still on after it.
                Assert.DoesNotContain(world.Wars, war =>
                    war.StartYear < house.FoundedYear
                    && !(war.EndYear <= house.FoundedYear)
                    && (war.Attackers.Contains(patron.CivilizationId) || war.Defenders.Contains(patron.CivilizationId)));

                if (house.Kind != HouseOfLettersKind.University) continue;
                HouseOfLetters former = world.HousesOfLetters[house.FormerId];
                Assert.Equal(HouseOfLettersKind.Library, former.Kind);
                Assert.True(work.StartYear - former.FoundedYear >= grounds.Age);
            }
        }

        _out.WriteLine($"monastery libraries {founded[0]}, libraries {founded[1]}, universities {founded[2]}");
        Assert.True(founded[1] >= 6, $"only {founded[1]} libraries in five worlds");
    }

    /// <summary>The event the goal rests on is in the chronicle, as for every other goal.</summary>
    [Fact]
    public void EveryFoundingRestsOnSomethingTheChronicleHolds()
    {
        int seen = 0;
        foreach (WorldState world in Worlds)
        {
            foreach (FigureUndertaking work in world.Figures.SelectMany(figure => figure.Undertakings))
            {
                if (work.Kind != UndertakingKind.Founding) continue;

                seen++;
                Assert.Contains(world.Chronicle.Events, entry =>
                    entry.Kind == work.MotiveSourceKind
                    && entry.Year <= work.StartYear
                    && entry.Subject == work.MotiveEntityId);
            }
        }

        Assert.True(seen > 0);
    }

    [Fact]
    public void ATownHasOneHouseAtATime()
    {
        foreach (WorldState world in Worlds)
        {
            foreach (var town in world.HousesOfLetters.GroupBy(house => house.SettlementId))
            {
                HouseOfLetters? before = null;
                foreach (HouseOfLetters house in town)
                {
                    if (before is not null) Assert.True(before.EndYear <= house.FoundedYear);
                    before = house;
                }

                if (!world.Settlements[town.Key].IsActive) Assert.False(before!.IsStanding);
            }
        }
    }

    [Fact]
    public void BooksGatherWhereThereIsAHouseAndTheOtherTownsKeepTheirs()
    {
        var housed = new Dictionary<SettlementTier, List<int>>();
        var bare = new Dictionary<SettlementTier, List<int>>();
        int towns = 0;
        foreach (WorldState world in Worlds)
        {
            Shelves shelves = Shelves.Count(world);
            foreach (Settlement town in world.Settlements)
            {
                int works = shelves.WorksAt(town.Id);
                if (works > 0) towns++;
                if (!town.IsActive || town.Tier < SettlementTier.Town) continue;

                var into = shelves.HouseAt(town.Id) is null ? bare : housed;
                if (!into.TryGetValue(town.Tier, out List<int>? list)) into[town.Tier] = list = new List<int>();
                list.Add(works);
            }
        }

        foreach ((SettlementTier tier, List<int> works) in housed)
        {
            double others = bare.TryGetValue(tier, out List<int>? list) ? list.Average() : 0.0;
            _out.WriteLine($"{tier}: {works.Count} with a house keep {works.Average():F1}, the others {others:F1}");
            Assert.True(works.Average() >= 2.0 * others);
        }

        // 88 before there were any houses, and the design allows a tenth less.
        _out.WriteLine($"{towns} towns keep a book");
        Assert.True(towns >= 80);
    }

    [Fact]
    public void AFullTownIsSentNoMoreCopies()
    {
        foreach (WorldState world in Worlds)
        {
            foreach (Artifact work in world.Artifacts)
            {
                foreach (TomeCopy copy in work.TomeContents?.Copies ?? new List<TomeCopy>())
                {
                    if (copy.Recovered) continue;

                    HouseOfLetters? house = world.HousesOfLetters.LastOrDefault(one =>
                        one.SettlementId == copy.SettlementId
                        && one.FoundedYear <= copy.Year
                        && !(one.EndYear < copy.Year));

                    // What was there the year before and still is. An heir may bring books in later that year.
                    int kept = world.Artifacts.Count(other =>
                        KeptAt(other, copy.SettlementId, copy.Year - 1) && KeptAt(other, copy.SettlementId, copy.Year));
                    Assert.True(kept < Shelves.Limit(house), $"{work.Name} was copied to a full town in {copy.Year}");
                }
            }
        }
    }

    /// <summary>One line for the house, and none for any book that was lost with it.</summary>
    [Fact]
    public void ALostHouseIsOneLineThatNamesWhatWentWithIt()
    {
        int ended = 0;
        foreach (WorldState world in Worlds)
        {
            foreach (HouseOfLetters house in world.HousesOfLetters)
            {
                var lines = world.Chronicle.Events
                    .Where(entry => entry.Kind == EventKind.HouseOfLettersLost && entry.Subject == house.Id).ToList();
                if (house.Ending is null or HouseOfLettersEnd.Raised)
                {
                    Assert.Empty(lines);
                    continue;
                }

                ended++;
                CheckLoss(world, house, Assert.Single(lines));
            }
        }

        _out.WriteLine($"{ended} houses lost or abandoned");
    }

    [Fact]
    public void TheExportSaysWhichHouseKeepsAWork()
    {
        HistoryRun run = Runs.Value[Array.IndexOf(Panel, 42UL)];
        WorldExport export = run.ToExport();
        Assert.Equal(run.World.HousesOfLetters.Count, export.Houses.Count);

        var standing = export.Houses.Where(house => house.EndYear is null).ToDictionary(house => house.SettlementId);
        foreach (ExportArtifact work in export.Artifacts)
        {
            if (work.TomeContents is null)
            {
                Assert.Null(work.HouseId);
                continue;
            }

            if (work.HolderId is { } holder) Assert.Equal(standing.GetValueOrDefault(holder)?.Id, work.HouseId);
            foreach (ExportTomeCopy copy in work.TomeContents.Copies)
            {
                if (copy.LostYear is null) Assert.Equal(standing.GetValueOrDefault(copy.SettlementId)?.Id, copy.HouseId);
            }
        }

        string json = WorldExporter.ToJson(export);
        Assert.Contains("\"houses\"", json);
        Assert.DoesNotContain("\"formerId\":null", json);
    }

    // -----------------------------------------------------------------------
    // In a small built world
    // -----------------------------------------------------------------------

    private const int BooksThere = 6;
    private const int CopiesThere = 4;

    /// <summary>A town with six books and four copies, and a second town the copies were made from.</summary>
    private static (WorldState World, Settlement Town, Figure Founder) Dunmere(ulong seed = 7)
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small(seed) with { Years = 0 }).World;
        Settlement town = world.Settlements.First(one => one.IsCapital);
        Settlement other = world.Settlements.FirstOrDefault(one => one.Id != town.Id) ?? town;
        Figure founder = world.Figures[world.Civilizations[town.CivilizationId].CurrentRulerId];
        string[] names = { "Tobbin", "Marrow", "Quell", "Corrin", "Pellam" };

        for (int i = 0; i < BooksThere + CopiesThere; i++)
        {
            bool copied = i >= BooksThere && other != town;
            var work = new Artifact(
                world.Artifacts.NextId, "Codex of " + names[i % names.Length], ArtifactKind.Tome,
                copied ? other.Id : town.Id, 1)
            {
                TomeContents = new TomeContents(
                    TomeContentKind.Biography, founder.Id, EntityId.None, Array.Empty<TomeSection>(), 1)
                {
                    CopyLimit = 1,
                },
            };
            world.Artifacts.Add(work);
            if (copied) work.TomeContents!.CopyTo(1, town.Id, other.Id);
        }

        town.Tier = SettlementTier.Town;
        town.Population = 1200;
        return (world, town, founder);
    }

    [Fact]
    public void ABurningIsAScareOneTimeAndTheEndOfEverythingAnother()
    {
        const int Kept = BooksThere + CopiesThere;
        var saved = new int[Kept + 1];
        int stood = 0;

        // The same house every time, and a fire in a different year.
        for (int year = 2; year <= 201; year++)
        {
            (WorldState world, Settlement town, Figure founder) = Dunmere();
            HouseOfLetters house = HousesOfLetters.Found(world, town, HouseOfLettersKind.Library, founder, 1);
            Assert.Equal(Kept, Shelves.Of(world, town.Id).Count);

            Tomes.LoseCopies(world, town, year, "wildfire", LossFate.Destroyed, 0.60, world.Root.Fork("fire"));
            int left = Shelves.Of(world, town.Id).Count;
            if (house.IsStanding)
            {
                stood++;
                Assert.Equal(Kept, left);
                Assert.DoesNotContain(world.Chronicle.Events, entry => entry.Kind == EventKind.HouseOfLettersLost);
                continue;
            }

            saved[left]++;
            Assert.Equal(HouseOfLettersEnd.Destroyed, house.Ending);
            Assert.Null(HousesOfLetters.At(world, town.Id));
            CheckLoss(world, house, world.Chronicle.Events.Single(entry => entry.Kind == EventKind.HouseOfLettersLost));
        }

        int burned = 200 - stood;
        double share = saved.Select((times, left) => times * left).Sum() / (double)(burned * Kept);
        _out.WriteLine($"{burned} burned of 200, {share:P0} saved on average: {string.Join(" ", saved)}");
        Assert.InRange(stood, 100, 140);
        Assert.InRange(share, 0.38, 0.62);
        Assert.True(saved[0] > 0, "no fire ever took everything");
        Assert.True(saved[Kept] > 0, "no fire ever spared everything");
    }

    [Fact]
    public void WhatIsLeftBehindInASackCanStillBeLookedFor()
    {
        int left = 0, destroyed = 0;
        for (int year = 2; year <= 21; year++)
        {
            (WorldState world, Settlement town, Figure founder) = Dunmere();
            HouseOfLetters house = HousesOfLetters.Found(world, town, HouseOfLettersKind.Library, founder, 1);
            Tomes.LoseCopies(world, town, year, "in the sack", fate: null, 0.55, world.Root.Fork("sack"));
            if (house.IsStanding) continue;

            foreach (Artifact work in world.Artifacts.Where(one => !one.IsExtant))
            {
                if (work.Fate == LossFate.Destroyed)
                {
                    destroyed++;
                    Assert.Null(LostThings.Sought(work));
                    continue;
                }

                left++;
                LostThing thing = LostThings.Sought(work)!;
                Assert.Equal(town.Id, thing.LiesAt);
                Assert.Equal(EventKind.HouseOfLettersLost, thing.LossEvent);
            }
        }

        Assert.True(left > 0 && destroyed > 0, $"{left} left behind, {destroyed} destroyed");
    }

    [Fact]
    public void AnArmyCarriesOffSomeBooksAndLeavesTheRestToTheHouse()
    {
        (WorldState world, Settlement town, Figure founder) = Dunmere();
        HousesOfLetters.Found(world, town, HouseOfLettersKind.Library, founder, 1);
        Civilization taker = world.Civilizations.First(one => one.Id != town.CivilizationId);

        Treasures.Loot(world, town, taker, 30, world.Root.Fork("loot"));

        Assert.All(world.Artifacts, work => Assert.True(work.IsExtant));
        Assert.Contains(world.Artifacts, work => work.HolderId == taker.CapitalId && work.Provenance.Count == 2);
    }

    [Fact]
    public void AnAbandonedHouseLeavesEverythingWhereItStood()
    {
        (WorldState world, Settlement town, Figure founder) = Dunmere();
        HouseOfLetters house = HousesOfLetters.Found(world, town, HouseOfLettersKind.Library, founder, 1);

        Shelves.Abandon(world, house, 50, "abandoned with the town");

        Assert.Equal(HouseOfLettersEnd.Abandoned, house.Ending);
        Assert.Empty(Shelves.Of(world, town.Id));
        Assert.All(
            world.Artifacts.Where(work => !work.IsExtant), work => Assert.Equal(LossFate.LeftBehind, work.Fate));
        CheckLoss(world, house, world.Chronicle.Events.Single(entry => entry.Kind == EventKind.HouseOfLettersLost));
    }

    [Fact]
    public void AGreaterHouseTakesInTheLesserAndASecondOneIsNew()
    {
        (WorldState world, Settlement town, Figure founder) = Dunmere();
        HouseOfLetters library = HousesOfLetters.Found(world, town, HouseOfLettersKind.Library, founder, 1);
        HouseOfLetters university = HousesOfLetters.Found(world, town, HouseOfLettersKind.University, founder, 40);

        Assert.Equal(HouseOfLettersEnd.Raised, library.Ending);
        Assert.Equal(library.Id, university.FormerId);
        Assert.Same(university, HousesOfLetters.At(world, town.Id));
        Assert.Equal(BooksThere + CopiesThere, Shelves.Of(world, town.Id).Count);
        Assert.Equal("University of " + town.Name, university.Name);

        Shelves.Abandon(world, university, 60, "abandoned with the town");
        HouseOfLetters second = HousesOfLetters.Found(world, town, HouseOfLettersKind.Library, founder, 80);
        Assert.Equal("New Library of " + town.Name, second.Name);
        Assert.True(second.FormerId.IsNone);
    }

    /// <summary>The gain takes decades to come, and as long to go once the house has burned.</summary>
    [Fact]
    public void AUniversityTeachesSlowlyAndIsForgottenSlowly()
    {
        (WorldState world, Settlement town, Figure founder) = Dunmere();
        (WorldState without, Settlement twin, _) = Dunmere();
        for (int year = 1; year <= 60; year++) Both(year);
        Assert.Equal(twin.Literacy, town.Literacy);

        HouseOfLetters house = HousesOfLetters.Found(world, town, HouseOfLettersKind.University, founder, 60);
        Both(61);
        double first = town.Literacy!.Value - twin.Literacy!.Value;
        for (int year = 62; year <= 110; year++) Both(year);
        double later = town.Literacy!.Value - twin.Literacy!.Value;
        Assert.InRange(first, 0.0005, 0.003);
        Assert.InRange(later, first * 20, first * 45);

        house.End(110, HouseOfLettersEnd.Destroyed, "wildfire");
        Both(111);
        Assert.InRange(town.Literacy!.Value - twin.Literacy!.Value, later * 0.97, later);
        for (int year = 112; year <= 160; year++) Both(year);
        Assert.True(town.Literacy!.Value - twin.Literacy!.Value < later * 0.5);

        void Both(int year)
        {
            Literacy.Advance(world, year);
            Literacy.Advance(without, year);
        }
    }

    [Fact]
    public void AFoundingWaitsOutAWarAndPassesToWhoeverComesNext()
    {
        int begun = 0, carriedOn = 0;
        int worlds = 0;
        for (ulong seed = 1; seed <= 100; seed++)
        {
            WorldState world;
            Settlement town;
            Figure founder;
            try
            {
                (world, town, founder) = Dunmere(seed);
            }
            catch (UninhabitableWorldException)
            {
                continue;
            }

            Civilization? enemy = world.Civilizations.FirstOrDefault(one => one.Id != town.CivilizationId);
            if (enemy is null) continue;

            worlds++;
            HousesOfLetters.Tick(world, 2);
            if (Undertakings.Current(founder) is not { Kind: UndertakingKind.Founding } work) continue;
            begun++;
            Assert.Equal(town.Id, work.DestinationId);

            War war = Warfare.Declare(
                world, enemy, world.Civilizations[town.CivilizationId], CasusBelli.BorderDispute,
                EntityId.None, EntityId.None, EntityId.None, Array.Empty<Region>(), 2);
            for (int year = 3; year <= 6; year++) HousesOfLetters.Tick(world, year);
            Assert.Equal(0, work.Progress);

            war.EndYear = 6;
            HousesOfLetters.Tick(world, 7);
            HousesOfLetters.Tick(world, 8);
            if (work.State != UndertakingState.Active) continue;
            int done = work.Progress;

            var next = new Figure(
                world.Figures.NextId, town.CivilizationId, founder.CultureId, "Corrin", Sex.Female, -30)
            {
                ResidenceSettlementId = town.Id,
            };
            world.Figures.Add(next);
            Undertakings.EndAtDeath(world, founder, 8);
            founder.DeathYear = 8;
            world.Civilizations[town.CivilizationId].CurrentRulerId = next.Id;
            HousesOfLetters.Tick(world, 9);

            if (Undertakings.Current(next) is not { Kind: UndertakingKind.Founding } heir) continue;
            carriedOn++;
            Assert.Equal(done, heir.Progress);
            Assert.Equal(work.RequiredProgress, heir.RequiredProgress);
            Assert.Equal(EventKind.FigureDied, heir.MotiveSourceKind);
        }

        _out.WriteLine($"{begun} of {worlds} began, {carriedOn} were carried on");
        Assert.InRange(begun, 5, worlds / 2);
        Assert.True(carriedOn > 0);
    }

    // -----------------------------------------------------------------------
    // Reading the record
    // -----------------------------------------------------------------------

    private static void CheckLoss(WorldState world, HouseOfLetters house, HistoryEvent line)
    {
        Assert.Equal(house.EndYear, line.Year);
        EntityId[] named = line.Extra?.ToArray() ?? Array.Empty<EntityId>();
        EntityId[] lost = world.Artifacts
            .Where(work => work.Provenance.Any(entry => entry.LostWithId == house.Id)
                || work.TomeContents?.Copies.Any(copy => copy.LostWithId == house.Id) == true)
            .Select(work => work.Id).ToArray();
        Assert.Equal(lost, named);

        Assert.DoesNotContain(world.Chronicle.Events, entry =>
            entry.Year == line.Year
            && entry.Location == house.SettlementId
            && entry.Kind is EventKind.ArtifactLost or EventKind.ArtifactDestroyed or EventKind.ArtifactCopyLost
            && lost.Contains(entry.Subject));

        string told = world.Narrate(line);
        Assert.Contains(house.Name, told);
        if (lost.Length > 0) Assert.Contains(world.NameOf(lost[0]), told);
    }

    private static int PeopleIn(WorldState world, EntityId town, int year)
    {
        SeriesLog.Series people = world.Series.All.First(one =>
            one.Entity == town && one.Measure.Name == "population");
        return (int)people.Values[Math.Max(0, year - 1 - people.FromYear)];
    }

    private static int WorksIn(WorldState world, EntityId town, int year) =>
        world.Artifacts.Count(work => KeptAt(work, town, year) || KeptAt(work, town, year - 1));

    private static bool KeptAt(Artifact work, EntityId town, int year)
    {
        if (work.TomeContents is not { } contents) return false;
        if (contents.Copies.Any(copy => copy.SettlementId == town && copy.SurvivedTo(year))) return true;

        ArtifactHolding? last = work.Provenance.LastOrDefault(entry => entry.Year <= year);
        return last is not null && last.SettlementId == town;
    }
}
