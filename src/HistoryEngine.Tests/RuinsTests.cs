using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>What is left of abandoned places, and how the wild takes them back.</summary>
public sealed class RuinsTests
{
    private const WorldFeatures Both = WorldFeatures.Ruins | WorldFeatures.Reclaim;

    /// <summary>Seed 42 has given up five of its towns by the year 300.</summary>
    private static WorldConfig Config(WorldFeatures features) => new()
    {
        Seed = 42, Years = 300, WorldSize = 4096, InitialCivilizations = 8, MapRasterResolution = 32, Features = features,
    };

    private static readonly Lazy<WorldExport> Plain = new(() => HistoryRun.Execute(Config(WorldFeatures.None)).ToExport());
    private static readonly Lazy<WorldExport> Told = new(() => HistoryRun.Execute(Config(Both)).ToExport());

    [Fact]
    public void TheyChangeNothingButTheirOwnPartOfTheFile()
    {
        Assert.Null(Plain.Value.Features);
        Assert.Equal(
            WorldExporter.Fingerprint(Plain.Value),
            WorldExporter.Fingerprint(Told.Value with { Meta = Plain.Value.Meta, Features = null }));
    }

    [Fact]
    public void EveryAbandonedTownIsThereWithACauseThatRestsOnItsOwnEvents()
    {
        WorldExport world = Told.Value;
        IReadOnlyList<ExportRuin> places = world.Features!.Ruins!.Places;
        var gone = world.Settlements.Where(town => town.AbandonedYear is not null).ToList();
        Assert.NotEmpty(gone);
        Assert.Equal(gone.Select(town => town.Id), places.Where(place => place.Id.Kind == EntityKind.Settlement).Select(place => place.Id));

        foreach (ExportRuin place in places)
        {
            Assert.NotEmpty(place.CauseEventIds);
            Assert.Equal(place.CauseEventIds.OrderBy(id => id), place.CauseEventIds);
            Assert.All(place.CauseEventIds.Concat(place.Traces.Select(trace => trace.EventId)), id =>
                Assert.True(world.Events[id].Year <= place.Year, $"event {id} is later than the end of {place.Id}"));
            Assert.True(place.Traces.Count <= 3);
            Assert.Equal(place.Traces.Count, place.Traces.Select(trace => trace.Kind).Distinct().Count());
        }

        foreach (ExportRuin place in places.Where(place => place.Id.Kind == EntityKind.Settlement))
        {
            var town = gone.Single(one => one.Id == place.Id);
            Assert.Equal(town.AbandonedYear, place.Year);
            Assert.Equal(town.PeakPopulation, place.HeightPeople);
            Assert.True(place.EndPeople <= place.HeightPeople);
            // What is told of it is told of this town, or of a route or a work of its own.
            Assert.All(place.CauseEventIds, id => Assert.Contains(place.Id, new[] { world.Events[id].Subject, world.Events[id].Object, world.Events[id].Location }));
        }
    }

    [Fact]
    public void WhatStandsIsWhatTheTownHad()
    {
        WorldExport world = Told.Value;
        foreach (ExportRuin place in world.Features!.Ruins!.Places.Where(place => place.Id.Kind == EntityKind.Settlement))
        {
            Assert.Equal(RemainKind.Houses, place.Remains[0].Kind);
            bool stands = place.Remains.Any(part => part.State <= RemainState.Broken
                && (part.Kind is RemainKind.Walls or RemainKind.Keep or RemainKind.Temple or RemainKind.Letters));
            Assert.Equal(stands ? (RemainState)Math.Min(1, (int)place.Remains[0].State) : place.Remains[0].State, place.State);
            Assert.False(place.LeftBehind is not null && place.Traces.Any(trace => trace.Kind == TraceKind.PackedUp));
            bool walled = world.Events.Any(e => e.Kind == EventKind.SettlementFortified && e.Subject == place.Id)
                || world.Settlements.Single(town => town.Id == place.Id).IsFortified;
            Assert.Equal(walled, place.Remains.Any(part => part.Kind == RemainKind.Walls));
            Assert.Equal(
                world.HolySites.Where(site => site.SettlementId == place.Id).Select(site => (EntityId?)site.Id),
                place.Remains.Where(part => part.Kind == RemainKind.Temple).Select(part => part.Of));
        }
    }

