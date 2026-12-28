using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Peoples who follow their herds, with <c>--with nomads</c> (#428).</summary>
public sealed class NomadTests
{
    // Seed 11 founds two of its realms on steppe.
    private static readonly Lazy<HistoryRun> Shared = new(() => Run(11, 220));

    private static HistoryRun Run(ulong seed, int years, WorldFeatures features = WorldFeatures.Nomads) =>
        HistoryRun.Execute(new WorldConfig { Seed = seed, Years = years, MapRasterResolution = 32, Features = features });

    private static WorldState World => Shared.Value.World;

    private static NomadState State => World.Features.Nomads!;

    [Fact]
    public void ARealmBornOnSteppeLivesWithItsHerdsAndTheOthersDoNot()
    {
        Assert.NotEmpty(State.Camps);
        foreach (Civilization realm in World.Civilizations)
        {
            // A realm that broke away later has the way of the people it came from.
            Settlement? first = World.Settlements.FirstOrDefault(one => one.FoundedBy == realm.Id && one.FoundedYear == realm.FoundedYear);
            if (first is null || realm.FoundedYear != World.StartYear) continue;
            bool steppe = World.Regions[first.RegionId].Biome == Biome.Steppe;
            Assert.Equal(steppe, State.Cultures.ContainsKey(realm.CultureId));
        }

        foreach (HerdingCamp camp in State.Camps.Values)
        {
            Assert.True(State.Cultures.ContainsKey(World.Cultures[World.Civilizations[World.Settlements[camp.TownId].FoundedBy].CultureId].Id));
        }
    }

    [Fact]
    public void TheyComeHomeEveryYearAndGoSomewhereElseInBetween()
    {
        int away = 0;
        foreach (HerdingCamp camp in State.Camps.Values)
        {
            Assert.All(camp.Years, one => Assert.Equal(4, one.Quarters.Count));
            Assert.All(camp.Years, one => Assert.Contains(camp.WinterId, one.Quarters));
            away += camp.Years.Count(one => one.Quarters.Any(place => place != camp.WinterId));
            foreach (EntityId place in camp.Years.SelectMany(one => one.Quarters)) Assert.True(NomadState.Grass(World.Regions[place]) > 0.0);
        }

        Assert.True(away > 0);
    }

    [Fact]
    public void OnlyThoseWhoStayedAreInTheWinterPlace()
    {
        HerdingCamp camp = State.Camps.Values.First(one => one.IsMoving && !one.Far.IsNone && World.Settlements[one.TownId].IsActive);
        Settlement town = World.Settlements[camp.TownId];
        EntityId was = camp.At;
        try
        {
            camp.At = camp.WinterId;
            Assert.Equal(town.Population, NomadState.Present(World, town));
            camp.At = camp.Far;
            Assert.InRange(NomadState.Present(World, town), (int)(town.Population * 0.14), (int)(town.Population * 0.16) + 1);
        }
        finally
        {
            camp.At = was;
        }
    }

    [Fact]
    public void WhoSettledIsTownsfolkForGood()
    {
        int settled = World.Chronicle.Events.Count(one => one.Kind == EventKind.HerdersSettled);
        Assert.Equal(State.Camps.Values.Count(one => !one.IsMoving), settled);
        Assert.All(State.Camps.Values.Where(one => !one.IsMoving), one =>
        {
            Assert.NotNull(one.Reason);
            Assert.False(one.IsAway);
            Assert.True(one.SettledYear - one.StartYear >= 10);
        });
        Assert.All(State.Camps.Values.Where(one => one.IsMoving), one => Assert.False(World.Settlements[one.TownId].IsFortified && one.StartYear == World.Settlements[one.TownId].FoundedYear));
    }

    [Fact]
    public void AWorldWithoutSteppePeoplesIsTheSameWithTheOption()
    {
        static IEnumerable<string> Log(HistoryRun run) => run.World.Chronicle.Events.Select(one => one.Signature());
        Assert.Equal(Log(Run(42, 60, WorldFeatures.None)), Log(Run(42, 60)));
    }

    [Fact]
    public void AHistoryPutDownAndTakenUpAgainIsTheSame()
    {
        string folder = Directory.CreateTempSubdirectory("historia-nomads-").FullName;
        try
        {
            string path = Path.Combine(folder, "world.json.gz");
            HistoryRun first = Run(11, 45);
            WorldFile.Write(path, first.ToStreamedExport());
            first.SaveState(path);
            Assert.Equal(WorldExporter.ToJson(Run(11, 130).ToExport()), WorldExporter.ToJson(HistoryRun.Continue(path, 130).ToExport()));
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    [Fact]
    public void TheSameSeedGivesTheSameRoundsAndTheExportHasThem()
    {
        static string Rounds(HistoryRun run) => string.Join(";", run.World.Features.Nomads!.Camps.Values.Select(one =>
            one.TownId + ":" + one.Herd + ":" + string.Join(",", one.Years.SelectMany(year => year.Quarters))));
        HistoryRun one = Run(11, 60);
        Assert.Equal(Rounds(one), Rounds(Run(11, 60)));
        ExportNomads made = one.ToExport().Features!.Nomads!;
        Assert.Equal(one.World.Features.Nomads!.Camps.Count, made.Camps.Count);
        Assert.Null(Run(11, 5, WorldFeatures.None).ToExport().Features);
    }
}
