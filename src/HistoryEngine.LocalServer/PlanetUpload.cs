using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;
using System.Text.Json.Nodes;

namespace HistoryEngine.LocalServer;

/// <summary>An upload larger than a planet can be.</summary>
public sealed class TooLargeException() : Exception("planet exceeds 512 MiB");

/// <summary>What a census handed over from the Stone Age must agree with.</summary>
public sealed record Handoff(long Year, long Bytes, long Seed, long Civs, bool EastWestPeriodic);

/// <summary>
/// A planet the page simulated, staged for the engine. Mirrors <c>viewer/dev/orogen-terrain.mjs</c>.
/// </summary>
/// <remarks>
/// The page sends an optional census, four little-endian layers, the optional layers its address
/// announces, then an untouched planet archive. Only what comes before the archive is held in
/// memory, and no name it sends ever reaches the disk or the engine.
/// </remarks>
public sealed class PlanetUpload
{
    private const int Width = 1024;
    private const int Height = 512;
    private const int Pixels = Width * Height;
    private const int Prefix = Pixels * (2 + 4 + 4 + 1);
    private const int MaxRiverBytes = 16 * 1024 * 1024;
    private const int MaxCensusBytes = 16 * 1024 * 1024;

    public const long MaxBytes = Prefix + Pixels + MaxRiverBytes + 512L * 1024 * 1024;

    private PlanetUpload(string dir, bool census)
    {
        Folder = dir;
        Prehistory = census ? Path.Combine(dir, "prehistory.json") : null;
    }

    public string Folder { get; }

    public string Planet => Path.Combine(Folder, "planet.orogen");

    public string Terrain => Path.Combine(Folder, "terrain.json");

    public string Output => Path.Combine(Folder, "history.json.gz");

    public string? Prehistory { get; }

    public static async Task<PlanetUpload> StageAsync(
        Stream body, string worlds, long size, bool ore, long rivers, Handoff? handoff, CancellationToken cancel)
    {
        if (rivers is < 0 or > MaxRiverBytes) throw new BadRequestException("invalid Orogen rivers");
        long census = handoff?.Bytes ?? 0;
        if (census is < 0 or > MaxCensusBytes) throw new BadRequestException("invalid census length");

        int planes = Prefix + (ore ? Pixels : 0);
        var staged = new PlanetUpload(WorldFiles.Stage(worlds, ".terrain-"), handoff is not null);
        try
        {
            byte[] packet = new byte[census + planes + rivers];
            await using (var archive = new FileStream(staged.Planet, FileMode.CreateNew, FileAccess.ReadWrite))
            {
                int held = await body.ReadAtLeastAsync(packet, packet.Length, throwOnEndOfStream: false, cancel);
                if (held < packet.Length) throw new BadRequestException("missing Orogen planet");
                byte[] buffer = new byte[128 * 1024];
                long received = held;
                for (int read; (read = await body.ReadAsync(buffer, cancel)) > 0;)
                {
                    received += read;
                    if (received > MaxBytes) throw new TooLargeException();
                    await archive.WriteAsync(buffer.AsMemory(0, read), cancel);
                }

                long? seed = CheckArchive(archive);
                if (handoff is not null)
                {
                    CheckCensus(packet.AsSpan(0, (int)census), handoff, seed);
                    await File.WriteAllBytesAsync(staged.Prehistory!, packet[..(int)census], cancel);
                }
            }

            // Names, units and byte order are fixed, so the engine's digest of the ground does not
            // depend on which folder it was staged in, nor on which server staged it.
            var layers = packet.AsMemory((int)census);
            staged.Layer("height", layers.Span, -12000, 12000, static (b, i) => BinaryPrimitives.ReadInt16LittleEndian(b[(2 * i)..]));
            staged.Layer("temperature", layers.Span[(2 * Pixels)..], -80, 60, static (b, i) => BinaryPrimitives.ReadSingleLittleEndian(b[(4 * i)..]));
            staged.Layer("rainfall", layers.Span[(6 * Pixels)..], 0, 2000, static (b, i) => BinaryPrimitives.ReadSingleLittleEndian(b[(4 * i)..]));
            staged.Layer("water", layers.Span[(10 * Pixels)..], 0, 1, static (b, i) => b[i] > 1 ? double.NaN : b[i]);
            if (ore) staged.Layer("ore", layers.Span[Prefix..], 0, 255, static (b, i) => b[i]);
            if (rivers > 0) staged.Write("rivers.json", Rivers(layers.Span[planes..]));

            var manifest = new JsonObject
            {
                ["worldSize"] = size,
                ["height"] = new JsonObject { ["file"] = "height.pgm", ["min"] = -12000, ["max"] = 12000, ["seaLevel"] = 0.5 },
                ["temperature"] = new JsonObject { ["file"] = "temperature.pgm", ["min"] = -80, ["max"] = 60 },
                ["rainfall"] = new JsonObject { ["file"] = "rainfall.pgm" },
                ["water"] = new JsonObject { ["file"] = "water.pgm" },
            };
            if (ore) manifest["ore"] = new JsonObject { ["file"] = "ore.pgm" };
            if (rivers > 0) manifest["rivers"] = "rivers.json";
            manifest["eastWestPeriodic"] = true;
            staged.Write("terrain.json", manifest.ToJsonString());
            return staged;
        }
        catch
        {
            staged.Discard();
            throw;
        }
    }

