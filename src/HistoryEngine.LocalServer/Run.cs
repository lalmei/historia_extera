using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace HistoryEngine.LocalServer;

public enum RunStatus
{
    Running,
    Done,
    Failed,
    Cancelled,
}

/// <summary>
/// One world being made, as its own output tells it. Everything kept is bounded however long the
/// history: the latest census, a few headlines, and a curve that halves its detail as it fills up.
/// </summary>
/// <remarks>Every member locks: the engine's output arrives on other threads than the page's questions.</remarks>
public sealed partial class Run(RunParams parameters, Continuation? continues, Func<long>? clock = null)
{
    private const int LogLines = 200;
    private const int MaxSamples = 160;
    private const int MaxHeadlines = 6;
    private const int PaceMs = 6000;

    private readonly Lock _gate = new();
    private readonly Func<long> _clock = clock ?? (() => Environment.TickCount64);
    private readonly long _started = (clock ?? (() => Environment.TickCount64))();
    private readonly List<string> _log = [];
    private readonly List<(long At, long Year)> _pace = [];
    private readonly List<JsonNode> _headlines = [];
    private List<(long Year, JsonNode Population)> _samples = [];
    private JsonObject? _census;
    private JsonNode? _towns;
    private JsonObject? _land;
    private string _phase = "starting";
    private long? _year;
    private long? _end;
    private long? _from;
    private JsonNode? _savingBytes;
    private long? _finished;
    private string? _world;
    private long? _bytes;
    private string? _error;
    private bool _stopping;
    private JsonObject? _attempt;

    public string Id { get; } = Guid.NewGuid().ToString();

    public RunParams Params => parameters;

    public Continuation? Continues => continues;

    public RunStatus Status { get; private set; } = RunStatus.Running;

    /// <summary>How many years were saved, which is fewer than ordered when the run was asked to finish early.</summary>
    public long? SavedYears { get; private set; }

    /// <summary>Whether the engine carried a continued history on, rather than telling it again.</summary>
    public bool? Resumed { get; private set; }

    /// <summary>The seed the engine went on to, when a pack turned the one it was given down.</summary>
    public long? Seed { get; private set; }

    internal Process? Child { get; set; }

    /// <summary>A line of the engine's output: a progress report, or something to show as it is.</summary>
    public void Say(string line)
    {
        string text = line.TrimEnd();
        if (text.Length == 0) return;
        lock (_gate)
        {
            if (Progress(text) || Attempt(text)) return;
            _log.Add(text);
            if (_log.Count > LogLines) _log.RemoveAt(0);
        }
    }

    public void Finish(RunStatus status, string? error = null, string? world = null, long? bytes = null)
    {
        lock (_gate)
        {
            if (Status != RunStatus.Running) return;
            Status = status;
            _finished = _clock();
            _error = error;
            _world = world;
            _bytes = bytes;
        }
    }

    public void Stopping()
    {
        lock (_gate) _stopping = true;
    }

    /// <summary>
    /// The last <c>error: …</c> line the engine wrote, without its prefix. That sentence is what
    /// the form should show, not the exit code.
    /// </summary>
    public string? EngineError()
    {
        lock (_gate)
        {
            return _log.FindLast(l => l.StartsWith("error: ", StringComparison.Ordinal) && l.Length > 7)?[7..];
        }
    }

    /// <summary>The map of the world being made. Fetched by itself, once: it never changes.</summary>
    public string? Land()
    {
        lock (_gate) return _land?.ToJsonString();
    }

    public string Report()
    {
        lock (_gate)
        {
            var report = new JsonObject { ["id"] = Id };
            void Put(string name, JsonNode? value)
            {
                if (value is not null) report[name] = value.Parent is null ? value : value.DeepClone();
            }

            if (continues is not null) Put("continues", new JsonObject { ["name"] = continues.Name, ["years"] = continues.Years });
            Put("resumed", Resumed);
            Put("params", parameters.ToJson());
            Put("status", Status.ToString().ToLowerInvariant());
            Put("log", new JsonArray([.. _log.Select(l => (JsonNode)l)]));
            Put("world", _world);
            Put("bytes", _bytes);
            Put("error", _error);
            Put("year", _year ?? 0);
            Put("endYear", _end ?? parameters.Years);
            // Where the simulating began: the years a continued world brought with it are not progress.
            Put("fromYear", _from ?? 0);
            Put("phase", _phase);
            Put("census", _census?.DeepClone());
            Put("towns", _towns?.DeepClone());
            Put("hasLand", _land is not null);
            Put("samples", new JsonArray([.. _samples.Select(s => (JsonNode)new JsonArray(s.Year, s.Population.DeepClone()))]));
            Put("headlines", new JsonArray([.. _headlines.Select(h => h.DeepClone())]));
            Put("savingBytes", _savingBytes?.DeepClone());
            if (_stopping) Put("stopping", true);
            Put("attempt", _attempt);
            Put("remainingMs", Remaining());
            Put("elapsedMs", (_finished ?? _clock()) - _started);
            return report.ToJsonString();
        }
    }

