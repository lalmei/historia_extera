using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Hordes, with <c>--with hordes</c> (#428).</summary>
public sealed class HordeTests
{
    private const WorldFeatures On = WorldFeatures.Hordes | WorldFeatures.Nomads;

    // Seed 11 has the most herders.
    private static readonly Lazy<HistoryRun> Shared = new(() => Run(11, 340, On));

    private static HistoryRun Run(ulong seed, int years, WorldFeatures features) =>
        HistoryRun.Execute(new WorldConfig { Seed = seed, Years = years, MapRasterResolution = 32, Features = features });

    private static WorldState World => Shared.Value.World;

    private static List<Horde> All => World.Features.Hordes!.All;

    [Fact]
    public void OneAtATimeRidesAndItsMembersAreHerders()
    {
        Assert.NotEmpty(All);
        NomadState nomads = World.Features.Nomads!;
        foreach (Horde horde in All)
        {
            Assert.True(horde.Members.Count >= 3);
            Assert.Contains(horde.HomeId, horde.Members);
            Assert.All(horde.Members, id => Assert.True(nomads.Camps[id].Kind is CampKind.Steppe or CampKind.Desert));
            Assert.Equal(horde.ToYear is null, horde.End is null);
        }

        for (int i = 1; i < All.Count; i++) Assert.True(All[i].FromYear - All[i - 1].ToYear >= 40);
    }

    [Fact]
    public void TheyStrikeTownsOfOthersAndNeverThoseWhoPay()
    {
        Assert.Contains(All, horde => horde.Strikes.Count > 0);
        foreach (Horde horde in All)
        {
            foreach (HordeStrike strike in horde.Strikes)
            {
                Assert.DoesNotContain(strike.TownId, horde.Members);
                Assert.InRange(strike.Year, horde.FromYear, horde.ToYear ?? World.Year);
                Assert.True(strike.Won || strike.Dead == 0);
            }

            // Nobody comes back at once to a town that has nothing left.
            foreach (IGrouping<EntityId, HordeStrike> town in horde.Strikes.Where(one => one.Won).GroupBy(one => one.TownId))
            {
                Assert.All(town.Zip(town.Skip(1)), pair => Assert.True(pair.Second.Year - pair.First.Year >= 15));
            }

            Assert.All(horde.Tributes, paid => Assert.True(paid.Through >= paid.FromYear));
        }
    }

    [Fact]
    public void ARealmThatPaysHasTheChronicleSaySoAndTheExportHasEverything()
    {
        Assert.Equal(All.Sum(one => one.Tributes.Count), World.Chronicle.Events.Count(one => one.Kind == EventKind.HordePaid));
        Assert.Equal(All.Sum(one => one.Strikes.Count), World.Chronicle.Events.Count(one => one.Kind == EventKind.HordeStruck));
        ExportHordes made = Shared.Value.ToExport().Features!.Hordes!;
        Assert.Equal(All.Select(one => one.Members.Count), made.All.Select(one => one.MemberIds.Count));
    }

    [Fact]
    public void NobodyWritesOfHordesWithoutTheOption()
    {
        HistoryRun run = Run(11, 200, WorldFeatures.Nomads);
        Assert.Null(run.World.Features.Hordes);
        Assert.DoesNotContain(run.World.Chronicle.Events, one => (int)one.Kind is >= 1000 and <= 1009);
    }

    [Fact]
    public void AHistoryPutDownWhileAHordeRidesIsTheSame()
    {
        string folder = Directory.CreateTempSubdirectory("historia-hordes-").FullName;
        try
        {
            int until = All[0].FromYear - World.StartYear + 1;
            string path = Path.Combine(folder, "world.json.gz");
            HistoryRun first = Run(11, until, On);
            WorldFile.Write(path, first.ToStreamedExport());
            first.SaveState(path);
            Assert.Equal(WorldExporter.ToJson(Run(11, until + 60, On).ToExport()), WorldExporter.ToJson(HistoryRun.Continue(path, until + 60).ToExport()));
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }
}
