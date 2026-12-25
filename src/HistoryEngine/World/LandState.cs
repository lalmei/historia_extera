using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>What <see cref="WorldFeatures.Land"/> remembers.</summary>
/// <remarks>
/// A region is far larger than what one town can plough or fell, so both shares are of the country its
/// people live from: the fields they work, and the woods their carts reach. The rest of the region is
/// beyond them, and nobody counts it.
/// </remarks>
public sealed class LandState
{
    /// <summary>What fresh ground yields against the plain fertility of its region, and what spent ground does.</summary>
    private const double Fresh = 1.10;
    private const double Spent = 0.40;

    /// <summary>Less than this standing, and a town finds no timber or fuel of its own.</summary>
    internal const double Bare = 0.10;

    /// <summary>The woods have to come back this far before anybody calls them woods again.</summary>
    internal const double Regrown = 0.25;

    /// <summary>How long worn fields are remembered as the reason a town failed.</summary>
    private const int Blamed = 60;

    /// <summary>Every region that has held people since the first year, in id order.</summary>
    public DetMap<EntityId, Country> Countries { get; } = new();

    /// <summary>What a town gets from its land against what the same land gave when it was new.</summary>
    internal double Yield(Settlement town)
    {
        if (!Countries.TryGetValue(town.RegionId, out Country? country)) return Fresh;

        double yield = DetMath.Lerp(Spent, Fresh, country!.Soil);
        if (town.Inherited is not { } source) return yield;

        // Fish do not tire with the fields.
        double all = source.Land + source.Water + source.Crops;
        return all <= 0.0 ? yield : ((source.Land + source.Crops) * yield + source.Water) / all;
    }

    /// <summary>Whether the woods of a region that grows them are gone.</summary>
    internal bool Felled(EntityId region) =>
        Countries.TryGetValue(region, out Country? country) && country!.BareSince is not null;

    /// <summary>How much less settlers think of ground somebody has already worn out.</summary>
    internal double Reluctance(EntityId region) =>
        Countries.TryGetValue(region, out Country? country) ? (1.0 - country!.Soil) * 0.5 : 0.0;

    /// <summary>Whether a town that is failing fails because its fields did.</summary>
    internal bool IsToBlame(Settlement town, int year) =>
        Countries.TryGetValue(town.RegionId, out Country? country)
        && country!.WornYears.Count > 0
        && country.WornYears[^1] >= town.FoundedYear
        && year - country.WornYears[^1] <= Blamed;
}

/// <summary>The fields and woods one region's people have lived from.</summary>
public sealed class Country
{
    /// <summary>Points of a hundred a share has to move before it is written down again.</summary>
    private const int Step = 4;

    public Country(EntityId regionId, int sinceYear, bool wooded)
    {
        RegionId = regionId;
        SinceYear = sinceYear;
        Wooded = wooded;
        Years.Add(sinceYear);
        Soils.Add(100);
        Woodlands.Add(100);
    }

    public EntityId RegionId { get; }

    /// <summary>The first year anybody lived from it.</summary>
    public int SinceYear { get; }

    /// <summary>Whether woods worth the name ever grew here. Never changes.</summary>
    public bool Wooded { get; }

    /// <summary>Fertility left in the worked soil, against what it had.</summary>
    public double Soil { get; internal set; } = 1.0;

    /// <summary>Share of the woods still standing. Without woods it stays at one and means nothing.</summary>
    public double Woods { get; internal set; } = 1.0;

    /// <summary>The year the last people left, or null while it is lived in.</summary>
    public int? LeftYear { get; internal set; }

    /// <summary>The year its woods were gone, until they are back.</summary>
    public int? BareSince { get; internal set; }

    /// <summary>True from the year its fields are worn out until they have rested.</summary>
    public bool Worn { get; internal set; }

    /// <summary>Whether the wild has already been told to have taken it back since the people left.</summary>
    public bool GrownOver { get; internal set; }

    /// <summary>Each year its fields were found to be worn out.</summary>
    public List<int> WornYears { get; } = new();

    /// <summary>Each year its last wood fell.</summary>
    public List<int> FelledYears { get; } = new();

    /// <summary>The years something had moved enough to write down, with <see cref="Soils"/> and <see cref="Woodlands"/>.</summary>
    public List<int> Years { get; } = new();

    /// <summary>Of a hundred.</summary>
    public List<int> Soils { get; } = new();

    /// <summary>Of a hundred.</summary>
    public List<int> Woodlands { get; } = new();

    internal void Note(int year)
    {
        int soil = (int)((Soil * 100.0) + 0.5);
        int woods = (int)((Woods * 100.0) + 0.5);
        if (Math.Abs(soil - Soils[^1]) < Step && Math.Abs(woods - Woodlands[^1]) < Step) return;
        if (year == Years[^1]) return;

        Years.Add(year);
        Soils.Add(soil);
        Woodlands.Add(woods);
    }
}