    public void Discard()
    {
        try
        {
            Directory.Delete(Folder, recursive: true);
        }
        catch (Exception cause) when (cause is IOException or UnauthorizedAccessException)
        {
            // Still held by a process that is on its way out. It is swept on a later day.
        }
    }

    /// <summary>Puts a planet and its history in place together, or leaves both as they were.</summary>
    public void Publish(string history, string planet, bool replace)
    {
        bool previous = File.Exists(planet);
        if (!replace && (previous || File.Exists(history))) throw new IOException("world already exists");
        if (Directory.Exists(planet) || Directory.Exists(history)) throw new IOException("cannot overwrite a directory or link");

        string backup = Path.Combine(Folder, "previous.orogen");
        if (previous) File.Move(planet, backup);
        bool installed = false;
        try
        {
            File.Move(Planet, planet);
            installed = true;
            File.Move(Output, history, overwrite: true);
        }
        catch
        {
            if (installed) File.Move(planet, Planet);
            if (previous) File.Move(backup, planet);
            throw;
        }
    }

    private delegate double Sample(ReadOnlySpan<byte> bytes, int index);

    private void Layer(string name, ReadOnlySpan<byte> bytes, double min, double max, Sample sample)
    {
        ReadOnlySpan<byte> header = "P5\n1024 512\n65535\n"u8;
        byte[] image = new byte[header.Length + Pixels * 2];
        header.CopyTo(image);
        for (int i = 0; i < Pixels; i++)
        {
            double v = sample(bytes, i);
            if (!double.IsFinite(v)) throw new BadRequestException($"invalid Orogen {name} sample");
            double unit = Math.Min(1, Math.Max(0, (v - min) / (max - min)));
            // Halves go up, as Math.round does in the page's other server.
            BinaryPrimitives.WriteUInt16BigEndian(image.AsSpan(header.Length + 2 * i), (ushort)Math.Floor(unit * 65535 + 0.5));
        }

        File.WriteAllBytes(Path.Combine(Folder, name + ".pgm"), image);
    }

    private void Write(string name, string text) => File.WriteAllText(Path.Combine(Folder, name), text);

    /// <summary>Reads the river lines and writes them again, so nothing but whole numbers reaches the engine.</summary>
    private static string Rivers(ReadOnlySpan<byte> bytes)
    {
        try
        {
            if (JsonNode.Parse(bytes)?["lines"] is JsonArray lines && lines.All(IsRiver))
            {
                return new JsonObject { ["lines"] = lines.DeepClone() }.ToJsonString();
            }
        }
        catch (Exception cause) when (cause is System.Text.Json.JsonException or InvalidOperationException)
        {
        }

        throw new BadRequestException("invalid Orogen rivers");

        static bool IsRiver(JsonNode? line) =>
            line is JsonArray { Count: >= 6 } points && points.Count % 3 == 0 &&
            points.All(v => v?.GetValueKind() == System.Text.Json.JsonValueKind.Number && RunParams.Whole(v) is >= 0 and <= 65535);
    }

