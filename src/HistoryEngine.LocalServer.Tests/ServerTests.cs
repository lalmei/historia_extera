using System.Buffers.Binary;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;
using Xunit;

namespace HistoryEngine.LocalServer.Tests;

/// <summary>The whole server with the real engine behind it, asked what the page asks.</summary>
public sealed class ServerTests : IAsyncLifetime
{
    private const string Small = "world-s7-y20-c1-z1024.json.gz";
    private readonly string _root = Path.Combine(Path.GetTempPath(), "historia-server-" + Guid.NewGuid().ToString("N"));
    private ViewerServer _server = null!;
    private HttpClient _http = null!;

    private string Worlds => Path.Combine(_root, "worlds");

    public async Task InitializeAsync()
    {
        string viewer = Path.Combine(_root, "viewer");
        Directory.CreateDirectory(Path.Combine(viewer, "new"));
        File.WriteAllText(Path.Combine(viewer, "index.html"), "home");
        File.WriteAllText(Path.Combine(viewer, "new", "index.html"), "form");
        File.WriteAllText(Path.Combine(viewer, "a.mjs"), "1");
        File.WriteAllText(Path.Combine(_root, "secret.txt"), "secret");
        _server = await ViewerServer.StartAsync(new ViewerServerOptions
        {
            Viewer = viewer,
            Worlds = Worlds,
            Trash = Path.Combine(_root, "trash"),
            Engine = ["dotnet", Path.Combine(AppContext.BaseDirectory, "historia-extera.dll")],
        });
        _http = Client(_server.Key);
    }

    public async Task DisposeAsync()
    {
        _http.Dispose();
        await _server.DisposeAsync();
        for (int i = 0; i < 50 && Directory.Exists(_root); i++)
        {
            try { Directory.Delete(_root, true); }
            catch (IOException) { await Task.Delay(100); }
            catch (UnauthorizedAccessException) { await Task.Delay(100); }
        }
    }

