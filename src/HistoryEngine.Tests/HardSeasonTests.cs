using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Seasons that matter, with <c>--with hard-seasons</c> (#440, step 3).</summary>
public sealed class HardSeasonTests
{
    private static readonly Lazy<HistoryRun> Shared = new(() => Run(42, 300));

    private static HistoryRun Run(ulong seed, int years, int harshness = WorldConfig.UsualHarshness, WorldFeatures features = WorldFeatures.HardSeasons) =>
        HistoryRun.Execute(new WorldConfig
        {
            Seed = seed, Years = years, MapRasterResolution = 32, Features = features, SeasonHarshness = harshness,
        });

    private static WorldState World => Shared.Value.World;

    private static HardSeasons State => World.Features.HardSeasons!;

    private static SeasonPlace PlaceOf(WorldState world, EntityId region) => world.SeasonPlaceOf(world.Regions[region]);

    private static int Dead(HistoryRun run) => run.World.Features.HardSeasons!.Towns.Values.Sum(one => one.HungerDead + one.WinterDead);

    [Fact]
    public void HungerComesInTheQuarterBeforeTheHarvestAndSaysWhatSpoiledIt()
    {
        var hungers = World.Chronicle.Events.Where(one => one.Kind == EventKind.SettlementFamine).ToList();
        Assert.NotEmpty(hungers);
        Assert.All(hungers, one => Assert.Contains(one.Data![Narration.VoiceDataKey], new[] { "frost", "rain", "drought" }));
        Assert.All(World.Regions, region =>
        {
            SeasonPlace place = World.SeasonPlaceOf(region);
            Assert.Equal((place.Hungry + 1) % 4, place.Harvest);
            Assert.All(place.Open, open => Assert.InRange(open, 0.0, 1.0));
        });
    }

    [Fact]
    public void AWinterKillsOnlyWhereItIsCold()
    {
        var frozen = State.Towns.Where(pair => pair.Value.WinterDead > 0).ToList();
        Assert.NotEmpty(frozen);
        Assert.All(frozen, pair => Assert.NotNull(PlaceOf(World, World.Settlements[pair.Key].RegionId).Winter));
        Assert.Contains(World.Regions, region => World.SeasonPlaceOf(region).Winter is null);
    }

    [Fact]
    public void StoresAreEatenAndSavePeople()
    {
        Settlement town = World.Settlements.First(one => one.IsActive && one.Population > 500);
        var full = new TownStores { Filled = 0.5, Owed = 100, OwedFor = 0.2 };
        var empty = new TownStores { Filled = 0.0, Owed = 100, OwedFor = 0.2 };
        int fed = State.Hunger(town, full), starved = State.Hunger(town, empty);
        Assert.True(fed < starved / 2, $"{fed} against {starved}");
        Assert.True(full.Filled < 0.5);
        Assert.Equal(starved - fed, full.Saved);
        Assert.Equal(0, full.Owed);
        Assert.True(State.Towns.Values.Sum(one => one.Saved) > 0);
    }

    [Fact]
    public void TheDeadOfTheSeasonsAreTheOnesTheTownsCount()
    {
        Assert.Equal(State.Bad.Sum(one => one.Dead), Dead(Shared.Value));
        Assert.All(State.Bad, one => Assert.True(one.Dead > 0 && one.Towns > 0));
    }

    [Fact]
    public void AHarsherWorldLosesMoreAndAGentleOneNobody()
    {
        HistoryRun none = Run(42, 150, 0), usual = Run(42, 150), harsh = Run(42, 150, 200);
        Assert.Equal(0, Dead(none));
        Assert.DoesNotContain(none.World.Chronicle.Events, one => one.Kind == EventKind.SettlementFamine);
        Assert.InRange(Dead(usual), 1, Dead(harsh) - 1);
    }

    [Fact]
    public void RealmsLearnAndWhoBrokeAwayKnowsWhatItsPeopleKnew()
    {
        Assert.All(State.Realms.Values, one => Assert.InRange(one.Readiness, 0.0, 1.0));
        Assert.Contains(State.Realms.Values, one => one.HardYears > 0 && one.Readiness > 0.1);
        Assert.Equal(
            State.Realms.Values.Sum(one => one.Reached.Count) > 0,
            World.Chronicle.Events.Any(one => one.Kind == EventKind.WintersLearned));

        // Who has learned more has room for more.
        Civilization least = World.ActiveCivilizations().MinBy(one => State.ReadinessOf(one.Id))!, most = World.ActiveCivilizations().MaxBy(one => State.ReadinessOf(one.Id))!;
        Assert.True(State.Room(World.ActiveSettlementsOf(least).First()) < State.Room(World.ActiveSettlementsOf(most).First()));

        // A new realm on towns another one has taught.
        Civilization realm = World.ActiveCivilizations().OrderByDescending(one => State.ReadinessOf(one.Id)).First();
        RealmStores known = State.Realms[realm.Id];
        EntityId other = World.Civilizations.First(one => one.Id != realm.Id && State.Realms.ContainsKey(one.Id)).Id;
        try
        {
            foreach (Settlement town in World.ActiveSettlementsOf(realm)) State.Of(town).RealmId = other;
            State.Realms.Remove(realm.Id);
            double taught = State.ReadinessOf(other);
            State.Learn(World, realm);
            Assert.InRange(State.ReadinessOf(realm.Id), taught - 0.03, taught + 0.03);
        }
        finally
        {
            foreach (Settlement town in World.ActiveSettlementsOf(realm)) State.Of(town).RealmId = realm.Id;
            State.Realms[realm.Id] = known;
        }
    }

    [Fact]
    public void AWarAtHarvestCostsFoodAndIsToldOnceForEachWar()
    {
        var told = World.Chronicle.Events.Where(one => one.Kind == EventKind.HarvestLeftStanding).ToList();
        Assert.Equal(told.Count, told.Select(one => (one.Subject, one.Extra![0])).Distinct().Count());

        Civilization realm = World.ActiveCivilizations().First(one => World.Settlements.Contains(one.CapitalId));
        War war = World.Wars.Last();
        State.ToldOf.Remove(realm.Id);
        Settlement town = World.ActiveSettlementsOf(realm).First();
        int harvest = PlaceOf(World, World.Settlements[realm.CapitalId].RegionId).Harvest;
        double was = State.Of(town).Uncut;
        try
        {
            State.Of(town).Uncut = 0.0;
            State.LeaveInField(World, war, realm, (harvest + 1) % 4);
            Assert.Equal(0.0, State.Of(town).Uncut);
            Assert.True(State.LeaveInField(World, war, realm, harvest));
            Assert.True(State.Of(town).Uncut > 0.0);
            Assert.False(State.LeaveInField(World, war, realm, harvest));
            Assert.False(State.LeaveInField(World, World.Wars.First(), realm, harvest));
        }
        finally
        {
            State.Of(town).Uncut = was;
        }
    }

    [Fact]
    public void ClosedRoadsCarryLessAndKeepSicknessBack()
    {
        var towns = World.Settlements.Where(one => one.IsActive).ToList();
        Settlement shut = towns.MinBy(one => PlaceOf(World, one.RegionId).OpenYear)!, open = towns.MaxBy(one => PlaceOf(World, one.RegionId).OpenYear)!;
        Assert.True(HardSeasons.Passage(World, shut, open, true) < HardSeasons.Passage(World, open, open, true));
        IReadOnlyList<double> days = PlaceOf(World, shut.RegionId).Open;
        int worst = Enumerable.Range(0, 4).MinBy(one => days[one]), best = Enumerable.Range(0, 4).MaxBy(one => days[one]);
        Assert.True(HardSeasons.Crossing(World, shut, shut, worst) < HardSeasons.Crossing(World, shut, shut, best));
    }

    [Fact]
    public void AHistoryPutDownAndTakenUpAgainIsTheSame()
    {
        string folder = Directory.CreateTempSubdirectory("historia-seasons-").FullName;
        try
        {
            string path = Path.Combine(folder, "world.json.gz");
            HistoryRun first = Run(42, 60, 150);
            WorldFile.Write(path, first.ToStreamedExport());
            first.SaveState(path);
            Assert.Equal(WorldExporter.ToJson(Run(42, 140, 150).ToExport()), WorldExporter.ToJson(HistoryRun.Continue(path, 140).ToExport()));
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    [Fact]
    public void TheHarshnessIsPartOfTheRecipeOnlyWhereItSaysSomething()
    {
        WorldExport usual = Run(42, 5).ToExport(), harsh = Run(42, 5, 150).ToExport(), without = Run(42, 5, 150, WorldFeatures.None).ToExport();
        Assert.Null(usual.Meta.Generation!.SeasonHarshness);
        Assert.Equal(150, harsh.Meta.Generation!.SeasonHarshness);
        Assert.Null(without.Meta.Generation!.SeasonHarshness);
        Assert.NotEqual(usual.Meta.ConfigHash, harsh.Meta.ConfigHash);
        Assert.Equal(Run(42, 5, features: WorldFeatures.None).ToExport().Meta.ConfigHash, without.Meta.ConfigHash);
        Assert.Throws<InvalidOperationException>(() => Run(42, 5, WorldConfig.MostHarshness + 1));
    }
}
