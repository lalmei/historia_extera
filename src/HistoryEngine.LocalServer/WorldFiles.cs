using System.Buffers.Binary;
using System.IO.Compression;
using System.Text.RegularExpressions;
using HistoryEngine.Serialization;

namespace HistoryEngine.LocalServer;

/// <summary>What world files are called, and how they are moved. Mirrors <c>world-generator.mjs</c>.</summary>
public static partial class WorldFiles
{
    /// <summary>What the engine keeps beside a world so its history can be continued.</summary>
    public const string StateExtension = ".state.gz";

    /// <summary>The form new worlds are kept in: see <see cref="CompactWorld"/>.</summary>
    public const string CompactExtension = ".hxw";

    private static readonly string[] Extensions = [CompactExtension, ".json.gz", ".json"];

    public static bool IsWorld(string name) => Extensions.Any(e => name.EndsWith(e, StringComparison.Ordinal));

    public static string ExtensionOf(string name) =>
        Extensions.FirstOrDefault(e => name.EndsWith(e, StringComparison.Ordinal)) ?? Path.GetExtension(name);

    public static string StateOf(string name) => name[..^ExtensionOf(name).Length] + StateExtension;

    /// <summary>
    /// Whether some world has this name already, in any of the forms a world is kept in. The state
    /// and the planet beside a world are named without its extension, so one name is one world.
    /// </summary>
    public static bool Taken(string worlds, string name) => Forms(name).Any(form => Exists(Path.Combine(worlds, form)));

    /// <summary>Whether a world is saved in another form than this one. They share its state and its planet.</summary>
    public static bool HasOtherForm(string worlds, string name) =>
        Forms(name).Any(form => form != name && Exists(Path.Combine(worlds, form)));

    /// <summary>Deletes what the world just saved under this name replaces: itself in another form.</summary>
    public static void DropOtherForms(string worlds, string name)
    {
        foreach (string form in Forms(name))
        {
            if (form != name) File.Delete(Path.Combine(worlds, form));
        }
    }

    private static IEnumerable<string> Forms(string name) =>
        Extensions.Select(extension => name[..^ExtensionOf(name).Length] + extension);

    /// <summary>The planet saved beside a world made from one, or null for any other name.</summary>
    public static string? PlanetOf(string name) =>
        PlanetWorld().IsMatch(name) ? name[..^("-orogen".Length + ExtensionOf(name).Length)] + ".orogen" : null;

    /// <summary>
    /// One filename only. Refusing path components before joining keeps a crafted request inside
    /// the worlds folder.
    /// </summary>
    public static string Checked(string name)
    {
        if (name.Length == 0 || !IsWorld(name) || name != Path.GetFileName(name) ||
            name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || name.IndexOfAny(['/', '\\', ':']) >= 0)
        {
            throw new BadRequestException("world name must be one JSON filename");
        }

        return name;
    }

    /// <summary>What a new world is called. <c>worldFileName</c> in the page says the same.</summary>
    public static string NameFor(RunParams p, long years) =>
        $"world-s{p.Seed}-y{years}-c{p.Civs}-z{p.Size}{(p.EastWestPeriodic ? "-ewp" : "")}" +
        $"{(p.RealWays ? "-ways" : "")}{FeatureChoice.Tag(p.Features)}{(p.Harshness is long h ? $"-h{h}" : "")}{(p.Growth is long g ? $"-g{g}" : "")}{(p.Own is null ? "" : "-d" + p.Own.Digest)}{(p.PrehistoryYear is long y ? $"-p{y}" : "")}{(p.Orogen ? "-orogen" : "")}{CompactExtension}";

    /// <summary>
    /// What a continued world is called: its own name with the new length in it, or simply its
    /// own name if that never mentioned a length.
    /// </summary>
    /// <param name="apart">Whether it must not be the name it already has.</param>
    public static string Continued(string name, long years, bool apart)
    {
        string renamed = Length().Replace(name, $"-y{years}", 1);
        if (renamed != name || !apart) return renamed;
        string extension = ExtensionOf(name);
        return $"{name[..^extension.Length]}-y{years}{extension}";
    }

