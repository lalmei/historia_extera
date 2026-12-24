using System.Diagnostics;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Cli;

/// <summary>
/// Says how a run is going, a few times a second, to a person or to a program.
/// </summary>
/// <remarks>
/// <para>For a person it is a year and a total. For a program each line is <c>progress</c> and one
/// JSON object: the phase, and during the history a census of the world as it stands with the most
/// notable thing that has happened since the last line. The ground is sent once, before the
/// first census. Enough to show a world growing without sending the world.</para>
///
/// <para>Everything here reads. A run that is watched has to be the run that was not.</para>
/// </remarks>
internal sealed class ProgressReporter
{
    private const int IntervalMs = 200;

    private static readonly JsonSerializerOptions Lines = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        Converters = { new EntityIdJsonConverter(), new JsonStringEnumConverter() },
    };

    private readonly bool _controlled;
    private readonly Stopwatch _sinceLine = Stopwatch.StartNew();

    private volatile bool _stopRequested;
    private bool _started;
    private int _eventsSeen;
    private EventKind _lastHeadline;

    public ProgressReporter(bool controlled)
    {
        _controlled = controlled;
        if (controlled) new Thread(Listen) { IsBackground = true, Name = "stop listener" }.Start();
    }

    /// <summary>Reports a finished year. Answers whether to simulate another.</summary>
    public bool Year(WorldState world)
    {
        // The clock already stands on the next year to run.
        int year = world.Year - 1;
        bool first = !_started;
        _started = true;

        // What is in the chronicle before the first year here is not news: it is either the
        // founding of the world or the centuries being continued.
        if (first) _eventsSeen = world.Chronicle.Count;

        bool ending = _stopRequested || year >= world.EndYear;
        if (first || ending || _sinceLine.ElapsedMilliseconds >= IntervalMs)
        {
            _sinceLine.Restart();
            if (_controlled)
            {
                if (first) Line(Land(world));
                Line(Census(world, year, first));
            }
            else Line(null, $"progress {year}/{world.EndYear}");
        }

        return !_stopRequested;
    }

    public void Phase(string phase)
    {
        if (_controlled) Line(new { phase });
    }

    public void Saving(long bytes)
    {
        if (!_controlled || (bytes > 0 && _sinceLine.ElapsedMilliseconds < IntervalMs)) return;
        _sinceLine.Restart();
        Line(new { phase = "saving", bytes });
    }

    /// <param name="resumed">Whether earlier years were carried over rather than simulated again.</param>
    public void Saved(WorldState world, bool resumed)
    {
        if (_controlled) Line(new { phase = "saved", years = world.Config.Years, resumed });
    }

    /// <summary>The ground the history happens on, once: it does not change.</summary>
    private static object Land(WorldState world)
    {
        ExportRaster raster = TerrainRaster.Preview(world, world.Config.MapRasterResolution);
        return new
        {
            phase = "land",
            raster.Resolution,
            raster.MinHeight,
            raster.MaxHeight,
            raster.Height,
            raster.Biome,
        };
    }

    private object Census(WorldState world, int year, bool first)
    {
        int realms = 0;
        long population = 0;
        foreach (Civilization civilization in world.ActiveCivilizations())
        {
            realms++;
            population += civilization.Population;
        }

        // Place, people, realm and whether it is a seat, as a bare row: there can be hundreds of
        // towns, several times a second.
        TerrainBounds bounds = world.Terrain.Bounds;
        var towns = new List<double[]>();
        foreach (Settlement settlement in world.Settlements)
        {
            if (!settlement.IsActive) continue;
            towns.Add(
            [
                Math.Round((settlement.X - bounds.MinX) / (double)bounds.Width, 4),
                Math.Round((settlement.Z - bounds.MinZ) / (double)bounds.Height, 4),
                settlement.Population,
                settlement.CivilizationId.Index,
                settlement.IsCapital ? 1 : 0,
            ]);
        }

        int wars = 0;
        foreach (War _ in world.ActiveWars()) wars++;

        return new
        {
            phase = "history",
            year,
            end = world.EndYear,
            realms,
            settlements = towns.Count,
            towns,
            // A realm counts its people in its first year, so before that there is no census.
            population = first && population == 0 ? (long?)null : population,
            wars,
            events = world.Chronicle.Count,
            headline = Headline(world),
        };
    }

    /// <summary>The most notable thing written since the last line, with the names it mentions.</summary>
    private object? Headline(WorldState world)
    {
        IReadOnlyList<HistoryEvent> events = world.Chronicle.Events;
        HistoryEvent? best = null;
        int bestWeight = 0;

        for (int i = _eventsSeen; i < events.Count; i++)
        {
            int weight = Weight(events[i].Kind);

            // The same kind of news twice running is less of a headline than anything else.
            if (events[i].Kind == _lastHeadline) weight = Math.Min(weight, 1);
            if (weight == 0 || weight < bestWeight) continue;
            best = events[i];
            bestWeight = weight;
        }

        _eventsSeen = events.Count;
        if (best is null) return null;
        _lastHeadline = best.Kind;

        var names = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (EntityId id in best.References()) names[id.ToString()] = world.NameOf(id);

        return new
        {
            text = world.Narrate(best),
            @event = WorldExporter.BuildEvent(best),
            names,
        };
    }

    private static int Weight(EventKind kind) => kind switch
    {
        EventKind.CivilizationFounded or EventKind.CivilizationFell or EventKind.WarDeclared
            or EventKind.SettlementSacked or EventKind.PlagueBegan or EventKind.DisasterStruck
            or EventKind.ReligionFounded or EventKind.DynastyAscended or EventKind.DynastyEnded
            or EventKind.RevoltPrevailed or EventKind.RevoltSeceded or EventKind.RevoltUsurped => 3,

        EventKind.BattleFought or EventKind.WarEnded or EventKind.RulerCrowned
            or EventKind.CapitalMoved or EventKind.StateFaithChanged or EventKind.ReligionSchism
            or EventKind.SettlementAbandoned or EventKind.RevoltBroke or EventKind.AllianceFormed
            or EventKind.SkyClaimConfirmed or EventKind.HolySiteFounded => 2,

        EventKind.SettlementFounded or EventKind.ArtifactCreated or EventKind.RoadPaved
            or EventKind.TradeRouteFlourished => 1,

        _ => 0,
    };

    private void Listen()
    {
        while (Console.In.ReadLine() is string line)
        {
            if (line.Trim() == "stop") _stopRequested = true;
        }

        // The other end is gone, so nobody is left to want this world. Files are only given their
        // names once whole, so leaving now costs nothing that was already there.
        Environment.Exit(1);
    }

    private static void Line(object? value, string? plain = null)
    {
        Console.WriteLine(plain ?? "progress " + JsonSerializer.Serialize(value, Lines));
        Console.Out.Flush();
    }
}
