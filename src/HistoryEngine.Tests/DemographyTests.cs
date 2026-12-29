using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Births, deaths and moves, with <c>--with births-and-deaths</c> (#429).</summary>
public sealed class DemographyTests
{
    private const WorldFeatures On = WorldFeatures.BirthsAndDeaths;

    private static readonly Lazy<WorldState> Shared = new(() => Run(2, 400, On));

    private static WorldState World => Shared.Value;

    private static Demography State => World.Features.Demography!;

    private static WorldState Run(ulong seed, int years, WorldFeatures features, int growth = WorldConfig.UsualGrowth) =>
        HistoryRun.Execute(new WorldConfig
        {
            Seed = seed, Years = years, MapRasterResolution = 32, Features = features, NaturalGrowth = growth,
        }).World;

    private static int People(WorldState world) => world.Settlements.Where(town => town.IsActive).Sum(town => town.Population);

    [Fact]
    public void BirthsDeathsAndMovesAddUpToThePeopleOfEveryTown()
    {
        Assert.NotEmpty(State.Towns);
        foreach (EntityId id in State.Towns.Keys)
        {
            IReadOnlyList<PeopleRow> rows = State.RowsOf(World.Settlements[id]);
            Assert.Equal(World.Settlements[id].Population, rows.Sum(row => row.Change));
            Assert.All(rows, row => Assert.True(row.Births >= 0 && row.Deaths >= 0 && row.Arrivals >= 0 && row.Departures >= 0));
            Assert.Equal(1.0, State.Towns[id].Ages.Sum(), 6);
        }
    }

    [Fact]
    public void AfterTheFirstCenturyNobodyComesWhoHasNotLeftATown()
    {
        for (int from = World.StartYear + 100; from < World.Year; from += 10)
        {
            int decade = from / 10;
            PeopleRow[] rows = State.Towns.Values.SelectMany(town => town.Rows).Where(row => row.Year / 10 == decade).ToArray();
            Assert.True(rows.Sum(row => row.Arrivals) <= rows.Sum(row => row.Departures) + (rows.Length * 10), $"{from}");
        }
    }

    [Fact]
    public void TownsBuryMoreOfTheirPeopleThanVillages()
    {
        static WorldState With(SettlementTier tier, out Settlement town)
        {
            WorldState world = Run(7, 2, On);
            town = world.Settlements[0];
            town.Tier = tier;
            return world;
        }

        double village = Demography.Toll(With(SettlementTier.Village, out Settlement one), one);
        double city = Demography.Toll(With(SettlementTier.City, out Settlement other), other);
        Assert.Equal(1.0, village);
        Assert.InRange(city, 1.3, 1.4);
    }

    [Fact]
    public void ApothecariesHelpALittleAndOnlyWithTheFeature()
    {
        Assert.True(Care.Plague > 0.95 && Care.Childbed < Care.Wound && Care.Childbed > 0.5);
        Settlement? kept = World.Settlements.FirstOrDefault(town => town.IsActive && Crafts.Supports(World, town, Craft.Apothecary));
        Settlement without = World.Settlements.First(town => town.IsActive && !Crafts.Supports(World, town, Craft.Apothecary));
        Assert.NotNull(kept);
        Assert.Equal(Care.Childbed, Care.In(World, kept!.Id, Care.Childbed));
        Assert.Equal(1.0, Care.In(World, without.Id, Care.Childbed));

        WorldState plain = Run(11, 5, WorldFeatures.None);
        Assert.All(plain.Settlements, town => Assert.Equal(1.0, Care.In(plain, town.Id, Care.Childbed)));
    }

    [Fact]
    public void AboutHalfOfAllChildrenDieBeforeFifteenAsInTheRecords()
    {
        double alive = 1.0;
        for (int age = 1; age <= 15; age++) alive *= 1.0 - Demography.Mortality(age, 0.012);
        Assert.InRange(1.0 - alive, 0.44, 0.49);

        // The crowd: the first year, and fourteen more.
        double crowd = 1.0 - Demography.InfantDeaths;
        for (int age = 1; age < 15; age++) crowd *= 1.0 - Demography.ChildDeaths;
        Assert.Equal(alive, crowd, 1);
        Assert.InRange(1.0 - crowd, 0.44, 0.49);
    }

    [Fact]
    public void GrowthIsSlowerThanWithoutItAndFollowsTheSetting()
    {
        int plain = People(Run(7, 150, WorldFeatures.None)), usual = People(Run(7, 150, On)), fast = People(Run(7, 150, On, 35));
        Assert.True(usual < plain, $"{usual} against {plain}");
        Assert.True(usual < fast, $"{usual} against {fast}");
        Assert.True(usual > 0);
    }

    [Fact]
    public void TheSettingIsHashedOnlyWithTheFeatureAndIsCheckedAndCarried()
    {
        var plain = new WorldConfig { NaturalGrowth = 10 };
        Assert.Equal(new WorldConfig().ConfigHash, plain.ConfigHash);
        var slow = new WorldConfig { NaturalGrowth = 10, Features = On };
        Assert.NotEqual(new WorldConfig { Features = On }.ConfigHash, slow.ConfigHash);
        Assert.Equal(10, ExportGenerationRecipe.FromConfig(slow).NaturalGrowth);
        Assert.Null(ExportGenerationRecipe.FromConfig(plain).NaturalGrowth);
        Assert.Throws<InvalidOperationException>(() => new WorldConfig { NaturalGrowth = 1 }.Validate());
        Assert.Throws<InvalidOperationException>(() => new WorldConfig { NaturalGrowth = 41 }.Validate());
    }

    [Fact]
    public void TheExportHasEveryTownAndNothingWithoutTheFeature()
    {
        ExportDemography told = ExportDemography.Of(World)!;
        Assert.Equal(State.Towns.Count, told.Towns.Count);
        Assert.All(told.Towns, one =>
        {
            Assert.Equal(World.Settlements[one.TownId].IsActive, one.Ages is not null);
            Assert.All(one.Rows, row => Assert.Equal(6, row.Count));
        });
        Assert.Null(ExportDemography.Of(Run(7, 2, WorldFeatures.None)));
    }

    [Fact]
    public void ItLivesWithHardSeasonsAndMovedGoods()
    {
        WorldState world = Run(7, 200, On | WorldFeatures.HardSeasons | WorldFeatures.MovedGoods | WorldFeatures.Refugees);
        Assert.True(People(world) > 0);
        Demography state = world.Features.Demography!;
        foreach (EntityId id in state.Towns.Keys)
        {
            Assert.Equal(world.Settlements[id].Population, state.RowsOf(world.Settlements[id]).Sum(row => row.Change));
        }
    }
}
