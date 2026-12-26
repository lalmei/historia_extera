using System.Diagnostics;
using HistoryEngine.Core;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.Systems;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine;

/// <summary>
/// The engine's front door: config in, simulated world and export out.
/// </summary>
/// <remarks>
/// Exists so the CLI and the test suite drive the engine through exactly the same path. If tests
/// assembled worlds by hand while the CLI used a different sequence, the determinism suite would
/// be verifying something nobody ships.
///
/// <para>The terrain sampler is always wrapped in a <see cref="CountingTerrainSampler"/>, so
/// every run — including every test run — measures what it would cost inside Vintage Story.
/// Making that measurement unconditional is what turns the Phase 3 budget from a thing to
/// remember into a thing that is simply always known.</para>
/// </remarks>
public sealed class HistoryRun
{
    private HistoryRun(
        WorldState world,
        Simulator simulator,
        CountingTerrainSampler counter,
        long simulationSamples,
        TimeSpan elapsed)
    {
        CompleteChronicle(world);
        World = world;
        Simulator = simulator;
        Counter = counter;
        SimulationSamples = simulationSamples;
        _sampledPlaces = world.Terrain.SampledPlaces();
        Elapsed = elapsed;
    }

    /// <summary>
    /// The ground the simulation had looked at when it stopped, before the map was drawn.
    /// </summary>
    /// <remarks>
    /// Drawing the export's map fills the same cache. Were those places saved as well, a continued
    /// history would find its map already paid for and report a different cost from the
    /// uninterrupted one.
    /// </remarks>
    /// <summary>Adds what was kept apart from the run: the early centuries, and the signs before a written ending.</summary>
    private static void CompleteChronicle(WorldState world)
    {
        List<HistoryEvent> apart = world.Peoples?.Early?.Told() ?? new List<HistoryEvent>();
        List<HistoryEvent> omens = Omens.Of(world);
        for (int i = 0; i < omens.Count; i++) apart.Add(omens[i] with { Id = apart.Count });

        // Id is still the order they were told in, which settles two of one day.
        apart.Sort((one, other) => one.At.CompareTo(other.At) is var order and not 0 ? order : one.Id.CompareTo(other.Id));
        world.Chronicle.Weave(apart);
    }

    private readonly long[] _sampledPlaces;

    public WorldState World { get; }

    public Simulator Simulator { get; }

    public CountingTerrainSampler Counter { get; }

    /// <summary>
    /// Terrain samples spent on worldgen and simulation, excluding the export raster.
    /// </summary>
    /// <remarks>Captured before the raster is built. This is the figure under budget.</remarks>
    public long SimulationSamples { get; }

    public TimeSpan Elapsed { get; }

    /// <summary>Builds a world and simulates every configured year.</summary>
    /// <param name="inner">
    /// Terrain backend. Defaults to Phase 1's noise sampler; Phase 2 and 3 pass their own here,
    /// and that is the entire integration surface.
    /// </param>
    /// <param name="simulator">
    /// The system list to run. Defaults to the standard order, which is what every real run uses;
    /// tests pass a subset to measure what one system is responsible for. Note that the system
    /// order is folded into the run's identity, so a custom list produces a legitimately
    /// different history rather than a comparable one.
    /// </param>
    /// <param name="onYear">
    /// Optional progress hook. Invoked with <c>(0, endYear)</c> after worldgen, then with each
    /// simulated year. The CLI uses this to stream a progress line; tests leave it null so a
    /// run's stdout stays the export itself.
    /// </param>
    /// <param name="peoples">
    /// Peoples supplied by an author. The config must have been through
    /// <see cref="WorldConfig.WithPeoples"/> with the same pack.
    /// </param>
    public static HistoryRun Execute(
        WorldConfig config,
        ITerrainSampler? inner = null,
        Simulator? simulator = null,
        Action<int, int>? onYear = null,
        PeoplePack? peoples = null)
    {
        config.Validate();

        inner ??= new ProceduralTerrainSampler(
            config.Seed, config.Bounds, config.Terrain, config.EastWestPeriodic);
        var counter = new CountingTerrainSampler(inner);

        var stopwatch = Stopwatch.StartNew();

        WorldState world = WorldBuilder.Create(config, counter, peoples: peoples);
        onYear?.Invoke(0, world.EndYear);
        simulator ??= new Simulator(Simulator.SystemsFor(config));
        simulator.Run(world, onYear);

        stopwatch.Stop();

        return new HistoryRun(world, simulator, counter, counter.SampleCount, stopwatch.Elapsed);
    }