    [GeneratedRegex(@"^Trying seed (\d+) \((\d+) of (\d+)\)$")]
    private static partial Regex Trying();

    /// <summary>
    /// The engine turned a seed down and tells the history again under the next. What the page shows
    /// begins again with it.
    /// </summary>
    private bool Attempt(string line)
    {
        Match said = Trying().Match(line);
        if (!said.Success) return false;
        Seed = long.Parse(said.Groups[1].Value);
        _attempt = new JsonObject { ["at"] = long.Parse(said.Groups[2].Value), ["of"] = long.Parse(said.Groups[3].Value) };
        _samples.Clear();
        _headlines.Clear();
        _pace.Clear();
        _census = null;
        _towns = null;
        _land = null;
        _year = _from = null;
        _phase = "starting";
        return true;
    }

    private bool Progress(string line)
    {
        const string Mark = "progress ";
        if (!line.StartsWith(Mark + "{", StringComparison.Ordinal)) return false;

        JsonObject said;
        try
        {
            said = JsonNode.Parse(line[Mark.Length..])!.AsObject();
            string? phase = (string?)said["phase"];
            if (phase is null) return false;
            if (phase == "land")
            {
                _land = Pick(said, "resolution", "minHeight", "maxHeight", "height", "biome");
                return true;
            }

            _phase = phase;
            if (phase == "saving") _savingBytes = said["bytes"]?.DeepClone();
            if (phase == "saved")
            {
                SavedYears = (long?)said["years"];
                Resumed = (bool?)said["resumed"];
            }

            if (phase == "history") History(said);
            return true;
        }
        catch (Exception cause) when (cause is JsonException or InvalidOperationException or FormatException)
        {
            return false;
        }
    }

    private void History(JsonObject said)
    {
        long year = (long)said["year"]!;
        // The first line comes before any year is simulated, and names the one already standing.
        _from ??= year;
        _year = year;
        _end = (long)said["end"]!;
        _census = Pick(said, "realms", "settlements", "population", "wars", "events");
        _census.TryAdd("population", null);
        _towns = said["towns"]?.DeepClone() ?? new JsonArray();

        if (said["population"] is JsonNode population && (_samples.Count == 0 || _samples[^1].Year != year))
        {
            _samples.Add((year, population.DeepClone()));
            // Thinned from the old end's odd places, so the newest point is always the true one.
            if (_samples.Count > MaxSamples)
            {
                int last = _samples.Count - 1;
                _samples = [.. _samples.Where((_, i) => i == 0 || (last - i) % 2 == 0)];
            }
        }

        if (said["headline"] is JsonNode headline)
        {
            _headlines.Add(headline.DeepClone());
            if (_headlines.Count > MaxHeadlines) _headlines.RemoveAt(0);
        }

        // How far back the pace is measured, so an estimate follows a history that slows.
        long now = _clock();
        _pace.Add((now, year));
        while (_pace.Count > 2 && now - _pace[1].At >= PaceMs) _pace.RemoveAt(0);
    }

    /// <summary>How long the simulating should still take, or null while that would be a guess.</summary>
    private long? Remaining()
    {
        if (_phase != "history" || _pace.Count == 0) return null;
        (long At, long Year) first = _pace[0], last = _pace[^1];
        if (last.At - first.At < 1500 || last.Year <= first.Year) return null;
        return (long)Math.Floor((double)(((_end ?? last.Year) - last.Year) * (last.At - first.At)) / (last.Year - first.Year) + 0.5);
    }

    private static JsonObject Pick(JsonObject from, params string[] names)
    {
        var picked = new JsonObject();
        foreach (string name in names)
        {
            if (from.ContainsKey(name)) picked[name] = from[name]?.DeepClone();
        }

        return picked;
    }
}
