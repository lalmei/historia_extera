using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.World;
using Xunit;
using Xunit.Abstractions;

namespace HistoryEngine.Tests;

/// <summary>Whether the histories of a panel of worlds are still good ones, which no fingerprint can say.</summary>
/// <remarks>
/// <para>The golden answers "did history move?". A town given up while it grows and a famine that two options
/// cancel both passed it for months, because both happen the same way every time.</para>
/// <para><c>make scorecard</c> prints the table. See docs/dev/testing.md before changing a range.</para>
/// </remarks>
public sealed class ScorecardTests
{
    private readonly ITestOutputHelper _out;

    public ScorecardTests(ITestOutputHelper output) => _out = output;

    [Fact]
    public void EveryMeasureIsInItsRange()
    {
        IReadOnlyList<ScorecardLine> lines = Scorecard.Read(ScorecardPanel.Run());
        string table = Scorecard.Table(lines);
        _out.WriteLine(table);

        Assert.True(lines.All(line => line.Passes), "A measure left its range.\n" + table);
    }

    [Theory]
    [InlineData(0.2, true, "ok")]
    [InlineData(0.7, false, "OUT")]
    [InlineData(double.NaN, false, "OUT")]
    public void AMeasureOutOfItsRangeFails(double value, bool passes, string verdict)
    {
        var line = new ScorecardLine("one", value, 0.1, 0.5);

        Assert.Equal(passes, line.Passes);
        Assert.Equal(verdict, line.Verdict);
    }

    /// <summary>A known fault may stay as bad as it is, may improve, and may not get worse.</summary>
    [Theory]
    [InlineData(0.7, true, "known, #1")]
    [InlineData(0.9, false, "OUT")]
    [InlineData(0.3, true, "ok, and no longer known: remove #1")]
    public void AKnownFaultMayNotGetWorse(double value, bool passes, string verdict)
    {
        var line = new ScorecardLine("one", value, 0.1, 0.5, new KnownFault("#1", 0.1, 0.8));

        Assert.Equal(passes, line.Passes);
        Assert.Equal(verdict, line.Verdict);
    }
}

/// <summary>A measure outside its range for a reason that has an issue, and how far out it is allowed to be until then.</summary>
internal sealed record KnownFault(string Issue, double Low, double High);

/// <summary>One measure of the panel: what it is, the range we want, and what is known to be wrong with it.</summary>
internal sealed record ScorecardLine(string Name, double Value, double Low, double High, KnownFault? Known = null)
{
    private bool IsWanted => Value >= Low && Value <= High;

    public bool Passes => IsWanted || (Known is not null && Value >= Known.Low && Value <= Known.High);

    public string Verdict =>
        !Passes ? "OUT"
        : !IsWanted ? $"known, {Known!.Issue}"
        : Known is null ? "ok"
        : $"ok, and no longer known: remove {Known.Issue}";
}

/// <summary>The worlds that are measured, each cut down to the numbers the scorecard reads.</summary>
internal sealed record ScorecardPanel(
    IReadOnlyList<WorldFacts> Plain, IReadOnlyList<WorldFacts> Everything, IReadOnlyList<WorldFacts> Long)
{
    private static readonly ulong[] Seeds = { 1, 2, 3, 7, 42, 99, 123, 2024 };

    private static readonly ulong[] LongSeeds = { 1, 42, 99 };

    /// <summary>Four worlds at a time: enough to be quick, and few enough to stay well under a gigabyte.</summary>
    public static ScorecardPanel Run()
    {
        WorldConfig[] configs = LongSeeds.Select(TestWorlds.Long)
            .Concat(Seeds.Select(TestWorlds.Standard))
            .Concat(Seeds.Select(seed => TestWorlds.Standard(seed) with { Features = FeatureNames.Parse("all") }))
            .ToArray();

        // Handed out one at a time and the long ones first, so that none of those is left for the end.
        var facts = new WorldFacts[configs.Length];
        Parallel.ForEach(
            Partitioner.Create(Enumerable.Range(0, configs.Length), EnumerablePartitionerOptions.NoBuffering),
            new ParallelOptions { MaxDegreeOfParallelism = 4 },
            i => facts[i] = WorldFacts.Of(HistoryRun.Execute(configs[i]).World));

        return new ScorecardPanel(
            facts[LongSeeds.Length..(LongSeeds.Length + Seeds.Length)],
            facts[(LongSeeds.Length + Seeds.Length)..],
            facts[..LongSeeds.Length]);
    }
}