    /// <summary>
    /// Whether continuing a world to this length would overwrite some other world. Both names it
    /// might end up with are checked, because whether the engine can carry it on or has to tell it
    /// again is not known until it tries.
    /// </summary>
    public static bool Occupied(string worlds, Continuation source, long years) =>
        new[] { source.Keep, true }
            .Select(apart => Continued(source.Name, years, apart))
            .Any(name => name != source.Name && Taken(worlds, name));

    /// <summary>
    /// Whether continuing a world would delete it in another form: the longer one takes the very
    /// name they share.
    /// </summary>
    public static bool LosesForms(string worlds, Continuation source, long years) =>
        Continued(source.Name, years, source.Keep) == source.Name && HasOtherForm(worlds, source.Name);

    public static bool Exists(string path) => File.Exists(path) || Directory.Exists(path);

    /// <summary>
    /// How large a gzipped file is once inflated, from the length gzip writes at its end. That
    /// field wraps at 4 GiB, far past any world a page could open.
    /// </summary>
    public static long? InflatedSize(string path)
    {
        using var file = OpenShared(path);
        if (file.Length < 4) return null;
        file.Seek(-4, SeekOrigin.End);
        Span<byte> tail = stackalloc byte[4];
        file.ReadExactly(tail);
        return BinaryPrimitives.ReadUInt32LittleEndian(tail);
    }

    /// <summary>The first <paramref name="limit"/> bytes of a world's JSON, inflated no further than that.</summary>
    public static byte[] Leading(string path, int limit)
    {
        using Stream text = Json(OpenShared(path));
        byte[] buffer = new byte[limit];
        int read = text.ReadAtLeast(buffer, limit, throwOnEndOfStream: false);
        return buffer[..read];
    }

    /// <summary>A world file as the bytes of its JSON, whichever form it is in.</summary>
    private static Stream Json(FileStream file)
    {
        bool gzipped = file.ReadByte() == 0x1f && file.ReadByte() == 0x8b;
        file.Position = 0;
        if (!gzipped) return file;

        byte[] opening = new byte[3];
        using (var peek = new GZipStream(file, CompressionMode.Decompress, leaveOpen: true))
        {
            peek.ReadAtLeast(opening, opening.Length, throwOnEndOfStream: false);
        }

        file.Position = 0;
        var inflated = new GZipStream(file, CompressionMode.Decompress);
        return opening.AsSpan().SequenceEqual(CompactWorld.Magic[..3]) ? new CompactWorldReader(inflated) : inflated;
    }

    public static FileStream OpenShared(string path) =>
        new(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);

    /// <summary>A world of its own that nothing else writes to yet, in the same folder so a rename publishes it.</summary>
    public static string Stage(string worlds, string prefix)
    {
        Directory.CreateDirectory(worlds);
        while (true)
        {
            string dir = Path.Combine(worlds, prefix + Path.GetRandomFileName()[..6]);
            if (Exists(dir)) continue;
            Directory.CreateDirectory(dir);
            return dir;
        }
    }

    /// <summary>
    /// Drops what runs left behind when the app was killed under them. Old ones only: a second
    /// program may be generating into this folder right now.
    /// </summary>
    public static void ClearStaging(string worlds)
    {
        foreach (string dir in Directory.EnumerateDirectories(worlds))
        {
            if (!Staging().IsMatch(Path.GetFileName(dir))) continue;
            if (DateTime.UtcNow - Directory.GetLastWriteTimeUtc(dir) > TimeSpan.FromHours(24)) Directory.Delete(dir, true);
        }
    }

    /// <summary>
    /// Moves a finished world, and the state that lets it be continued, to its real name. A state
    /// left over from the world before would promise the reader something untrue, so it goes.
    /// </summary>
    public static void Publish(string output, string worlds, string name)
    {
        File.Move(output, Path.Combine(worlds, name), overwrite: true);
        DropOtherForms(worlds, name);
        PublishState(output, worlds, name);
    }

    public static void PublishState(string output, string worlds, string name)
    {
        string from = Path.Combine(Path.GetDirectoryName(output)!, StateOf(Path.GetFileName(output)));
        string to = Path.Combine(worlds, StateOf(name));
        if (File.Exists(from)) File.Move(from, to, overwrite: true);
        else File.Delete(to);
    }

