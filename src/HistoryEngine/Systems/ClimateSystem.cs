using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Some centuries are colder, wetter or drier than others. Runs only with <see cref="WorldFeatures.Climate"/>.</summary>
/// <remarks>
/// It only writes the year's warmth and rain down, before anything reads the harvest, and names the few
/// periods that stood out. What a cold century does to a people comes from <see cref="WorldState.HarvestIn"/>
/// and the systems that read it.
/// </remarks>
public sealed class ClimateSystem : ISystem
{
    /// <summary>Degrees from the ordinary at which a year counts as cold or warm.</summary>
    private const double NotableWarmth = 1.15;

    /// <summary>Share of the rain, more or less, at which a year counts as wet or dry.</summary>
    private const double NotableRain = 0.135;

    /// <summary>Years in a row before anybody calls it more than bad luck.</summary>
    private const int YearsToName = 12;

    /// <summary>A named period lasts until the climate is back to this share of what made it notable.</summary>
    private const double Hold = 0.55;

    /// <summary>Years after a period in which no other is named.</summary>
    private const int Rest = 90;

    /// <summary>How bad an eruption has to be for its ash to reach every sky.</summary>
    private const double AshSeverity = 0.36;

    /// <summary>Years between two eruptions that dim the sun.</summary>
    private const int YearsBetweenVeils = 60;

    public string Name => "climate";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        ClimateState climate = world.Features.Climate ??= new ClimateState(world.StartYear);
        climate.Open(world.Config.Seed, now.Year);

        // The ash of an eruption is an event of its own, and a period is about the slow swing.
        (double warmth, double rain) = ClimateState.Swing(world.Config.Seed, now.Year - world.StartYear);
        Lean(climate, warmth, rain);

        ClimatePeriod? last = climate.Periods.Count > 0 ? climate.Periods[^1] : null;
        if (last is { EndYear: null })
        {
            if (Strength(last.Kind, warmth, rain) < Hold) End(world, last, now.Year);
            return;
        }

        if (climate.LeaningYears < YearsToName || now.Year - (last?.EndYear ?? world.StartYear) < Rest) return;
        Begin(world, climate, now.Year);
    }

    /// <summary>How far a year goes toward one of the four, where one is notable.</summary>
    private static double Strength(ClimateKind kind, double warmth, double rain) => kind switch
    {
        ClimateKind.Cold => -warmth / NotableWarmth,
        ClimateKind.Warm => warmth / NotableWarmth,
        ClimateKind.Dry => -rain / NotableRain,
        _ => rain / NotableRain,
    };

    private static void Lean(ClimateState climate, double warmth, double rain)
    {
        // What it already leans to is asked first, so two notable things at once do not restart the count.
        if (climate.LeaningYears > 0 && Strength(climate.Leaning, warmth, rain) >= 1.0)
        {
            climate.LeaningYears++;
            return;
        }

        climate.LeaningYears = 0;
        double strongest = 1.0;
        for (var kind = ClimateKind.Cold; kind <= ClimateKind.Wet; kind++)
        {
            double strength = Strength(kind, warmth, rain);
            if (strength < strongest) continue;
            strongest = strength;
            climate.Leaning = kind;
            climate.LeaningYears = 1;
        }
    }

    private static void Begin(WorldState world, ClimateState climate, int year)
    {
        string name = Christen(world, climate, climate.Leaning, year);
        climate.Periods.Add(new ClimatePeriod(name, climate.Leaning, year));
        world.Chronicle.Record(
            year,
            EventKind.ClimatePeriodBegan,
            EntityId.None,
            data: Chronicle.Data(
                ("name", name), (Narration.VoiceDataKey, climate.Leaning.ToString().ToLowerInvariant())));
    }

    private static void End(WorldState world, ClimatePeriod period, int year)
    {
        period.EndYear = year;
        world.Chronicle.Record(
            year,
            EventKind.ClimatePeriodEnded,
            EntityId.None,
            data: Chronicle.Data(("name", period.Name), ("years", Chronicle.Years(year - period.StartYear))));
    }

    /// <summary>
    /// Told of every eruption. The worst of them put enough ash in the air to spoil the next summers everywhere.
    /// </summary>
    internal static void Erupted(WorldState world, Settlement settlement, double severity, int year)
    {
        if (world.Features.Climate is not { } climate || severity < AshSeverity) return;
        if (climate.Veils.Count > 0 && year - climate.Veils[^1].Year < YearsBetweenVeils) return;

        climate.Veils.Add(new AshVeil(settlement.Id, year));
        world.Chronicle.Record(
            year, EventKind.AshDimmedSun, settlement.Id, obj: settlement.CivilizationId, location: settlement.RegionId);
    }

    /// <summary>A name nobody has used yet in this world, as long as there is one.</summary>
    private static string Christen(WorldState world, ClimateState climate, ClimateKind kind, int year)
    {
        IRng rng = world.Root.Fork("climate-name", year);
        string name = "";
        for (int attempt = 0; attempt < 12; attempt++)
        {
            name = rng.Pick(Adjectives[(int)kind]) + " " + rng.Pick(Nouns[(int)kind]);
            if (!climate.Periods.Exists(period => period.Name == name)) break;
        }

        return name;
    }

    // In the order of ClimateKind. Every word has French in the viewer's fr.json, under `names`.
    private static readonly string[][] Adjectives =
    {
        new[] { "Long", "White", "Iron", "Hungry", "Grey", "Pale" },
        new[] { "Golden", "Long", "Green", "Gentle", "Bright" },
        new[] { "Long", "Red", "Dusty", "Bitter", "Hard" },
        new[] { "Long", "Grey", "Heavy", "Endless", "Black" },
    };

    private static readonly string[][] Nouns =
    {
        new[] { "Cold", "Frost" },
        new[] { "Warmth", "Bounty" },
        new[] { "Drought", "Thirst" },
        new[] { "Rain", "Deluge" },
    };
}
