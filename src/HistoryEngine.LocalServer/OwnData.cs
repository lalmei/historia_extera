using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace HistoryEngine.LocalServer;

/// <summary>
/// The reader's own files a history is made from: peoples with their histories and trades, a terrain,
/// a planet. Mirrors <c>viewer/dev/own-data.mjs</c>.
/// </summary>
/// <remarks>
/// They are read where they are and never written to. The page can only name them: what they hold is
/// found by the engine's <c>--inspect</c>, and by the run itself.
/// </remarks>
public sealed record OwnData(string? Peoples, string? Terrain, string? Planet, bool EarlyCenturies, long? Tries, long? AstraSeed)
{
    /// <summary>Seeds tried at most. Each is a whole history, so this is hours already.</summary>
    private const long MostTries = 100;

    /// <summary>What a request says of the reader's own files, or null when it names none.</summary>
    public static OwnData? Read(JsonNode? given)
    {
        if (given is null) return null;
        if (given is not JsonObject from) throw new BadRequestException("data must be an object");

        string? Named(string name) => from[name] switch
        {
            null => null,
            JsonValue value when value.TryGetValue(out string? text) && text.Length == 0 => null,
            JsonValue value when value.TryGetValue(out string? text) => PathOf(text),
            _ => throw new BadRequestException("expected the full path of a folder or file"),
        };

        long? tries = null;
        if (from["tries"] is JsonNode asked)
        {
            tries = RunParams.Whole(asked) is long n and >= 1 and <= MostTries
                ? n
                : throw new BadRequestException($"tries must be between 1 and {MostTries}");
            if (tries == 1) tries = null;
        }

        long? sky = null;
        if (from["astraSeed"] is JsonNode star && star.ToString().Length > 0)
        {
            sky = RunParams.Whole(star) ?? throw new BadRequestException("the sky seed must be a whole number");
        }

        var data = new OwnData(
            Named("peoples"), Named("terrain"), Named("planet"),
            from["earlyCenturies"]?.GetValueKind() == JsonValueKind.True, tries, sky);
        if (data.Planet is not null && data.Terrain is null) throw new BadRequestException("a planet needs the terrain that was cut from it");
        if (data.Planet is not null && !data.Planet.EndsWith(".orogen", StringComparison.OrdinalIgnoreCase))
        {
            throw new BadRequestException("a planet is an .orogen file");
        }

        if (data.Peoples is null && (data.EarlyCenturies || data.Tries is not null))
        {
            throw new BadRequestException("that needs peoples of your own");
        }

        return data == new OwnData(null, null, null, false, null, null) ? null : data;
    }

    public static string PathOf(string? text)
    {
        string trimmed = text?.Trim() ?? "";
        return trimmed.Contains('\0') || !Path.IsPathFullyQualified(trimmed)
            ? throw new BadRequestException("expected the full path of a folder or file")
            : Path.GetFullPath(trimmed);
    }

    /// <summary>
    /// The settings its own files decide: how many realms a pack founds, how wide a terrain is.
    /// </summary>
    /// <param name="inspect">Asks the engine what lies at a path.</param>
    public async Task<RunParams> SettleAsync(RunParams p, Func<string, Task<JsonNode>> inspect)
    {
        var hash = new StringBuilder();
        if (Peoples is not null)
        {
            JsonNode pack = Sound(await inspect(Peoples), "packs", "there are no peoples in that folder any more");
            if (EarlyCenturies && (bool?)pack["origins"] != true)
            {
                throw new BadRequestException("the early centuries need a pack with a prehistory");
            }

            p = p with { Civs = (long)pack["realms"]! };
            hash.Append($"peoples:{(string?)pack["digest"]};");
        }

        if (Terrain is not null)
        {
            JsonNode terrain = Sound(await inspect(Terrain), "terrains", "that terrain is no longer there");
            p = p with
            {
                Size = (long)terrain["size"]!,
                EastWestPeriodic = (bool?)terrain["eastWestPeriodic"] ?? p.EastWestPeriodic,
            };
            hash.Append($"terrain:{(string?)terrain["digest"]};");
        }
        else
        {
            RunParams.CheckRoom(p.Size, p.Civs);
        }

        if (Planet is not null && !File.Exists(Planet)) throw new BadRequestException("that planet is no longer there");
        if (EarlyCenturies) hash.Append("early;");
        if (AstraSeed is not null) hash.Append($"sky:{AstraSeed};");
        string digest = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(hash.ToString())))[..8];
        return p with { Orogen = Planet is not null, Own = new OwnMark(digest, Peoples is not null, Terrain is not null) };
    }

    private static JsonNode Sound(JsonNode found, string kind, string missing)
    {
        JsonNode first = found[kind] is JsonArray { Count: > 0 } some ? some[0]! : throw new BadRequestException(missing);
        return (string?)first["error"] is string error ? throw new BadRequestException(error) : first;
    }

    public IEnumerable<string> Arguments()
    {
        if (Peoples is not null) { yield return "--peoples"; yield return Peoples; }
        if (Terrain is not null) { yield return "--terrain"; yield return Terrain; }
        if (EarlyCenturies) yield return "--early-centuries";
        if (Tries is not null) { yield return "--tries"; yield return $"{Tries}"; }
        if (AstraSeed is not null) { yield return "--astra-seed"; yield return $"{AstraSeed}"; }
    }

    /// <summary>
    /// The folders inside one, for choosing a folder in the page: a browser never tells a page where a
    /// folder it was given lies.
    /// </summary>
    public static JsonObject Folders(string? asked)
    {
        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        string at = string.IsNullOrEmpty(asked) ? home : PathOf(asked);
        DirectoryInfo[] folders;
        try
        {
            folders = new DirectoryInfo(at).GetDirectories();
        }
        catch (Exception cause) when (cause is UnauthorizedAccessException or IOException and not DirectoryNotFoundException)
        {
            throw new BadRequestException("that folder cannot be opened");
        }

        static JsonNode Entry(string name, string path) => new JsonObject { ["name"] = name, ["path"] = path };
        IEnumerable<string> places = new[] { "Documents", "Downloads", "Desktop" }
            .Select(name => Path.Combine(home, name)).Where(Directory.Exists)
            .Concat(DriveInfo.GetDrives().Where(static drive => drive.IsReady).Select(static drive => drive.Name));

        return new JsonObject
        {
            ["path"] = at,
            ["parent"] = Path.GetDirectoryName(at),
            ["folders"] = new JsonArray([.. folders
                .Where(static one => !one.Name.StartsWith('.') && !one.Name.StartsWith('$'))
                .OrderBy(static one => one.Name, StringComparer.CurrentCultureIgnoreCase)
                .Select(static one => Entry(one.Name, one.FullName))]),
            ["places"] = new JsonArray([.. places.Select(static one => Entry(Path.GetFileName(one) is { Length: > 0 } name ? name : one, one))]),
        };
    }
}

/// <summary>What a run says of the reader's own files: that it had some, never where they are.</summary>
public sealed record OwnMark(string Digest, bool Peoples, bool Terrain);
