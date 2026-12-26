using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>Realms that swear to stronger ones, and soldiers who fight for whoever pays.</summary>
public sealed class VassalTests
{
    private static readonly HistoryRun[] Runs = new ulong[] { 7, 11, 42 }.Select(seed => Run(seed)).ToArray();

    private static HistoryRun Run(ulong seed, WorldFeatures features = WorldFeatures.Vassals, int years = 300) =>
        HistoryRun.Execute(new WorldConfig
        {
            Seed = seed, Years = years, InitialCivilizations = 8, MapRasterResolution = 32, Features = features,
        });

    private static IEnumerable<(WorldState World, Homage Oath)> Oaths() =>
        Runs.SelectMany(run => run.World.Features.Vassals!.Homages.Select(oath => (run.World, oath)));

    private static IEnumerable<(WorldState World, FreeCompany Company)> Companies() =>
        Runs.SelectMany(run => run.World.Features.Vassals!.Companies.Select(company => (run.World, company)));

    [Fact]
    public void WithoutTheFeatureNothingAnswersOtherwise()
    {
        WorldState world = Run(7, WorldFeatures.None, 60).World;
        Civilization realm = world.Civilizations.First();

        Assert.Null(world.Features.Vassals);
        Assert.Null(Vassalage.OathOf(world, realm.Id));
        Assert.False(Vassalage.BarsAlliance(world, realm, realm));
        Assert.Equal(1.0, Vassalage.Purse(world, realm.Id));
        Assert.Equal(0, HistoryEngine.World.Companies.PaidBy(world, realm.Id));
    }

    [Fact]
    public void RealmsSwearAndTheOathsEnd()
    {
        Assert.NotEmpty(Oaths());
        Assert.Contains(Oaths(), one => one.Oath.End is HomageEnd.Freed or HomageEnd.Defied);
        Assert.All(Oaths(), one => Assert.Equal(one.Oath.IsOpen, one.Oath.End == HomageEnd.None));
    }

    [Fact]
    public void AVassalHasOneOverlordAndNoVassals()
    {
        foreach ((WorldState world, Homage oath) in Oaths())
        {
            Assert.NotEqual(oath.VassalId, oath.OverlordId);
            Assert.All(
                world.Features.Vassals!.Homages.Where(other => other != oath && Overlap(oath, other)),
                other =>
                {
                    Assert.NotEqual(oath.VassalId, other.VassalId);
                    Assert.NotEqual(oath.VassalId, other.OverlordId);
                });
        }

        static bool Overlap(Homage a, Homage b) =>
            a.Since < (b.Until ?? int.MaxValue) && b.Since < (a.Until ?? int.MaxValue);
    }

    [Fact]
    public void AnOathHoldsNoFallenRealmAndNoAllianceOfItsOwn()
    {
        foreach ((WorldState world, Homage oath) in Oaths().Where(one => one.Oath.IsOpen))
        {
            Assert.True(world.Civilizations[oath.VassalId].IsActive);
            Assert.True(world.Civilizations[oath.OverlordId].IsActive);
            Assert.Empty(world.Civilizations[oath.VassalId].Allies);
        }
    }

    [Fact]
    public void AVassalNeverFightsItsOverlordWhileItIsSworn()
    {
        foreach ((WorldState world, Homage oath) in Oaths())
        {
            foreach (War war in world.Wars)
            {
                bool opposed = (war.Attackers.Contains(oath.VassalId) && war.Defenders.Contains(oath.OverlordId))
                    || (war.Defenders.Contains(oath.VassalId) && war.Attackers.Contains(oath.OverlordId));
                if (!opposed) continue;
                Assert.True(
                    war.StartYear >= (oath.Until ?? int.MaxValue) || war.EndYear <= oath.Since,
                    $"{war.Name}, {war.StartYear} to {war.EndYear}, under the oath of {oath.Since} to {oath.Until}");
            }
        }
    }

    [Fact]
    public void VassalsComeToTheWarsOfTheirOverlords()
    {
        var calls = Runs.SelectMany(run => run.World.Features.Vassals!.Calls.Select(call => (run.World, call))).ToList();
        Assert.NotEmpty(calls);
        Assert.All(calls, one => Assert.Contains(
            one.call.RealmId, one.World.Wars[one.call.WarId].Attackers.Concat(one.World.Wars[one.call.WarId].Defenders)));
    }

