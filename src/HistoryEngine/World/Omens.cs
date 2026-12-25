using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// The signs that came before a written ending, each stranger and closer to the next than the last.
/// </summary>
/// <remarks>
/// <para>Only a world whose author wrote how it ends has any. They are read off the finished history and change
/// nothing in it: nobody in the world acts on a sign, and nobody could have known. Half of the pleasure of
/// reading them is that some are only bad years which somebody remembered differently afterwards.</para>
///
/// <para>They are woven into the chronicle the way the early centuries are (<see cref="Chronicle.Weave"/>).</para>
/// </remarks>
internal static class Omens
{
    private const int ShortYears = 30;
    private const int LongYears = 100;

    /// <summary>In the first years, and in the last one.</summary>
    private const double FewestAYear = 0.10, MostAYear = 3.0;

    /// <summary>How many years the signs run for.</summary>
    internal static int YearsOf(WorldFeatures features) =>
        features.HasFlag(WorldFeatures.OldOmens) ? LongYears : ShortYears;

    internal static List<HistoryEvent> Of(WorldState world)
    {
        var told = new List<HistoryEvent>();
        if (!world.Config.Features.HasFlag(WorldFeatures.Omens)) return told;

        int end = -1;
        for (int i = world.Chronicle.Count - 1; i >= 0 && end < 0; i--)
        {
            HistoryEvent entry = world.Chronicle.Events[i];
            if (entry.Year < world.EndYear) break;
            if (entry.Kind == EventKind.WorldEnded) end = entry.Year;
        }

        if (end < 0) return told;

        int length = Math.Min(YearsOf(world.Config.Features), end - world.StartYear);
        int first = end - length;
        var hardYears = new List<HistoryEvent>[length + 1];
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Year < first || entry.Year > end || BadYear(entry.Kind) is null) continue;
            (hardYears[entry.Year - first] ??= new List<HistoryEvent>()).Add(entry);
        }

        string last = string.Empty;
        for (int year = first; year <= end; year++)
        {
            IRng rng = world.Root.Fork("omens", year);
            double near = length == 0 ? 1.0 : (year - first) / (double)length;
            double expected = DetMath.Lerp(FewestAYear, MostAYear, near * near);
            int count = (int)expected + (rng.Chance(expected - (int)expected) ? 1 : 0);

            var towns = new List<Settlement>();
            foreach (Settlement town in world.Settlements)
            {
                bool stood = town.FoundedYear < year && (town.AbandonedYear is not int gone || gone >= year);
                if (stood && town.PeakPopulation >= 180) towns.Add(town);
            }

            if (towns.Count == 0) continue;

            var days = new List<int>();
            for (int i = 0; i < count; i++) days.Add(rng.NextInt(world.Config.Calendar.DaysPerYear));
            days.Sort();
            for (int i = 0; i < count; i++)
            {
                Settlement town = towns[rng.NextInt(towns.Count)];
                Region region = world.Regions[town.RegionId];

                // A bad year that really happened, remembered as a warning.
                if (hardYears[year - first] is { Count: > 0 } hard && rng.Chance(0.25))
                {
                    HistoryEvent entry = hard[rng.NextInt(hard.Count)];
                    hard.Remove(entry);
                    if (entry.Subject.Kind == EntityKind.Settlement)
                    {
                        Tell(EventKind.OmenRemembered, year, Math.Max(entry.Day, days[i]), entry.Subject, "what", BadYear(entry.Kind)!);
                        continue;
                    }
                }

                List<string> signs = Signs(region, near);
                string sign = signs[rng.NextInt(signs.Count)];
                if (sign == last) sign = signs[(signs.IndexOf(sign) + 1) % signs.Count];
                last = sign;
                Tell(EventKind.OmenSeen, year, days[i], town.Id, "sign", sign);
            }
        }

        return told;

        void Tell(EventKind kind, int year, int day, EntityId town, string key, string text) => told.Add(
            new HistoryEvent(
                told.Count, year, kind, town, EntityId.None, world.Settlements[town].RegionId, null,
                Chronicle.Data((key, text)))
            {
                Day = day,
            });
    }

    private static string? BadYear(EventKind kind) => kind switch
    {
        EventKind.SettlementFamine => "the hunger of that year",
        EventKind.DisasterStruck => "the calamity of that year",
        EventKind.PlagueBegan => "the sickness of that year",
        _ => null,
    };

    /// <summary>What could be seen on this ground. The worst are kept for the last third.</summary>
    internal static List<string> Signs(Region region, double near)
    {
        var signs = new List<string>
        {
            "the dogs howled for three nights and would not go in",
            "the same dream came to people who had never spoken to each other",
            "the bees left their hives in one day",
            "the milk turned as it was drawn",
            "a grave was found open, with nothing taken",
        };
        if (region.IsCoastal)
        {
            signs.Add("the sea drew back for a whole day and came in again without a wave");
            signs.Add("dead fish covered the shore");
        }

        if (region.HasRiver) signs.Add("the river stood still for an hour");
        if (region.Temperature < 6.0) signs.Add("the ice sang all night");
        if (region.Biome is Biome.TemperateForest or Biome.Taiga or Biome.TropicalForest)
        {
            signs.Add("no bird was heard in the woods all summer");
        }

        if (region.Biome is Biome.Desert or Biome.Steppe or Biome.Savanna) signs.Add("the wind wrote the same line in the dust each morning");
        if (region.Ruggedness >= 0.4) signs.Add("the mountain groaned under a clear sky");
        if (near < 0.66) return signs;

        signs.Add("no child was born all year");
        signs.Add("the wells tasted of iron");
        signs.Add("the stars were counted, and some were missing");
        signs.Add("shadows fell the wrong way at noon");
        signs.Add("the bells rang with nobody near them");
        signs.Add("the old people packed their things and could not say why");
        return signs;
    }
}
