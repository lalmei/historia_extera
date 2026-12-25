using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

public sealed class WorldFormationTests
{
    [Fact]
    public void EveryWorldFormsInOrderBetweenItsStarAndItsPlates()
    {
        for (ulong seed = 1; seed <= 512; seed++)
        {
            WorldCosmology world = WorldCosmology.From(seed);
            IReadOnlyList<FormationStage> stages = WorldFormation.From(seed, world);
            double plates = (world.Chronology.StarFormationLookbackGyr * 1000.0)
                - WorldFormation.PlateHistoryMyr;

            for (int i = 0; i < stages.Count; i++)
            {
                Assert.True(stages[i].DurationMyr >= 0.0, $"Seed {seed}: {stages[i]}");
                Assert.True(stages[i].StartMyr + stages[i].DurationMyr <= plates + 1e-6, $"Seed {seed}: {stages[i]}");
                if (i > 0) Assert.True(stages[i].StartMyr >= stages[i - 1].StartMyr, $"Seed {seed}: {stages[i]}");
            }

            Assert.Equal(FormationStageKind.Disk, stages[0].Kind);
            Assert.Equal(FormationStageKind.Supercontinent, stages[^1].Kind);
            Assert.Equal(
                world.Chronology.WorldFormationDelayMyr,
                stages.Single(s => s.Kind == FormationStageKind.GiantImpact).StartMyr);

            bool moon = world.Kind == WorldKind.Moon;
            Assert.Equal(moon, stages.Any(s => s.Kind == FormationStageKind.HostGiant));
            Assert.Equal(!moon, stages.Any(s => s.Kind == FormationStageKind.Embryos));
            Assert.Equal(
                !moon && world.HomeMoons.Count > 0,
                stages.Any(s => s.Kind == FormationStageKind.HomeMoons));
        }
    }

    /// <summary>
    /// What is told while a world is made has to be what its own page says afterwards.
    /// </summary>
    [Fact]
    public void TheWorldAnnouncedIsTheWorldExported()
    {
        WorldExport export = HistoryRun.Execute(TestWorlds.Standard(7) with { Years = 1 }).ToExport();
        string announced = WorldExporter.BirthJson(7);
        string exported = System.Text.Json.JsonSerializer.Serialize(
            new ExportBirth(
                export.World.Name, export.World.Kind, export.World.Designation, export.World.ParentName,
                export.World.Formation!,
                export.World.Cosmology.Galaxy,
                new(
                    export.World.Cosmology.StarClass,
                    export.World.Cosmology.StarRadiusSolar,
                    export.World.Cosmology.LuminositySolar),
                new(
                    export.World.Cosmology.OrbitalDistanceAu,
                    export.World.Cosmology.ParentGiantMassEarth ?? export.World.Cosmology.WorldMassEarth),
                export.World.Cosmology.Companions
                    .Where(body => body.Role != CompanionRole.HostGiant)
                    .Select(body => new ExportOrbit(body.SemiMajorAxisAu, body.MassEarth, body.RadiusEarth))
                    .ToList(),
                export.World.Cosmology.HomeMoons
                    .Select(moon => new ExportBirthMoon(moon.OrbitalDistanceEarthRadii, moon.MassEarth))
                    .ToList()),
            Json.Compact);

        Assert.Equal(announced, exported);
    }
}
