using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace HistoryEngine.LocalServer;

/// <summary>A request this server refuses, with the sentence the page shows.</summary>
public sealed class BadRequestException(string message) : Exception(message);

/// <summary>A history to carry on.</summary>
/// <param name="Years">How long it already is.</param>
/// <param name="Until">How long it was asked to become.</param>
/// <param name="Keep">Whether the shorter one stays beside it.</param>
public sealed record Continuation(string Name, long Years, long Until, bool Keep);

/// <summary>What the form may set, and the bounds each value is held to. Mirrors <c>PARAMS</c> in <c>world-generator.mjs</c>.</summary>
public sealed record RunParams(long Seed, long Years, long Civs, long Size, bool EastWestPeriodic, bool RealWays = false)
{
    /// <summary>The largest whole number a page can hold without rounding it: seeds past it are refused.</summary>
    public const long MaxSafe = 9007199254740991;

    /// <summary>The engine's own siting floor: <c>WorldConfig.RegionsPerCivilization</c> and its region size.</summary>
    private const int RegionSize = 128;
    private const int RegionsPerCiv = 16;

    /// <summary>The optional features, as the engine's <c>--with</c> takes them. Empty for none.</summary>
    public string Features { get; init; } = "";

    /// <summary>How hard bad seasons are, in a world with <c>hard-seasons</c>. Null for the usual 100.</summary>
    public long? Harshness { get; init; }

    /// <summary>How fast villages grow by births alone, in a world with <c>births-and-deaths</c>. Null for the usual 10.</summary>
    public long? Growth { get; init; }

    public bool Orogen { get; init; }

    public long? PrehistoryYear { get; init; }

    /// <summary>Set when the reader's own files were used.</summary>
    public OwnMark? Own { get; init; }

    public JsonObject ToJson()
    {
        var json = new JsonObject
        {
            ["seed"] = Seed, ["years"] = Years, ["civs"] = Civs, ["size"] = Size, ["eastWestPeriodic"] = EastWestPeriodic,
        };
        if (RealWays) json["realWays"] = true;
        if (Features.Length > 0) json["features"] = new JsonArray([.. Features.Split(',').Select(name => (JsonNode)name)]);
        if (Harshness is long harsh) json["harshness"] = harsh;
        if (Growth is long growth) json["growth"] = growth;
        if (Orogen) json["orogen"] = true;
        if (Own is not null) json["ownData"] = new JsonObject { ["digest"] = Own.Digest, ["peoples"] = Own.Peoples, ["terrain"] = Own.Terrain };
        if (PrehistoryYear is long year) json["prehistoryYear"] = year;
        return json;
    }

    /// <param name="field">Reads a field: absent is null, anything else is what was sent.</param>
    /// <param name="inherited">Whether a Stone Age census settles how many peoples there are.</param>
    public static RunParams Read(Func<string, JsonNode?> field, bool inherited = false)
    {
        long civs = inherited
            ? Whole(field("civs")) is long c and >= 1 and <= 8192 ? c : throw new BadRequestException("invalid civilization count")
            : Number("civs", field("civs"));
        long size = Number("size", field("size"));
        if (size % 256 != 0) throw new BadRequestException("size must be a multiple of 256");

        if (!inherited) CheckRoom(size, civs);

        string features = FeatureChoice.Read(field("features"));
        return new RunParams(
            Number("seed", field("seed")),
            Number("years", field("years")),
            civs,
            size,
            Flag("eastWestPeriodic", field("eastWestPeriodic"), false),
            Flag("realWays", field("realWays"), false))
        {
            Features = features, Harshness = FeatureChoice.Harshness(field("harshness"), features),
            Growth = FeatureChoice.Growth(field("growth"), features),
        };
    }

    /// <summary>The engine refuses this too. Checking here as well means the form says so straight away.</summary>
    public static void CheckRoom(long size, long civs)
    {
        long regions = Regions(size);
        if (regions >= RegionsPerCiv * civs) return;
        long enough = 512;
        while (Regions(enough) < RegionsPerCiv * civs) enough += 256;
        throw new BadRequestException(
            $"a {size}-unit world holds {regions} regions, too few to seat {civs} " +
            $"civilizations — raise the world size to at least {enough} or ask for fewer");
    }

    public static long Regions(long size) => size / RegionSize * (size / RegionSize);

    public static long Number(string name, JsonNode? value)
    {
        (long fallback, long min, long max) = name switch
        {
            "seed" => (42L, 0L, MaxSafe),
            "years" => (300, 1, 5000),
            "civs" => (8, 1, 64),
            "size" => (4096, 512, 8192),
            _ => throw new ArgumentOutOfRangeException(nameof(name)),
        };
        if (IsBlank(value)) return fallback;
        long parsed = Whole(value) ?? throw new BadRequestException($"{name} must be a whole number");
        return parsed >= min && parsed <= max
            ? parsed
            : throw new BadRequestException(string.Create(CultureInfo.InvariantCulture, $"{name} must be between {min} and {max:N0}"));
    }

    public static bool Flag(string name, JsonNode? value, bool fallback)
    {
        if (IsBlank(value)) return fallback;
        return value!.GetValueKind() switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            _ => throw new BadRequestException($"{name} must be true or false"),
        };
    }

    /// <summary>A whole number a page could have sent exactly, from a JSON number or from text.</summary>
    public static long? Whole(JsonNode? value) => value?.GetValueKind() switch
    {
        JsonValueKind.Number => Whole(value.ToJsonString()),
        JsonValueKind.String => Whole(value.GetValue<string>()),
        _ => null,
    };

    public static long? Whole(string? text) =>
        double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double number) &&
        Math.Abs(number) <= MaxSafe && Math.Floor(number) == number
            ? (long)number
            : null;

    private static bool IsBlank(JsonNode? value) =>
        value is null || (value.GetValueKind() == JsonValueKind.String && value.GetValue<string>().Length == 0);
}
