using System.Text.Json;

namespace HistoryEngine.Windows;

/// <summary>Where the app keeps its own things. The variables are for tests, and for a second copy.</summary>
internal static class AppPaths
{
    public static string Data { get; } = Given("HISTORIA_DATA_DIR") ??
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Historia Extera");

    /// <summary>The same two variables the macOS app sets for its server.</summary>
    public static string? WorldsOverride { get; } = Given("HISTORIA_WORLD_DIR");

    public static string Trash { get; } = Given("HISTORIA_TRASH_DIR") ?? Path.Combine(Data, "Deleted worlds");

    /// <summary>The built pages, beside the program.</summary>
    public static string Viewer { get; } = Given("HISTORIA_VIEWER_DIR") ?? Path.Combine(AppContext.BaseDirectory, "viewer");

    /// <summary>Opens the window outside every screen, so a check does not get in anybody's way.</summary>
    public static bool Offscreen { get; } = Given("HISTORIA_OFFSCREEN") == "1";

    private static string? Given(string name) =>
        Environment.GetEnvironmentVariable(name)?.Trim() is { Length: > 0 } value ? value : null;
}

/// <summary>What the app remembers. The pages keep their own settings, as in a browser.</summary>
internal sealed class AppSettings
{
    private static readonly JsonSerializerOptions Indented = new() { WriteIndented = true };

    private static string FilePath => Path.Combine(AppPaths.Data, "settings.json");

    public string? Worlds { get; set; }

    /// <summary>Whether to ask for the faster card where a computer has two.</summary>
    public bool FastGraphics { get; set; } = true;

    /// <summary>The language the pages were last read in.</summary>
    public string? Language { get; set; }

    public int[]? Window { get; set; }

    public bool Maximized { get; set; }

    public static AppSettings Load()
    {
        try
        {
            return JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(FilePath)) ?? new AppSettings();
        }
        catch (Exception cause) when (cause is IOException or UnauthorizedAccessException or JsonException)
        {
            return new AppSettings();
        }
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(AppPaths.Data);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this, Indented));
        }
        catch (Exception cause) when (cause is IOException or UnauthorizedAccessException)
        {
            // Forgotten next time, which is no reason to stop now.
        }
    }
}