    private static void CheckCensus(ReadOnlySpan<byte> bytes, Handoff handoff, long? seed)
    {
        bool agrees = false;
        try
        {
            JsonNode? census = JsonNode.Parse(bytes);
            agrees = RunParams.Whole(census?["version"]) == 1 && RunParams.Whole(census?["year"]) == handoff.Year &&
                RunParams.Whole(census?["seed"]) == handoff.Seed && seed == handoff.Seed &&
                census?["eastWestPeriodic"]?.GetValue<bool>() == handoff.EastWestPeriodic &&
                census["communities"] is JsonArray communities &&
                communities.Select(c => c?["culture"]?.ToJsonString()).Distinct().Count() == handoff.Civs;
        }
        catch (Exception cause) when (cause is System.Text.Json.JsonException or InvalidOperationException or FormatException)
        {
        }

        if (!agrees) throw new BadRequestException("Stone Age census does not match planet or request");
    }

    /// <summary>
    /// Tells a wrong or cut-off upload without unpacking it: a small deflated manifest comes first
    /// and a ZIP footer last. Checking each entry belongs to the planet's own reader.
    /// </summary>
    /// <returns>The seed the planet was made from.</returns>
    private static long? CheckArchive(FileStream file)
    {
        const int HeadLength = 43; // local header + "manifest.json"
        const int TailLength = 22;
        long size = file.Length;
        if (size < HeadLength + TailLength) throw new BadRequestException("missing Orogen planet");

        byte[] head = new byte[HeadLength];
        byte[] tail = new byte[TailLength];
        file.Position = 0;
        file.ReadExactly(head);
        file.Position = size - TailLength;
        file.ReadExactly(tail);
        uint U32(byte[] b, int at) => BinaryPrimitives.ReadUInt32LittleEndian(b.AsSpan(at));
        ushort U16(byte[] b, int at) => BinaryPrimitives.ReadUInt16LittleEndian(b.AsSpan(at));
        uint length = U32(head, 18);
        if (U32(head, 0) != 0x04034b50 || U16(head, 8) != 8 || U16(head, 26) != 13 || U16(head, 28) != 0 ||
            Encoding.ASCII.GetString(head, 30, 13) != "manifest.json" || length > 65536 || HeadLength + length > size ||
            U32(tail, 0) != 0x06054b50 || U16(tail, 10) < 6 ||
            (long)U32(tail, 12) + U32(tail, 16) != size - TailLength)
        {
            throw new BadRequestException("invalid or incomplete Orogen planet");
        }

        byte[] packed = new byte[length];
        file.Position = HeadLength;
        file.ReadExactly(packed);
        try
        {
            using var inflate = new DeflateStream(new MemoryStream(packed), CompressionMode.Decompress);
            byte[] text = new byte[65537];
            int read = inflate.ReadAtLeast(text, text.Length, throwOnEndOfStream: false);
            if (read <= 65536)
            {
                JsonNode? manifest = JsonNode.Parse(text.AsSpan(0, read));
                long? frames = RunParams.Whole(manifest?["history"]?["frames"]);
                if (manifest?["format"]?.ToString() == "orogen-evolution" && frames > 0 &&
                    RunParams.Whole(manifest["detail"]?["frame"]) == frames - 1)
                {
                    return RunParams.Whole(manifest["settings"]?["seed"]);
                }
            }
        }
        catch (Exception cause) when (cause is InvalidDataException or System.Text.Json.JsonException or InvalidOperationException)
        {
        }

        throw new BadRequestException("expected an Orogen planet with a detailed final frame");
    }
}
