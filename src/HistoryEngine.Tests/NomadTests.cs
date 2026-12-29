using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Peoples of the steppe, the desert and the ice, with <c>--with nomads</c> (#428).</summary>
public sealed class NomadTests
{
    // Seed 11 has steppe, desert and tundra.
    private static readonly Lazy<HistoryRun> Shared = new(() => Run(11, 260));

    private static HistoryRun Run(ulong seed, int years, WorldFeatures features = WorldFeatures.Nomads) =>
        HistoryRun.Execute(new WorldConfig { Seed = seed, Years = years, MapRasterResolution = 32, Features = features });

    private static WorldState World => Shared.Value.World;

    private static NomadState State => World.Features.Nomads!;

    [Fact]
    public void TheLandARealmIsBornOnDecidesHowItLives()
    {
        Assert.NotEmpty(State.Camps);
        foreach (Civilization realm in World.Civilizations)
        {
            // A realm that broke away later has the way of the people it came from.
            Settlement? first = World.Settlements.FirstOrDefault(one => one.FoundedBy == realm.Id && one.FoundedYear == realm.FoundedYear);
            if (first is null || realm.FoundedYear != World.StartYear) continue;
            PeopleWay? way = World.Regions[first.RegionId].Biome switch
            {
                Biome.Steppe => PeopleWay.Herding, Biome.Desert => PeopleWay.Caravans, Biome.Tundra => PeopleWay.Ice, _ => null,
            };
            Assert.Equal(way, State.Cultures.TryGetValue(realm.CultureId, out PeopleWay lives) ? lives : null);
        }

        Assert.Equal(3, State.Cultures.Values.Distinct().Count());

        foreach (HerdingCamp camp in State.Camps.Values)
        {
            Region home = World.Regions[camp.WinterId];
            Assert.Equal(home.Biome == Biome.Desert, camp.Kind == CampKind.Desert);
            Assert.Equal(home.Biome == Biome.Tundra, camp.Kind is CampKind.Reindeer or CampKind.Coast);
            Assert.True(camp.Kind != CampKind.Coast || home.IsCoastal);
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
            foreach (EntityId place in camp.Years.SelectMany(one => one.Quarters)) Assert.True(NomadState.Worth(camp.Kind, World.Regions[place]) > 0.0);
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
    public void PeopleOfTheDesertBuildByTheRiversAndMoveElsewhere()
    {
        List<Settlement> desert = World.Settlements.Where(one => World.Regions[one.RegionId].Biome == Biome.Desert).ToList();
        List<Settlement> river = desert.Where(NomadState.ByRiver).ToList();
        Assert.NotEmpty(river);
        Assert.All(river.Where(one => one.FoundedYear != World.StartYear), one => Assert.False(State.Camps.ContainsKey(one.Id)));
        Assert.True(river.Count * 3 >= desert.Count);
    }

    [Fact]
    public void CaravansOfTheDesertLinkTwoTownsFarApart()
    {
        List<HerdingCamp> leaders = State.Camps.Values.Where(one => one.Caravans.Count > 0).ToList();
        Assert.NotEmpty(leaders);
        foreach (HerdingCamp camp in leaders)
        {
            Assert.Equal(CampKind.Desert, camp.Kind);
            foreach (Caravan road in camp.Caravans)
            {
                Settlement from = World.Settlements[road.FromId], to = World.Settlements[road.ToId];
                Assert.True(World.Distance(from.X, from.Z, to.X, to.Z) >= 900.0);
                Assert.DoesNotContain(camp.TownId, new[] { road.FromId, road.ToId });
            }
        }
    }

    [Fact]
    public void AWorldWithRoomForThemHasPeoplesOnTheMoveAndTheFirstRealmsStayAsMany()
    {
        // In seed 42 nobody begins on tundra without the option.
        WorldState without = Run(42, 5, WorldFeatures.None).World, with = Run(42, 40).World;
        Assert.DoesNotContain(without.Settlements, one => without.Regions[one.RegionId].Biome == Biome.Tundra);
        Assert.Contains(with.Features.Nomads!.Camps.Values, one => one.Kind is CampKind.Reindeer or CampKind.Coast);
        Assert.Equal(without.Civilizations.Count(one => one.FoundedYear == without.StartYear), with.Civilizations.Count(one => one.FoundedYear == with.StartYear));
    }

    [Fact]
    public void AClimateThatTurnsChangesHowPeopleLive()
    {
        // Seed 42 has a dry time in its third century, and a kinder one after it.
        WorldState world = Run(42, 280, WorldFeatures.Nomads | WorldFeatures.Climate).World;
        Assert.Contains(world.Features.Nomads!.Camps.Values, one => one.Reason == SettledFor.Climate);
        Assert.Contains(world.Chronicle.Events, one => one.Kind == EventKind.HerdersBegan && one.Data is { } data && data.TryGetValue(Narration.VoiceDataKey, out string? voice) && voice == "climate");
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
