using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging;

namespace HistoryEngine.LocalServer;

/// <summary>What a server is given.</summary>
public sealed record ViewerServerOptions
{
    /// <summary>The built viewer: the folder that holds <c>index.html</c>.</summary>
    public required string Viewer { get; init; }

    public required string Worlds { get; init; }

    public required string Trash { get; init; }

    /// <summary>The engine program, and what comes before its own arguments.</summary>
    public required string[] Engine { get; init; }

    /// <summary>
    /// The port to prefer. A page's remembered settings belong to its address, so keeping one port
    /// is what keeps them. Another is taken when it is in use.
    /// </summary>
    public int Port { get; init; }

    /// <summary>Called with each engine process started.</summary>
    public Action<Process>? Adopt { get; init; }
}

/// <summary>
/// Serves the viewer, the worlds folder and the generator to one window on this computer.
/// </summary>
/// <remarks>
/// Answers what <c>viewer/dev/world-generator.mjs</c> answers under <c>astro dev</c>; the page
/// cannot tell the two apart. It listens on the loopback address only, and every request must
/// carry the key made for this launch, so no web page open in a browser can delete a world or
/// start a history.
/// </remarks>
public sealed class ViewerServer : IAsyncDisposable
{
    public const string KeyCookie = "historia-key";

    private const string Catalog = "/api/worlds";
    private const string Files = Catalog + "/files/";
    private const string Planets = Catalog + "/planet/";
    private const string Birth = Catalog + "/birth";
    private const string Data = Catalog + "/data";
    private const string Folders = Catalog + "/folders";
    private const string Runs = Catalog + "/runs";
    private const string Worlds = "/worlds/";

    private readonly ViewerServerOptions _options;
    private readonly WebApplication _app;
    private readonly Generator _generator;
    private string _worlds;

    private ViewerServer(ViewerServerOptions options, int port)
    {
        _options = options;
        _worlds = Path.GetFullPath(options.Worlds);
        _generator = new Generator(options.Engine, options.Adopt);

        var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { ContentRootPath = options.Viewer });
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(kestrel =>
        {
            kestrel.Listen(IPAddress.Loopback, port);
            kestrel.AddServerHeader = false;
            kestrel.Limits.MaxRequestBodySize = 64 * 1024;
        });
        _app = builder.Build();

