using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace HistoryEngine.LocalServer;

/// <summary>
/// The optional features a reader asked for. Mirrors <c>readFeatures</c> and <c>featureTag</c> in
/// <c>viewer/src/app/rerun.mjs</c>, and the names in the engine's <c>World/WorldFeatures.cs</c>.
/// </summary>
public static class FeatureChoice
{
    public static readonly string[] Names =
    [
        "land", "mines", "climate", "herds", "markets", "vassals", "learning", "heresies", "fires", "omens", "ruins",
        "reclaim", "rumours", "old-omens", "legends", "free-legends", "secrets", "plots", "customs", "nature",
        "travel", "papers", "free-peoples", "refugees", "first-peoples",
        "contact", "raids", "working-lives", "common-trades", "local-seasons", "nomads", "hard-seasons", "moved-goods", "births-and-deaths", "hordes",
    ];

    /// <summary>The names that are features, each once and in order, from a list or from text. The rest is ignored.</summary>
    public static string Read(JsonNode? given)
    {
        IEnumerable<string> asked = given switch
        {
            JsonArray list => list.Select(name => name?.ToString() ?? ""),
            JsonValue text when text.GetValueKind() == JsonValueKind.String => text.GetValue<string>().Split(','),
            _ => [],
        };
        var wanted = asked.ToHashSet(StringComparer.Ordinal);
        if (wanted.Contains("old-omens")) wanted.Add("omens");
        if (wanted.Contains("free-legends")) wanted.Add("legends");
        if (wanted.Contains("plots")) wanted.Add("secrets");
        if (wanted.Contains("hordes")) wanted.Add("nomads");
        return string.Join(',', Names.Where(wanted.Contains));
    }

    /// <summary>A growth worth keeping: one the engine takes, not the usual one, of a world with births and deaths. Mirrors <c>growthOf</c>.</summary>
    public static long? Growth(JsonNode? given, string features) =>
        features.Split(',').Contains("births-and-deaths") && RunParams.Whole(given) is long value and >= 2 and <= 40 && value != 20 ? value : null;

    /// <summary>A harshness worth keeping: one the engine takes, not the usual one, of a world with hard seasons. Mirrors <c>readHarshness</c>.</summary>
    public static long? Harshness(JsonNode? given, string features) =>
        features.Split(',').Contains("hard-seasons") && RunParams.Whole(given) is long value and >= 0 and <= 300 && value != 100 ? value : null;

    /// <summary>The part of a file name that says which features a world has: their bits, in hexadecimal.</summary>
    public static string Tag(string features)
    {
        if (features.Length == 0) return "";
        string[] on = features.Split(',');
        long bits = Names.Select((name, i) => on.Contains(name) ? 1L << i : 0L).Sum();
        return "-f" + bits.ToString("x", CultureInfo.InvariantCulture);
    }
}
