using HistoryEngine.Core;
using HistoryEngine.Naming;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// That a save's seed gives here the sky Astra Extera gives it. The expected numbers were printed by
/// Astra Extera's own generator, placement schema 7.
/// </summary>
public sealed class AstraSkyTests
{
    [Fact]
    public void APlanetWorldComesOutAsAstraDrawsIt()
    {
        WorldCosmology sky = AstraSky.From(1);

        Assert.Equal(WorldKind.Planet, sky.Kind);
        Assert.Equal(GalaxyMorphology.UnbarredSpiral, sky.Galaxy.Blueprint.Morphology);
        Assert.Equal(9.176549335934162, sky.Galaxy.Location.GalactocentricRadiusKpc, 9);
        Assert.Equal(StarSpectralClass.K, sky.StarClass);
        Assert.Equal(0.6531464727726527, sky.StarMassSolar, 9);
        Assert.Equal(198.88001521508923, sky.OrbitalPeriodDays, 6);
        Assert.Equal(2, sky.HomeMoons.Count);
        Assert.Equal(3, sky.Companions.Count);
    }

    [Fact]
    public void AMoonWorldComesOutAsAstraDrawsIt()
    {
        WorldCosmology sky = AstraSky.From(42);

        Assert.Equal(WorldKind.Moon, sky.Kind);
        Assert.Equal(GalaxyMorphology.BarredSpiral, sky.Galaxy.Blueprint.Morphology);
        Assert.Equal(12.482385292513799, sky.Galaxy.Location.GalactocentricRadiusKpc, 9);
        Assert.Equal(0.9462072161752748, sky.StarMassSolar, 9);
        Assert.Equal(387.4237882990712, sky.OrbitalPeriodDays, 6);
        Assert.Equal(3, sky.HabitableMoonIndex);
        Assert.Equal(5, sky.Moons.Count);
        Assert.Equal(1.0, sky.MoonDayLengthDays!.Value, 9);

        // The four Astra lists, and the giant overhead, which it keeps apart.
        Assert.Equal(5, sky.Companions.Count);
        Assert.Single(sky.Companions, body => body.Role == CompanionRole.HostGiant);
    }

    [Fact]
    public void CometsKeepTheirPeriodAndTheirFirstReturn()
    {
        WorldCosmology sky = AstraSky.From(1);
        (double Period, double First)[] expected = { (11.03, 1.39), (11.41, 8.31), (9.45, 2.82) };

        Assert.Equal(expected.Length, sky.Comets.Count);
        for (int i = 0; i < expected.Length; i++)
        {
            double period = Skywatch.PeriodYears(sky, sky.Comets[i]);
            Assert.Equal(expected[i].Period, period, 2);
            Assert.Equal(
                expected[i].First, sky.Comets[i].ArgumentOfPeriapsisRad / (2.0 * Math.PI) * period, 2);
        }
    }

    [Fact]
    public void EverySkyPassesThisEnginesOwnChecks()
    {
        for (long seed = -200; seed <= 800; seed++)
        {
            WorldCosmology sky = AstraSky.From(seed);

            Assert.True(
                sky.IsHabitable,
                $"Seed {seed}: " + string.Join("; ", sky.Checks.Where(c => !c.Passed).Select(c => c.Label)));
            Assert.All(sky.Comets, comet => Assert.InRange(comet.Eccentricity, 0.0, 0.9999));
        }
    }

    [Fact]
    public void TheSkyFollowsTheSaveAndTheNamesFollowTheWorld()
    {
        WorldFlavour one = WorldFlavour.From(7, new MarkovNameGenerator(7), 42);
        WorldFlavour two = WorldFlavour.From(8, new MarkovNameGenerator(8), 42);
        WorldFlavour rolled = WorldFlavour.From(7, new MarkovNameGenerator(7));

        Assert.Equal(one.Cosmology.StarMassSolar, two.Cosmology.StarMassSolar);
        Assert.NotEqual(one.Cosmology.StarMassSolar, rolled.Cosmology.StarMassSolar);
        Assert.NotEqual(one.Name, two.Name);
        Assert.Equal(rolled.Name, one.Name);
    }

    [Fact]
    public void TheSaveIsPartOfTheProvenance()
    {
        var plain = new WorldConfig();

        Assert.NotEqual(plain.ConfigHash, (plain with { AstraSeed = 0 }).ConfigHash);
        Assert.NotEqual((plain with { AstraSeed = 1 }).ConfigHash, (plain with { AstraSeed = 2 }).ConfigHash);
        Assert.Equal(42, WorldBuilder.Create(TestWorlds.Small(7) with { Years = 1, AstraSeed = 42 })
            .Config.AstraSeed);
    }
}