        var types = new FileExtensionContentTypeProvider();
        types.Mappings[".mjs"] = "text/javascript";
        var files = new PhysicalFileProvider(Path.GetFullPath(options.Viewer));
        _app.Use(AnswerAsync);
        _app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = files });
        _app.UseStaticFiles(new StaticFileOptions
        {
            FileProvider = files,
            ContentTypeProvider = types,
            ServeUnknownFileTypes = true,
            // Asked again each time, so a newer version of the app is never mixed with an older one.
            OnPrepareResponse = static file => file.Context.Response.Headers.CacheControl = "no-cache",
        });
        _app.Run(static context => SendAsync(context, 404, Error("nothing here")));
    }

    /// <summary>The key each request must carry in <see cref="KeyCookie"/>.</summary>
    public string Key { get; } = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));

    public Uri Address { get; private set; } = null!;

    /// <summary>Whether a world is being made, and would be lost by leaving.</summary>
    public bool Busy => _generator.Busy;

    /// <summary>The folder worlds are read from and written to.</summary>
    public string WorldsFolder => _worlds;

    public static async Task<ViewerServer> StartAsync(ViewerServerOptions options)
    {
        foreach (int port in options.Port == 0 ? new[] { 0 } : [options.Port, 0])
        {
            var server = new ViewerServer(options, port);
            try
            {
                server.Prepare(server._worlds);
                await server._app.StartAsync();
                server.Address = new Uri(server._app.Urls.First());
                return server;
            }
            catch (IOException) when (port != 0)
            {
                await server.DisposeAsync(); // In use by another program.
            }
            catch (SocketException) when (port != 0)
            {
                await server.DisposeAsync(); // Reserved by the system.
            }
        }

        throw new IOException("no free port on this computer");
    }

    /// <summary>Turns to another folder of worlds. Refused while a world is being written to this one.</summary>
    public bool Open(string worlds)
    {
        if (!_generator.Reserve()) return false;
        try
        {
            string folder = Path.GetFullPath(worlds);
            Prepare(folder);
            _worlds = folder;
            return true;
        }
        finally
        {
            _generator.Release();
        }
    }

    public async ValueTask DisposeAsync()
    {
        _generator.Dispose();
        using var patience = new CancellationTokenSource(TimeSpan.FromSeconds(1));
        try
        {
            await _app.StopAsync(patience.Token);
        }
        catch (OperationCanceledException)
        {
        }

        await _app.DisposeAsync();
    }

    private void Prepare(string worlds)
    {
        Directory.CreateDirectory(worlds);
        try
        {
            WorldFiles.ClearStaging(worlds);
        }
        catch (Exception cause) when (cause is IOException or UnauthorizedAccessException)
        {
            // Tidying is a courtesy. The folder still opens.
        }
    }

    private async Task AnswerAsync(HttpContext context, RequestDelegate next)
    {
        if (!Trusted(context.Request))
        {
            await SendAsync(context, 403, Error("this address belongs to the Historia Extera window"));
            return;
        }

        string path = context.Request.Path.Value ?? "/";
        if (!path.StartsWith(Worlds, StringComparison.Ordinal) && path != Catalog &&
            !path.StartsWith(Catalog + "/", StringComparison.Ordinal))
        {
            await next(context);
            return;
        }

        try
        {
            await RouteAsync(context, path);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
        }
        catch (Exception cause) when (!context.Response.HasStarted)
        {
            await (cause switch
            {
                BadRequestException => SendAsync(context, 400, Error(cause.Message)),
                TooLargeException => SendAsync(context, 413, Error(cause.Message)),
                ConflictException conflict => SendAsync(context, 409, Conflict(conflict)),
                FileNotFoundException or DirectoryNotFoundException => SendAsync(context, 404, Error("that world is no longer here")),
                BadHttpRequestException bad => SendAsync(context, bad.StatusCode, Error(bad.Message)),
                _ => SendAsync(context, 500, Error(cause.Message)),
            });
        }
    }

    /// <summary>
    /// The key proves the window. The host must be this very address, so that a name made to point
    /// at this computer is refused as well.
    /// </summary>
    private bool Trusted(HttpRequest request) =>
        request.Host.Value == Address.Authority &&
        request.Cookies[KeyCookie] is string key &&
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes(Key));

    private async Task RouteAsync(HttpContext context, string path)
    {
        HttpRequest request = context.Request;
        string method = request.Method;
        bool reads = method is "GET" or "HEAD";

        if (path.StartsWith(Worlds, StringComparison.Ordinal) && reads)
        {
            await SendWorldAsync(context, WorldFiles.Checked(path[Worlds.Length..]));
        }
        else if (path.StartsWith(Planets, StringComparison.Ordinal) && reads)
        {
            await SendPlanetAsync(context, WorldFiles.Checked(path[Planets.Length..]));
        }
        else if (path == Catalog && method == "GET")
        {
            JsonArray worlds = await Task.Run(() => WorldCatalog.List(_worlds));
            await SendAsync(context, 200, new JsonObject { ["worlds"] = worlds });
        }
        else if (path.StartsWith(Files, StringComparison.Ordinal) && method == "DELETE")
        {
            string name = WorldFiles.Checked(path[Files.Length..]);
            bool permanent = (string?)request.Query["permanent"] switch
            {
                null or "false" => false,
                "true" => true,
                _ => throw new BadRequestException("permanent must be true or false"),
            };
            string? recovery = WorldFiles.Remove(_worlds, _options.Trash, name, permanent);
            var deleted = new JsonObject { ["name"] = name, ["permanent"] = permanent };
            if (recovery is not null) deleted["recoveryPath"] = recovery;
            await SendAsync(context, 200, deleted);
        }
        else if (path == Birth && method == "GET")
        {
            long seed = RunParams.Number("seed", (string?)request.Query["seed"]);
            if (_generator.Busy) throw new ConflictException("a world is already being generated");
            await SendAsync(context, 200, await _generator.BirthAsync(seed, context.RequestAborted));
        }
        else if (path == Folders && method == "GET")
        {
            await SendAsync(context, 200, await Task.Run(() => OwnData.Folders(request.Query["path"])));
        }
        else if (path == Data && method == "GET")
        {
            string folder = OwnData.PathOf(request.Query["path"]);
            if (_generator.Busy) throw new ConflictException("a world is already being generated");
            await SendAsync(context, 200, await _generator.InspectAsync(folder, context.RequestAborted));
        }
        else if (path == Runs || path.StartsWith(Runs + "/", StringComparison.Ordinal))
        {
            await RunsAsync(context, method, path[Runs.Length..].TrimStart('/'));
        }
        else
        {
            await SendAsync(context, 405, Error($"{method} {path} is not a thing"));
        }
    }

    private async Task RunsAsync(HttpContext context, string method, string id)
    {
        const string Finish = "/finish", Land = "/land";
        if (method == "POST" && id is "" or "orogen")
        {
            await BeginAsync(context, planet: id == "orogen");
            return;
        }

        if (method == "GET" && id == "")
        {
            // For a page that was not there when the run began, or was left while it went on.
            await SendAsync(context, 200, $$"""{"running":{{_generator.Active?.Report() ?? "null"}}}""");
            return;
        }

        string bare = id.EndsWith(Finish, StringComparison.Ordinal) ? id[..^Finish.Length]
            : id.EndsWith(Land, StringComparison.Ordinal) ? id[..^Land.Length] : id;
        string asked = id[bare.Length..];
        Run? run = _generator.Find(bare);
        if (run is null)
        {
            await SendAsync(context, 404, Error($"no run {bare}"));
        }
        else if (method == "POST" && asked == Finish)
        {
            if (run.Status == RunStatus.Running) Generator.FinishEarly(run);
            await SendAsync(context, 200, run.Report());
        }
        else if (method == "GET" && asked == Land)
        {
            string? land = run.Land();
            await (land is null ? SendAsync(context, 404, Error("no land yet")) : SendAsync(context, 200, land));
        }
        else if (method is "GET" or "DELETE" && asked == "")
        {
            if (method == "DELETE" && run.Status == RunStatus.Running) Generator.Cancel(run);
            await SendAsync(context, 200, run.Report());
        }
        else
        {
            await SendAsync(context, 405, Error($"{method} {context.Request.Path} is not a thing"));
        }
    }

    private async Task BeginAsync(HttpContext context, bool planet)
    {
        // Held before the body is read, so two requests cannot both find the place free.
        if (!_generator.Reserve())
        {
            var busy = Error("a world is already being generated");
            if (_generator.Active is Run active) busy["running"] = JsonNode.Parse(active.Report());
            await SendAsync(context, 409, busy);
            return;
        }

        PlanetUpload? upload = null;
        Run run;
        try
        {
            string worlds = _worlds;
            RunParams p;
            Continuation? continues = null;
            bool replace = false;
            OwnData? own = null;
            if (planet)
            {
                (p, upload, replace) = await ReceivePlanetAsync(context, worlds);
            }
            else
            {
                JsonObject body = await ReadJsonAsync(context.Request);
                if (body["orogen"] is not null) throw new BadRequestException("Orogen generation requires a planet upload");
                if (body.ContainsKey("continue"))
                {
                    (p, continues) = ReadContinuation(body, worlds);
                    if (!RunParams.Flag("replace", body["replace"], false) && WorldFiles.Occupied(worlds, continues, p.Years))
                    {
                        throw new ConflictException("a world of that length already exists", "exists");
                    }

                    if (!RunParams.Flag("dropForms", body["dropForms"], false) && WorldFiles.LosesForms(worlds, continues, p.Years))
                    {
                        throw new ConflictException("this world is also saved in another form, which would be deleted", "forms");
                    }
                }
                else
                {
                    own = OwnData.Read(body["data"]);
                    // A terrain says how large its world is, and a pack how many peoples it has.
                    p = RunParams.Read(name => name switch
                    {
                        "civs" when own?.Peoples is not null => 1,
                        "size" when own?.Terrain is not null => 8192,
                        _ => body[name],
                    });
                    if (own is not null) p = await own.SettleAsync(p, path => _generator.InspectAsync(path, context.RequestAborted));
                }
            }

            if (context.RequestAborted.IsCancellationRequested)
            {
                upload?.Discard();
                return;
            }

            run = _generator.Begin(worlds, p, continues, upload, replace, own);
        }
        finally
        {
            _generator.Release();
        }

        await SendAsync(context, 201, run.Report());
    }

    private static async Task<(RunParams, PlanetUpload, bool)> ReceivePlanetAsync(HttpContext context, string worlds)
    {
        HttpRequest request = context.Request;
        if (request.ContentType != "application/octet-stream")
        {
            throw new BadHttpRequestException("expected an Orogen binary upload", 415);
        }

        if (request.ContentLength > PlanetUpload.MaxBytes) throw new TooLargeException();
        context.Features.Get<IHttpMaxRequestBodySizeFeature>()!.MaxRequestBodySize = PlanetUpload.MaxBytes + 1;

        IQueryCollection query = request.Query;
        string? Asked(string name) => query[name];
        bool periodic = Asked("eastWestPeriodic") switch
        {
            "true" => true,
            "false" => false,
            _ => throw new BadRequestException("eastWestPeriodic must be true or false"),
        };
        foreach (string key in new[] { "seed", "years", "civs", "size" })
        {
            if (string.IsNullOrEmpty(Asked(key))) throw new BadRequestException($"missing {key}");
        }

        bool inherited = query.ContainsKey("prehistoryYear") || query.ContainsKey("prehistoryBytes");
        RunParams p = RunParams.Read(name => name switch
        {
            "eastWestPeriodic" => periodic,
            "realWays" => Asked("realWays") == "true",
            "features" => Asked("features") ?? "",
            "harshness" => Asked("harshness") ?? "",
            "growth" => Asked("growth") ?? "",
            _ => Asked(name),
        }, inherited) with { Orogen = true };

        Handoff? handoff = null;
        if (inherited)
        {
            long? year = RunParams.Whole(Asked("prehistoryYear"));
            long? bytes = RunParams.Whole(Asked("prehistoryBytes"));
            if (year is null or < 0 or > 100000 || year % 1000 != 0 || bytes is null or <= 0)
            {
                throw new BadRequestException("invalid Stone Age handoff");
            }

            handoff = new Handoff(year.Value, bytes.Value, p.Seed, p.Civs, periodic);
            p = p with { PrehistoryYear = year };
        }

        bool replace = Asked("replace") == "true";
        string name = WorldFiles.NameFor(p, p.Years);
        if (!replace && (WorldFiles.Taken(worlds, name) || WorldFiles.Exists(Path.Combine(worlds, WorldFiles.PlanetOf(name)!))))
        {
            throw new ConflictException("this world already exists", "exists");
        }

        long rivers = query.ContainsKey("rivers")
            ? RunParams.Whole(Asked("rivers")) ?? throw new BadRequestException("invalid Orogen rivers")
            : 0;
        PlanetUpload upload = await PlanetUpload.StageAsync(
            request.Body, worlds, p.Size, Asked("ore") == "true", rivers, handoff, context.RequestAborted);
        return (p, upload, replace);
    }

    private static (RunParams, Continuation) ReadContinuation(JsonObject body, string worlds)
    {
        if (body["continue"] is not JsonValue given || !given.TryGetValue(out string? asked))
        {
            throw new BadRequestException("continue must name a world file");
        }

        string name = WorldFiles.Checked(asked);
        long years = RunParams.Number("years", body["years"]);
        bool keep = RunParams.Flag("keep", body["keep"], false);
        WorldHeader header;
        try
        {
            header = WorldHeader.Read(Path.Combine(worlds, name));
        }
        catch (Exception cause) when (cause is InvalidDataException or JsonException)
        {
            throw new BadRequestException(cause.Message);
        }

        if (header.Years is not (> 0 and long already)) throw new BadRequestException("this world does not say how long it is");
        if (years <= already) throw new BadRequestException($"this history already runs {already} years — ask for more than that");

        // For the reader's benefit. The engine takes the settings from the world itself.
        var p = new RunParams(
            header.Seed ?? 0, years, header.InitialCivilizations ?? 0, header.Size ?? 0, header.EastWestPeriodic ?? false);
        return (p, new Continuation(name, already, years, keep));
    }

    private static async Task<JsonObject> ReadJsonAsync(HttpRequest request)
    {
        using var reader = new StreamReader(request.Body, Encoding.UTF8);
        string text = (await reader.ReadToEndAsync(request.HttpContext.RequestAborted)).Trim();
        if (text.Length == 0) return [];
        JsonNode? body;
        try
        {
            body = JsonNode.Parse(text);
        }
        catch (JsonException)
        {
            throw new BadRequestException("request body was not JSON");
        }

        return body as JsonObject ?? throw new BadRequestException("expected a JSON object");
    }

    /// <summary>
    /// The bytes go out as they sit on disk and the page inflates them, so a gzipped world reads
    /// exactly as a plain one does. A compact one is the page's to unpack, and says how long it is.
    /// </summary>
    private async Task SendWorldAsync(HttpContext context, string name)
    {
        string path = Path.Combine(_worlds, name);
        HttpResponse response = context.Response;
        await using FileStream file = WorldFiles.OpenShared(path);
        response.ContentType = name.EndsWith(WorldFiles.CompactExtension, StringComparison.Ordinal)
            ? "application/octet-stream"
            : "application/json; charset=utf-8";
        if (name.EndsWith(".gz", StringComparison.Ordinal))
        {
            response.Headers.ContentEncoding = "gzip";
            // The declared length counts bytes the page never sees. This is how many it will.
            if (WorldFiles.InflatedSize(path) is long inflated and > 0) response.Headers["x-historia-inflated-length"] = inflated.ToString();
        }

        await SendFileAsync(context, file);
    }

    private async Task SendPlanetAsync(HttpContext context, string name)
    {
        if (WorldFiles.PlanetOf(name) is not string planet)
        {
            await SendAsync(context, 404, Error("world has no Orogen planet"));
            return;
        }

        if (!File.Exists(Path.Combine(_worlds, name)) || !File.Exists(Path.Combine(_worlds, planet)))
        {
            await SendAsync(context, 404, Error("planet is unavailable"));
            return;
        }

        await using FileStream file = WorldFiles.OpenShared(Path.Combine(_worlds, planet));
        context.Response.ContentType = "application/octet-stream";
        context.Response.Headers.ContentDisposition = $"attachment; filename=\"{planet}\"";
        await SendFileAsync(context, file);
    }

    private static async Task SendFileAsync(HttpContext context, FileStream file)
    {
        // The same name is rewritten in place when a seed is run again, so nothing may be kept.
        context.Response.Headers.CacheControl = "no-store";
        context.Response.ContentLength = file.Length;
        if (HttpMethods.IsHead(context.Request.Method)) return;
        await file.CopyToAsync(context.Response.Body, 256 * 1024, context.RequestAborted);
    }

    private static JsonObject Error(string message) => new() { ["error"] = message };

    private static JsonObject Conflict(ConflictException conflict)
    {
        JsonObject body = Error(conflict.Message);
        if (conflict.Code is not null) body["code"] = conflict.Code;
        return body;
    }

    private static Task SendAsync(HttpContext context, int status, JsonNode body) =>
        SendAsync(context, status, body.ToJsonString());

    private static Task SendAsync(HttpContext context, int status, string json)
    {
        context.Response.StatusCode = status;
        context.Response.ContentType = "application/json; charset=utf-8";
        context.Response.Headers.CacheControl = "no-store";
        return context.Response.WriteAsync(json);
    }
}