/// <summary>What one world says of itself. The world is let go once this is read.</summary>
internal sealed record WorldFacts(
    int Living, int Villages, int Towns, int Settled, int Abandoned, int AbandonedInDecline, int GrewWhenAbandoned, int ComingBack,
    int Famines, int RealmsAtFirst, int RealmsFormed, int RealmsFallen,
    int Wars, int Stalemates, int Hopeless, int HopelessWon, int People, double PeopleInYear50)
{
    /// <summary>How far back a town is looked at to say whether it was growing.</summary>
    private const int Decade = 10;

    public static WorldFacts Of(WorldState world)
    {
        var people = new Dictionary<EntityId, SeriesLog.Series>();
        foreach (SeriesLog.Series series in world.Series.All)
        {
            if (series.Measure == Measures.Population) people[series.Entity] = series;
        }

        double At(EntityId id, int year) =>
            people.TryGetValue(id, out SeriesLog.Series? series) && year >= series.FromYear && year - series.FromYear < series.Values.Count
                ? series.Values[year - series.FromYear]
                : 0.0;

        int inDecline = 0, grew = 0, comingBack = 0;
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Kind != EventKind.SettlementAbandoned || entry.Data?["cause"] != "years of decline") continue;

            // The year before the end: the last reading is taken after its people have left.
            inDecline++;
            double before = At(entry.Subject, entry.Year - 1 - Decade);
            double last = At(entry.Subject, entry.Year - 1);
            if (before > 0.0 && last > before) grew++;

            double low = Enumerable.Range(1, 60).Select(back => At(entry.Subject, entry.Year - back)).Where(one => one > 0.0).DefaultIfEmpty().Min();
            if (last > low * 1.3) comingBack++;
        }

        int wars = 0, stalemates = 0, hopeless = 0, won = 0;
        foreach (War war in world.Wars)
        {
            if (war.IsActive) continue;

            wars++;
            if (war.Outcome == WarOutcome.Stalemate) stalemates++;
            if (At(war.AggressorId, war.StartYear) >= At(war.DefenderId, war.StartYear) * 0.5) continue;

            hopeless++;
            if (war.Outcome == WarOutcome.AggressorVictory) won++;
        }

        Settlement[] living = world.Settlements.Where(town => town.IsActive).ToArray();
        int start = world.Config.StartYear;
        return new WorldFacts(
            Living: living.Length,
            Villages: living.Count(town => town.Tier == SettlementTier.Village),
            Towns: living.Count(town => town.Tier == SettlementTier.Town),
            Settled: world.Settlements.Count(),
            Abandoned: world.Settlements.Count(town => !town.IsActive),
            AbandonedInDecline: inDecline,
            GrewWhenAbandoned: grew,
            ComingBack: comingBack,
            Famines: world.Chronicle.Events.Count(entry => entry.Kind == EventKind.SettlementFamine),
            RealmsAtFirst: world.Civilizations.Count(realm => realm.FoundedYear <= start),
            RealmsFormed: world.Civilizations.Count(realm => realm.FoundedYear > start),
            RealmsFallen: world.Civilizations.Count(realm => !realm.IsActive),
            Wars: wars,
            Stalemates: stalemates,
            Hopeless: hopeless,
            HopelessWon: won,
            People: living.Sum(town => town.Population),
            PeopleInYear50: world.Civilizations.Sum(realm => At(realm.Id, 50)));
    }
}

