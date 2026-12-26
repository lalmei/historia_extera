using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Fields tire and rest, woods are cut and grow back.</summary>
/// <param name="Countries">Every region that has held people since the first year, in id order.</param>
public sealed record ExportLand(IReadOnlyList<ExportCountry> Countries)
{
    internal static ExportLand? Of(WorldState world)
    {
        if (world.Features.Land is not { } land) return null;

        var countries = new List<ExportCountry>();
        foreach ((EntityId id, Country country) in land.Countries)
        {
            countries.Add(new ExportCountry(
                RegionId: id,
                SinceYear: country.SinceYear,
                LeftYear: country.LeftYear,
                Soil: country.Soil,
                Woods: country.Wooded ? country.Woods : null,
                Years: country.Years,
                Soils: country.Soils,
                Woodlands: country.Wooded ? country.Woodlands : null,
                WornYears: country.WornYears.Count == 0 ? null : country.WornYears,
                FelledYears: country.FelledYears.Count == 0 ? null : country.FelledYears));
        }

        return new ExportLand(countries);
    }
}

/// <summary>The fields and woods one region's people have lived from.</summary>
/// <param name="SinceYear">The first year anybody lived from it.</param>
/// <param name="LeftYear">The year the last people left. Absent while somebody lives there.</param>
/// <param name="Soil">Fertility left in the worked soil in the last year, one being what it had.</param>
/// <param name="Woods">Share of its woods still standing in the last year. Absent where none ever grew.</param>
/// <param name="Years">The years one of the two had moved by four points or more, from <paramref name="SinceYear"/>.</param>
/// <param name="Soils">The soil in each of <paramref name="Years"/>, of a hundred. It holds until the next.</param>
/// <param name="Woodlands">The woods in each of them, of a hundred. Absent where none ever grew.</param>
/// <param name="WornYears">Each year its fields were found worn out.</param>
/// <param name="FelledYears">Each year its last wood fell.</param>
public sealed record ExportCountry(
    EntityId RegionId,
    int SinceYear,
    int? LeftYear,
    double Soil,
    double? Woods,
    IReadOnlyList<int> Years,
    IReadOnlyList<int> Soils,
    IReadOnlyList<int>? Woodlands,
    IReadOnlyList<int>? WornYears,
    IReadOnlyList<int>? FelledYears);