    /// <summary>
    /// Puts a longer history where the shorter one was. The shorter goes only after the longer is
    /// in place, and only when the engine really carried it on: a history told again from the
    /// first year by a newer engine may not be the one the reader knows, and then both are kept.
    /// </summary>
    public static string PublishContinuation(string worlds, string output, Continuation source, long years, bool resumed)
    {
        bool apart = source.Keep || !resumed;
        string At(string part) => Path.Combine(worlds, part);
        string name = Continued(source.Name, years, apart);
        // Stopped early, at a length some other world already has. The name asked for is free, or
        // was given up when the run began.
        if (years != source.Until && name != source.Name && Taken(worlds, name))
        {
            name = Continued(source.Name, source.Until, apart);
        }

        // The planet did not change, so it goes along.
        string? oldPlanet = PlanetOf(source.Name);
        string? planet = PlanetOf(name);
        bool carries = oldPlanet is not null && planet is not null && planet != oldPlanet && File.Exists(At(oldPlanet));
        if (carries) File.Copy(At(oldPlanet!), At(planet!), overwrite: true);

        Publish(output, worlds, name);

        if (!apart && name != source.Name)
        {
            File.Delete(At(source.Name));
            // As when a world is deleted: another form of the shorter one still needs both.
            if (!HasOtherForm(worlds, source.Name))
            {
                File.Delete(At(StateOf(source.Name)));
                if (carries) File.Delete(At(oldPlanet!));
            }
        }

        return name;
    }

    /// <summary>Deletes a world with its planet and state, or moves the three into the recovery folder.</summary>
    /// <remarks>The planet and the state belong to every form of the world, and go with the last of them.</remarks>
    /// <returns>Where the world went, or null when it was deleted for good.</returns>
    public static string? Remove(string worlds, string trash, string name, bool permanent)
    {
        string source = Path.Combine(worlds, name);
        if (!File.Exists(source)) throw new FileNotFoundException($"{name} is no longer here");
        bool shared = HasOtherForm(worlds, name);
        string? sidecar = !shared && PlanetOf(name) is string planet ? Path.Combine(worlds, planet) : null;
        if (sidecar is not null && Directory.Exists(sidecar)) throw new IOException("invalid companion planet file");
        if (!File.Exists(sidecar)) sidecar = null;
        string state = Path.Combine(worlds, StateOf(name));

        if (permanent)
        {
            File.Delete(source);
            if (sidecar is not null) File.Delete(sidecar);
            if (!shared) File.Delete(state);
            return null;
        }

        Directory.CreateDirectory(trash);
        string extension = ExtensionOf(name);
        // The random part keeps repeated deletions of the same name from overwriting each other.
        string stem = $"{name[..^extension.Length]}-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}-{Guid.NewGuid().ToString()[..8]}";
        string recovery = Path.Combine(trash, stem + extension);
        File.Move(source, recovery);
        if (sidecar is not null)
        {
            try
            {
                File.Move(sidecar, Path.Combine(trash, stem + ".orogen"));
            }
            catch
            {
                File.Move(recovery, source);
                throw;
            }
        }

        // Last, and allowed to fail: a world without its state still opens and still regenerates.
        try
        {
            if (!shared && File.Exists(state)) File.Move(state, Path.Combine(trash, stem + StateExtension));
        }
        catch (IOException)
        {
        }

        return recovery;
    }

    [GeneratedRegex(@"^world-s\d+-y\d+-c\d+-z\d+(?:-ewp)?(?:-ways)?(?:-f[0-9a-f]+)?(?:-h\d+)?(?:-g\d+)?(?:-d[0-9a-f]{8})?(?:-p\d+)?-orogen\.(?:hxw|json\.gz)\z", RegexOptions.ECMAScript)]
    private static partial Regex PlanetWorld();

    [GeneratedRegex(@"-y\d+(?=[-.])", RegexOptions.ECMAScript)]
    private static partial Regex Length();

    [GeneratedRegex(@"^\.(?:run|terrain)-[A-Za-z0-9]{6}\z")]
    private static partial Regex Staging();
}
