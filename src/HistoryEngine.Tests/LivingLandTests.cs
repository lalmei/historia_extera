using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Land that tires and seams that run out: <see cref="WorldFeatures.Land"/> and <see cref="WorldFeatures.Mines"/>.</summary>
public sealed class LivingLandTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("historia-land-").FullName;

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    private static WorldState New(WorldFeatures features) =>
        WorldBuilder.Create(TestWorlds.Standard() with { Features = features });

    private static void Tick(ISystem system, WorldState world, int from, int years)
    {
        for (int year = from; year < from + years; year++) system.Tick(world, Stamp.Opening(year));
    }

    private static Settlement TownWith(WorldState world, Func<Region, bool> ground) =>
        world.Settlements.First(town => ground(world.Regions[town.RegionId]));

    [Fact]
    public void CrowdedFieldsAndWoodsWearOutAndComeBackWhenPeopleLeave()
    {
        WorldState world = New(WorldFeatures.Land);
        Settlement town = TownWith(world, Crafts.HasTimber);
        Region region = world.Regions[town.RegionId];
        town.Population = 30_000;

        var system = new LandSystem();
        Tick(system, world, 1, 300);

        Country country = world.Features.Land!.Countries[region.Id];
        Assert.True(country.Soil < 0.45, $"soil {country.Soil}");
        Assert.True(country.Woods < LandState.Bare, $"woods {country.Woods}");
        Assert.False(Crafts.HasTimber(world, region));
        Assert.True(world.Features.Land.Yield(town) < 0.75);
        Assert.Single(world.Chronicle.Events, e => e.Kind == EventKind.FieldsWornOut);
        Assert.Single(world.Chronicle.Events, e => e.Kind == EventKind.LastWoodFelled);

        town.AbandonedYear = 301;
        Tick(system, world, 301, 60);
        Assert.InRange(country.Soil, 0.5, 0.95);
        Tick(system, world, 361, 400);
        Assert.True(country.Soil > 0.95 && country.Woods > 0.9);
        Assert.True(Crafts.HasTimber(world, region));
        Assert.Single(world.Chronicle.Events, e => e.Kind == EventKind.CountryGrownOver);
    }

    [Fact]
    public void AVillageHardlyMarksItsCountry()
    {
        WorldState world = New(WorldFeatures.Land);
        Settlement town = TownWith(world, region => region.Fertility > 0.4);
        town.Population = 200;

        Tick(new LandSystem(), world, 1, 400);

        Country country = world.Features.Land!.Countries[town.RegionId];
        Assert.True(country.Soil > 0.75, $"soil {country.Soil}");
        Assert.True(country.Woods > 0.9, $"woods {country.Woods}");
        Assert.True(world.Features.Land.Yield(town) > 0.9);
    }

    [Fact]
    public void AMineIsWorkedOutAndItsTownFindsAnotherTrade()
    {
        WorldState world = New(WorldFeatures.Mines);
        Settlement town = world.Settlements[0];
        town.Population = 6_000;
        town.Specialization = SettlementSpecialization.Mining;

        var system = new MineSystem();
        Tick(system, world, 1, 1);
        Deposit deposit = world.Features.Mines!.Deposits[town.RegionId];
        double fresh = world.Features.Mines.Yield(town);
        Assert.True(fresh > 0.7);
        Assert.InRange(deposit.Seams.Count, 1, 3);

        int year = 2;
        for (; year < 6000 && town.Specialization == SettlementSpecialization.Mining; year++) Tick(system, world, year, 1);

        Assert.Equal(SettlementSpecialization.None, town.Specialization);
        Assert.True(world.Features.Mines.WorkedOut(town.RegionId));
        Assert.All(deposit.Seams, seam => Assert.NotNull(seam.GaveOutYear));
        Assert.Contains(world.Chronicle.Events, e => e.Kind == EventKind.MineWorkedOut && e.Subject == town.Id);
        Assert.False(Crafts.SupplyAt(world, town).Ore);
        Assert.Equal(1.0, world.Features.Mines.Yield(town));

        town.Specialization = SettlementSpecialization.Mining;
        Assert.True(world.Features.Mines.Yield(town) < fresh / 2);
    }

    [Fact]
    public void ARushMovesPeopleAndInventsNone()
    {
        WorldState world = New(WorldFeatures.Mines);
        foreach (Settlement town in world.Settlements)
        {
            town.Population = 3_000;
            town.Specialization = SettlementSpecialization.Mining;
        }

        int before = world.Settlements.Sum(town => town.Population);
        Tick(new MineSystem(), world, 1, 1500);

        Assert.Contains(world.Chronicle.Events, e => e.Kind == EventKind.MiningRush);
        Assert.Equal(before, world.Settlements.Sum(town => town.Population));
    }

    [Theory]
    [InlineData(WorldFeatures.Land)]
    [InlineData(WorldFeatures.Mines)]
    [InlineData(WorldFeatures.Land | WorldFeatures.Mines)]
    public void ItIsExportedRepeatableAndCanBeCarriedOnFromDisk(WorldFeatures features)
    {
        WorldConfig config = TestWorlds.Standard(3) with { Years = 220, Features = features };
        WorldExport export = HistoryRun.Execute(config).ToExport();
        string whole = WorldExporter.ToJson(export);

        Assert.Equal(features.HasFlag(WorldFeatures.Land), export.Features!.Land is { Countries.Count: > 0 });
        Assert.Equal(features.HasFlag(WorldFeatures.Mines), export.Features.Mines is { Deposits.Count: > 0 });

        HistoryRun half = HistoryRun.Execute(config with { Years = 130 });
        string path = Path.Combine(_directory, "world.json.gz");
        WorldFile.Write(path, half.ToExport());
        half.SaveState(path);
        Assert.Equal(whole, WorldExporter.ToJson(HistoryRun.Continue(path, 220).ToExport()));
    }
}