    [Fact]
    public async Task OnlyTheWindowIsAnswered()
    {
        using HttpClient stranger = Client(null), guess = Client("0000");
        foreach (string path in new[] { "/", "/api/worlds", "/worlds/a.json" })
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await stranger.GetAsync(path)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await guess.GetAsync(path)).StatusCode);
        }

        // A name somebody else controls, made to point at this computer.
        using var renamed = new HttpRequestMessage(HttpMethod.Get, "/api/worlds") { Headers = { Host = "example.org" } };
        Assert.Equal(HttpStatusCode.Forbidden, (await _http.SendAsync(renamed)).StatusCode);

        Assert.Equal("home", await _http.GetStringAsync("/"));
        Assert.Equal("form", await _http.GetStringAsync("/new/?seed=1"));
        Assert.Equal("text/javascript", (await _http.GetAsync("/a.mjs")).Content.Headers.ContentType!.MediaType);
        Assert.Equal(HttpStatusCode.NotFound, (await _http.GetAsync("/..%2Fsecret.txt")).StatusCode);
    }

    [Fact]
    public async Task AWorldIsMadeContinuedAndDeleted()
    {
        const string body = """{"seed":7,"years":20,"civs":1,"size":1024}""";
        JsonNode run = await Done(await Post("/api/worlds/runs", body));
        Assert.Equal("done", (string?)run["status"]);
        Assert.Equal("worlds/" + Small, (string?)run["world"]);
        Assert.Equal("saved", (string?)run["phase"]);
        Assert.True((bool)run["hasLand"]!);
        Assert.NotNull((await Json("/api/worlds/runs/" + run["id"] + "/land"))["height"]);

        JsonNode listed = Assert.Single((await Json("/api/worlds"))["worlds"]!.AsArray())!;
        Assert.Equal(7, (long)listed["params"]!["seed"]!);
        Assert.Equal(20, (long)listed["years"]!);
        Assert.True((bool)listed["resumable"]!);

        HttpResponseMessage served = await _http.GetAsync("/worlds/" + Small);
        Assert.Equal("gzip", Assert.Single(served.Content.Headers.ContentEncoding));
        using var inflated = new MemoryStream();
        using (var gzip = new GZipStream(await served.Content.ReadAsStreamAsync(), CompressionMode.Decompress)) gzip.CopyTo(inflated);
        Assert.Equal(inflated.Length.ToString(), Assert.Single(served.Headers.GetValues("x-historia-inflated-length")));

        HttpResponseMessage shorter = await Post("/api/worlds/runs", $$"""{"continue":"{{Small}}","years":20}""");
        Assert.Equal(HttpStatusCode.BadRequest, shorter.StatusCode);
        Assert.Contains("already runs 20 years", await shorter.Content.ReadAsStringAsync());

        JsonNode longer = await Done(await Post("/api/worlds/runs", $$"""{"continue":"{{Small}}","years":30}"""));
        Assert.Equal("worlds/world-s7-y30-c1-z1024.json.gz", (string?)longer["world"]);
        Assert.True((bool)longer["resumed"]!);
        Assert.False(File.Exists(Path.Combine(Worlds, Small)));

        JsonNode gone = JsonNode.Parse(await (await _http.DeleteAsync("/api/worlds/files/world-s7-y30-c1-z1024.json.gz"))
            .Content.ReadAsStringAsync())!;
        Assert.True(File.Exists((string?)gone["recoveryPath"]));
        await Emptied();
        Assert.Equal(HttpStatusCode.NotFound, (await _http.DeleteAsync("/api/worlds/files/" + Small)).StatusCode);
    }

    [Fact]
    public async Task ALongHistoryCanBeStoppedOrSavedEarly()
    {
        const string body = """{"seed":7,"years":5000,"civs":4,"size":2048}""";
        JsonNode run = await Read(await Post("/api/worlds/runs", body));
        HttpResponseMessage second = await Post("/api/worlds/runs", body);
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        Assert.Equal((string?)run["id"], (string?)(await Read(second))["running"]!["id"]);
        Assert.Equal(HttpStatusCode.Conflict, (await _http.GetAsync("/api/worlds/birth?seed=1")).StatusCode);
        Assert.False(_server.Open(Path.Combine(_root, "other")));
        Assert.Equal("cancelled", (string?)(await Read(await _http.DeleteAsync("/api/worlds/runs/" + run["id"])))["status"]);
        await Emptied();
        Assert.Null((await Json("/api/worlds/runs"))["running"]);

        run = await Read(await Post("/api/worlds/runs", body));
        while ((long)run["year"]! < 5) run = await Later(run);
        await _http.PostAsync("/api/worlds/runs/" + run["id"] + "/finish", null);
        while ((string?)run["status"] == "running") run = await Later(run);
        Assert.Equal("done", (string?)run["status"]);
        long years = (long)(await Json("/api/worlds"))["worlds"]![0]!["years"]!;
        Assert.InRange(years, 5, 4999);
        Assert.Equal($"worlds/world-s7-y{years}-c4-z2048.json.gz", (string?)run["world"]);
    }

    [Fact]
    public async Task AWorldIsMadeFromAFolderOfOnesOwn()
    {
        string data = Path.Combine(_root, "mine"), pack = Path.Combine(data, "peoples"), broken = Path.Combine(data, "broken");
        Directory.CreateDirectory(pack);
        Directory.CreateDirectory(broken);
        const string text = """{ "format": 1, "name": "Mine", "peoples": [{ "id": "a", "name": "Lampfolk" }, { "id": "b", "name": "Reedmen" }] }""";
        File.WriteAllText(Path.Combine(pack, "pack.json"), text);
        File.WriteAllText(Path.Combine(broken, "pack.json"), """{ "format": 1, "peples": [] }""");

        static string At(string path) => Uri.EscapeDataString(path);
        JsonNode listed = await Json("/api/worlds/folders?path=" + At(data));
        Assert.Equal(["broken", "peoples"], listed["folders"]!.AsArray().Select(one => (string?)one!["name"]));
        Assert.Equal(_root, (string?)listed["parent"]);
        Assert.Equal(HttpStatusCode.NotFound, (await _http.GetAsync("/api/worlds/folders?path=" + At(Path.Combine(data, "none")))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _http.GetAsync("/api/worlds/data?path=mine")).StatusCode);

        JsonNode found = await Json("/api/worlds/data?path=" + At(data));
        Assert.Equal(2, found["packs"]!.AsArray().Count);
        Assert.Contains("peples", (string?)found["packs"]![0]!["error"]);
        Assert.Equal(2, (int)found["packs"]![1]!["realms"]!);

        string Asked(string folder) => new JsonObject
        {
            ["seed"] = 7, ["years"] = 20, ["size"] = 2048, ["data"] = new JsonObject { ["peoples"] = folder, ["tries"] = 3 },
        }.ToJsonString();
        HttpResponseMessage refused = await Post("/api/worlds/runs", Asked(broken));
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Contains("peples", await refused.Content.ReadAsStringAsync());

        JsonNode run = await Done(await Post("/api/worlds/runs", Asked(pack)));
        Assert.Equal("done", (string?)run["status"]);
        Assert.Matches("^worlds/world-s[789]-y20-c2-z2048-d[0-9a-f]{8}\\.json\\.gz$", (string?)run["world"]);
        Assert.True((bool)run["params"]!["ownData"]!["peoples"]!);
        Assert.DoesNotContain("mine", run["params"]!.ToJsonString());
        Assert.Equal(text, File.ReadAllText(Path.Combine(pack, "pack.json")));
    }

    [Fact]
    public async Task APlanetIsStagedAndSavedBesideItsHistory()
    {
        const int pixels = 1024 * 512;
        byte[] layers = new byte[pixels * 11];
        for (int i = 0; i < pixels; i++)
        {
            BinaryPrimitives.WriteInt16LittleEndian(layers.AsSpan(2 * i), (short)(i % 1024 is > 200 and < 800 ? 300 : -3000));
            BinaryPrimitives.WriteSingleLittleEndian(layers.AsSpan(2 * pixels + 4 * i), 14);
            BinaryPrimitives.WriteSingleLittleEndian(layers.AsSpan(6 * pixels + 4 * i), 900);
        }

        const string post = "/api/worlds/runs/orogen?seed=42&years=12&size=4096&civs=2&eastWestPeriodic=true";
        const string name = "world-s42-y12-c2-z4096-ewp-orogen.json.gz";
        byte[] planet = Archive();
        Assert.Equal(HttpStatusCode.BadRequest, (await Upload(post, "short"u8.ToArray())).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Upload(post, [.. layers, .. planet[..^1]])).StatusCode);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, (await Post(post, "{}")).StatusCode);
        await Emptied();

        JsonNode run = await Done(await Upload(post, [.. layers, .. planet]));
        Assert.True((string?)run["status"] == "done", run.ToJsonString());
        Assert.Equal("worlds/" + name, (string?)run["world"]);
        JsonNode listed = Assert.Single((await Json("/api/worlds"))["worlds"]!.AsArray())!;
        Assert.True((bool)listed["orogen"]!);
        Assert.Null(listed["params"]);
        Assert.Equal(planet, await _http.GetByteArrayAsync("/api/worlds/planet/" + name));

        HttpResponseMessage taken = await Upload(post, [.. layers, .. planet]);
        Assert.Equal("exists", (string?)(await Read(taken))["code"]);
        Assert.Equal(HttpStatusCode.OK, (await _http.DeleteAsync($"/api/worlds/files/{name}?permanent=true")).StatusCode);
        await Emptied();
    }

    [Theory]
    [InlineData("""{"years":0}""", "years must be between 1 and 5,000")]
    [InlineData("""{"seed":9007199254740992}""", "seed must be a whole number")]
    [InlineData("""{"size":1000}""", "size must be a multiple of 256")]
    [InlineData("""{"size":512,"civs":8}""", "at least 1536")]
    [InlineData("""{"eastWestPeriodic":"yes"}""", "must be true or false")]
    [InlineData("[]", "expected a JSON object")]
    [InlineData("{", "was not JSON")]
    [InlineData("""{"continue":"../a.json"}""", "one JSON filename")]
    public async Task ARequestThatMakesNoSenseIsRefusedInWords(string body, string said)
    {
        HttpResponseMessage answer = await Post("/api/worlds/runs", body);
        Assert.Equal(HttpStatusCode.BadRequest, answer.StatusCode);
        Assert.Contains(said, (string?)(await Read(answer))["error"]);
        Assert.False(_server.Busy);
    }

    [Fact]
    public async Task NoNameLeavesTheWorldsFolder()
    {
        File.WriteAllText(Path.Combine(_root, "outside.json"), "{}");
        foreach (string path in new[] { "/worlds/..%2Foutside.json", "/worlds/..%5Coutside.json", "/api/worlds/planet/..%2Foutside.json" })
        {
            // Refused as a name, or looked for as one inside the folder: either way not found out there.
            Assert.Contains((await _http.GetAsync(path)).StatusCode, new[] { HttpStatusCode.BadRequest, HttpStatusCode.NotFound });
        }

        Assert.Equal(HttpStatusCode.BadRequest, (await _http.DeleteAsync("/api/worlds/files/..%5Coutside.json")).StatusCode);
        Assert.True(File.Exists(Path.Combine(_root, "outside.json")));
        Assert.Equal(HttpStatusCode.NotFound, (await _http.GetAsync("/worlds/world.json")).StatusCode);
    }

    [Fact]
    public async Task ABirthIsToldAndAnotherFolderOpened()
    {
        Assert.NotEmpty((await Json("/api/worlds/birth?seed=5")).AsObject());
        string other = Path.Combine(_root, "other");
        Assert.True(_server.Open(other));
        File.WriteAllText(Path.Combine(other, "mine.json"), """{"schemaVersion":69,"meta":{"seed":1}}""");
        Assert.Equal("mine.json", (string?)Assert.Single((await Json("/api/worlds"))["worlds"]!.AsArray())!["name"]);
    }

    /// <summary>The smallest file the envelope check takes for a planet.</summary>
    internal static byte[] Archive()
    {
        using var packed = new MemoryStream();
        using (var deflate = new DeflateStream(packed, CompressionLevel.Optimal, leaveOpen: true))
        {
            deflate.Write("""{"format":"orogen-evolution","settings":{"seed":42},"history":{"frames":2},"detail":{"frame":1}}"""u8);
        }

        byte[] head = new byte[30], tail = new byte[22], name = Encoding.ASCII.GetBytes("manifest.json");
        BinaryPrimitives.WriteUInt32LittleEndian(head, 0x04034b50);
        BinaryPrimitives.WriteUInt16LittleEndian(head.AsSpan(8), 8);
        BinaryPrimitives.WriteUInt32LittleEndian(head.AsSpan(18), (uint)packed.Length);
        BinaryPrimitives.WriteUInt16LittleEndian(head.AsSpan(26), (ushort)name.Length);
        BinaryPrimitives.WriteUInt32LittleEndian(tail, 0x06054b50);
        BinaryPrimitives.WriteUInt16LittleEndian(tail.AsSpan(10), 6);
        BinaryPrimitives.WriteUInt32LittleEndian(tail.AsSpan(16), (uint)(head.Length + name.Length + packed.Length));
        return [.. head, .. name, .. packed.ToArray(), .. tail];
    }

    private HttpClient Client(string? key)
    {
        var client = new HttpClient(new HttpClientHandler { UseCookies = false }) { BaseAddress = _server.Address };
        if (key is not null) client.DefaultRequestHeaders.Add("Cookie", ViewerServer.KeyCookie + "=" + key);
        return client;
    }

    private Task<HttpResponseMessage> Post(string path, string json) =>
        _http.PostAsync(path, new StringContent(json, Encoding.UTF8, "application/json"));

    private Task<HttpResponseMessage> Upload(string path, byte[] bytes) =>
        _http.PostAsync(path, new ByteArrayContent(bytes) { Headers = { ContentType = new MediaTypeHeaderValue("application/octet-stream") } });

    private static async Task<JsonNode> Read(HttpResponseMessage answer) => JsonNode.Parse(await answer.Content.ReadAsStringAsync())!;

    private async Task<JsonNode> Json(string path) => JsonNode.Parse(await _http.GetStringAsync(path))!;

    private async Task<JsonNode> Later(JsonNode run)
    {
        await Task.Delay(30);
        return await Json("/api/worlds/runs/" + run["id"]);
    }

    private async Task<JsonNode> Done(HttpResponseMessage answer)
    {
        Assert.Equal(HttpStatusCode.Created, answer.StatusCode);
        JsonNode run = await Read(answer);
        while ((string?)run["status"] == "running") run = await Later(run);
        return run;
    }

    /// <summary>Nothing staged is left once the engine has gone.</summary>
    private async Task Emptied()
    {
        for (int i = 0; i < 200 && Directory.EnumerateFileSystemEntries(Worlds).Any(); i++) await Task.Delay(50);
        Assert.Empty(Directory.EnumerateFileSystemEntries(Worlds));
    }
}
