using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Fires and foul water, heresies, techniques, signs before an ending, and rumours.</summary>
public sealed class LivingWorldTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("historia-living-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private static readonly Lazy<WorldState> Shared = new(() => HistoryRun.Execute(new WorldConfig
    {
        Seed = 42,
        Years = 450,
        WorldSize = 4096,
        InitialCivilizations = 8,
        MapRasterResolution = 32,
        Features = WorldFeatures.TownFires | WorldFeatures.Heresies | WorldFeatures.Learning | WorldFeatures.Rumours,
    }).World);

    private WorldState Ending(WorldFeatures features)
    {
        File.WriteAllText(Path.Combine(_folder, PeoplePack.FileName),
            """
            {"format":1,"others":2,"ending":{"name":"The Long Quiet","text":"The bells stopped."},"peoples":[
            {"id":"a","name":"Aans","capital":"Aanholt","homeland":{"x":900,"z":1000}}]}
            """);
        PeoplePack pack = PeoplePack.Load(_folder);
        return HistoryRun.Execute(
            new WorldConfig { Seed = 42, Years = 150, WorldSize = 2048, MapRasterResolution = 32, Features = features }
                .WithPeoples(pack),
            peoples: pack).World;
    }

    private static List<HistoryEvent> Signs(WorldState world) =>
        world.Chronicle.Events.Where(one => one.Kind is EventKind.OmenSeen or EventKind.OmenRemembered).ToList();

    [Fact]
    public void TownsBurnSickenAndAnswer()
    {
        TownFireState state = Shared.Value.Features.TownFires!;
        Assert.Contains(state.Calamities, one => one.Kind == TownCalamityKind.Fire);
        Assert.Contains(state.Calamities, one => one.Kind == TownCalamityKind.FoulWater);
        Assert.All(state.Calamities, one => Assert.InRange(one.Share, 0.0, 0.7));
        Assert.All(state.Towns, town => Assert.InRange(town.Value.Stone, 0.0, 0.92));
        Assert.All(state.Calamities.Where(one => one.AnsweredYear is not null), one => Assert.True(one.AnsweredYear > one.Year));

        // A town that was built again in stone is more of stone than it began.
        TownCalamity rebuilt = state.Calamities.First(one => one.InStone);
        Region region = Shared.Value.Regions[Shared.Value.Settlements[rebuilt.SettlementId].RegionId];
        Assert.True(state.Towns[rebuilt.SettlementId].Stone > TownFireSystem.StoneAtFirst(region));
    }

    [Fact]
    public void NobodyTeachesAgainstAFaithThatIsClosedOrGone()
    {
        WorldState world = Shared.Value;
        Assert.NotEmpty(world.Features.Heresies!.All);
        Assert.All(world.Features.Heresies.All, one =>
        {
            Religion faith = world.Religions[one.FaithId];
            Assert.False(faith.IsOnly);
            Assert.True(one.Year >= faith.FoundedYear);
            Assert.Contains(one.Claim, HeresySystem.Claims(faith.Character));
            Assert.Equal(one.EndedYear is null, one.End == HeresyEnd.None);
            Assert.Equal(one.End == HeresyEnd.BecameFaith, !one.BecameId.IsNone);
            if (!one.BecameId.IsNone) Assert.Equal(one.FaithId, world.Religions[one.BecameId].ParentId);
        });
    }

    [Fact]
    public void ATechniqueIsHeldByTheTownsThatAreCountedAsHoldingIt()
    {
        WorldState world = Shared.Value;
        LearningState learning = world.Features.Learning!;
        Assert.Contains(learning.Records, record => record.Turns.Count > 0);
        foreach (TechniqueRecord record in learning.Records)
        {
            Assert.Equal(record.Holders, learning.Known.Count(town => learning.Knows(town.Key, record.Technique)));
            if (record.Turns.Count > 0) Assert.Equal(TechniqueTurnKind.Found, record.Turns[0].Kind);
            for (int i = 1; i < record.Turns.Count; i++)
            {
                Assert.NotEqual(record.Turns[i].Kind == TechniqueTurnKind.Lost, record.Turns[i - 1].Kind == TechniqueTurnKind.Lost);
            }
        }
    }

    [Fact]
    public void KnowingMoreFeedsMoreAndKnowingNothingChangesNothing()
    {
        Settlement town = Shared.Value.Settlements.First();
        var learning = new LearningState();
        Assert.Equal(1.0, learning.Land(town));
        Assert.Equal(1.0, learning.Trade(town));
        learning.Known[town.Id] = (1 << (int)Technique.FieldRotation) | (1 << (int)Technique.Compass);
        Assert.Equal(1.07, learning.Land(town), 6);
        Assert.Equal(1.07, learning.Trade(town), 6);
    }

    [Fact]
    public void RumoursAreAboutRealEventsAndAreNeverInTheChronicle()
    {
        WorldState world = Shared.Value;
        Assert.DoesNotContain(world.Chronicle.Events, one => FeatureNames.Owner(one.Kind) == WorldFeatures.Rumours);

        IReadOnlyList<ExportRumour> rumours = ExportRumours.Of(world)!.All;
        Assert.NotEmpty(rumours);
        Assert.All(rumours, one =>
        {
            HistoryEvent about = world.Chronicle.Events[one.About];
            Assert.Equal(one.About, about.Id);
            Assert.True(one.Year >= about.Year);
            if (one.Kind == EventKind.RumourGrown)
            {
                Assert.Equal(about.DataValue("lost"), one.Data!["true"]);
                Assert.True(int.Parse(one.Data["said"]) > int.Parse(one.Data["true"]));
            }
        });
    }

    [Fact]
    public void SignsComeBeforeAWrittenEndingAndChangeNothingElse()
    {
        WorldState plain = Ending(WorldFeatures.None);
        WorldState signed = Ending(WorldFeatures.Omens);
        WorldState old = Ending(FeatureNames.Parse("old-omens"));

        Assert.Empty(Signs(plain));
        List<HistoryEvent> few = Signs(signed), many = Signs(old);
        Assert.NotEmpty(few);
        Assert.True(many.Count > few.Count);
        Assert.All(few, one => Assert.InRange(one.Year, signed.EndYear - 30, signed.EndYear));
        Assert.Contains(many, one => one.Year < signed.EndYear - 30);
        Assert.Equal(EventKind.WorldEnded, plain.Chronicle.Events.First(one => one.Year == plain.EndYear && one.Kind == EventKind.WorldEnded).Kind);
        Assert.Equal(
            plain.Chronicle.Events.Select(one => (one.At, one.Kind, one.Subject)),
            old.Chronicle.Events.Except(many).Select(one => (one.At, one.Kind, one.Subject)));
    }

    [Fact]
    public void AWorldWithoutAWrittenEndingHasNoSigns()
    {
        WorldState world = HistoryRun.Execute(new WorldConfig
        {
            Seed = 7, Years = 60, WorldSize = 2048, InitialCivilizations = 4, MapRasterResolution = 32, Features = WorldFeatures.Omens,
        }).World;
        Assert.Empty(Signs(world));
        Assert.Null(ExportOmens.Of(world));
    }
}
