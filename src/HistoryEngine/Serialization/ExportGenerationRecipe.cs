using System.Text.Json;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>
/// Versioned rerun eligibility. Unsupported inputs remain identified by ConfigHash and
/// TerrainSource; the viewer must never replace them with procedural defaults.
/// </summary>
public sealed record ExportGenerationRecipe(
    int Version,
    int InitialCivilizations,
    string TerrainSource,
    string? UnsupportedReason,
    bool? RealWays = null,
    bool? EarlyCenturies = null,
    IReadOnlyList<string>? Features = null,
    int? SeasonHarshness = null,
    int? NaturalGrowth = null)
{
    public static ExportGenerationRecipe FromConfig(WorldConfig config)
    {
        var supported = new WorldConfig
        {
            Seed = config.Seed,
            Years = config.Years,
            InitialCivilizations = config.InitialCivilizations,
            WorldSize = config.WorldSize,
            EastWestPeriodic = config.EastWestPeriodic,
            RealWays = config.RealWays,
            EarlyCenturies = config.EarlyCenturies,
            Features = config.Features,
            SeasonHarshness = config.SeasonHarshness,
            NaturalGrowth = config.NaturalGrowth,
        };

        string? reason = config.TerrainSource.Length > 0
            ? "This world uses external terrain. Rerun the original CLI command with the same terrain files."
            : config.PeoplesSource.Length > 0
                ? "This world uses authored peoples. Rerun the original CLI command with the same pack."
            : config != supported
                ? "This world uses custom configuration. Rerun the original CLI command or library invocation."
                : null;

        return new(
            1, config.InitialCivilizations, config.TerrainSource, reason, config.RealWays ? true : null,
            config.EarlyCenturies ? true : null,
            config.Features == WorldFeatures.None ? null : FeatureNames.Of(config.Features),
            config.SeasonHarshness == WorldConfig.UsualHarshness || !config.Features.HasFlag(WorldFeatures.HardSeasons) ? null : config.SeasonHarshness,
            config.NaturalGrowth == WorldConfig.UsualGrowth || !config.Features.HasFlag(WorldFeatures.BirthsAndDeaths) ? null : config.NaturalGrowth);
    }

    /// <summary>
    /// The settings a world file was generated from, for running its seed again.
    /// </summary>
    /// <remarks>
    /// Checked against the file's own config hash, so settings this cannot see are refused rather
    /// than replaced by their defaults.
    /// </remarks>
    /// <exception cref="InvalidOperationException">The file does not record enough to do so.</exception>
    public static WorldConfig ReadConfig(string worldPath)
    {
        ExportMeta? meta = null;
        ExportWorld? world = null;

        // Both come before any of the history, so this reads the front of the file and stops.
        WorldReader.Read(
            worldPath,
            new[] { "meta", "world" },
            (string section, ref Utf8JsonReader json) =>
            {
                if (section == "meta") meta ??= JsonSerializer.Deserialize<ExportMeta>(ref json, Json.Compact);
                else world ??= JsonSerializer.Deserialize<ExportWorld>(ref json, Json.Compact);
                return meta is null || world is null;
            });

        if (meta?.Generation is not { Version: 1 } recipe || world is null)
        {
            throw new InvalidOperationException("This world does not record how it was generated.");
        }

        if (recipe.UnsupportedReason is not null)
        {
            throw new InvalidOperationException(recipe.UnsupportedReason);
        }

        var config = new WorldConfig
        {
            Seed = meta.Seed,
            Years = meta.YearsSimulated,
            InitialCivilizations = recipe.InitialCivilizations,
            WorldSize = world.Width,
            EastWestPeriodic = world.EastWestPeriodic,
            RealWays = recipe.RealWays ?? false,
            EarlyCenturies = recipe.EarlyCenturies ?? false,
            Features = FeatureNames.Parse(string.Join(",", recipe.Features ?? Array.Empty<string>())),
            SeasonHarshness = recipe.SeasonHarshness ?? WorldConfig.UsualHarshness,
            NaturalGrowth = recipe.NaturalGrowth ?? WorldConfig.UsualGrowth,
            MapRasterResolution = world.Raster.Resolution,
        };

        return config.ConfigHash == meta.ConfigHash
            ? config
            : throw new InvalidOperationException(
                "This world was generated with settings its file does not record.");
    }
}
