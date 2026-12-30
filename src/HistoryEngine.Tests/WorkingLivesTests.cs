using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>People named on the work they led, common trades, and what a working life can come to (#144).</summary>
public sealed class WorkingLivesTests
{
    private const WorldFeatures Both = WorldFeatures.WorkingLives | WorldFeatures.CommonTrades;

    private static HistoryRun Run(WorldFeatures features) =>
        HistoryRun.Execute(TestWorlds.Standard(42) with { Years = 300, Features = features });

    private static readonly Lazy<HistoryRun> On = new(() => Run(Both));

    private static readonly HashSet<EventKind> Named = new()
    {
        EventKind.RoadBuilt, EventKind.RoadPaved, EventKind.SettlementFortified, EventKind.TradeRouteOpened, EventKind.HolySiteFounded,
        EventKind.SeamFound, EventKind.OreFoundAfar, EventKind.FisheryReturned,
    };

    private static IEnumerable<HistoryEvent> Turns(WorldState world) =>
        world.Chronicle.Events.Where(entry => FeatureNames.Owner(entry.Kind) == WorldFeatures.WorkingLives);

    [Fact]
    public void WhoeverIsNamedWasAliveAndGrown()
    {
        WorldState world = On.Value.World;
        int named = 0;
        foreach (HistoryEvent entry in world.Chronicle.Events.Where(entry => Named.Contains(entry.Kind)))
        {
            foreach (EntityId id in (entry.Extra ?? Array.Empty<EntityId>()).Where(id => id.Kind == EntityKind.Figure))
            {
                Figure figure = world.Figures[id];
                Assert.True(figure.AgeIn(entry.Year) >= 18);
                Assert.True(figure.DeathYear is null || figure.DeathYear >= entry.Year);
                named++;
            }
        }

        Assert.True(named > 0, "Nobody was named on any work.");
    }

    [Fact]
    public void ALifeHasFewTurns()
    {
        WorldState world = On.Value.World;
        Assert.NotEmpty(Turns(world));
        Assert.All(world.Features.WorkingLives!.Lives.Values, life =>
        {
            Assert.InRange(life.Turns.Count, 0, WorkingLives.MostTurns);
            Assert.Equal(life.Turns.OrderBy(year => year), life.Turns);
        });

        int grown = world.Figures.Count(one => (one.DeathYear ?? world.EndYear) - one.BirthYear >= 16);
        int told = world.Features.WorkingLives!.Lives.Values.Count(life => life.Turns.Count > 0);
        Assert.True(told * 2 < grown, "Most lives stay ordinary.");
    }

    [Fact]
    public void ADebtEndsOnceWithTheOneItWasOwedTo()
    {
        var owed = new Dictionary<EntityId, EntityId>();
        foreach (HistoryEvent entry in Turns(On.Value.World))
        {
            if (entry.Kind == EventKind.FortuneLost && entry.Extra is { Count: > 0 }) owed.Add(entry.Subject, entry.Extra[0]);
            if (entry.Kind is not (EventKind.DebtPaid or EventKind.DebtUnpaid)) continue;
            Assert.True(owed.Remove(entry.Subject, out EntityId lender), "Nobody pays what they never owed.");
            Assert.Equal(lender, entry.Object);
        }
    }

    [Fact]
    public void ASavedBookIsARealOne()
    {
        WorldState world = On.Value.World;
        Assert.All(Turns(world).Where(entry => entry.Kind == EventKind.BookSaved), entry =>
        {
            Artifact book = world.Artifacts[entry.Object];
            Assert.NotNull(book.TomeContents);
            Assert.True(book.CreatedYear < entry.Year);
            Assert.True(book.LostYear is null || book.LostYear >= entry.Year);
        });
    }

    [Fact]
    public void CommonTradesAreNotForTheHousesThatRule()
    {
        List<Figure> common = On.Value.World.Figures.Where(one => Occupations.IsCommon(one.Occupation)).ToList();
        Assert.NotEmpty(common);
        Assert.All(common, one => Assert.True(one.DynastyId.IsNone));
        Assert.True(common.Count * 5 < On.Value.World.Figures.Count, "The chronicle does not fill up with them.");
    }

    [Fact]
    public void WithoutTheFeaturesThereIsNothingOfThem()
    {
        WorldState world = HistoryRun.Execute(TestWorlds.Small()).World;
        Assert.Null(world.Features.WorkingLives);
        Assert.Empty(Turns(world));
        Assert.DoesNotContain(world.Figures, one => Occupations.IsCommon(one.Occupation));
        Assert.DoesNotContain(world.Chronicle.Events, entry => Named.Contains(entry.Kind) && entry.Extra is not null);
    }

    [Fact]
    public void TheSameSeedTellsTheSameLives() => Assert.Equal(
        On.Value.World.Chronicle.Events.Select(entry => entry.ToString()), Run(Both).World.Chronicle.Events.Select(entry => entry.ToString()));

    [Fact]
    public void APartnershipEndsWithADeath()
    {
        WorldState world = On.Value.World;
        Assert.Contains(Turns(world), entry => entry.Kind == EventKind.PartnersMade
            && (world.Figures[entry.Subject].DeathYear < world.EndYear - 1 || world.Figures[entry.Object].DeathYear < world.EndYear - 1));
        Assert.All(world.Features.WorkingLives!.Lives.Values.Where(life => !life.Partner.IsNone), life =>
            Assert.True(world.Figures[life.Partner].DeathYear is null || world.Figures[life.Partner].DeathYear >= world.EndYear - 1));
    }

    [Fact]
    public void AHistoryPutDownAndTakenUpAgainIsTheSame()
    {
        string directory = Directory.CreateTempSubdirectory("historia-working-lives-").FullName;
        try
        {
            string path = Path.Combine(directory, "world.json.gz");
            HistoryRun first = HistoryRun.Execute(TestWorlds.Standard(42) with { Years = 125, Features = Both });
            Assert.NotEmpty(first.World.Features.WorkingLives!.Lives);
            WorldFile.Write(path, first.ToStreamedExport());
            first.SaveState(path);

            Assert.Equal(WorldExporter.ToJson(On.Value.ToExport()), WorldExporter.ToJson(HistoryRun.Continue(path, 300).ToExport()));
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }
}