    /// <summary>
    /// Builds a world and simulates it, showing it to the caller after worldgen and every year.
    /// </summary>
    /// <param name="keepGoing">
    /// Reads the world and answers whether to go on. Refusing ends the history at the year just
    /// finished; the answer after worldgen is ignored, since a history is at least one year long.
    /// </param>
    /// <param name="peoples">Peoples supplied by an author, as in the other overload.</param>
    public static HistoryRun Execute(
        WorldConfig config, ITerrainSampler? inner, Func<WorldState, bool> keepGoing, PeoplePack? peoples = null)
    {
        config.Validate();

        inner ??= new ProceduralTerrainSampler(
            config.Seed, config.Bounds, config.Terrain, config.EastWestPeriodic);
        var counter = new CountingTerrainSampler(inner);

        var stopwatch = Stopwatch.StartNew();
        return Finish(WorldBuilder.Create(config, counter, peoples: peoples), counter, stopwatch, keepGoing);
    }

    /// <summary>
    /// Picks a saved history up where it stopped and carries it to <paramref name="years"/> years.
    /// </summary>
    /// <remarks>
    /// Produces what simulating the whole span in one go would have, byte for byte, without
    /// simulating the part that is already written.
    /// </remarks>
    /// <param name="years">The length of the whole history, counting the years it already has.</param>
    /// <exception cref="StateUnavailableException">
    /// The world has no state this engine can trust. Running its seed from the first year always
    /// remains possible.
    /// </exception>
    public static HistoryRun Continue(
        string worldPath, int years, Func<WorldState, bool>? keepGoing = null)
    {
        var stopwatch = Stopwatch.StartNew();
        WorldState world = WorldStateFile.Read(worldPath, out CountingTerrainSampler counter);

        if (years <= world.Config.Years)
        {
            throw new ArgumentOutOfRangeException(
                nameof(years),
                $"This history already runs {world.Config.Years} years; ask for more than that.");
        }

        world.EndAfter(years);
        return Finish(world, counter, stopwatch, keepGoing ?? (_ => true));
    }

    private static HistoryRun Finish(
        WorldState world, CountingTerrainSampler counter, Stopwatch stopwatch, Func<WorldState, bool> keepGoing)
    {
        keepGoing(world);
        var simulator = new Simulator(Simulator.SystemsFor(world.Config));
        simulator.Run(world, keepGoing);
        stopwatch.Stop();

        return new HistoryRun(world, simulator, counter, counter.SampleCount, stopwatch.Elapsed);
    }

    /// <summary>Builds the export document, including the map raster.</summary>
    public WorldExport ToExport() =>
        WorldExporter.Build(World, Simulator, SimulationSamples, Counter);

    /// <summary>The same document for writing once, without a second copy of the history in memory.</summary>
    public WorldExport ToStreamedExport() =>
        WorldExporter.BuildStreamed(World, Simulator, SimulationSamples, Counter);

    /// <summary>Whether this history can be carried past its last year later.</summary>
    /// <remarks>
    /// Not when an author wrote part of it. What was written is dated against the last year, up to
    /// the day the world ends, so more years would need another plan and not the rest of this one.
    /// </remarks>
    public bool CanContinue => World.Peoples is null;

    /// <summary>
    /// Saves where this run stands, beside its world file, so <see cref="Continue"/> can go on.
    /// </summary>
    /// <returns>The bytes written.</returns>
    /// <exception cref="NotSupportedException">
    /// The world has authored peoples. See <see cref="CanContinue"/>.
    /// </exception>
    public long SaveState(string worldPath) =>
        !CanContinue
            ? throw new NotSupportedException("A world with authored peoples cannot be saved to be continued.")
            : WorldStateFile.Write(WorldStateFile.PathFor(worldPath), World, Counter.Inner, SimulationSamples, _sampledPlaces);
}