/// <summary>The measures and the ranges they have to stay in.</summary>
/// <remarks>
/// A range is what we want of a history, and wide, since one changed constant reshuffles every world. Where a world is
/// not there yet, the measure is marked as known, with its issue and a limit that keeps it from getting worse.
/// </remarks>
internal static class Scorecard
{
    public static IReadOnlyList<ScorecardLine> Read(ScorecardPanel panel)
    {
        IReadOnlyList<WorldFacts> plain = panel.Plain, all = panel.Everything, ages = panel.Long;
        double[] year50 = plain.Select(world => world.PeopleInYear50).Order().ToArray();

        return new ScorecardLine[]
        {
            new("300y  people, in thousands", Sum(plain, w => w.People) / 1000.0, 600, 1300),
            new("300y  living settlements", Sum(plain, w => w.Living), 320, 620),
            new("300y  settlements given up", Sum(plain, w => w.Abandoned), 4, 60),
            new("300y  given up in decline while growing", Share(plain, w => w.GrewWhenAbandoned, w => w.AbandonedInDecline), 0.0, 0.0),
            new("300y  towns for each village", Share(plain, w => w.Towns, w => w.Villages), 0.3, 1.0, new KnownFault("#485", 0.3, 1.8)),
            new("300y  second largest world of year 50 against second smallest", year50[^2] / year50[1], 1.3, 4.0,
                new KnownFault("#494", 1.0, 4.0)),
            new("300y  realms fallen, share of the first", Share(plain, w => w.RealmsFallen, w => w.RealmsAtFirst), 0.03, 0.35),
            new("300y  realms formed", Sum(plain, w => w.RealmsFormed), 4, 40, new KnownFault("#493", 0, 40)),
            new("300y  wars", Sum(plain, w => w.Wars), 50, 170),
            new("300y  famines", Sum(plain, w => w.Famines), 300, 2000),
            new("300y  famines with all options, against none", (double)Sum(all, w => w.Famines) / Sum(plain, w => w.Famines), 0.4, 3.0,
                new KnownFault("#487", 0.0, 3.0)),
            new("300y  people with all options, against none", (double)Sum(all, w => w.People) / Sum(plain, w => w.People), 0.25, 1.2),
            new("1000y people, in thousands", Sum(ages, w => w.People) / 1000.0, 450, 1100),
            new("1000y share of settlements given up", Share(ages, w => w.Abandoned, w => w.Settled), 0.12, 0.50),
            new("1000y given up in decline while growing", Share(ages, w => w.GrewWhenAbandoned, w => w.AbandonedInDecline), 0.0, 0.0),
            new("1000y given up well above their low of sixty years", Share(ages, w => w.ComingBack, w => w.AbandonedInDecline), 0.0, 0.30),
            new("1000y wars that end in stalemate", Share(ages, w => w.Stalemates, w => w.Wars), 0.10, 0.40, new KnownFault("#492", 0.10, 0.60)),
            new("1000y wars declared at under half the target's people", Share(ages, w => w.Hopeless, w => w.Wars), 0.01, 0.15,
                new KnownFault("#492", 0.01, 0.55)),
            new("1000y realms fallen, share of all", Share(ages, w => w.RealmsFallen, w => w.RealmsAtFirst + w.RealmsFormed), 0.05, 0.60),
        };
    }

    public static string Table(IReadOnlyList<ScorecardLine> lines)
    {
        int width = lines.Max(line => line.Name.Length);
        var text = new StringBuilder();
        text.Append("Measure".PadRight(width)).AppendLine("     Value        Range         ");
        foreach (ScorecardLine line in lines)
        {
            string range = Number(line.Low) + " to " + Number(line.High);
            text.Append(line.Name.PadRight(width)).Append(Number(line.Value).PadLeft(10)).Append("   ")
                .Append(range.PadRight(16)).AppendLine(line.Verdict);
        }

        return text.ToString();
    }

    private static string Number(double value) => value.ToString(Math.Abs(value) >= 10 ? "0" : "0.00", CultureInfo.InvariantCulture);

    private static int Sum(IReadOnlyList<WorldFacts> worlds, Func<WorldFacts, int> of) => worlds.Sum(of);

    /// <summary>Over the whole panel, so that a world with two cases does not weigh as much as one with fifty.</summary>
    private static double Share(IReadOnlyList<WorldFacts> worlds, Func<WorldFacts, int> of, Func<WorldFacts, int> among)
    {
        int total = Sum(worlds, among);
        return total == 0 ? 0.0 : Sum(worlds, of) / (double)total;
    }
}
