using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Some centuries are colder, wetter or drier than others.</summary>
/// <param name="From">The year of the first entry of the two lists.</param>
/// <param name="Warmth">Degrees warmer than when the record opened, one entry a year.</param>
/// <param name="Rain">Rain beyond that of the opening year, in hundredths of it, one entry a year.</param>
/// <param name="Periods">The periods people named, in order.</param>
/// <param name="Ash">The eruptions whose ash spoiled the summers after them, in order.</param>
public sealed record ExportClimate(
    int From,
    IReadOnlyList<double> Warmth,
    IReadOnlyList<int> Rain,
    IReadOnlyList<ExportClimatePeriod> Periods,
    IReadOnlyList<ExportAsh> Ash)
{
    internal static ExportClimate? Of(WorldState world)
    {
        if (world.Features.Climate is not { } climate) return null;

        var warmth = new List<double>(climate.Warmth.Count);
        foreach (double value in climate.Warmth) warmth.Add(Math.Round(value, 2));
        var rain = new List<int>(climate.Rain.Count);
        foreach (double value in climate.Rain) rain.Add((int)Math.Round(value * 100.0));
        var periods = new List<ExportClimatePeriod>(climate.Periods.Count);
        foreach (ClimatePeriod period in climate.Periods)
        {
            periods.Add(new ExportClimatePeriod(period.Name, period.Kind, period.StartYear, period.EndYear));
        }

        var ash = new List<ExportAsh>(climate.Veils.Count);
        foreach (AshVeil veil in climate.Veils) ash.Add(new ExportAsh(veil.SettlementId, veil.Year));

        return new ExportClimate(world.StartYear, warmth, rain, periods, ash);
    }
}

/// <param name="EndYear">Absent while it lasts.</param>
public sealed record ExportClimatePeriod(string Name, ClimateKind Kind, int StartYear, int? EndYear);

public sealed record ExportAsh(EntityId SettlementId, int Year);