    /// <summary>A fire, worn fields and a dead mine are told of the town, so its ruin can show them.</summary>
    [Fact]
    public void WhatTheLandAndTheFiresDidIsToldOfTheirTown()
    {
        HistoryRun run = HistoryRun.Execute(
            Config(WorldFeatures.Ruins | WorldFeatures.TownFires | WorldFeatures.Land | WorldFeatures.Mines) with { Seed = 3 });
        WorldExport world = run.ToExport();
        IReadOnlyList<ExportRuin> places = world.Features!.Ruins!.Places;
        Assert.Contains(places, place => place.Traces.Any(trace => trace.Kind == TraceKind.Burned));

        // A library that burned with half its town names the loss and then the fire.
        List<ExportRuin> burned = places.Where(place => place.Cause == RuinCause.Fire && place.Id.Kind != EntityKind.Settlement).ToList();
        Assert.NotEmpty(burned);
        Assert.All(burned, place => Assert.Equal(
            new[] { EventKind.HouseOfLettersLost, EventKind.TownBurned },
            place.CauseEventIds.Select(id => world.Events[id].Kind)));

        // One of each after the export, because no short history is sure to have all four.
        EventKind[] kinds = { EventKind.TownBurned, EventKind.FieldsWornOut, EventKind.MineWorkedOut, EventKind.SeamFound };
        Settlement town = run.World.Settlements.First();
        int before = run.World.Chronicle.Events.Count;
        foreach (EventKind kind in kinds) run.World.Chronicle.Record(run.World.EndYear, kind, town.Id);
        Assert.Equal(kinds, new Remains(run.World).Told(town).Where(entry => entry.Id >= before).Select(entry => entry.Kind));
    }

    [Fact]
    public void ThingsWear()
    {
        Assert.Equal(RemainState.Whole, Remains.StateAt(0, 100, 60, 100));
        Assert.Equal(RemainState.Broken, Remains.StateAt(0, 100, 60, 120));
        Assert.Equal(RemainState.Footings, Remains.StateAt(0, 100, 60, 140));
        Assert.Equal(RemainState.Mound, Remains.StateAt(0, 100, 60, 160));
        Assert.Equal(RemainState.Broken, Remains.StateAt(0.25, 100, 1200, 100));
        // Dry ground keeps, wet heat does not, and stone minds neither as much.
        Assert.True(Remains.Weather(Biome.Desert, BuildingMaterial.Timber) > Remains.Weather(Biome.Desert, BuildingMaterial.Stone));
        Assert.True(Remains.Weather(Biome.TropicalForest, BuildingMaterial.Timber) < Remains.Weather(Biome.TropicalForest, BuildingMaterial.Stone));
    }

    [Fact]
    public void TheWildTakesOnlyWhatIsAbandoned()
    {
        WorldExport world = Told.Value;
        ExportReclaim wild = world.Features!.Reclaim!;
        Assert.All(wild.Towns, town => Assert.Equal(town.Since, world.Settlements.Single(one => one.Id == town.Id).AbandonedYear));
        Assert.All(wild.Towns, town => Assert.Null(town.Remains));
        Assert.All(wild.Ways, way => Assert.Equal(way.Since, world.TradeRoutes.Single(one => one.Id == way.Id).EndedYear));
        Assert.All(wild.Ways, way => Assert.Equal(way.Surface == WaySurface.Path, way.BridgesFallAfter is null));
        var lived = world.Settlements.Where(town => town.AbandonedYear is null).Select(town => town.RegionId).ToHashSet();
        Assert.All(wild.Regions, region => Assert.DoesNotContain(region.Id, lived));
        Assert.All(wild.Lands, land => Assert.True(land.ScrubAfter < land.GrownAfter));
    }

    [Fact]
    public void AloneItSaysWhatEachTownLeaves()
    {
        ExportFeatures features = HistoryRun.Execute(Config(WorldFeatures.Reclaim)).ToExport().Features!;
        Assert.Null(features.Ruins);
        Assert.All(features.Reclaim!.Towns, town => Assert.NotEmpty(town.Remains!));
    }

    [Fact]
    public void AWorldThatEndedIsAllRuins()
    {
        string folder = Directory.CreateTempSubdirectory("historia-ruins-").FullName;
        PeoplePack pack;
        try
        {
            File.WriteAllText(Path.Combine(folder, PeoplePack.FileName), """
                {"format":1,"others":3,"ending":{"name":"The Long Quiet","text":"The bells stopped."},
                 "peoples":[{"id":"a","name":"Aans","capital":"Aanholt","homeland":{"x":900,"z":1000}}]}
                """);
            pack = PeoplePack.Load(folder);
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }

        WorldExport world = HistoryRun.Execute(
            // Seed 42 has only sea lanes here, which leave no road to grow over.
            new WorldConfig { Seed = 7, Years = 150, WorldSize = 2048, MapRasterResolution = 32, Features = Both }.WithPeoples(pack), peoples: pack).ToExport();
        ExportFeatures features = world.Features!;
        int ended = world.Events.Single(e => e.Kind == EventKind.WorldEnded).Id;
        var last = features.Ruins!.Places.Where(place => place.Cause == RuinCause.Ending && place.Id.Kind == EntityKind.Settlement).ToList();
        Assert.Equal(world.Settlements.Count(town => town.AbandonedYear == world.Meta.EndYear), last.Count);
        Assert.NotEmpty(last);
        Assert.All(last, place => Assert.Contains(ended, place.CauseEventIds));
        Assert.All(last, place => Assert.Contains(place.Traces, trace => trace.Kind == TraceKind.LeftInADay));
        Assert.True(features.Reclaim!.Ways.Count > 0 && features.Reclaim.Regions.Count > 0);
    }
}
