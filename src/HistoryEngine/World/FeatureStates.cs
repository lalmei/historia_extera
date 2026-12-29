namespace HistoryEngine.World;

/// <summary>
/// What the optional features remember from year to year. Each is null in a world without the feature.
/// </summary>
/// <remarks>Everything here is saved with a run, so a continued history goes on as if it had never stopped.</remarks>
public sealed class FeatureStates
{
    public LandState? Land { get; set; }

    public MineState? Mines { get; set; }

    public ClimateState? Climate { get; set; }

    public HerdState? Herds { get; set; }

    public MarketState? Markets { get; set; }

    public VassalState? Vassals { get; set; }

    public LearningState? Learning { get; set; }

    public HeresyState? Heresies { get; set; }

    public TownFireState? TownFires { get; set; }

    public PlotState? Plots { get; set; }

    public RefugeeState? Refugees { get; set; }

    public WorkingLifeState? WorkingLives { get; set; }

    public NomadState? Nomads { get; set; }

    public HardSeasons? HardSeasons { get; set; }

    public Supply? Supply { get; set; }

    public Demography? Demography { get; set; }

    public HordeState? Hordes { get; set; }

    internal const string EndOfMines = "the end of its mines", WornOutFields = "worn-out fields";

    /// <summary>What a failing town failed of, when a feature knows better than "hardship".</summary>
    internal string? WhyFailing(Entities.Settlement town, int year) =>
        Mines?.IsToBlame(town, year) == true ? EndOfMines
        : Land?.IsToBlame(town, year) == true ? WornOutFields
        : null;
}
