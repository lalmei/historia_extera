using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;

namespace HistoryEngine.LocalServer;

/// <summary>Another world is being made, or the name is taken. The page answers both with a question.</summary>
public sealed class ConflictException(string message, string? code = null) : Exception(message)
{
    public string? Code => code;
}

/// <summary>
/// Runs the engine, one world at a time. The engine is a program of its own, so cancelling a
/// history or running out of memory in one never takes the window with it.
/// </summary>
/// <param name="engine">The program to start, and what comes before the engine's own arguments.</param>
/// <param name="adopt">Called with each process started, so the host can tie its life to its own.</param>
public sealed class Generator(string[] engine, Action<Process>? adopt = null) : IDisposable
{
    private const int KeptRuns = 20;
    private static readonly TimeSpan BirthTimeout = TimeSpan.FromSeconds(60);

    private readonly Lock _gate = new();
    private readonly List<Run> _runs = [];
    private readonly SemaphoreSlim _births = new(1, 1);
    private bool _starting;
    private bool _closing;

    /// <summary>The run in flight, if there is one.</summary>
    public Run? Active
    {
        get
        {
            lock (_gate) return _runs.FindLast(r => r.Status == RunStatus.Running);
        }
    }

    public bool Busy
    {
        get
        {
            lock (_gate) return _starting || _runs.Exists(r => r.Status == RunStatus.Running);
        }
    }

    public Run? Find(string id)
    {
        lock (_gate) return _runs.Find(r => r.Id == id);
    }

    /// <summary>Holds the only place there is while a request is still being read.</summary>
    public bool Reserve()
    {
        lock (_gate)
        {
            if (_closing || _starting || _runs.Exists(r => r.Status == RunStatus.Running)) return false;
            return _starting = true;
        }
    }

    public void Release()
    {
        lock (_gate) _starting = false;
    }

