using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>The likely days of what is dated by its year alone (#440).</summary>
public sealed class LikelyDaysTests
{
    private static readonly Lazy<WorldState> Shared = new(() => HistoryRun.Execute(TestWorlds.Small() with { Years = 200 }).World);

    private static WorldState World => Shared.Value;

    [Fact]
    public void OnlyWhatHasNoDayOfItsOwnGetsAnEstimate()
    {
        IReadOnlyDictionary<int, int> likely = LikelyDays.Of(World);
        Assert.NotEmpty(likely);
        foreach (HistoryEvent entry in World.Chronicle.Events)
        {
            if (!likely.TryGetValue(entry.Id, out int day)) continue;
            Assert.Equal(0, entry.Day);
            Assert.InRange(day, 0, World.Config.Calendar.DaysPerYear - 1);
            Assert.NotEqual(EventKind.OfficeGranted, entry.Kind);
        }
    }

    [Fact]
    public void AskingTwiceGivesTheSameDaysAndChangesNothing()
    {
        string[] before = World.Chronicle.Events.Select(entry => entry.Signature()).ToArray();
        IReadOnlyDictionary<int, int> first = LikelyDays.Of(World), again = LikelyDays.Of(World);
        Assert.Equal(first.OrderBy(one => one.Key), again.OrderBy(one => one.Key));
        Assert.Equal(before, World.Chronicle.Events.Select(entry => entry.Signature()));
    }

    [Fact]
    public void NobodyDoesAnythingBeforeTheirBirthOrAfterTheirDeath()
    {
        IReadOnlyDictionary<int, int> likely = LikelyDays.Of(World);
        int? On(HistoryEvent entry) => likely.TryGetValue(entry.Id, out int day) ? day : LikelyDays.IsTimed(entry) ? entry.Day : null;

        var about = new Dictionary<(EntityId, int), List<HistoryEvent>>();
        foreach (HistoryEvent entry in World.Chronicle.Events)
        {
            foreach (EntityId id in entry.References().Where(id => id.Kind == EntityKind.Figure).Distinct())
            {
                if (!about.TryGetValue((id, entry.Year), out List<HistoryEvent>? list)) about[(id, entry.Year)] = list = new();
                if (On(entry) is not null) list.Add(entry);
            }
        }

        int deaths = 0;
        foreach (((EntityId id, _), List<HistoryEvent> year) in about)
        {
            int death = year.FindIndex(entry => entry.Kind == EventKind.FigureDied && entry.Subject == id);
            if (death >= 0)
            {
                deaths++;
                Assert.All(year.Take(death), entry => Assert.True(On(entry) <= On(year[death]), entry.ToString()));
                Assert.All(year.Skip(death), entry => Assert.True(On(entry) >= On(year[death]), entry.ToString()));
            }

            int birth = year.FindIndex(entry => entry.Kind == EventKind.FigureBorn && entry.Subject == id);
            if (birth >= 0) Assert.All(year, entry => Assert.True(On(entry) >= On(year[birth]), entry.ToString()));
        }

        Assert.True(deaths > 20);
    }

    [Fact]
    public void ARulerFollowsTheOneBefore()
    {
        IReadOnlyDictionary<int, int> likely = LikelyDays.Of(World);
        var last = new Dictionary<EntityId, (int Year, int Day, EntityId Ruler)>();
        int seen = 0;
        foreach (HistoryEvent entry in World.Chronicle.Events)
        {
            if (entry.Kind != EventKind.RulerCrowned || !likely.TryGetValue(entry.Id, out int day)) continue;
            if (last.TryGetValue(entry.Object, out (int Year, int Day, EntityId Ruler) before))
            {
                Assert.True(before.Year < entry.Year || before.Day <= day);
                HistoryEvent? death = World.Chronicle.Events.FirstOrDefault(
                    one => one.Kind == EventKind.FigureDied && one.Subject == before.Ruler && one.Year == entry.Year);
                if (death is not null && death.Id < entry.Id && likely.TryGetValue(death.Id, out int died)) Assert.True(died <= day);
                seen++;
            }

            last[entry.Object] = (entry.Year, day, entry.Subject);
        }

        Assert.True(seen > 5);
    }

    [Fact]
    public void WorkOnTheRoadsWaitsForOpenGround()
    {
        IReadOnlyDictionary<int, int> likely = LikelyDays.Of(World);
        Calendar calendar = World.Config.Calendar;
        int checkedOnes = 0;
        foreach (HistoryEvent entry in World.Chronicle.Events.Where(one => one.Kind == EventKind.JourneyMade))
        {
            if (!likely.TryGetValue(entry.Id, out int day) || entry.Location.Kind != EntityKind.Settlement) continue;
            Region region = World.Regions[World.Settlements[entry.Location].RegionId];
            LocalYear year = LocalYear.Of(region, calendar.DaysPerYear, World.Config.WorldSize, World.Config.Latitudes);
            if (year.Parts.Count > 1) Assert.True(year.OpenDays(day, 1) > 0);
            checkedOnes++;
        }

        Assert.True(checkedOnes > 20);
    }

    [Fact]
    public void TheExportWritesTheEstimateBesideTheDay()
    {
        IReadOnlyDictionary<int, int> likely = LikelyDays.Of(World);
        ExportEvent plain = WorldExporter.BuildEvent(World.Chronicle.Events[0]);
        Assert.Null(plain.LikelyDay);
        HistoryRun run = HistoryRun.Execute(TestWorlds.Small() with { Years = 60 });
        WorldExport export = run.ToExport();
        IReadOnlyDictionary<int, int> days = LikelyDays.Of(run.World);
        Assert.Equal(days.Count, export.Events.Count(entry => entry.LikelyDay is not null));
        Assert.All(export.Events.Where(entry => entry.LikelyDay is not null), entry => Assert.Equal(days[entry.Id], entry.LikelyDay));
        Assert.True(likely.Count > days.Count);
    }
}