    [Fact]
    public void CompaniesAreLedPaidAndBroken()
    {
        Assert.NotEmpty(Companies());
        Assert.Contains(Companies(), one => one.Company.Contracts.Count > 0);
        foreach ((WorldState world, FreeCompany company) in Companies())
        {
            Assert.NotEmpty(company.Captains);
            Assert.All(company.Captains, captain => Assert.True(world.Figures.Contains(captain.FigureId)));
            Assert.Equal(company.Standing == CompanyStanding.Gone, company.EndedYear is not null);
            Assert.All(company.Contracts, work => Assert.True(world.Wars[work.WarId].Involves(work.EmployerId)));
            Assert.True(company.Contracts.Count(work => work.To is null) <= 1);
        }

        foreach (HistoryRun run in Runs)
        {
            List<FreeCompany> all = run.World.Features.Vassals!.Companies;
            Assert.Equal(all.Count, all.Select(one => one.Name).Distinct().Count());
        }
    }

    /// <summary>A throne has an heir when its own law would find one, not only when somebody was adopted.</summary>
    [Fact]
    public void AThroneIsHeirlessOnlyWhenNobodyCouldFollow()
    {
        WorldState world = Run(7, WorldFeatures.None, 60).World;
        List<Civilization> born = world.ActiveCivilizations()
            .Where(realm => !realm.CurrentRulerId.IsNone && world.CultureOf(realm).Succession != SuccessionLaw.Adoptive)
            .ToList();
        Assert.All(born, realm => Assert.True(realm.HeirId.IsNone));
        Assert.Contains(born, realm => Succession.HasHeir(world, realm));

        foreach (Figure figure in world.Figures)
        {
            if (figure.IsAlive && !Succession.HoldsAThrone(world, figure)) figure.DeathYear = world.EndYear;
        }

        Assert.All(born, realm => Assert.False(Succession.HasHeir(world, realm)));
    }

    /// <summary>Every annexation used to say that the throne had no heir.</summary>
    [Fact]
    public void ARealmWithAnHeirIsAnnexedForAnotherReason() =>
        Assert.Contains(
            Runs.SelectMany(run => run.World.Chronicle.Events),
            entry => entry.Kind == EventKind.VassalAnnexed && entry.DataValue("cause") == "its people long used to it");

    [Fact]
    public void ItRepeatsItself() =>
        Assert.Equal(WorldExporter.Fingerprint(Runs[0].ToExport()), WorldExporter.Fingerprint(Run(7).ToExport()));

    /// <summary>What an author wrote of a people is not for an oath or a mint to change.</summary>
    [Fact]
    public void AWrittenPeopleSwearsToNobodyAndKeepsItsCoin()
    {
        PeoplePack pack = PeoplePack.Load(
            Path.GetFullPath(Path.Combine(EngineSource.Root, "..", "..", "examples", "peoples")));
        WorldState world = HistoryRun.Execute(
            new WorldConfig
            {
                Seed = 42, Years = 300, WorldSize = 4096, MapRasterResolution = 32,
                Features = WorldFeatures.Vassals | WorldFeatures.Markets,
            }.WithPeoples(pack),
            peoples: pack).World;

        List<EntityId> written = world.Civilizations
            .Select(realm => realm.Id).Where(id => world.Peoples!.IsWritten(id)).ToList();
        Assert.NotEmpty(written);
        Assert.DoesNotContain(
            world.Features.Vassals!.Homages, oath => written.Contains(oath.VassalId) || written.Contains(oath.OverlordId));

        List<EntityId> told = written.Where(id => world.History?.WardOf(id) is not null).ToList();
        Assert.NotEmpty(told);
        Assert.All(told, id => Assert.True(
            !world.Features.Markets!.Realms.TryGetValue(id, out RealmMarket? market) || market!.Coin.Count == 0));
        Assert.DoesNotContain(
            world.Features.Vassals.Companies,
            company => told.Contains(company.OriginId) || company.Contracts.Exists(work => told.Contains(work.EmployerId)));
        Assert.DoesNotContain(HistoryCheck.Of(world), finding => finding.Verdict == Verdict.Contradicted);
    }
}