    /// <summary>The world a seed will make and how it formed, to tell while its plates are simulated.</summary>
    public async Task<string> BirthAsync(long seed, CancellationToken cancel)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(BirthTimeout);
        await _births.WaitAsync(limit.Token);
        try
        {
            return await AskAsync(["--seed", Text(seed), "--birth"], limit.Token);
        }
        finally
        {
            _births.Release();
        }
    }

    /// <summary>What lies in a folder of the reader's own data. Reads, never writes.</summary>
    public async Task<JsonNode> InspectAsync(string path, CancellationToken cancel)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(BirthTimeout);
        try
        {
            return JsonNode.Parse(await AskAsync(["--inspect", path], limit.Token))!;
        }
        catch (IOException cause)
        {
            string? said = cause.Message.Split('\n').FirstOrDefault(static line => line.StartsWith("error: ", StringComparison.Ordinal));
            throw new BadRequestException((said?[7..] ?? cause.Message).Trim());
        }
    }

    /// <summary>One answer in JSON from the engine, which simulates nothing for it.</summary>
    private async Task<string> AskAsync(string[] args, CancellationToken cancel)
    {
        using Process child = Start(args);
        child.StandardInput.Close();
        try
        {
            Task<string> errors = child.StandardError.ReadToEndAsync(cancel);
            string said = await child.StandardOutput.ReadToEndAsync(cancel);
            await child.WaitForExitAsync(cancel);
            if (child.ExitCode != 0) throw new IOException((await errors).Trim());
            string last = said.Trim().Split('\n')[^1];
            return JsonNode.Parse(last)!.ToJsonString();
        }
        catch
        {
            Kill(child);
            throw;
        }
    }

    /// <summary>
    /// Starts a history. It writes into a folder the catalogue does not look in and takes its real
    /// name only once whole, so nothing that goes wrong can cost the reader the world it replaces.
    /// </summary>
    public Run Begin(string worlds, RunParams p, Continuation? continues, PlanetUpload? upload, bool replace, OwnData? own = null)
    {
        string dir = upload?.Folder ?? WorldFiles.Stage(worlds, ".run-");
        string output = upload?.Output ?? Path.Combine(dir, "history" + WorldFiles.ExtensionOf(continues?.Name ?? ".json.gz"));
        var run = new Run(p, continues);
        try
        {
            Process child = Start(Arguments(worlds, p, continues, upload, own, output));
            run.Child = child;
            lock (_gate)
            {
                _runs.Add(run);
                var finished = _runs.Where(r => r.Status != RunStatus.Running).ToList();
                foreach (Run old in finished.Take(finished.Count - KeptRuns)) _runs.Remove(old);
            }

            _ = FollowAsync(run, child, dir, code => Save(run, worlds, output, upload, own, replace, code));
            return run;
        }
        catch
        {
            Discard(dir);
            throw;
        }
    }

    /// <summary>Asks a history to end at the year it is on and save that.</summary>
    public static void FinishEarly(Run run)
    {
        run.Stopping();
        try
        {
            run.Child?.StandardInput.WriteLine("stop");
            run.Child?.StandardInput.Flush();
        }
        catch (Exception cause) when (cause is IOException or InvalidOperationException)
        {
            // It ended by itself first.
        }
    }

    public static void Cancel(Run run)
    {
        run.Finish(RunStatus.Cancelled, "cancelled");
        if (run.Child is Process child) Kill(child);
    }

    public void Dispose()
    {
        lock (_gate) _closing = true;
        if (Active is Run run) Cancel(run);
    }

    private static List<string> Arguments(
        string worlds, RunParams p, Continuation? continues, PlanetUpload? upload, OwnData? own, string output)
    {
        List<string> args = [];
        if (continues is not null)
        {
            args.AddRange(["--continue", Path.Combine(worlds, continues.Name), "--years", Text(p.Years)]);
        }
        else
        {
            args.AddRange(["--seed", Text(p.Seed), "--years", Text(p.Years)]);
            args.AddRange(upload?.Prehistory is string census ? ["--prehistory", census] : ["--civs", Text(p.Civs)]);
            args.AddRange(["--size", Text(p.Size)]);
            if (p.EastWestPeriodic) args.Add("--east-west-periodic");
            if (p.RealWays) args.Add("--real-ways");
            if (p.Features.Length > 0) args.AddRange(["--with", p.Features]);
            if (p.Harshness is long harsh) args.AddRange(["--harshness", Text(harsh)]);
            if (p.Growth is long growth) args.AddRange(["--growth", Text(growth)]);
            if (upload is not null) args.AddRange(["--terrain", upload.Terrain]);
            if (own is not null) args.AddRange(own.Arguments());
        }

        args.AddRange(["--out", output, "--sample", "0", "--controlled"]);
        return args;
    }

    private Process Start(IEnumerable<string> args)
    {
        // No shell, and every path is this server's own. The page supplies numbers.
        var info = new ProcessStartInfo(engine[0], [.. engine.Skip(1), .. args])
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
        };
        Process child = Process.Start(info) ?? throw new IOException("could not run the generator");
        adopt?.Invoke(child);
        return child;
    }

    private static async Task FollowAsync(Run run, Process child, string dir, Action<int> save)
    {
        try
        {
            await Task.WhenAll(Read(child.StandardOutput), Read(child.StandardError));
            await child.WaitForExitAsync();
            if (run.Status == RunStatus.Running) save(child.ExitCode);
        }
        catch (Exception cause)
        {
            run.Finish(RunStatus.Failed, $"could not save the world: {cause.Message}");
            Kill(child);
        }
        finally
        {
            Discard(dir);
        }

        async Task Read(StreamReader lines)
        {
            while (await lines.ReadLineAsync() is string line) run.Say(line);
        }
    }

    private static void Save(Run run, string worlds, string output, PlanetUpload? upload, OwnData? own, bool replace, int code)
    {
        if (code != 0)
        {
            run.Finish(RunStatus.Failed, run.EngineError() ?? $"the generator exited with code {code}");
            return;
        }

        if (!File.Exists(output))
        {
            run.Finish(RunStatus.Failed, "the generator reported success but wrote no world");
            return;
        }

        long bytes = new FileInfo(output).Length;
        // A run that was asked to finish early is named for the years it has.
        long years = run.SavedYears ?? run.Params.Years;
        // Copied beside the world first, so a planet is never half there under its name.
        string copied = Path.Combine(Path.GetDirectoryName(output)!, "planet.orogen");
        if (own?.Planet is not null) File.Copy(own.Planet, copied);
        // Only a pack can turn seeds down, and the world is named for the one it took.
        RunParams p = run.Seed is long seed ? run.Params with { Seed = seed } : run.Params;
        string name = run.Continues is Continuation source
            ? WorldFiles.PublishContinuation(worlds, output, source, years, run.Resumed == true)
            : PublishNew(worlds, output, p, years, upload, replace);
        if (own?.Planet is not null && WorldFiles.PlanetOf(name) is string planet) File.Move(copied, Path.Combine(worlds, planet), overwrite: true);
        run.Finish(RunStatus.Done, world: "worlds/" + name, bytes: bytes);
    }

    private static string PublishNew(string worlds, string output, RunParams p, long years, PlanetUpload? upload, bool replace)
    {
        string name = WorldFiles.NameFor(p, years);
        // The reader was asked about the length they ordered, not the one they stopped at. A planet
        // already saved at this one is not theirs to lose, so the world keeps the name it was given.
        if (upload is not null && years != p.Years && WorldFiles.Exists(Path.Combine(worlds, name)))
        {
            name = WorldFiles.NameFor(p, p.Years);
        }

        if (upload is not null && WorldFiles.PlanetOf(name) is string planet)
        {
            upload.Publish(Path.Combine(worlds, name), Path.Combine(worlds, planet), replace);
            WorldFiles.PublishState(output, worlds, name);
        }
        else
        {
            WorldFiles.Publish(output, worlds, name);
        }

        return name;
    }

    private static void Kill(Process child)
    {
        try
        {
            child.Kill(entireProcessTree: true);
        }
        catch (Exception cause) when (cause is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            // Already gone.
        }
    }

    private static void Discard(string dir)
    {
        try
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, recursive: true);
        }
        catch (Exception cause) when (cause is IOException or UnauthorizedAccessException)
        {
            // Swept on a later day; see WorldFiles.ClearStaging.
        }
    }

    private static string Text(long value) => value.ToString(CultureInfo.InvariantCulture);
}
